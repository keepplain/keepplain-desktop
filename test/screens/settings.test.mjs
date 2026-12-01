// Settings, run as the window runs it (test/dom/app.mjs): each setting sends its own command with what was chosen and
// reads the status again; words to hide added several at once; "Try it on a text" asks the program's check; a refusal
// said in words; Home's links landing where they say.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, words } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

async function settings(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('settings');
    return app;
}

const ok = () => ({});

test('where sessions go: the choice is sent for every connected agent, and the status read again', async () => {
    const answers = { ...typicalAnswers(), setAuto: ok };
    const app = await settings(answers);
    const connected = result('status').agents.filter((a) => a.present).map((a) => a.id);
    const asked = app.calls('status').length;
    await app.choose('[data-action="auto"][value="on"]', true);
    assert.deepEqual(app.calls('setAuto'), [{ mode: 'on', agents: connected }]);
    assert.ok(app.calls('status').length > asked, 'the status read again');
    app.close();
});

test('rules from the site and the nudge: each its own command with the switch’s state', async () => {
    const answers = { ...typicalAnswers(), setRules: ok, setNudge: ok };
    const app = await settings(answers);
    const rules = app.$('[data-action="rules"]');
    await app.choose(rules, !rules.checked);
    assert.deepEqual(app.calls('setRules'), [{ on: !result('status').rules }]);
    const nudge = app.$('[data-action="nudge"]');
    await app.choose(nudge, !nudge.checked);
    assert.deepEqual(app.calls('setNudge'), [{ on: !result('status').nudge }]);
    app.close();
});

test('words to hide: several at once, by commas or lines, none twice', async () => {
    const status = result('status');
    const have = ['Contoso'];
    const answers = { ...typicalAnswers(), setWords: ok, status: { ...status, privacy: { ...status.privacy, words: have } } };
    const app = await settings(answers);
    await app.type('[data-action="word-input"]', 'Acme, Globex\ninitech, acme');
    assert.equal(app.$('[data-action="add-words"]').textContent, 'Add 3');
    await app.click('[data-action="add-words"]');
    assert.deepEqual(app.calls('setWords'), [{ words: [...have, 'Acme', 'Globex', 'initech'] }]);
    app.close();
});

test('a setting the command line refuses: its words, nothing pretends it saved', async () => {
    const answers = { ...typicalAnswers(), setNudge: fail('Settings are locked by the administrator.') };
    const app = await settings(answers);
    const nudge = app.$('[data-action="nudge"]');
    await app.choose(nudge, !nudge.checked);
    assert.match(app.text('.toasts, .toast, body'), /Settings are locked by the administrator\./);
    app.close();
});

test('Try it on a text: the program’s check of what was typed, and what it found', async () => {
    const answers = typicalAnswers();
    answers['privacy.check'] = ({ text }) => ({ text: text.replace('me@acme.io', '[REDACTED:email]'), found: [{ type: 'EMAIL', label: 'email address', count: 1, values: 1, kept: 0 }], paths: 0, words: 0 });
    const app = await settings(answers);
    await app.click('[data-action="try-open"]');
    await app.type('#try-input', 'Write to me@acme.io');
    await app.click('[data-action="try-check"]');
    assert.deepEqual(app.calls('privacy.check').at(-1), { text: 'Write to me@acme.io' });
    assert.match(app.text('.main'), /\[REDACTED:email\]/);
    app.close();
});

test('every setting once: one switch each, no menu of sections', async () => {
    const app = await settings();
    for (const action of ['rules', 'nudge', 'usage-switch']) assert.equal(app.$$(`.main [data-action="${action}"]`).length, 1, action);
    assert.equal(app.$$('.main input[data-action="auto"][value="on"]').length, 1);
    assert.equal(app.has('.set-nav'), false);
    assert.equal(app.has('.main [data-action="limits-share"]'), false, 'the plan limits’ sending is on Plan limits');
    app.close();
});

// Дополнение 24, finding 2: what leaves, as the program's table has it, said where the person decides.
// Дополнение 25: each in one short line, the whole a click away; the short line keeps what no switch stops.
const exactOf = (app, id) => app.$(`[data-action="exact-toggle"][data-id="${id}"]`);
async function openExact(app, id) {
    const b = exactOf(app, id);
    assert.equal(b.getAttribute('aria-expanded'), 'false', `${id}: closed at first`);
    await app.click(b);
    assert.equal(exactOf(app, id).getAttribute('aria-expanded'), 'true');
    return app.text(`#exact-${id}`);
}

