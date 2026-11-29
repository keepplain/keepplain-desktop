// The Storage page (src/renderer/storage-view.js, screens/storage.js) from what `keepplain serve`'s storage.* answer, as
// the plugin's scripts/local/serve.mjs describes them. What is checked is what the person must be told and kept from:
// the confirmation before clearing a part says that part's truth (the space, what comes back by itself, what does not,
// by number, what stays) and does not clear on a stray Enter; a second clear while one is out is not sent; an index run
// holding the index is said as "later", not as a failure; each keeping time says before it is chosen what it takes out
// now, and the shorter one's confirmation says it is only the index and how a session comes back; storage.pruned's busy
// and error are told as such; sizes are written one way, as the system's file manager does; the memory is never cleared.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PARTS, clearConfirm, clearOutcome, createClearing, keepConfirm, keepOptions, prunedText, readTime, rebuildConfirm, size } from '../src/renderer/storage-view.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const agents = [{ agent: 'claude-code', agent_name: 'Claude Code', sessions: 1770, bytes: 129_492_965 }];
const usage = (over = {}) => ({
    home: 'f:/sandbox/.keepplain',
    total: 407_127_826,
    parts: {
        index: { bytes: 389_939_200, sessions: 2002, gone: 84, attributed: 134_580_353, shared: 255_358_847, agents, projects: [] },
        memory: { bytes: 126_976, records: 12 },
        snapshots: { bytes: 16_400_000, files: 501, sessions: 250, agents, projects: [], not_indexed: { sessions: 3, files: 6, bytes: 9000 } },
        readers: { bytes: 600_000, files: 35, sessions: 32, agents: [], projects: [], not_indexed: { sessions: 32, files: 35, bytes: 600_000 } },
        other: { bytes: 61_650, items: [{ name: 'bin', bytes: 60_000, files: 1 }] },
        ...over,
    },
});
const fullRun = { status: 'done', scope: 'all', rebuild: false, started_at: '2026-11-28T10:00:00.000Z', finished_at: '2026-11-28T10:08:00.000Z', total: 2002, done: 2002, indexed: 2002, failed: 0 };

test('clearing the index is confirmed with its own truth: the space, the sessions lost by number, how they come back, what stays', () => {
    const c = clearConfirm('index', usage(), { run: fullRun });
    assert.equal(c.message, 'Clear the index of your sessions?');
    assert.match(c.detail, /^372 MB goes back to the disk\./);
    // The sessions whose files their agents removed: only the index has them.
    assert.match(c.detail, /84 sessions will not come back: their agents removed their files/);
    // The rest are read back from the agents' files, not by themselves, and the time it takes is known from the last full run.
    assert.match(c.detail, /Nothing is read back by itself/);
    assert.match(c.detail, /reads the 1,918 sessions your agents still keep\. It takes about 8 minutes/);
    assert.match(c.detail, /agents’ own session files and the memory are not touched/);
    assert.equal(c.yes, 'Clear the index');

    // With nothing gone, it says so; without a full run to go by, it gives no time it does not know.
    const none = clearConfirm('index', usage({ index: { bytes: 1000, sessions: 10, gone: 0 } }), { run: { ...fullRun, indexed: 3 } });
    assert.match(none.detail, /none is lost/);
    assert.doesNotMatch(none.detail, /about \d+ minute/);
    assert.match(none.detail, /How long depends on how many sessions there are/);

    // Snapshots and readers' copies: what is lost for good, and what is written again.
    assert.match(clearConfirm('snapshots', usage()).detail, /They do not come back: what \/keepplain:build shows as changed at each turn is lost/);
    const readers = clearConfirm('readers', usage()).detail;
    assert.match(readers, /written again from its agent’s own store/);
    assert.match(readers, /32 sessions of them are not in the index: one whose agent no longer keeps it is gone for good/);

    // Reading every session again says the same of the lost ones.
    assert.match(rebuildConfirm(usage(), { run: fullRun }).detail, /84 sessions will not come back/);
});

