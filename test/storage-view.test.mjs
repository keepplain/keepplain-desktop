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
import { FREE_APART, freeUp, PARTS, clearConfirm, clearOutcome, createClearing, keepConfirm, keepOptions, partCount, prunedText, readTime, rebuildConfirm, restoreOff, restoreOutcome, restoreState, shares, size, worktreeCleared } from '../src/renderer/storage-view.js';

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
    // 15: Blame too, until they are read back (finding 2: it warned of Sessions, Search and Tasks only).
    assert.match(c.detail, /Until then Sessions, Search and Tasks show only the sessions your agents add as they end, and Blame cannot tell which session wrote a line/);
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
    // Every shorter keeping time and every rebuild goes through it; clearing goes through the app's own window, whose
    // Cancel has the focus first and Escape closes (parts/modal.js).
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    assert.match(screen, /openModal\(\{\s*id: 'free-up'/);
    const modal = readFileSync(join(HERE, '..', 'src', 'renderer', 'parts', 'modal.js'), 'utf8');
    assert.match(modal, /document\.querySelector\('\.modal \[data-action="modal-cancel"\]'\)\?\.focus\(\)/);
    assert.match(modal, /if \(!state\.modal\) return;\s*if \(e\.key === 'Escape' && !state\.modal\.busy\)/);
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
    assert.deepEqual(options.map((o) => o.label), ['Keep forever', '1 year', '90 days', '30 days']);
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

test('what the snapshots saw change is a part of its own: its line, its share of the bar, its count, said as what Blame answers from', () => {
    // A copy of this computer's index: about 11 MB, 228 sessions, 554 intervals.
    const u = usage({ worktree: { bytes: 11_534_336, sessions: 228, intervals: 554 } });
    u.total += 11_534_336;
    const part = PARTS.find((p) => p.part === 'worktree');
    assert.ok(part, 'a line of its own');
    assert.ok(part.clear);
    // Wording table (as accepted): it holds changes in the agents' turns too, so not "between turns" alone, and not "stretches".
    assert.equal(part.title, 'Recorded file changes');
    assert.match(part.what, /changed between two snapshots of the working tree, in your agents’ turns and between them/);
    assert.doesNotMatch(`${part.title} ${part.what} ${part.from}`, /stretch|between your sessions’ turns/);
    assert.match(part.what, /Blame/);
    // One line: the index's clear and reading it again leave it; the keeping time takes a session's part.
    assert.match(part.from, /Clearing or reading the index again leaves it; the keeping time below takes a session’s part with the session\./);
    assert.equal(partCount('worktree', u.parts.worktree), 'Changes seen in 228 sessions (554 intervals)');
    assert.equal(partCount('worktree', { bytes: 9, sessions: 1, intervals: 1 }), 'Changes seen in 1 session (1 interval)');
    assert.equal(partCount('worktree', { bytes: 4096, sessions: 0, intervals: 0 }), 'Empty');
    // Once cleared, the part does not look as if nothing had been there: for how many sessions, and what comes back.
    assert.equal(partCount('worktree', { bytes: 49_152, sessions: 0, intervals: 0, cleared: 228 }), 'Cleared for 228 sessions');
    assert.equal(partCount('worktree', { bytes: 700_000, sessions: 2, intervals: 74, cleared: 226 }), 'Changes seen in 2 sessions (74 intervals), cleared for 226 sessions');
    // 19: the clear holds (it no longer comes back by a reading); what can be brought back, by the program's count.
    assert.equal(worktreeCleared({ cleared: 228, restorable: 0 }), 'The changes seen by snapshots were cleared for 228 sessions, and that holds: they do not come back by themselves, in Blame or in what is sent to the site. None can be brought back: the snapshots of all 228 sessions are gone (they are kept 14 days).');
    assert.match(worktreeCleared({ cleared: 228, restorable: 228 }), /It can be brought back for all 228 sessions: their snapshots are still here\.$/);
    assert.match(worktreeCleared({ cleared: 228, restorable: 30 }), /It can be brought back for 30 sessions of the 228 cleared; the others’ snapshots are gone\.$/);
    assert.match(worktreeCleared({ cleared: 1, restorable: 1 }), /It can be brought back for that session: its snapshots are still here\.$/);
    assert.doesNotMatch(worktreeCleared({ cleared: 228, restorable: 30 }), /comes back when|reads them again/);
    assert.equal(worktreeCleared({ cleared: 0 }), null);
    // Its clear is off with no stretch left, though a small file stays (bytes not 0).
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    assert.deepEqual(freeUp({ parts: { worktree: { bytes: 4096, intervals: 0 } } }, ['worktree'], { apart: true }).parts, [], 'nothing to clear: not offered');
    assert.match(screen, /if \(!freeUp\(st\.usage, \[\.\.\.FREE_PARTS, \.\.\.FREE_APART\], \{ apart: true \}\)\.parts\.length\) return 'Nothing here to clear\.';/);
    assert.match(screen, /const cleared = p\.part === 'worktree' \? worktreeCleared\(part\) : null;/);
    // The bar adds up to the total: every byte the program counts is some part's.
    const s = shares(u);
    assert.equal(s.reduce((sum, p) => sum + p.bytes, 0), u.total);
    assert.ok(Math.abs(s.reduce((sum, p) => sum + p.share, 0) - 1) < 1e-9);
    assert.equal(s.find((p) => p.part === 'worktree').bytes, 11_534_336);
    // Its own colour in the bar, the legend and the card.
    assert.match(readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.css'), 'utf8'), /\.st-worktree \{\s*--st-c:/);
});

test('clearing what the snapshots saw is confirmed with its truth: the only copy past 14 days, Blame’s answers lost for good, the fresh ones read again', async () => {
    const u = usage({ worktree: { bytes: 11_534_336, sessions: 228, intervals: 554 } });
    const c = clearConfirm('worktree', u);
    assert.equal(c.message, 'Clear the changes seen by snapshots?');
    assert.doesNotMatch(`${c.message} ${c.detail}`, /stretch|between turns/);
    // 19 (the owner's decision), shorter: what goes back; it does not come back by itself, in Blame nor in sends; the
    // last 14 days can be brought back with the button, older cannot; the snapshots are not touched; new sessions as usual.
    assert.equal(c.detail, [
        'Most of its 11 MB goes back to the disk: the changes seen in 228 sessions (554 intervals).',
        'What is cleared does not come back by itself: Blame no longer says that an agent’s command, another session at work or your own hand made a line, and a session sent to the site goes without these changes.',
        'For sessions of the last 14 days you can bring it back with the button on this card, from their snapshots. For older ones it is gone.',
        'The snapshots themselves are not touched, nor your agents’ session files or the memory. New sessions are recorded as usual.',
    ].join('\n\n'));
    assert.doesNotMatch(c.detail, /reads them again|comes back from their snapshots when/);
    // It goes as storage.clear of that part alone, once the person said yes (the screen asks before it clears).
    const sent = [];
    const clearing = createClearing({ serve: async (method, params) => (sent.push([method, params]), { ok: true, result: { cleared: [{ part: 'worktree', bytes: 11_534_336, files: 1, failed: 0 }], usage: u } }) });
    const done = await clearing.clear('worktree');
    assert.deepEqual(sent, [['storage.clear', { parts: ['worktree'] }]]);
    assert.match(done.text, /Recorded file changes: cleared: 11 MB back \(1 file\)\./);
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    // The window first; the clear after its yes, with the recorded changes only with their own yes.
    assert.match(screen, /onYes: \(\) => clearParts\(freeUp\(u, pick\.ticked, \{ apart: pick\.apart \}\)\.parts\)/);
    assert.match(screen, /const r = await clearing\.clearMany\(parts\);/);
    // An index run holds what it is cleared under: "later", said of it, not of the index.
    const later = clearOutcome('worktree', { ok: false, code: -32004, error: 'An index run is going on', details: { why: 'indexing' } });
    assert.equal(later.kind, 'later');
    assert.match(later.text, /this can be cleared once it is done\. Nothing was cleared\./);
});

test('19. what was cleared is brought back by the person’s button: its honest count, off when nothing can come back or while indexing, no confirmation, its course and its result said', () => {
    // The count is the program's (restorable): those whose snapshots are still there; none cleared, no way back at all.
    assert.equal(restoreState({ cleared: 0, restorable: 0 }), null);
    assert.deepEqual(restoreState({ cleared: 229, restorable: 200 }), { text: 'It can be brought back for 200 sessions of the 229 cleared; the others’ snapshots are gone.', count: 200, can: true });
    assert.equal(restoreState({ cleared: 5, restorable: 0 }).can, false);
    // Off, with why: nothing can come back; indexing (the program refuses it under a run); this window may not decide.
    assert.equal(restoreOff({ cleared: 5, restorable: 0 }), 'Nothing can be brought back: the snapshots it would come from are gone.');
    assert.equal(restoreOff({ cleared: 5, restorable: 5 }, { going: true }), 'Indexing is running: this can be brought back once it is done.');
    assert.match(restoreOff({ cleared: 5, restorable: 5 }, { refused: true }), /off in this window/);
    assert.equal(restoreOff({ cleared: 5, restorable: 5 }), '');
    assert.equal(restoreOff({ cleared: 0 }), null);
    // The result: how many came back, their intervals, those whose snapshots were gone; the run it started.
    const ok = restoreOutcome({ ok: true, result: { restored: [{ part: 'worktree', sessions: 229, gone: 3, intervals: 644, run: { pid: 1 }, ms: 74_000 }] } });
    assert.deepEqual(ok, { kind: 'going', text: 'Came back for 229 sessions, 644 intervals; 3 sessions had no snapshots left. The index reads those sessions again now: Blame answers by them as it does.' });
    assert.equal(restoreOutcome({ ok: true, result: { restored: [{ part: 'worktree', sessions: 0, gone: 2, intervals: 0 }] } }).text, 'Nothing came back; 2 sessions had no snapshots left.');
    assert.equal(restoreOutcome({ ok: false, code: -32004, details: { why: 'indexing' } }).kind, 'later');
    assert.equal(restoreOutcome({ ok: false, code: -32601 }).kind, 'old');
    // The page: storage.restore of that part alone, no confirmation (it loses nothing), "reading the snapshots" while it
    // is out, then the run's own count; the button named with its count.
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    const restore = screen.slice(screen.indexOf('async function restorePart('), screen.indexOf('async function rebuild('));
    assert.match(restore, /serve\('storage\.restore', \{ parts: \['worktree'\] \}\)/);
    assert.doesNotMatch(restore, /confirm/);
    assert.match(restore, /text: 'Reading the snapshots of the cleared sessions…/);
    assert.match(screen, /runProgress\(loc\.status\?\.run\)/);
    // One stop at the end of the run's words, whatever they end with (seen live: "waits for it..", "folders….").
    assert.match(screen, /\$\{\/\[\.…\]\$\/\.test\(run\.text\) \? run\.text : `\$\{run\.text\}\.`\}/);
    assert.match(screen, /Bring back \(\$\{back\.count\.toLocaleString\('en-US'\)\} \$\{back\.count === 1 \? 'session' : 'sessions'\}\)/);
    assert.deepEqual(FREE_APART, ['worktree'], 'cleared in the window, a step apart');
});

test('the memory is never cleared from the app', () => {
    assert.deepEqual(PARTS.filter((p) => p.clear).map((p) => p.part), ['index', 'snapshots', 'worktree', 'readers']);
    assert.throws(() => clearConfirm('memory', usage()), /not cleared here/);
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'storage.js'), 'utf8');
    assert.doesNotMatch(screen, /parts: \[['"]memory/);
    assert.match(PARTS.find((p) => p.part === 'memory').from, /never clears it/);
});
