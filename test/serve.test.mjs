// The app's one `keepplain serve --stdio` (src/main/serve.mjs): a request gets its own answer, a method's error is an
// error, a program that stops mid-request fails what was asked and starts again on the next request, a request that is
// not answered in time fails, a program from before `serve` says so, and a program that keeps stopping is left alone for a
// while. A small Node script stands in for the program, speaking JSON-RPC 2.0 a line at a time.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createServeClient, Lines, SERVE_ERRORS } from '../src/main/serve.mjs';

const SERVE = `
const args = process.argv.slice(2);
if (args[0] !== 'serve' || args[1] !== '--stdio') { console.error('expected serve --stdio, got ' + args.join(' ')); process.exit(2); }
const say = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
let rest = '';
process.stdin.setEncoding('utf8').on('data', (c) => {
    rest += c;
    const lines = rest.split('\\n');
    rest = lines.pop();
    for (const line of lines) {
        const { id, method, params } = JSON.parse(line);
        if (method === 'echo') say({ id, result: params });
        else if (method === 'pid') say({ id, result: process.pid });
        else if (method === 'slow') setTimeout(() => say({ id, result: params.ms }), params.ms);
        else if (method === 'big') say({ id, result: 'x'.repeat(params.size) });
        else if (method === 'notify') { console.log('a warning, not JSON'); say({ method: 'progress', params: { done: 1 } }); say({ id, result: 'ok' }); }
        else if (method === 'crash') { console.error('database disk image is malformed'); process.exit(3); }
        else say({ id, error: { code: -32601, message: 'No method ' + method, data: { method } } });
    }
});
`;

const OLD = `console.error('Unknown command "serve".\\nkeepplain <command>: preview, send, status…'); process.exit(1);`;

function script(body) {
    const dir = mkdtempSync(join(tmpdir(), 'ct-app-serve-'));
    const file = join(dir, 'serve.mjs');
    writeFileSync(file, body);

    return file;
}

/** A client over the stand-in at $file; starts counts how many times the program was started. */
function client(file, options = {}) {
    const counter = { starts: 0 };
    const c = createServeClient({
        start: () => {
            counter.starts++;
            return { program: process.execPath, args: [file, 'serve', '--stdio'], env: process.env };
        },
        ...options,
    });

    return Object.assign(c, { counter });
}

test('lines are cut at each newline, however the chunks fall, and a long line is whole', () => {
    const got = [];
    const lines = new Lines((l) => got.push(l));
    lines.push('{"a":1}\r\n{"b"');
    lines.push(':2}\n');
    lines.push('x'.repeat(100_000));
    lines.push('y\n');
    lines.push('tail');
    lines.end();
    assert.deepEqual(got.slice(0, 2), ['{"a":1}', '{"b":2}']);
    assert.equal(got[2].length, 100_001);
    assert.equal(got[3], 'tail');
});

test('each request gets its own answer, from one program started once', async (t) => {
    const c = client(script(SERVE));
    t.after(() => c.stop());
    assert.equal(c.running(), false);

    // The slow one asked first answers last: each answer still goes to its request.
    const [slow, echo, pid1] = await Promise.all([c.request('slow', { ms: 150 }), c.request('echo', { q: 'webhook', n: [1, 2] }), c.request('pid')]);
    assert.equal(slow, 150);
    assert.deepEqual(echo, { q: 'webhook', n: [1, 2] });
    assert.equal(await c.request('pid'), pid1);
    assert.equal(c.counter.starts, 1);
    assert.equal(c.running(), true);

    // An answer of megabytes arrives in many chunks and is read whole.
    assert.equal((await c.request('big', { size: 3_000_000 })).length, 3_000_000);
});

test('the program\'s error for a method is the request\'s error, with its code and data', async (t) => {
    const c = client(script(SERVE));
    t.after(() => c.stop());
    await assert.rejects(c.request('memory.nothing', {}), (e) => {
        assert.equal(e.code, -32601);
        assert.equal(e.message, 'No method memory.nothing');
        assert.deepEqual(e.details, { method: 'memory.nothing' });
        return true;
    });
    // The program is still there for the next request.
    assert.deepEqual(await c.request('echo', { ok: true }), { ok: true });
    assert.equal(c.counter.starts, 1);
});

test('notifications go to onNotification, and lines that are not JSON are left out', async (t) => {
    const heard = [];
    const c = client(script(SERVE), { onNotification: (m) => heard.push(m) });
    t.after(() => c.stop());
    assert.equal(await c.request('notify'), 'ok');
    assert.deepEqual(heard, [{ method: 'progress', params: { done: 1 } }]);
});

