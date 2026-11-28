// The local side of the app (src/renderer/setup.js, src/main/prefs.mjs), from what `keepplain status` and
// `keepplain serve`'s index.* answer (Run and Count shaped as the plugin's scripts/local/serve.mjs gives them). What is
// checked is what the onboarding must do: a new person goes through the welcome and one set up before goes straight into
// the app; indexing never has a step to wait on: it starts by itself when the agents are connected or, for a person set
// up before, when the app starts, and after a restart it shows where the run is instead of starting again; a run that did
// not finish is explained, not started again unasked; the cloud question says no unless the person said yes before, and
// is put once (the app keeps the answer per site and account); the comparison shows only what is there; and only the
// index methods the app calls are let through.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SERVE_METHODS } from '../src/main/api.mjs';
import { cloudAnswer } from '../src/main/prefs.mjs';
import { COMPARISON, cloudChoice, cloudQuestionNeeded, comparisonHtml, countParts, firstScreen, indexState, launchAction, runEndText, runProgress, runShort } from '../src/renderer/setup.js';

const run = (over) => ({ status: 'done', pid: 4120, scope: 'all', rebuild: false, started_at: '2026-11-27T10:00:00.000Z', finished_at: null, total: 1994, done: 1994, indexed: 1994, failed: 0, error: null, ...over });
const index = (over) => ({ enabled: false, built: false, sessions: 0, tasks: 0, doubts: 0, agents: [], bytes: 0, run: null, waiting: null, counting: false, ...over });

test('a new person starts at the welcome; one set up before goes straight into the app, and indexing starts by itself', () => {
    assert.equal(firstScreen({ signedIn: false, connected: false }), 'welcome');
    // Signed in but no agent connected: the welcome again (it connects them).
    assert.equal(firstScreen({ signedIn: true, connected: false }), 'welcome');
    // Set up before: the app. There is no index step to stop at, whatever the index.
    assert.equal(firstScreen({ signedIn: true, connected: true }), 'home');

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

test('after a restart the app shows the run where it is, never starts it again; one that did not finish is explained', () => {
    // Closed while it read: the run outlives the app, and index.status finds it going. Nothing starts a second one.
    const going = index({ enabled: true, built: true, sessions: 412, run: run({ status: 'running', done: 412, indexed: 412, finished_at: null }) });
    assert.equal(indexState(going), 'going');
    assert.equal(launchAction(going), null);
    assert.equal(launchAction(going, { connecting: true }), null);
    assert.deepEqual(runProgress(going.run), { text: '412 of 1,994 sessions looked at', value: 412, max: 1994 });
    assert.deepEqual(runShort(going.run), { text: 'Indexing 412 of 1,994', value: 412, max: 1994 });
    assert.equal(runProgress(run({ status: 'running', done: 412, indexed: 7, failed: 2 })).text, '412 of 1,994 sessions looked at, 7 of them new or changed, 2 could not be read');
    // Listing first: no total yet, no bar.
    assert.deepEqual(runProgress(run({ status: 'listing', total: 0, done: 0 })), { text: 'Looking through your agents’ folders…', value: null, max: null });
    assert.deepEqual(runShort(run({ status: 'listing', total: 0, done: 0 })), { text: 'Indexing…', value: null, max: null });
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

test('only the index and storage methods the app calls get through, none of the statistics', () => {
    const index = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('index.'));
    assert.deepEqual(index.sort(), ['index.count', 'index.enable', 'index.run', 'index.status']);
    // The Storage page (screens/storage.js) calls these three; the Statistics screen is not there yet.
    const storage = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('storage.'));
    assert.deepEqual(storage.sort(), ['storage.clear', 'storage.keep', 'storage.usage']);
    assert.ok(!Object.keys(SERVE_METHODS).some((m) => /^stats\./.test(m)));
});
