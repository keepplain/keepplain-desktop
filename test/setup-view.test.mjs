// The local side of the app (src/renderer/setup.js, src/main/prefs.mjs), from what `keepplain status` and
// `keepplain serve`'s index.* answer (Run and Count shaped as the plugin's scripts/local/serve.mjs gives them). What is
// checked is what the onboarding must do: a new person goes through the welcome and one set up before goes straight into
// the app; indexing never has a step to wait on: it starts by itself when the agents are connected or, for a person set
// up before, when the app starts, and after a restart it shows where the run is instead of starting again; a run that did
// not finish is explained, not started again unasked; the cloud question says no unless the person said yes before, and
// is put once (the app keeps the answer per site and account); the comparison shows only what is there; and only the
// index methods the app calls are let through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SERVE_METHODS } from '../src/main/api.mjs';
import { cloudAnswer } from '../src/main/prefs.mjs';
import { COMPARISON, GOING_REFRESH_MS, LOCAL_CHECK_MS, PROGRESS_QUIET_MS, askAgain, cloudChoice, cloudNow, followRun, cloudQuestionNeeded, comparisonHtml, agentOutcomes, countParts, firstScreen, idleIndexLine, indexState, indexStateWords, isNewer, launchAction, newerIndexWords, statusKey, rebuildProgress, rebuilding, runEndText, runProgress, runShort } from '../src/renderer/setup.js';

const run = (over) => ({ status: 'done', pid: 4120, scope: 'all', rebuild: false, started_at: '2026-11-27T10:00:00.000Z', finished_at: null, total: 1994, done: 1994, indexed: 1994, failed: 0, error: null, ...over });
const index = (over) => ({ enabled: false, built: false, sessions: 0, tasks: 0, doubts: 0, agents: [], bytes: 0, run: null, waiting: null, counting: false, ...over });

test('a new person starts at the welcome; one set up before goes straight into the app, and indexing starts by itself', () => {
    // No agent connected: the welcome (it connects them)...
    assert.equal(firstScreen({ connected: false }), 'welcome');
    // ...unless the person went on without them, which turned the index on: the app, not the welcome every time.
    assert.equal(firstScreen({ connected: false, indexOn: true }), 'home');
    // Set up before: the app. There is no index step to stop at, whatever the index. Signed in or not makes no
    // difference (the account is optional, решение №2 of 02.12): a sign-in is no way in.
    assert.equal(firstScreen({ connected: true }), 'home');
    assert.equal(firstScreen({ signedIn: false, connected: true }), 'home');
    assert.equal(firstScreen({ signedIn: true, connected: false }), 'welcome');

    // Set up before the local version, never turned on and never built: KeepPlain now works on this computer, so the
    // index is turned on and read as the app starts.
    assert.equal(indexState(index()), 'off');
    assert.equal(launchAction(index()), 'enable');
    // Turned on in the terminal but never read: read.
    assert.equal(indexState(index({ enabled: true })), 'none');
    assert.equal(launchAction(index({ enabled: true })), 'run');
    // Read already: nothing starts.
    assert.equal(launchAction(index({ enabled: true, built: true, sessions: 1994, run: run() })), null);
    // Built and turned off since (the person's decision in the terminal): left off.
    assert.equal(launchAction(index({ enabled: false, built: true, run: run() })), null);
    // A program that cannot say (no serve): nothing to start.
    assert.equal(launchAction(null), null);

    // A new person connecting their agents on the welcome, whose button says their sessions are indexed here: turned on
    // whatever it was, and read unless it is read already.
    assert.equal(launchAction(index(), { connecting: true }), 'enable');
    assert.equal(launchAction(index({ enabled: false, built: true, run: run() }), { connecting: true }), 'enable');
    assert.equal(launchAction(index({ enabled: true }), { connecting: true }), 'run');
    assert.equal(launchAction(index({ enabled: true, built: true, run: run({ status: 'stopped', done: 900 }) }), { connecting: true }), 'run');
    assert.equal(launchAction(index({ enabled: true, built: true, sessions: 1994, run: run() }), { connecting: true }), null);
});

