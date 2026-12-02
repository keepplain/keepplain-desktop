// The account is optional (решение №2 of 02.12; docs/local-app-plan.md, section 6): everything on this computer works
// without a sign-in, and the sign-in is asked where the site is needed, in that spot's words, with its own button; once
// signed in the person is where they were. Run as the window runs it (test/dom/app.mjs), for a person with their agents
// connected who never signed in, and no network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** Never signed in; $login: what the sign-in answers (no network by default). Signing in makes the status say so. */
function signedOut({ login = fail('Could not reach http://127.0.0.1:9: Unable to connect.', 'offline') } = {}) {
    const answers = typicalAnswers();
    const status = answers.status;
    let signedIn = false;
    answers.status = () => ({ ...status, signed_in: signedIn, account: signedIn ? status.account : null });
    answers.whoami = () => (signedIn ? { username: 'tester' } : fail('This computer is not connected to http://127.0.0.1:9 yet.', 'not_connected'));
    answers.login = login;
    answers.cloudAnswer = null;
    answers.usageAnswer = null;
    answers.signOut = () => ((signedIn = false), { signed_out: true });
    return { answers, signIn: () => (signedIn = true) };
}

const loginOk = (signIn) => () => (signIn(), withEvents({ username: 'tester' }, [{ event: 'opened', user_code: 'ABCD-EFGH', url: 'http://127.0.0.1:9/connect' }, { event: 'connected', username: 'tester' }]));

test('not signed in: the app opens on Home, every screen in the menu, no warning; one quiet line says what signing in gives', async () => {
    const { answers } = signedOut();
    const app = await openApp({ answers });
    assert.equal(app.screen(), 'home', 'agents connected: Home, signed in or not');
    const menu = app.$$('.side [data-action="go"][data-view]').map((b) => b.dataset.view);
    for (const view of ['home', 'memory', 'sessions', 'tasks', 'search', 'blame', 'stats', 'limits', 'settings']) assert.ok(menu.includes(view), `${view} in the menu`);
    assert.equal(app.has('.home .notice.warn'), false, 'not being signed in is no warning');
    assert.match(app.text('.home .signin-need'), /^Everything here works without an account\. Sign in to [^ ]+ to send a session you pick/);
    assert.doesNotMatch(app.text('.home'), /cloud/i, 'nothing promised of the cloud');
    assert.equal(app.calls('whoami').length, 0, 'nobody to ask the site about');
    // A screen of this computer opens as for anyone.
    await app.go('memory');
    assert.equal(app.screen(), 'memory');
    assert.ok(app.calls('memory.inbox').length + app.calls('memory.counts').length > 0, 'Memory reads the program');
    app.close();
});

test('signing in from Home: the line goes, the account is asked, and the questions kept per account are read for it', async () => {
    const box = signedOut();
    box.answers.login = loginOk(box.signIn);
    const app = await openApp({ answers: box.answers });
    await app.click('.home .signin-need [data-action="sign-in"]');
    assert.equal(app.calls('login').length, 1);
    assert.equal(app.has('.home .signin-need'), false);
    assert.equal(app.calls('whoami').length, 1);
    assert.equal(app.calls('cloudAnswer').at(-1)?.username, 'tester');
    assert.equal(app.calls('usageAnswer').at(-1)?.username, 'tester');
    assert.equal(app.screen(), 'home');
    assert.ok(app.has('.cloud-card'), 'never answered for this account: Home asks the cloud question now');
    assert.doesNotMatch(app.text('.cloud-card'), /New in this version/, 'asked of someone who just signed in, not as news of a version');
    app.close();
});

test('Settings, not signed in: an ordinary Account card with Sign in; what needs the site asks for it; usage reports are not offered', async () => {
    const { answers } = signedOut();
    answers['usage.status'] = { ...result('usage.status'), on: false, signed_in: false, account: null };
    const app = await openApp({ answers });
    await app.go('settings');
    assert.match(app.text('#set-account'), /You are not signed in\. Everything on this computer works without an account/);
    assert.ok(app.has('#set-account [data-action="sign-in"]'));
    assert.equal(app.has('#set-account [data-action="sign-out"]'), false);
    // Sending: only "off" can be picked, and why the account is needed is said with its button.
    const radios = Object.fromEntries(app.$$('[data-action="auto"]').map((r) => [r.value, r.disabled]));
    assert.deepEqual(radios, { off: false, on: true, team: true });
    assert.match(app.text('#set-sending .signin-need'), /needs your account/);
    assert.match(app.text('#set-in-sessions .signin-need'), /Your rules come from your account/);
    // The usage reports: neither asked nor turned on without an account (no metrics without one).
    assert.equal(app.$('[data-action="usage-switch"]').disabled, true);
    assert.match(app.text('.usage-card'), /while you are not signed in, none is counted or sent/);
    assert.equal(app.has('.usage-card [data-action="sign-in"]'), false);
    assert.doesNotMatch(app.text('.main'), /from Home/);
    app.close();
});

test('Settings, signed in: Sign out keeps the agents and asks nothing else; then the card is the signed-out one', async () => {
    const box = signedOut();
    box.signIn();
    const app = await openApp({ answers: box.answers });
    await app.go('settings');
    assert.match(app.text('#set-account'), /Signed in as @tester/);
    await app.click('#set-account [data-action="sign-out"]');
    assert.equal(app.calls('signOut').length, 1);
    assert.equal(app.calls('disconnect').length, 0, 'the agents stay connected');
    assert.ok(app.has('#set-account [data-action="sign-in"]'));
    app.close();
});

test('Plan limits, not signed in: the numbers’ switch is off, and the sign-in is asked beside it; after it the switch is there to press', async () => {
    const box = signedOut();
    box.answers.login = loginOk(box.signIn);
    const app = await openApp({ answers: box.answers });
    await app.go('limits');
    const sw = () => app.$('[data-action="limits-share"]');
    assert.ok(sw(), 'the recording is on: its sharing card is there');
    assert.equal(sw().disabled, true);
    assert.match(app.text('.signin-need'), /The numbers go to your account/);
    await app.click('.signin-need[data-place="limits-share"] [data-action="sign-in"]');
    assert.equal(sw().disabled, false);
    assert.equal(app.calls('limitsShare').length, 0, 'nothing turned on by signing in');
    app.close();
});

test('Disconnect, not signed in: nothing is said of signing out or of the site', async () => {
    const { answers } = signedOut();
    const app = await openApp({ answers });
    await app.go('settings');
    assert.match(app.text('#set-disconnect'), /Takes KeepPlain out of your agents\. What stays/);
    await app.click('[data-action="disconnect"]');
    const modal = app.text('.modal');
    assert.doesNotMatch(modal, /signed out on this computer/);
    assert.doesNotMatch(modal, /your drafts and Builds/);
    await app.click('.modal [data-action="modal-cancel"]');
    app.close();
});