test('a program that stops mid-request fails what was asked, and the next request starts it again', async (t) => {
    const c = client(script(SERVE));
    t.after(() => c.stop());
    const before = await c.request('pid');
    const waiting = c.request('slow', { ms: 5_000 });
    await assert.rejects(c.request('crash'), (e) => {
        assert.equal(e.code, SERVE_ERRORS.STOPPED);
        assert.match(e.message, /stopped with code 3: database disk image is malformed/);
        return true;
    });
    // The other request in flight fails too, at once, not after its 5 seconds.
    await assert.rejects(waiting, (e) => e.code === SERVE_ERRORS.STOPPED);
    assert.equal(c.running(), false);

    const after = await c.request('pid');
    assert.notEqual(after, before);
    assert.equal(c.counter.starts, 2);
});

test('a request not answered in time fails with a timeout, and the program keeps serving', async (t) => {
    const c = client(script(SERVE), { timeoutMs: 100 });
    t.after(() => c.stop());
    // The first request starts the program too: Node's start on a busy Windows can take longer than the 100 ms tested below.
    const pid = await c.request('pid', {}, { timeoutMs: 10_000 });
    const started = Date.now();
    await assert.rejects(c.request('slow', { ms: 2_000 }), (e) => {
        assert.equal(e.code, SERVE_ERRORS.TIMEOUT);
        assert.match(e.message, /did not answer slow/);
        return true;
    });
    assert.ok(Date.now() - started < 1_500);
    // A request may ask for more time than the default.
    assert.equal(await c.request('slow', { ms: 300 }, { timeoutMs: 2_000 }), 300);
    assert.equal(await c.request('pid'), pid);
    assert.equal(c.counter.starts, 1);
});

test('a keepplain from before serve says to update, and is not started again at once', async () => {
    let time = 1_000;
    const c = client(script(OLD), { now: () => time, cooldownMs: 30_000 });
    await assert.rejects(c.request('pid'), (e) => {
        assert.equal(e.code, SERVE_ERRORS.OLD);
        assert.match(e.message, /newer KeepPlain/);
        assert.match(e.message, /keepplain update/);
        return true;
    });
    // Asked again: the same answer, without starting the old program for every request.
    await assert.rejects(c.request('pid'), (e) => e.code === SERVE_ERRORS.OLD);
    assert.equal(c.counter.starts, 1);
    time += 31_000;
    await assert.rejects(c.request('pid'), (e) => e.code === SERVE_ERRORS.OLD);
    assert.equal(c.counter.starts, 2);
});

test('a program that keeps stopping is left alone for a while instead of restarting in a loop', async (t) => {
    let time = 1_000;
    const c = client(script(SERVE), { now: () => time, maxCrashes: 3, crashWindowMs: 60_000, cooldownMs: 30_000 });
    t.after(() => c.stop());
    for (let i = 0; i < 3; i++) {
        await assert.rejects(c.request('crash'), (e) => e.code === SERVE_ERRORS.STOPPED);
        time += 1_000;
    }
    assert.equal(c.counter.starts, 3);
    await assert.rejects(c.request('pid'), (e) => {
        assert.equal(e.code, SERVE_ERRORS.UNAVAILABLE);
        assert.match(e.message, /stopped 3 times in a row/);
        assert.match(e.message, /database disk image is malformed/);
        return true;
    });
    assert.equal(c.counter.starts, 3);

    time += 30_000;
    assert.equal(typeof (await c.request('pid')), 'number');
    assert.equal(c.counter.starts, 4);
});

test('crashes far apart are not a loop', async (t) => {
    let time = 1_000;
    const c = client(script(SERVE), { now: () => time, maxCrashes: 3, crashWindowMs: 60_000 });
    t.after(() => c.stop());
    for (let i = 0; i < 4; i++) {
        await assert.rejects(c.request('crash'), (e) => e.code === SERVE_ERRORS.STOPPED);
        time += 61_000;
    }
    assert.equal(typeof (await c.request('pid')), 'number');
});

test('a program that is not there is an error, not a hang', async () => {
    const c = createServeClient({ start: () => ({ program: join(tmpdir(), 'no-such-keepplain'), args: ['serve', '--stdio'] }) });
    await assert.rejects(c.request('pid'), (e) => {
        assert.equal(e.code, SERVE_ERRORS.STOPPED);
        assert.match(e.message, /Could not start keepplain/);
        return true;
    });
    // So is a keepplain the app could not find at all.
    const none = createServeClient({ start: () => { throw new Error('Could not find the keepplain program.'); } });
    await assert.rejects(none.request('pid'), /Could not find the keepplain program/);
});

test('stop ends the program, fails what was in flight, and starts nothing after', async () => {
    const c = client(script(SERVE));
    await c.request('pid');
    const waiting = c.request('slow', { ms: 10_000 });
    await c.stop(500);
    assert.equal(c.running(), false);
    await assert.rejects(waiting, (e) => e.code === SERVE_ERRORS.UNAVAILABLE);
    await assert.rejects(c.request('pid'), (e) => e.code === SERVE_ERRORS.UNAVAILABLE);
    assert.equal(c.counter.starts, 1);
});