test('connecting on the welcome: each agent asked has what the program said of it, also one it could not add from here', () => {
    // enable's answer when no agent's command is found (the full check, finding 2): no step at all, the reasons in its
    // done event's notes, one per agent and starting with its name.
    const done = { event: 'done', installed: [], failed: [], notes: ['Claude Code: its command is not in PATH. Inside Claude Code: /plugin marketplace add C:\k\plugin, then /plugin install keepplain@keepplain-local.', 'Codex: its command is not in PATH. In a terminal where it is: codex plugin add keepplain@keepplain-local.'] };
    const outcomes = agentOutcomes(['claude-code', 'codex'], [], done);
    assert.deepEqual(outcomes.map((o) => [o.agent, o.status]), [['claude-code', 'skipped'], ['codex', 'skipped']]);
    assert.match(outcomes[0].note, /^Its command is not in PATH\. Inside Claude Code: \/plugin marketplace add/);
    assert.match(outcomes[1].note, /^Its command is not in PATH\. In a terminal where it is: codex plugin add/);

    // An agent with a step keeps it (a failure with its reason); one the done event says nothing of has status's note.
    const steps = [{ agent: 'cursor', status: 'failed', message: 'hooks.json could not be written', details: 'EACCES' }];
    const status = [{ id: 'pi', notes: ['Its command is not in PATH, so its plugins cannot be listed or installed from here.'] }];
    const mixed = agentOutcomes(['cursor', 'pi', 'antigravity'], steps, { notes: [] }, status);
    assert.deepEqual(mixed.map((o) => [o.agent, o.status, o.message ?? o.note]), [
        ['cursor', 'failed', 'hooks.json could not be written'],
        ['pi', 'skipped', 'Its command is not in PATH, so its plugins cannot be listed or installed from here.'],
        ['antigravity', 'skipped', null],
    ]);
});

test('after an update that changed the index, it is said to be read again until all of it is, with nothing to press', () => {
    const upgrade = { from: 9, to: 10, at: '2026-11-28T20:00:00.000Z', sessions_before: 2012 };
    // The first moments: the program emptied the index, its run has not counted yet (the last one is a hook's).
    const first = index({ enabled: true, built: true, upgrade, run: run({ scope: 'sessions', total: 1, done: 1 }) });
    assert.equal(rebuilding(first), true);
    assert.equal(indexState(first), 'going');
    assert.equal(launchAction(first), null, 'nothing starts it from here: the program does');
    assert.deepEqual(rebuildProgress(first), { text: 'KeepPlain was updated, and the index is being read again', short: 'Rebuilding the index…', value: null, max: null });
    // Its run going: how far.
    const going = index({ enabled: true, built: true, sessions: 640, upgrade, run: run({ status: 'running', upgrade: { from: 9, to: 10 }, total: 2012, done: 640 }) });
    assert.equal(rebuildProgress(going).text, 'KeepPlain was updated, and the index is being read again: 640 of 2,012 sessions so far');
    assert.equal(rebuildProgress(going).short, 'Rebuilding 640 of 2,012');
    // Stopped half way (the computer slept): still being read again (the program goes on), never "Continue".
    const stopped = index({ enabled: true, built: true, upgrade, run: run({ status: 'stopped', upgrade: { from: 9, to: 10 }, total: 2012, done: 900 }) });
    assert.equal(indexState(stopped), 'going');
    assert.equal(launchAction(stopped), null);
    // Done: upgrade is gone from index.status, and the index is as any other.
    const done = index({ enabled: true, built: true, sessions: 2012, upgrade: null, run: run({ upgrade: { from: 9, to: 10 } }) });
    assert.equal(rebuilding(done), false);
    assert.equal(indexState(done), 'ready');
});

