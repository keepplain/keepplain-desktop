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
    return { answers, signIn: () => (signedIn = true), signOut: () => (signedIn = false) };
}

const loginOk = (signIn) => () => (signIn(), withEvents({ username: 'tester' }, [{ event: 'opened', user_code: 'ABCD-EFGH', url: 'http://127.0.0.1:9/connect' }, { event: 'connected', username: 'tester' }]));

test('not signed in: the app opens on Home, every screen in the menu, no warning; one quiet line says what signing in gives', async () => {
    const { answers } = signedOut();
    const app = await openApp({ answers });
    assert.equal(app.screen(), 'home', 'agents connected: Home, signed in or not');
    const menu = app.$$('.side [data-action="go"][data-view]').map((b) => b.dataset.view);
    for (const view of ['home', 'memory', 'rules', 'sessions', 'tasks', 'search', 'blame', 'stats', 'limits', 'settings']) assert.ok(menu.includes(view), `${view} in the menu`);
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

// Usage reports go with an account (the program's step 27): logout turns them off (usage_off), and the app says so.
test('Sign out with usage reports on: the program’s usage_off said after it, and the reports read again as off', async () => {
    const box = signedOut();
    box.signIn();
    let on = true;
    box.answers['usage.status'] = () => ({ ...result('usage.status'), on, signed_in: on });
    box.answers.signOut = () => ((on = false), box.signOut(), { signed_out: true, site: 'http://127.0.0.1:9', usage_off: true });
    const app = await openApp({ answers: box.answers });
    await app.go('settings');
    assert.doesNotMatch(app.text('#set-account'), /usage reports/i, 'nothing promised before: a program before step 27 keeps them on');
    const read = app.calls('usage.status').length;
    await app.click('#set-account [data-action="sign-out"]');
    assert.ok(app.calls('usage.status').length > read, 'the reports’ state read again');
    assert.match(app.text('#set-account'), /Usage reports were turned off with the sign-out/);
    assert.equal(app.$('[data-action="usage-switch"]').checked, false);
    assert.equal(app.$('[data-action="usage-switch"]').disabled, true, 'and not to be turned on without an account');
    app.close();
});

test('Sign out, and the program did not turn the reports off (they were off, or a program before step 27): nothing is said of them', async () => {
    const box = signedOut();
    box.signIn();
    box.answers['usage.status'] = () => ({ ...result('usage.status'), on: true });
    // Step 26b's answer: no usage_off, and the reports stay on.
    box.answers.signOut = () => (box.signOut(), { signed_out: true });
    const app = await openApp({ answers: box.answers });
    await app.go('settings');
    assert.doesNotMatch(app.text('#set-account'), /usage reports/i);
    await app.click('#set-account [data-action="sign-out"]');
    assert.ok(app.has('#set-account [data-action="sign-in"]'));
    assert.doesNotMatch(app.text('#set-account'), /Usage reports were turned off/);
    app.close();
});

test('usage reports turned on while the program finds no account: its refusal in the words every place uses, read again', async () => {
    const box = signedOut();
    box.signIn();
    box.answers['usage.status'] = () => ({ ...result('usage.status'), on: false, signed_in: true });
    const words = 'Usage reports go with your KeepPlain account: without one nothing is counted or sent. Sign in to http://127.0.0.1:9 first.';
    box.answers['usage.consent'] = fail(words, -32009, { why: 'not_connected', site: 'http://127.0.0.1:9' });
    const app = await openApp({ answers: box.answers });
    await app.go('settings');
    const status = app.calls('status').length;
    await app.click('[data-action="usage-switch"]');
    assert.equal(app.calls('usage.consent').length, 1);
    assert.match(app.text('.usage-card'), /This needs your 127\.0\.0\.1:9 account: sign in first\./);
    assert.ok(app.calls('status').length > status, 'whether anyone is signed in, read again');
    assert.equal(app.$('[data-action="usage-switch"]').checked, false);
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
