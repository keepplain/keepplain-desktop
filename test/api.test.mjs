// The app's requests (src/main/api.mjs) against a stand-in for keepplain: the commands they become, and the rule that
// nothing is sent without its confirmation screen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COMMAND_TIMEOUT_MS, createApi, PREVIEW_TTL_MS } from '../src/main/api.mjs';
import { BLAME_OPENED_MAX, blameOpened } from '../src/main/prefs.mjs';

const ID = 'a1b2c3d4-0000-4000-8000-000000000001';

/** An api whose keepplain answers ok, with the preview of the session asked for; calls lists the commands. */
function stand(clock = { now: 1_000 }) {
    const calls = [];
    const run = async (args, options = {}) => {
        calls.push({ args, cwd: options.cwd, input: options.input ?? null });
        const result = args[0] === 'preview' ? { session_id: args[1] } : {};
        return { ok: true, result, events: [], error: null, details: null };
    };

    return { api: createApi({ run, now: () => clock.now }), calls, clock };
}

test('send runs only for a session previewed here, once, within the half hour a preview is kept', async () => {
    const { api, calls, clock } = stand();

    const blind = await api.send({ id: ID });
    assert.equal(blind.ok, false);
    assert.match(blind.error, /Nothing is sent without its confirmation screen/);
    assert.deepEqual(calls, []);

    await api.preview({ id: ID, agent: 'codex', folder: '/work/shop' });
    assert.deepEqual(calls[0].args, ['preview', ID, '--whole', '--agent=codex']);
    assert.equal(calls[0].cwd, '/work/shop');

    const sent = await api.send({ id: ID });
    assert.equal(sent.ok, true);
    assert.deepEqual(calls[1].args, ['send', ID, '--agent=codex']);
    assert.equal((await api.send({ id: ID })).ok, false, 'one yes, one send');

    await api.preview({ id: ID, agent: 'codex', folder: '/work/shop' });
    clock.now += PREVIEW_TTL_MS + 1;
    assert.equal((await api.send({ id: ID })).ok, false, 'a preview keepplain has deleted is not sent');

    await api.preview({ id: ID, agent: 'pi', folder: '/work/shop' });
    await api.discard({ id: ID, agent: 'pi' });
    assert.deepEqual(calls.at(-1).args, ['discard', ID, '--agent=pi']);
    assert.equal((await api.send({ id: ID })).ok, false, 'Cancel takes the yes away');
});

test('a failed preview is no confirmation', async () => {
    const calls = [];
    const api = createApi({ run: async (args) => (calls.push(args), { ok: false, result: null, events: [], error: 'Could not find this session', details: null }) });
    await api.preview({ id: ID, agent: 'claude-code', folder: '/x' });
    assert.equal((await api.send({ id: ID })).ok, false);
    assert.equal(calls.length, 1);
});

test('the window cannot slip arguments in: each request checks what it gets and builds the command itself', async () => {
    const { api, calls } = stand();
    for (const bad of [
        { id: '--site=https://evil.example', agent: 'claude-code' },
        { id: ID, agent: 'claude-code --site=x' },
        { id: ID, agent: 'claude-code', space: '--site=https://evil.example' },
        { id: ID, agent: 'claude-code', space: 'Acme Team' },
    ]) {
        assert.equal((await api.preview({ ...bad, folder: '/x' })).ok, false, JSON.stringify(bad));
    }
    assert.deepEqual(calls, []);

    await api.preview({ id: ID, agent: 'claude-code', folder: '/x', space: 'acme' });
    assert.deepEqual(calls.at(-1).args, ['preview', ID, '--whole', '--agent=claude-code', '--team=acme']);
    await api.preview({ id: ID, agent: 'claude-code', folder: '/x', space: 'personal' });
    assert.deepEqual(calls.at(-1).args, ['preview', ID, '--whole', '--agent=claude-code', '--private']);

    assert.equal((await api.setAgent({ agent: 'vim', on: true })).ok, false);
    assert.equal((await api.connect({ agents: ['nope'] })).ok, false);
    assert.equal((await api.setAuto({ mode: 'push', agents: ['codex'] })).ok, false, 'the app offers off, on and team');
    assert.equal((await api.sessions({ folder: '' })).ok, false);
});