test('after a restart the app shows the run where it is, never starts it again; one that did not finish is explained', () => {
    // Closed while it read: the run outlives the app, and index.status finds it going. Nothing starts a second one.
    const going = index({ enabled: true, built: true, sessions: 412, run: run({ status: 'running', done: 412, indexed: 412, finished_at: null }) });
    assert.equal(indexState(going), 'going');
    assert.equal(launchAction(going), null);
    assert.equal(launchAction(going, { connecting: true }), null);
    assert.deepEqual(runProgress(going.run), { text: '412 of 1,994 sessions looked at', value: 412, max: 1994 });
    // The sidebar's one line (Дополнение 15): "Indexing sessions · 1,357 of 2,027", its thin bar, the details on a click.
    assert.deepEqual(runShort(going.run), { text: 'Indexing · 412 of 1,994', full: 'Indexing sessions · 412 of 1,994', value: 412, max: 1994 });
    assert.equal(runProgress(run({ status: 'running', done: 412, indexed: 7, failed: 2 })).text, '412 of 1,994 sessions looked at, 7 of them new or changed, 2 could not be read');
    // Listing first: no total yet, no bar.
    assert.deepEqual(runProgress(run({ status: 'listing', total: 0, done: 0 })), { text: 'Looking through your agents’ folders…', value: null, max: null });
    assert.deepEqual(runShort(run({ status: 'listing', total: 0, done: 0 })), { text: 'Indexing…', full: 'Indexing sessions…', value: null, max: null });
    // Its process gone half way (the computer restarted): said so, with the person's own button to go on, and never
    // started again unasked.
    const stopped = index({ enabled: true, built: true, sessions: 900, run: run({ status: 'stopped', done: 900 }) });
    assert.equal(indexState(stopped), 'stopped');
    assert.equal(launchAction(stopped), null);
    assert.match(runEndText(stopped.run), /stopped before it finished at 900 of 1,994.*goes on where it stopped/);
    // A failure says why in words, never an empty screen, and waits for the person too.
    assert.equal(launchAction(index({ enabled: true, built: true, run: run({ status: 'failed', done: 10, error: 'database is locked' }) })), null);
    assert.equal(runEndText(run({ status: 'failed', done: 10, error: 'database is locked' })), 'Indexing failed at 10 of 1,994: database is locked.');
    assert.match(runEndText(run({ status: 'failed', total: 0, done: 0, error: null })), /^Indexing failed: KeepPlain did not say why\.$/);
    assert.match(runEndText(run({ status: 'busy' })), /held the index/);
    // An agent's hook indexing one session afterwards does not hide that the first run is done.
    const after = index({ enabled: true, built: true, sessions: 1995, run: run({ scope: 'sessions', total: 1, done: 1 }) });
    assert.equal(indexState(after), 'ready');
    assert.equal(launchAction(after), null);
});

test('what a run would read: how many, and of which agents, most first', () => {
    const c = countParts({ found: 1994, indexed: 0, waiting: 1994, new: 1994, changed: 0, agents: { pi: 2, 'claude-code': 1762, cursor: 3, codex: 227 }, ms: 2300, at: '2026-11-27T10:00:00.000Z' });
    assert.equal(c.text, '1,994 sessions to read.');
    assert.deepEqual(c.agents.map((a) => [a.name, a.n]), [['Claude Code', 1762], ['Codex', 227], ['Cursor', 3], ['Pi', 2]]);
    assert.match(countParts({ found: 0, indexed: 0, waiting: 0, new: 0, changed: 0, agents: {} }).text, /No sessions on this computer yet/);
    assert.equal(countParts({ found: 1994, indexed: 900, waiting: 1100, new: 1094, changed: 6, agents: {} }).text, '1,100 sessions to read: 1,094 new, 6 changed since they were read.');
});

test('the cloud question: no by default, yes only when the person said yes before, their own choice kept', () => {
    assert.equal(cloudChoice([]), 'off');
    assert.equal(cloudChoice([{ id: 'cursor', auto: 'off' }, { id: 'claude-code', auto: 'off' }]), 'off');
    assert.equal(cloudChoice([{ id: 'claude-code', auto: 'on' }, { id: 'codex', auto: 'on' }]), 'on');
    assert.equal(cloudChoice([{ id: 'claude-code', auto: 'team' }]), 'keep');
    assert.equal(cloudChoice([{ id: 'claude-code', auto: 'on' }, { id: 'codex', auto: 'off' }]), 'keep');
});

