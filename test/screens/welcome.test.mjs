// The welcome, run as the window runs it (test/dom/app.mjs): opened for a person not signed in; sign-in, then every agent
// found connected without sending anything of the past, then the one question of the cloud; nothing found, said so;
// an agent that could not be added, and going on without it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** A person not signed in yet, with the agents recorded (found on the computer, none connected). */
function newcomer() {
    const answers = typicalAnswers();
    const status = result('status');
    let signedIn = false;
    let connected = [];
    answers.status = () => ({ ...status, signed_in: signedIn, account: signedIn ? status.account : null, agents: status.agents.map((a) => ({ ...a, connected: connected.includes(a.id) })) });
    answers.login = () => ((signedIn = true), withEvents({ username: 'tester' }, [{ event: 'opened', user_code: 'ABCD-EFGH', url: 'https://keepplain.com/connect' }, { event: 'connected', username: 'tester' }]));
    answers.connect = ({ agents }) => ((connected = agents), withEvents({}, [...agents.map((agent) => ({ event: 'step', agent, status: 'done', text: 'added' })), { event: 'done', todo: [] }]));
    answers.cloudAnswer = null;
    answers.setCloudAnswer = ({ answer }) => ({ answer, at: '2026-12-01T12:00:00.000Z' });
    answers['index.status'] = { ...result('index.status'), enabled: false, built: false };
    answers['index.enable'] = { enabled: true };
    answers['index.run'] = { started: true, run: { status: 'starting' } };
    return answers;
}

test('a person not signed in starts on the welcome, without the sidebar, its first step current', async () => {
    const app = await openApp({ answers: newcomer() });
    assert.equal(app.has('.welcome'), true);
    assert.equal(app.has('.side'), false);
    assert.match(app.text('.stepper [aria-current="step"]'), /Find your agents|Sign in/);
    app.close();
});

test('Get started: sign in, connect every agent found without the past, then the cloud question; its answer goes to Home', async () => {
    const answers = newcomer();
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('login').length, 1);
    const found = result('status').agents.filter((a) => a.present).map((a) => a.id);
    assert.deepEqual(app.calls('connect'), [{ agents: found, importPast: false }]);
    assert.match(app.text('.welcome'), /Send your sessions to the cloud too\?/);
    assert.equal(app.$('[data-action="cloud-pick"]:checked')?.value, 'off', 'chosen to start with: what the agents do now (nothing is sent)');
    await app.choose('[data-action="cloud-pick"][value="off"]', true);
    await app.click('[data-action="cloud-answer"]');
    assert.equal(app.calls('setCloudAnswer').at(-1).answer, 'off');
    assert.equal(app.screen(), 'home');
    app.close();
});

test('the sign-in fails: its words and Try again on the sign-in’s own step, nothing connected', async () => {
    const answers = newcomer();
    answers.login = fail('Could not reach keepplain.com', 'offline');
    const app = await openApp({ answers });
    await app.click('[data-action="get-started"]');
    assert.match(app.text('.welcome'), /Can.t reach 127.0.0.1:9/);
    assert.equal(app.calls('connect').length, 0);
    // L3 gate, finding 4: the step said is the step whose page is shown.
    assert.match(app.text('.stepper-wrap .eyebrow'), /^Step 2 of 4$/);
    assert.match(app.text('.step-card h1'), /^Sign in with your browser$/);
    assert.match(app.text('.step-card [data-action="get-started"]'), /Try again/);
    app.close();
});

/** Signed in before, its agents not connected yet (the welcome opens again): the site answers whoami with $whoami. */
function signedInBefore(whoami) {
    const answers = newcomer();
    const status = answers.status;
    answers.status = () => ({ ...status(), signed_in: true, account: result('status').account });
    answers.login = fail('Could not reach keepplain.com', 'offline');
    if (whoami) answers.whoami = whoami;
    return answers;
}

test('signed in before, with no network: Get started does not sign in again; the agents are connected and the cloud asked', async () => {
    // L3 gate, finding 1: connecting, indexing and the cloud answer are all on this computer.
    const app = await openApp({ answers: signedInBefore(fail('Could not reach http://127.0.0.1:9: Unable to connect.', 'offline')) });
    assert.equal(app.has('.welcome'), true);
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('login').length, 0);
    const found = result('status').agents.filter((a) => a.present).map((a) => a.id);
    assert.deepEqual(app.calls('connect'), [{ agents: found, importPast: false }]);
    assert.match(app.text('.welcome'), /Send your sessions to the cloud too\?/);
    await app.click('[data-action="cloud-answer"]');
    assert.equal(app.screen(), 'home');
    app.close();
});

test('signed in before, the site says the sign-in expired: Get started signs in again', async () => {
    const app = await openApp({ answers: signedInBefore(fail('The saved token was not accepted.', 'unauthorized')) });
    await app.click('[data-action="get-started"]');
    assert.equal(app.calls('login').length, 1);
    assert.equal(app.calls('connect').length, 0, 'the sign-in failed here (no network): nothing past it');
    app.close();
});

test('no agent on this computer: said so after the sign-in, and nothing is connected', async () => {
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