test('every row of the screens is one keepplain command', async () => {
    const { api, calls } = stand();
    await api.connect({ agents: ['claude-code', 'pi', 'emacs'] });
    await api.connect({ agents: ['codex'], importPast: true });
    await api.connect({ agents: ['codex'], importPast: 'yes' });
    await api.pastFound();
    await api.pastStop();
    await api.pastTeams();
    await api.pastShare({ team: 'acme', sessions: ['a1b2c3d4-0000-4000-8000-000000000001'] });
    assert.equal((await api.pastShare({ team: '--site=x', sessions: [] })).ok, false);
    assert.equal((await api.pastShare({ team: 'acme', sessions: ['--yes'] })).ok, false);
    await api.setAgent({ agent: 'cursor', on: true });
    await api.setAgent({ agent: 'antigravity', on: true });
    await api.setAgent({ agent: 'codex', on: false });
    await api.sessions({ folder: '/work/shop' });
    await api.sessions({});
    await api.setAuto({ mode: 'team', agents: ['claude-code', 'codex'] });
    await api.setRules({ on: false });
    await api.setNudge({ on: true });
    await api.setWords({ words: ['Globex', 'billing-core'] });
    await api.disconnect();
    assert.deepEqual(
        calls.map((c) => c.args.join(' ')),
        [
            'enable --yes --agent=claude-code',
            'enable --yes --agent=pi',
            'enable --yes --agent=codex --import-past',
            'enable --yes --agent=codex',
            'import-past',
            'import-past stop',
            'import-past teams',
            'import-past share --team=acme --stdin',
            'enable --yes --agent=cursor',
            'enable --yes --agent=antigravity',
            'disable --yes --agent=codex',
            'sessions --limit=60',
            'sessions --all --limit=60',
            'auto team --agent=claude-code',
            'auto team --agent=codex',
            'rules off',
            'nudge on',
            'privacy set',
            'disable --yes',
            'logout',
        ],
    );
    assert.equal(calls.find((c) => c.args[0] === 'sessions').cwd, '/work/shop');
    assert.equal(calls.find((c) => c.args[0] === 'privacy').input, '["Globex","billing-core"]');
});

test('disconnect keeps the sign-in when an agent could not be disconnected', async () => {
    const calls = [];
    const api = createApi({
        run: async (args) => {
            calls.push(args.join(' '));
            return { ok: true, result: null, events: [{ event: 'done', removed: [], failed: [{ agent: 'codex', message: 'Codex could not plugin remove.' }] }], error: null, details: null };
        },
    });
    const r = await api.disconnect();
    assert.equal(r.ok, false);
    assert.match(r.error, /still signed in/);
    assert.deepEqual(calls, ['disable --yes']);
});

test('Blame asks keepplain serve in two steps, not the command line; a project’s files are git’s list of its folder, read only', async () => {
    const asked = [];
    const gits = [];
    const api = createApi({
        run: async () => assert.fail('Blame runs no keepplain command'),
        serve: async (method, params) => (asked.push([method, params]), {}),
        git: async (args, options) => (gits.push([args, options.cwd]), { ok: true, stdout: 'src/a.ts\0docs/b.md\0' }),
    });
    assert.equal(api.blame, undefined, 'the old way (keepplain blame) is gone');
    for (const method of ['blame.file', 'blame.edits', 'blame.history', 'changes.recent', 'sessions.files']) assert.equal((await api.serve({ method, params: {} })).ok, true, method);
    assert.deepEqual(asked.map((a) => a[0]), ['blame.file', 'blame.edits', 'blame.history', 'changes.recent', 'sessions.files']);

    const r = await api.projectFiles({ root: 'F:\\work\\shop' });
    assert.deepEqual(r.result, { files: ['src/a.ts', 'docs/b.md'], more: 0 });
    assert.deepEqual(gits, [[['-c', 'core.quotepath=off', 'ls-files', '-z'], 'F:\\work\\shop']]);
    for (const bad of [{ root: 'shop' }, { root: '--git-dir=/x' }, { root: 42 }, {}]) assert.equal((await api.projectFiles(bad)).ok, false, JSON.stringify(bad));
    assert.equal(gits.length, 1, 'nothing but a whole path reaches git');
});