test('the cloud question is put once: the answer is kept per site and account, and another account is asked again', () => {
    let settings = { bounds: { width: 1040, height: 720 } };
    const store = { read: () => settings, write: (patch) => (settings = { ...settings, ...patch }), now: () => new Date('2026-11-27T12:00:00Z') };
    const me = { site: 'https://keepplain.com', username: 'maya' };
    // Never answered: asked, once the answer was read and the agents are connected.
    assert.equal(cloudAnswer('cloudAnswer', me, store), null);
    assert.equal(cloudQuestionNeeded({ signedIn: true, connected: true, saved: null }), true);
    assert.equal(cloudQuestionNeeded({ signedIn: true, connected: true, saved: undefined }), false);
    assert.equal(cloudQuestionNeeded({ signedIn: true, connected: false, saved: null }), false);
    // Put off ("decide later in Settings") or answered: kept, not asked again; the window's size stays as it was.
    assert.deepEqual(cloudAnswer('setCloudAnswer', { ...me, answer: 'later' }, store), { answer: 'later', at: '2026-11-27T12:00:00.000Z' });
    assert.equal(cloudQuestionNeeded({ signedIn: true, connected: true, saved: cloudAnswer('cloudAnswer', me, store) }), false);
    assert.deepEqual(settings.bounds, { width: 1040, height: 720 });
    cloudAnswer('setCloudAnswer', { ...me, answer: 'off' }, store);
    assert.equal(cloudAnswer('cloudAnswer', me, store).answer, 'off');
    // Another account, or another site: asked again.
    assert.equal(cloudAnswer('cloudAnswer', { ...me, username: 'lee' }, store), null);
    assert.equal(cloudAnswer('cloudAnswer', { ...me, site: 'http://127.0.0.1:47101' }, store), null);
    // Nothing else is kept: what is no answer, an answer with no account.
    assert.equal(cloudAnswer('setCloudAnswer', { ...me, answer: 'yes please' }, store), null);
    assert.equal(cloudAnswer('setCloudAnswer', { site: me.site, answer: 'on' }, store), null);
    assert.equal(cloudAnswer('cloudAnswer', me, store).answer, 'off');
});

test('the comparison: what leaves first, only what is there, no numbers', () => {
    const rows = COMPARISON.map(([what]) => what);
    assert.equal(rows[0], 'Where sessions are');
    // Waits for the cloud to sync back into this computer (L5/L6); the rule suggestions are the memory's now.
    for (const gone of ['Other computers', 'Works offline', 'Rule suggestions']) assert.ok(!rows.includes(gone), gone);
    const memory = COMPARISON.find(([what]) => what === 'Memory');
    assert.match(memory[1], /agent proposes/);
    assert.match(memory[1], /until you accept/);
    for (const [, here, cloud] of COMPARISON) assert.doesNotMatch(here + cloud, /\d+\s*%|\d{2,}/);
    assert.match(comparisonHtml(), /On this computer <span class="faint">\(default\)<\/span>/);
});

test('only the index, storage and statistics methods the app calls get through', () => {
    const index = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('index.'));
    assert.deepEqual(index.sort(), ['index.count', 'index.enable', 'index.run', 'index.status']);
    // The Storage page (screens/storage.js) calls these four (19: storage.restore, the way back of a clear), the long
    // ones given the time they take.
    const storage = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('storage.'));
    assert.deepEqual(storage.sort(), ['storage.clear', 'storage.keep', 'storage.restore', 'storage.usage']);
    assert.ok(SERVE_METHODS['storage.restore'].timeoutMs >= 5 * 60_000, 'reading the snapshots takes minutes');
    // The Statistics screen (screens/stats.js) calls these two, and nothing else of stats.*.
    const stats = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('stats.'));
    assert.deepEqual(stats.sort(), ['stats.prices', 'stats.usage']);
});

test('a run going on that nothing was heard of for a while is asked after, so the count does not freeze when serve was started again', () => {
    const going = { enabled: true, built: false, run: { status: 'running', scope: 'all', done: 448, total: 1797 } };
    const at = 1_000_000;
    // Quiet for PROGRESS_QUIET_MS while a run goes: ask index.status again.
    assert.equal(askAgain(going, at - PROGRESS_QUIET_MS, at), true);
    // Heard of it lately: not.
    assert.equal(askAgain(going, at - PROGRESS_QUIET_MS + 1, at), false);
    // No run going (done, off, a hook's run of a few sessions): never.
    assert.equal(askAgain({ ...going, built: true, run: { ...going.run, status: 'done' } }, 0, at), false);
    assert.equal(askAgain({ enabled: false, built: true, run: null }, 0, at), false);
    assert.equal(askAgain({ ...going, built: true, run: { ...going.run, scope: 'sessions' } }, 0, at), false);
    assert.ok(PROGRESS_QUIET_MS <= 15_000, 'the count catches up within seconds');
});

