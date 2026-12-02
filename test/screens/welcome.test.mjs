// The welcome, run as the window runs it (test/dom/app.mjs). The account is optional (решение №2 of 02.12): nobody is
// signed in on it. Every agent found connected without sending anything of the past; then, for a person signed in, the
// one question of the cloud, and for everyone else, that their sessions are indexed here; nothing found, said so; an
// agent that could not be added, and going on without it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** A person not signed in, with the agents recorded (found on the computer, none connected), and no network. */
function newcomer() {
    const answers = typicalAnswers();
    const status = result('status');
    let connected = [];
    answers.status = () => ({ ...status, signed_in: false, account: null, agents: status.agents.map((a) => ({ ...a, connected: connected.includes(a.id) })) });
    answers.login = fail('Could not reach http://127.0.0.1:9: Unable to connect.', 'offline');
    answers.whoami = fail('This computer is not connected to http://127.0.0.1:9 yet.', 'not_connected');
    answers.connect = ({ agents }) => ((connected = agents), withEvents({}, [...agents.map((agent) => ({ event: 'step', agent, status: 'done', text: 'added' })), { event: 'done', todo: [], notes: ['Not signed in to http://127.0.0.1:9 yet: run keepplain login.'] }]));
    answers.cloudAnswer = null;
    answers.setCloudAnswer = ({ answer }) => ({ answer, at: '2026-12-01T12:00:00.000Z' });
    answers['index.status'] = { ...result('index.status'), enabled: false, built: false };
    answers['index.enable'] = { enabled: true };
    answers['index.run'] = { started: true, run: { status: 'starting' } };
    return answers;
}

test('a person not signed in starts on the welcome, without the sidebar, step 1 of 3, and no sign-in is offered', async () => {
    const app = await openApp({ answers: newcomer() });
    assert.equal(app.has('.welcome'), true);
    assert.equal(app.has('.side'), false);
    assert.match(app.text('.stepper [aria-current="step"]'), /Find your agents/);
    assert.match(app.text('.stepper-wrap .eyebrow'), /^Step 1 of 3$/);
    assert.doesNotMatch(app.text('.welcome'), /sign/i, 'nothing of a sign-in on the welcome');
    app.close();
});

test('not signed in, no network: Get started connects every agent found, never signs in, says the sessions are indexed here, then Home', async () => {
    const answers = newcomer();
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('login').length, 0, 'no sign-in on the way');
    const found = result('status').agents.filter((a) => a.present).map((a) => a.id);
    assert.deepEqual(app.calls('connect'), [{ agents: found, importPast: false }]);
    // The last page: the sessions here; nothing of the cloud (it needs the account), and the step said is its own.
    assert.match(app.text('.step-card h1'), /^KeepPlain works on this computer$/);
    assert.doesNotMatch(app.text('.welcome'), /cloud/i);
    assert.equal(app.has('[data-action="cloud-pick"]'), false);
    assert.match(app.text('.stepper-wrap .eyebrow'), /^Step 3 of 3$/);
    assert.match(app.text('.stepper [aria-current="step"]'), /Your sessions/);
    assert.equal(app.calls('index.enable').length, 1, 'the index turned on, as connecting says');
    await app.click('[data-action="welcome-done"]');
    assert.equal(app.screen(), 'home');
    assert.equal(app.calls('setCloudAnswer').length, 0);
    assert.equal(app.calls('login').length, 0);
    app.close();
});

test('signed in, with no network: no sign-in again; the agents connected, then the cloud question; its answer goes to Home', async () => {
    // L3 gate, finding 1: connecting, indexing and the cloud answer are all on this computer.
    const answers = newcomer();
    const status = answers.status;
    answers.status = () => ({ ...status(), signed_in: true, account: result('status').account });
    const app = await openApp({ answers });
    assert.equal(app.has('.welcome'), true);
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('login').length, 0);
    const found = result('status').agents.filter((a) => a.present).map((a) => a.id);
    assert.deepEqual(app.calls('connect'), [{ agents: found, importPast: false }]);
    assert.match(app.text('.welcome'), /Send your sessions to the cloud too\?/);
    assert.match(app.text('.stepper [aria-current="step"]'), /Cloud sync/);
    assert.equal(app.$('[data-action="cloud-pick"]:checked')?.value, 'off', 'chosen to start with: what the agents do now (nothing is sent)');
    await app.click('[data-action="cloud-answer"]');
    assert.equal(app.calls('setCloudAnswer').at(-1).answer, 'off');
    assert.equal(app.screen(), 'home');
    app.close();
});

test('no agent on this computer: said so, and nothing is connected', async () => {
    const answers = newcomer();
    const status = answers.status;
    answers.status = () => ({ ...status(), agents: status().agents.map((a) => ({ ...a, present: false })) });
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('connect').length, 0);
    assert.match(app.text('.welcome'), /No coding agent was found on this computer\./);
    app.close();
});

test('going on without agents: an editor’s address that waited on the welcome opens in Blame', async () => {
    const answers = newcomer();
    answers.connect = ({ agents }) => withEvents({}, [...agents.map((agent) => ({ event: 'step', agent, status: 'failed', text: 'add', message: 'Its settings file is read-only.' })), { event: 'done', todo: [] }]);
    const file = result('blame.file').file;
    answers.linkReady = raw({ file });
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('linkReady').length, 0, 'not taken while the welcome is open');
    await app.click('[data-action="go-on-without"]');
    assert.equal(app.calls('linkReady').length, 1);
    assert.equal(app.screen(), 'blame');
    assert.equal(app.calls('blame.file').at(-1)?.file, file);
    app.close();
});

test('no agent could be added: what each said, and going on without them opens Home', async () => {
    const answers = newcomer();
    answers.connect = ({ agents }) => withEvents({}, [...agents.map((agent) => ({ event: 'step', agent, status: 'failed', text: 'add', message: 'Its settings file is read-only.' })), { event: 'done', todo: [] }]);
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.match(app.text('.welcome'), /Your agents are not connected yet/);
    assert.match(app.text('.welcome'), /Its settings file is read-only\./);
    await app.click('[data-action="go-on-without"]');
    assert.equal(app.screen(), 'home');
    app.close();
});