test('the files opened in Blame are kept across runs: whole paths of this computer, each once, at most 20', () => {
    let kept = {};
    const store = { read: () => kept, write: (patch) => (kept = { ...kept, ...patch }) };
    const files = ['F:\\shop\\a.ts', 'F:\\shop\\a.ts', 'relative/b.ts', '/home/olga/c.ts', ...Array.from({ length: 30 }, (_, i) => `/x/${i}.ts`)];
    const saved = blameOpened('setBlameOpened', { files }, store);
    assert.deepEqual(saved.slice(0, 3), ['F:\\shop\\a.ts', '/home/olga/c.ts', '/x/0.ts']);
    assert.equal(saved.length, BLAME_OPENED_MAX);
    assert.deepEqual(blameOpened('blameOpened', {}, store), saved);
    assert.equal(blameOpened('setBlameOpened', { files: 'F:\\x' }, store), null);
    // Finding 18 (recheck): a file removed from the disk since is not listed, and stays kept should it come back.
    const gone = blameOpened('blameOpened', {}, { ...store, exists: (f) => f !== '/home/olga/c.ts' });
    assert.deepEqual(gone.slice(0, 2), ['F:\\shop\\a.ts', '/x/0.ts']);
    assert.ok(kept.blameOpened.includes('/home/olga/c.ts'));
    assert.match(readFileSync(new URL('../main.mjs', import.meta.url), 'utf8'), /blameOpened\(method, params, \{ read: readSettings, write: writeSettings, exists: existsSync \}\)/);
});