test('step 10: one place says the index not read through, by its cause, the same words for the sidebar, Home, Storage and Blame; never from the error’s text', () => {
    const ix = (why, failed = null, sessions = 1799) => ({ complete: false, why, sessions, failed });
    const f = (o) => ({ sessions: (o.disk_full ?? 0) + (o.locked ?? 0) + (o.other ?? 0), disk_full: 0, locked: 0, other: 0, ...o });
    // Read through, or no IndexState (an older program): nothing.
    assert.equal(indexStateWords({ complete: true, why: null, sessions: 1799, failed: null }), null);
    assert.equal(indexStateWords(null), null);
    // A full disk: its words and the run to read them.
    assert.deepEqual(indexStateWords(ix('failed', f({ disk_full: 206 }))), { why: 'failed', title: 'There is no space left on the disk: 206 sessions were not read.', text: 'Free some space, then continue indexing.', short: 'Disk full: 206 not read', action: ['ix-run', 'Continue indexing'], detail: null });
    assert.equal(indexStateWords(ix('failed', f({ disk_full: 1 }))).title, 'There is no space left on the disk: 1 session was not read.');
    // Another program held the index.
    assert.deepEqual(indexStateWords(ix('failed', f({ locked: 2 }))), { why: 'failed', title: '2 sessions could not be read while another program held the index.', text: 'Continue indexing to read them.', short: '2 sessions not read', action: ['ix-run', 'Continue indexing'], detail: null });
    // Other: the error as it is, on opening; its text is never read for a kind (a "disk is full" in it is not a full disk).
    const other = indexStateWords(ix('failed', f({ other: 1 })), { error: 'claude-code 1a2b: the disk is full of surprises' });
    assert.equal(other.title, '1 session could not be read.');
    assert.equal(other.detail, 'claude-code 1a2b: the disk is full of surprises');
    assert.equal(indexStateWords(ix('failed', f({ disk_full: 1 })), { error: 'x' }).detail, null, 'the error is shown for "other" only');
    // Several kinds: the full disk first, the others said too.
    const both = indexStateWords(ix('failed', f({ disk_full: 3, locked: 1 })));
    assert.equal(both.title, 'There is no space left on the disk: 3 sessions were not read.');
    assert.equal(both.text, '1 session could not be read while another program held the index. Free some space, then continue indexing.');
    // A run of everything that did not get to its end.
    assert.deepEqual(indexStateWords(ix('stopped')), { why: 'stopped', title: 'Indexing stopped before the end.', text: 'Continue it.', short: 'Indexing stopped', action: ['ix-run', 'Continue indexing'], detail: null });
    // new, cleared, rebuild, upgrade: as Blame says them; failed sessions with them said too.
    assert.equal(indexStateWords(ix('cleared', null, 0)).title, 'The index is empty: it was cleared.');
    assert.deepEqual(indexStateWords(ix('cleared', null, 0)).action, ['ix-run', 'Read my sessions back']);
    assert.equal(indexStateWords(ix('new')).short, 'Indexing stopped');
    assert.deepEqual(indexStateWords(ix('upgrade')).action, ['ix-toggle', 'See how far it is']);
    assert.equal(indexStateWords(ix('stopped', f({ locked: 1 }))).text, '1 session could not be read while another program held the index. Continue it.');
    // The sidebar: the program's IndexState, not a guess from the run (a run "done" with failures the index does not
    // hold is not said; one without failures whose index says disk_full is).
    const done = { status: 'done', scope: 'all', done: 1800, total: 1800, failed: 0 };
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 1591, run: { ...done, failed: 206 }, index: { complete: true, why: null, sessions: 1591, failed: null } }), null);
    const said = idleIndexLine({ enabled: true, built: true, sessions: 1591, run: done, index: ix('failed', f({ disk_full: 206 })) });
    assert.deepEqual([said.text, said.action, said.body], ['Disk full: 206 not read', ['ix-run', 'Continue indexing'], 'There is no space left on the disk: 206 sessions were not read. Free some space, then continue indexing.']);
    // A stopped run's status and an index that says stopped: the index's words.
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 5, run: { ...done, status: 'stopped' }, index: ix('stopped') }).text, 'Indexing stopped');
    // A run going: its own line, not this one.
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 5, run: { ...done, status: 'running' }, index: ix('failed', f({ disk_full: 1 })) }), null);
    // The run's state not written: the count is not shown as one that stands.
    assert.match(runProgress({ status: 'running', done: 10, total: 1800, state_unwritten: 'disk_full' }).text, /how far it is could not be written \(the disk is full\): the count may be behind/);
    assert.deepEqual(runShort({ status: 'running', done: 10, total: 1800, state_unwritten: 'disk_full' }), { text: 'Indexing…', full: 'Indexing sessions…', value: null, max: null });
    // index.finished's index is kept (its end, from the index itself), and Home, Storage and Blame ask the one place.
    const part = readFileSync(new URL('../src/renderer/parts/local-index.js', import.meta.url), 'utf8');
    assert.match(part, /loc\.status = \{ \.\.\.\(loc\.status \?\? \{\}\), run: params\.run, \.\.\.\('index' in params \? \{ index: params\.index \} : \{\}\) \};/);
    assert.match(part, /\} else if \(s !== 'off' && st\.index\?\.complete === false\) \{\s*\/\/[^\n]*\n\s*const w = indexStateWords\(st\.index/);
    assert.match(readFileSync(new URL('../src/renderer/screens/storage.js', import.meta.url), 'utf8'), /const w = ix\?\.newer \? indexStateWords\(null, \{ newer: ix\.newer \}\) : ix\?\.enabled && !going\(\) \? indexStateWords\(ix\.index/);
    assert.match(readFileSync(new URL('../src/renderer/blame.js', import.meta.url), 'utf8'), /const w = indexStateWords\(doc\.index, \{ error: run\?\.error \?\? null \}\);/);
});