test('the window\'s confirmation does not clear on a stray Enter: Cancel is its default', () => {
    const main = readFileSync(join(HERE, '..', 'main.mjs'), 'utf8');
    const box = main.slice(main.indexOf("if (method === 'confirm')"), main.indexOf("if (!api || typeof api[method]"));
    assert.match(box, /buttons: \[String\(params\?\.yes \?\? 'OK'\), 'Cancel'\]/);
    assert.match(box, /defaultId: 1,/);
    assert.match(box, /cancelId: 1,/);
    // Every clear, every shorter keeping time and every rebuild goes through it.
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    assert.match(screen, /await call\('confirm', ask\)/);
    assert.match(screen, /option\.shorter && !\(await call\('confirm', keepConfirm\(option\)\)\)/);
    assert.match(screen, /await call\('confirm', rebuildConfirm\(/);
});

test('a second clear while one is out is not sent', async () => {
    const sent = [];
    let finish;
    const serve = (method, params) => {
        sent.push([method, params]);
        return new Promise((r) => (finish = r));
    };
    const clearing = createClearing({ serve });
    const first = clearing.clear('index');
    assert.equal(clearing.busy(), 'index');
    const second = await clearing.clear('index');
    const third = await clearing.clear('snapshots');
    assert.equal(second.kind, 'busy');
    assert.equal(third.kind, 'busy');
    assert.deepEqual(sent, [['storage.clear', { parts: ['index'] }]]);
    finish({ ok: true, result: { cleared: [{ part: 'index', bytes: 389_000_000, files: 0, failed: 0 }], usage: usage() } });
    const done = await first;
    assert.equal(done.kind, 'ok');
    assert.equal(clearing.busy(), null);
    // Once it is over, the next one goes.
    clearing.clear('snapshots');
    assert.equal(sent.length, 2);
});

test('an index run holding the index is "later", not a failure; files held open are said with why', () => {
    const later = clearOutcome('index', { ok: false, code: -32004, error: 'An index run is going on: clear the index once it is over.', details: { why: 'indexing', run: {} } });
    assert.equal(later.kind, 'later');
    assert.match(later.text, /Indexing is running right now: the index can be cleared once it is done\. Nothing was cleared\./);
    assert.equal(clearOutcome('index', { ok: false, code: -32001, error: 'refused' }).kind, 'refused');
    assert.equal(clearOutcome('index', { ok: false, code: -32601, error: 'Method not found' }).kind, 'old');
    assert.equal(clearOutcome('snapshots', { ok: false, code: 'timeout', error: 'keepplain did not answer' }).kind, 'failed');

    const partly = clearOutcome('snapshots', { ok: true, result: { cleared: [{ part: 'snapshots', bytes: 16_000_000, files: 498, failed: 3 }] } });
    assert.equal(partly.kind, 'partly');
    assert.match(partly.text, /15 MB back \(498 files\)\. 3 files could not be removed: a session is writing them right now/);
});

test('each keeping time says before it is chosen what it takes out now; a shorter one is confirmed as the index only', () => {
    const keep = { days: null, choices: [{ days: null, sessions: 0, bytes: 0 }, { days: 30, sessions: 362, bytes: 10_525_294 }, { days: 90, sessions: 55, bytes: 2_507_415 }, { days: 365, sessions: 0, bytes: 0 }], pruning: false };
    const options = keepOptions(keep);
    assert.deepEqual(options.map((o) => o.label), ['Everything', '1 year', '90 days', '30 days']);
    assert.ok(options[0].current);
    assert.match(options[2].text, /55 sessions now, about 2.4 MB/);
    assert.match(options[3].text, /362 sessions now, about 10 MB/);
    assert.match(options[1].text, /None is that old now/);
    assert.ok(options.slice(1).every((o) => o.shorter));

    const c = keepConfirm(options[3]);
    assert.match(c.detail, /362 sessions \(about 10 MB\) leave the index now/);
    assert.match(c.detail, /Only the index: your agents’ own session files and the memory stay/);
    assert.match(c.detail, /comes back when its agent writes to it again, or when you make the time longer/);

    // From 30 days, a year and everything are longer: no confirmation is asked for them.
    const from30 = keepOptions({ ...keep, days: 30 });
    assert.deepEqual(from30.map((o) => o.shorter), [false, false, false, false]);
    assert.ok(from30[3].current);
});

test('storage.pruned is told as it is: what left, busy (the run applies it), error', () => {
    assert.equal(prunedText({ removed: 362, keep_days: 30, ms: 9800 }).text, 'Took 362 sessions older than 30 days out of the index in 10 s.');
    const busy = prunedText({ removed: 0, keep_days: 90, busy: true });
    assert.equal(busy.kind, 'later');
    assert.match(busy.text, /Indexing is running, so it takes the older sessions out itself when it is done/);
    // Then the run's own, at its end (by_run): what it took out, instead of "when it is done".
    const byRun = prunedText({ removed: 41, keep_days: 90, by_run: true });
    assert.deepEqual(byRun, { kind: 'ok', text: 'Indexing is done, and it took 41 sessions older than 90 days out of the index.' });
    assert.match(prunedText({ removed: 0, keep_days: 90, by_run: true }).text, /no session in the index is older than 90 days/);
    const error = prunedText({ removed: 0, keep_days: 90, error: 'keepplain index prune stopped (1).' });
    assert.equal(error.kind, 'bad');
    assert.match(error.text, /set to 90 days, but taking the older sessions out failed: keepplain index prune stopped \(1\)\./);
});

test('sizes are written one way, as the system\'s file manager writes them', () => {
    // Explorer: units of 1024.
    assert.equal(size(389_939_200, 1024), '372 MB');
    assert.equal(size(126_976, 1024), '124 KB');
    assert.equal(size(3_565_158, 1024), '3.4 MB');
    assert.equal(size(1_073_741_824 * 1.5, 1024), '1.5 GB');
    assert.equal(size(1_048_000, 1024), '1023 KB');
    assert.equal(size(1_048_500, 1024), '1 MB');
    // Finder: units of 1000.
    assert.equal(size(389_939_200, 1000), '390 MB');
    assert.equal(size(0), '0 KB');
    assert.equal(size(512), '512 bytes');
    // How long reading takes comes only from a run that read most of what it looked at.
    assert.equal(readTime(fullRun, 2002), 'about 8 minutes');
    assert.equal(readTime({ ...fullRun, indexed: 3 }, 2002), null);
    assert.equal(readTime({ ...fullRun, scope: 'sessions' }, 2002), null);
});

test('the memory is never cleared from the app', () => {
    assert.deepEqual(PARTS.filter((p) => p.clear).map((p) => p.part), ['index', 'snapshots', 'readers']);
    assert.throws(() => clearConfirm('memory', usage()), /not cleared here/);
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    assert.doesNotMatch(screen, /parts: \[['"]memory/);
    assert.match(PARTS.find((p) => p.part === 'memory').from, /never clears it/);
});