test('a file opened in Blame goes first in the kept list and the others stay, even from a window that has not read the list (a start from an editor)', () => {
    let kept = { blameOpened: ['F:\\a.ts', 'F:\\b.ts', 'F:\\c.ts'] };
    const store = { read: () => kept, write: (patch) => (kept = { ...kept, ...patch }) };
    assert.deepEqual(blameOpened('setBlameOpened', { add: 'F:\\new.php' }, store), ['F:\\new.php', 'F:\\a.ts', 'F:\\b.ts', 'F:\\c.ts']);
    // Opened again (another case, the other slash): moved first, not twice.
    assert.deepEqual(blameOpened('setBlameOpened', { add: 'f:/B.ts' }, store), ['f:/B.ts', 'F:\\new.php', 'F:\\a.ts', 'F:\\c.ts']);
    assert.equal(blameOpened('setBlameOpened', { add: 'relative.ts' }, store), null);
    assert.equal(kept.blameOpened.length, 4);
    // The window adds; it never writes back a list it had not read.
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /call\('setBlameOpened', \{ add: file \}\)/);
    assert.doesNotMatch(screen, /call\('setBlameOpened', \{ files/);
    // Only a file Blame opened is kept (not one that is not there): remembered once git answered.
    const open = screen.slice(screen.indexOf('export async function openBlame('), screen.indexOf('/** The lines an address asked for'));
    assert.ok(open.indexOf('rememberOpened(file);') > open.indexOf("const r = await serve('blame.file'"), 'after blame.file answered');
    assert.match(open, /rememberOpened\(file\);\s*b\.doc = fileDoc\(r\.result\);/, 'every file git blamed');
    assert.match(open, /if \(b\.why === 'too_long'\) rememberOpened\(file\);/);
});

test('serve: only the methods the app lists reach keepplain serve, with plain JSON params and their own time', async () => {
    const asked = [];
    const serve = async (method, params, options) => {
        asked.push({ method, params, timeoutMs: options.timeoutMs });
        if (method === 'memory.list') return { records: [] };
        throw Object.assign(new Error('No such record.'), { code: -32602, details: { id: 7 } });
    };
    const api = createApi({ run: async () => ({ ok: true }), serve, serveMethods: { 'memory.list': {}, 'memory.show': { timeoutMs: 5_000 } } });

    assert.deepEqual(await api.serve({ method: 'memory.list', params: { project: 'shop' } }), { ok: true, result: { records: [] }, events: [], error: null, details: null });
    const failed = await api.serve({ method: 'memory.show', params: { id: 7 } });
    assert.equal(failed.ok, false);
    assert.equal(failed.error, 'No such record.');
    assert.equal(failed.code, -32602);
    assert.deepEqual(failed.details, { id: 7 });
    assert.deepEqual(asked.map((a) => [a.method, a.timeoutMs]), [['memory.list', 30_000], ['memory.show', 5_000]]);

    for (const bad of [
        { method: 'index.rebuild' },
        { method: 'toString' },
        { method: '__proto__' },
        { method: 42 },
        {},
        { method: 'memory.list', params: 'rm -rf' },
        { method: 'memory.list', params: 42 },
        { method: 'memory.list', params: { text: 'x'.repeat(1_000_001) } },
    ]) {
        const r = await api.serve(bad);
        assert.equal(r.ok, false, JSON.stringify(bad).slice(0, 80));
        assert.equal(r.code, 'refused');
    }
    assert.equal(asked.length, 2);
});

test('the welcome connects one agent per enable, so a program that gives several the first one’s auto mode never does; what each said is told as one', async () => {
    const calls = [];
    const said = [];
    const run = async (args, options = {}) => {
        calls.push(args.join(' '));
        const agent = args.find((a) => a.startsWith('--agent=')).slice(8);
        if (agent === 'cursor') return { ok: false, result: null, events: [], error: 'cursor: the program stopped.', details: null, code: null };
        const done = { event: 'done', installed: [{ id: agent }], failed: [], notes: ['Signed in.'], auto: agent === 'codex' ? 'on' : 'off', signed_in: true };
        options.onEvent?.({ event: 'step', agent, status: 'done', text: 'add' });
        options.onEvent?.(done);
        return { ok: true, result: null, events: [done], error: null, details: null };
    };
    const api = createApi({ run });
    const r = await api.connect({ agents: ['claude-code', 'codex', 'cursor'], importPast: true }, (e) => said.push(e));
    assert.deepEqual(calls, ['enable --yes --agent=claude-code', 'enable --yes --agent=codex', 'enable --yes --agent=cursor --import-past']);
    assert.equal(r.ok, true, 'two of three connected');
    const done = r.events.at(-1);
    assert.deepEqual(done.installed.map((a) => a.id), ['claude-code', 'codex']);
    assert.deepEqual(done.failed.map((a) => a.agent), ['cursor']);
    assert.deepEqual(done.notes, ['Signed in.']);
    assert.equal(done.auto, null, 'their modes differ: none is said for all');
    assert.equal(said.filter((e) => e.event === 'done').length, 1, 'one done is told');
    assert.deepEqual(said.at(-1), done);
    assert.ok(said.some((e) => e.event === 'step' && e.agent === 'cursor' && e.status === 'failed'), 'the agent that stopped has its failed step');
});

test('every command has an end, and the sending mode is tried for every agent: which took it and which did not', async () => {
    const calls = [];
    const run = async (args, options = {}) => {
        calls.push({ args: args.join(' '), timeoutMs: options.timeoutMs });
        return args.includes('--agent=codex') ? { ok: false, result: null, events: [], error: 'locked', details: null, code: 'busy' } : { ok: true, result: {}, events: [], error: null, details: null };
    };
    const api = createApi({ run });
    await api.signOut();
    assert.equal(calls.at(-1).timeoutMs, COMMAND_TIMEOUT_MS);
    const r = await api.setAuto({ mode: 'on', agents: ['claude-code', 'codex', 'cursor'] });
    assert.deepEqual(calls.slice(1).map((c) => c.args), ['auto on --agent=claude-code', 'auto on --agent=codex', 'auto on --agent=cursor']);
    assert.ok(calls.slice(1).every((c) => c.timeoutMs > 0));
    assert.equal(r.ok, false);
    assert.deepEqual(r.result.applied, ['claude-code', 'cursor']);
    assert.deepEqual(r.result.failed, [{ agent: 'codex', error: 'locked', code: 'busy' }]);
});