test('Sessions fills in as a run reads: read again on its progress at most every GOING_REFRESH_MS, one read at a time, the person’s place kept; no "refresh" asked of them', () => {
    const t = 1_000_000;
    assert.equal(followRun({ list: [], loading: false, going: false, at: t - GOING_REFRESH_MS }, t), true);
    assert.equal(followRun({ list: [], loading: false, going: false, at: t - GOING_REFRESH_MS + 1 }, t), false, 'not more often');
    assert.equal(followRun({ list: [], loading: false, going: true, at: 0 }, t), false, 'not over a read on its way');
    assert.equal(followRun({ list: null, loading: false, going: false, at: 0 }, t), false, 'no list yet: its first read is its own');
    assert.equal(followRun({ list: [], loading: true, going: false, at: 0 }, t), false);
    assert.ok(GOING_REFRESH_MS <= 15_000);
    const screen = readFileSync(new URL('../src/renderer/screens/sessions.js', import.meta.url), 'utf8');
    assert.match(screen, /method === 'index\.progress' && state\.view === 'sessions' && followRun\(\{ list: ix\.list, loading: ix\.loading, going: quietGoing, at: quietAt \}\)\) \{[\s\S]{0,300}holdPlace\(\);\s*loadIndexed\(\{ quiet: true \}\)\.finally\(\(\) => \(quietGoing = false\)\);/);
    assert.doesNotMatch(screen, /refresh to see/);
});