test('rules off: the short line says a team’s rules are still asked for; the whole a click away', async () => {
    const answers = typicalAnswers();
    answers.status = { ...result('status'), rules: false };
    const app = await settings(answers);
    const card = app.text('#set-in-sessions');
    assert.match(card, /Your stacks and the repository’s owner, to [^ ]+ at a session’s start\. A team’s rules named in a repository are asked for even with this off; only signing out stops that\./);
    assert.doesNotMatch(card, /\.keepplain\/uses\.json/, 'the whole is not on the page until asked for');
    const whole = await openExact(app, 'rules');
    assert.match(whole, /the names of the team rule blocks in its \.keepplain\/uses\.json\. No code\./);
    assert.match(whole, /Not stopped by this switch: in a repository whose \.keepplain\/uses\.json names a team’s rules, a session’s start asks [^ ]+ for them, with your sign-in, the team and the kind of project, at most every six hours\. Only signing out stops it\./);
    app.close();
});

test('only your teams’ sessions: the short line says every repository’s address goes; the whole a click away', async () => {
    const app = await settings();
    const team = app.$('input[data-action="auto"][value="team"]').closest('label');
    assert.match(words(team), /other sessions stay here\. To tell a team’s repository, the GitHub address of every repository you work in goes to [^ ]+, a team’s or not\./);
    const whole = await openExact(app, 'sessions');
    assert.match(whole, /with your sign-in and the repository’s GitHub address: every 5 minutes of work, at a session’s end and when it catches up on missed ones\. It asks for every repository, a team’s or not\./);
    app.close();
});

test('the usage report: a short line with the account; what exactly goes, a list, opened and closed by the keyboard too', async () => {
    const app = await settings();
    assert.match(app.text('.usage-card'), /Counts of what you use in the app and your system’s details, with your account, once a day/);
    const whole = await openExact(app, 'usage');
    assert.match(whole, /a random id of this install/);
    assert.ok(app.$$('#exact-usage li').length >= 8, 'a list, an item a line');
    assert.equal(app.document.activeElement, exactOf(app, 'usage'), 'the focus stays on its button');
    await app.click(exactOf(app, 'usage'));
    assert.equal(app.has('#exact-usage'), false);
    app.close();
});

test('also over the network: a short line each; the library tools asked for at every agent start, said in it', async () => {
    const app = await settings();
    const list = app.text('#set-network');
    assert.match(list, /At every agent start, the library tools are asked for at [^ ]+\/mcp, signed in or not; no switch stops it\./);
    assert.match(list, /GitHub is asked for the app’s releases while it runs/);
    for (const id of ['account', 'library', 'limits', 'updates', 'terminal']) assert.ok(exactOf(app, `net-${id}`), id);
    assert.match(await openExact(app, 'net-library'), /also when you are signed out; no switch stops it\. When your agent calls one of them/);
    app.close();
});

test('Disconnect: the window says the plan limits’ recording is not taken out, when Plan limits records', async () => {
    const answers = typicalAnswers();
    answers.status = { ...result('status'), signed_in: true };
    const app = await settings(answers);
    // Plan limits read once (it records here): the window says it as a fact.
    await app.go('limits');
    await app.go('settings');
    await app.click('[data-action="disconnect"]');
    const modal = app.text('.modal');
    assert.match(modal, /Plan limits records: it is not taken out: it goes on recording in Claude Code’s status line after you disconnect\. Nothing of it is sent while you are signed out\. To stop it, run keepplain limits uninstall in a terminal/);
    assert.match(modal, /the usage reports, if they are on, and asking for prices/);
    await app.click('.modal [data-action="modal-cancel"]');
    assert.equal(app.calls('disconnect').length, 0, 'Cancel disconnects nothing');
    app.close();
});

test('Home’s “Change” lands on where sessions go', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    await app.click('.home-status [data-action="set-go"]');
    assert.equal(app.screen(), 'settings');
    assert.ok(app.has('#set-sending'));
    app.close();
});