test('the cloud card says that the answer picked is what the person has now — their own setting, the default still on "keep them here"', () => {
    const on = [{ id: 'claude-code', auto: 'on' }];
    const off = [{ id: 'claude-code', auto: 'off' }];
    assert.equal(cloudChoice(on), 'on');
    assert.equal(cloudNow('on', on), true);
    // A new person (auto off): nothing said; never of no, never of yes when it is not theirs.
    assert.equal(cloudNow('off', off), false);
    assert.equal(cloudNow('on', off), false);
    assert.equal(cloudNow('on', [{ id: 'a', auto: 'on' }, { id: 'b', auto: 'team' }]), false, 'a mix is "keep what you chose", said by its own card');
    const card = readFileSync(new URL('../src/renderer/parts/cloud.js', import.meta.url), 'utf8');
    assert.match(card, /option\('off', 'lock', SEND_MODES\.off\.title, [^\n]*<span class="badge accent">Default<\/span>'\)/);
    assert.match(card, /option\('on', 'cloud', SEND_MODES\.on\.title, [^\n]*cloudNow\('on', agents\) \? ' <span class="badge">What you have now<\/span>' : ''\)/);
});

test('step 12: an index written by a newer version of KeepPlain — one state, the same words everywhere, the update the only way; no reading, clearing or bringing back, no empty lists', () => {
    const newer = { store: 'local.db', schema: 24, reads: 23 };
    const words = { why: 'newer', title: 'The index on this computer was written by a newer version of KeepPlain.', text: 'Update the app to use it.', short: 'Update the app', action: ['ix-update', 'Check for updates'], detail: null };
    assert.deepEqual(newerIndexWords(newer), words);
    assert.deepEqual(indexStateWords(null, { newer }), words, 'the one place says it');
    assert.deepEqual(indexStateWords({ complete: false, why: 'cleared', sessions: 0, failed: null }, { newer }), words, 'before any other state');
    assert.equal(isNewer({ ok: false, code: -32008 }), true);
    assert.equal(isNewer({ ok: false, code: -32005 }), false);
    // The sidebar: that, not "Index is empty" nor a run's state (index.status says built false then).
    const st = { enabled: true, built: false, sessions: 0, newer, run: { status: 'done', scope: 'all', failed: 0 } };
    assert.deepEqual(idleIndexLine(st), { kind: 'warn', text: 'Update the app', action: ['ix-update', 'Check for updates'], body: 'The index on this computer was written by a newer version of KeepPlain. Update the app to use it.', detail: null });
    const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
    const part = read('parts/local-index.js');
    assert.match(part, /if \(st\.newer\) return idleIndexLine\(st\);\s*if \(s === 'going' \|\| loc\.busy\)/, 'before a run’s line');
    // Not built (built false) is not "build it" then: no run started by itself or by a button (seen live: "Could not
    // start indexing: … newer version …" under the words), and no "0 sessions, 0 tasks" on Home.
    assert.equal(launchAction(st), null);
    assert.equal(launchAction({ ...st, newer: null }), 'run', 'an index not built of this program’s own: built');
    assert.match(part, /export async function runIndex\(\{ rebuild = false \} = \{\}\) \{\s*\/\/[^\n]*\n\s*if \(loc\.status\?\.newer\) return;/);
    // Home's figures are its tiles, taken only from an index of this program's own (Дополнение 16).
    assert.match(read('screens/home.js'), /const fromIndex = st && !loc\.problem && !st\.newer && st\.built;/);
    assert.match(part, /if \(st\.newer\) \{\s*\/\/[^\n]*\n\s*const w = newerIndexWords\(st\.newer\);/, 'Home’s card');
    // The lists' screens: -32008 is its own state, the card in place of the lists (no "Index my sessions").
    for (const f of ['screens/sessions.js', 'screens/search.js', 'screens/tasks.js', 'screens/stats.js']) {
        const s = read(f);
        assert.match(s, /-32008 \? \{ kind: 'newer' \}/, f);
        assert.match(s, /if \(p\.kind === 'newer' \|\| state\.local\.status\?\.newer\) return newerHtml\(\);/, f);
    }
    assert.match(read('screens/session.js'), /if \(sv\.phase === 'newer'\) return/);
    assert.match(part, /export function newerHtml\(\) \{[\s\S]*data-action="\$\{w\.action\[0\]\}"/);
    // Storage: no clearing, reading again or bringing back; Blame: the code by git, the words above it.
    const storage = read('screens/storage.js');
    // Dangerous actions off: "Free up space…" says why, reading every session again is off, bringing back is not offered.
    assert.match(storage, /if \(newer\(\)\) return 'The index was written by a newer version of KeepPlain: update the app to clear it here\.';/);
    assert.match(storage, /const off = going\(\) \|\| Boolean\(clearing\.busy\(\)\) \|\| !Number\(part\.sessions \?\? 0\) \|\| newer\(\);/);
    assert.match(storage, /if \(back\?\.can && !newer\(\)\) \{/);
    const blame = read('screens/blame.js');
    assert.match(blame, /if \(e\.code === -32008\) \{[\s\S]{0,200}indexStateWords\(null, \{ newer:/);
});

test('recheck H2: a run this window did not start (an agent’s hook, the terminal) is noticed: index.status asked on focus and every half minute in view', () => {
    // Drawn again only when what the four places say changed.
    const st = { enabled: true, built: true, sessions: 1800, run: { status: 'done', pid: 1, done: 1800, finished_at: 'a' }, index: { complete: true, why: null, sessions: 1800, failed: null } };
    assert.equal(statusKey(st), statusKey({ ...st, bytes: 999, waiting: { found: 1 } }));
    assert.notEqual(statusKey(st), statusKey({ ...st, index: { complete: false, why: 'failed', sessions: 1800, failed: { sessions: 2, disk_full: 2, locked: 0, other: 0 } } }));
    assert.notEqual(statusKey(st), statusKey({ ...st, run: { ...st.run, status: 'running', pid: 2 } }));
    assert.notEqual(statusKey(st), statusKey({ ...st, run: { ...st.run, finished_at: 'b' } }));
    assert.ok(LOCAL_CHECK_MS <= 60_000, 'within a minute while the window is in view');
    const part = readFileSync(new URL('../src/renderer/parts/local-index.js', import.meta.url), 'utf8');
    const check = part.slice(part.indexOf('export async function checkLocal('), part.indexOf('// A run going on that has not been heard of'));
    assert.match(check, /document\.visibilityState !== 'visible'\) return;/);
    assert.match(check, /const r = await serve\('index\.status'\);[\s\S]*loc\.status = r\.result;[\s\S]*if \(statusKey\(r\.result\) !== before\) render\(\);/);
    assert.match(check, /setInterval\(checkLocal, LOCAL_CHECK_MS\);\s*window\.addEventListener\('focus', \(\) => checkLocal\(\)\);/);
});

test('the sidebar says an index that is empty, or left sessions unread, while no run goes (finding 2: it said nothing after a clear)', () => {
    const done = { status: 'done', scope: 'all', done: 1799, total: 1799, failed: 0 };
    // Cleared: empty, the way to Storage (where it is read back).
    const empty = idleIndexLine({ enabled: true, built: true, sessions: 0, run: done });
    assert.equal(empty.text, 'Index is empty');
    assert.deepEqual(empty.action, ['ix-storage', 'Open Storage']);
    assert.match(empty.body, /it was cleared\..*until it is read back, on the Storage page\./);
    // The last run of every session could not read some (a full disk): said, with the way to read them again.
    const unread = idleIndexLine({ enabled: true, built: true, sessions: 1591, run: { ...done, failed: 206, error: 'claude-code fb779ee1: database or disk is full' } });
    assert.equal(unread.text, '206 sessions not read');
    assert.deepEqual(unread.action, ['ix-run', 'Continue indexing']);
    assert.match(unread.body, /could not read 206 sessions: claude-code fb779ee1: database or disk is full\./);
    // Nothing to say: read through; a run going (its own line); off; a hook's run of a few sessions that failed one.
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 1799, run: done }), null);
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 0, run: { ...done, status: 'running' } }), null);
    // An older program's run that stopped: the sidebar's own "Indexing stopped" says it, not this guess.
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 0, run: { ...done, status: 'stopped' } }), null);
    assert.equal(idleIndexLine({ enabled: false, built: true, sessions: 0, run: done }), null);
    assert.equal(idleIndexLine({ enabled: true, built: true, sessions: 9, run: { ...done, scope: 'sessions', failed: 1 } }), null);
    // The sidebar asks it before its "N sessions indexed", and the line opens to its words.
    const part = readFileSync(new URL('../src/renderer/parts/local-index.js', import.meta.url), 'utf8');
    const asked = part.indexOf('const idle = idleIndexLine(st);\n    if (idle) return idle;');
    assert.ok(asked > 0 && asked < part.indexOf("if (loc.finished) return { kind: 'done'"), 'asked, before "N sessions indexed"');
    assert.match(part, /\} else if \(line\.body\) \{\s*body = `<p>\$\{esc\(line\.body\)\}<\/p>\$\{line\.detail \? `<details class="ix-error"><summary>What went wrong<\/summary>/);
});
