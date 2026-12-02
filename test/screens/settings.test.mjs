// Settings, run as the window runs it (test/dom/app.mjs): each setting sends its own command with what was chosen and
// reads the status again; words to hide added several at once; "Try it on a text" asks the program's check; a refusal
// said in words; Home's links landing where they say.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw, words } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

async function settings(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('settings');
    return app;
}

const ok = () => ({});

// L3 gate, finding 2: with no network, Check now said "connect ECONNREFUSED 127.0.0.1:9 (through the proxy …)".
test('prices: Check now with the site not reached says so in words, not the program’s error', async () => {
    const answers = typicalAnswers();
    const now = result('stats.prices');
    answers['stats.prices'] = (p) => ({ ...now, asking: Boolean(p?.refresh) });
    const app = await settings(answers);
    await app.click('[data-action="prices-check"]');
    const error = 'connect ECONNREFUSED 127.0.0.1:9 (through the proxy 127.0.0.1:9)';
    await app.notify('stats.prices', { prices: now.prices, asked: { asked: true, status: 'failed', error }, thresholds_changed: false });
    const card = app.$$('.card').find((c) => c.querySelector('[data-action="prices-check"]')).textContent.replace(/\s+/g, ' ');
    assert.match(card, /Can't reach 127\.0\.0\.1:9\. Check your internet connection and try again\. The costs stay at the table you have\./);
    assert.doesNotMatch(card, /ECONNREFUSED|through the proxy/);
    app.close();
});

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

test('a word’s × takes that word away and keeps the others', async () => {
    const status = result('status');
    const answers = { ...typicalAnswers(), setWords: ok, status: { ...status, privacy: { ...status.privacy, words: ['Acme', 'Globex', 'Initech'] } } };
    const app = await settings(answers);
    await app.click('[data-action="remove-word"][data-word="Globex"]');
    assert.deepEqual(app.calls('setWords'), [{ words: ['Acme', 'Initech'] }]);
    app.close();
});

test('the line of the site’s rules is read on the way in: how many came, for how many repositories', async () => {
    const answers = typicalAnswers();
    answers['rules.status'] = { ...result('rules.status'), checked_at: '2026-12-01T10:00:00Z', repositories: [{ rules: 2 }, { rules: 1 }, { rules: 0 }] };
    const app = await settings(answers);
    assert.match(app.text('.set-rules-now'), /^3 rules for 2 repositories; checked /);
    app.close();
});

test('Disconnect, said yes to: the command runs once and the welcome opens', async () => {
    const answers = { ...typicalAnswers(), disconnect: ok };
    answers.status = { ...result('status'), signed_in: true };
    const app = await settings(answers);
    await app.click('[data-action="disconnect"]');
    await app.click('.modal [data-action="modal-yes"]');
    assert.equal(app.calls('disconnect').length, 1);
    assert.equal(app.has('.welcome'), true, 'the welcome, not Settings');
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

// Дополнение 27: the program's step 17 took four caveats away; its table of what leaves, row by row.
test('rules off: nothing asks the site, a team’s rules neither; the whole a click away', async () => {
    const answers = typicalAnswers();
    answers.status = { ...result('status'), rules: false };
    const app = await settings(answers);
    const card = app.text('#set-in-sessions');
    assert.match(card, /Your stacks, the repository’s owner and its team rule blocks, to [^ ]+ at a session’s start\. Off, nothing asks the site for rules by itself\./);
    assert.doesNotMatch(card, /even with this off|only signing out/);
    assert.doesNotMatch(card, /\.keepplain\/uses\.json/, 'the whole is not on the page until asked for');
    const whole = await openExact(app, 'rules');
    assert.match(whole, /only in a git repository or a folder of a known kind of project/);
    assert.match(whole, /the names of the team rule blocks in its \.keepplain\/uses\.json\. No code\./);
    assert.match(whole, /This switch stops that too: off, a team’s block in the repository’s files works as written, and you are not told when the team changes it\./);
    assert.match(whole, /Off, keepplain rules --refresh in a terminal asks the site when you run it\./);
    assert.doesNotMatch(whole, /Not stopped by this switch|still asks the site when no rules are kept/);
    app.close();
});

test('only your teams’ sessions: decided on this computer, no repository’s address; the whole a click away', async () => {
    const app = await settings();
    const team = app.$('input[data-action="auto"][value="team"]').closest('label');
    assert.match(words(team), /other sessions stay here\. Decided on this computer: the list of your teams is asked of [^ ]+ at most once an hour, and nothing about a repository of no team’s leaves\./);
    assert.doesNotMatch(words(team), /GitHub address|a team’s or not/);
    const whole = await openExact(app, 'sessions');
    assert.match(whole, /the program asks [^ ]+ for that list with your sign-in, at most once an hour, and sends nothing about a repository\. A session of no team’s repository does not leave this computer, nor does anything about it\. A team waiting for your consent gets nothing until you agree\./);
    assert.doesNotMatch(whole, /every 5 minutes|It asks for every repository/);
    app.close();
});

test('the usage report: a short line with the account; what exactly goes, a list, opened and closed by the keyboard too', async () => {
    const app = await settings();
    // The short line names every kind of what goes and who sends it (finding 10 of the recheck): never less than the whole.
    assert.match(app.text('.usage-card'), /Once a day, with your account, to [^ ]+: a random id of this install, what you use in the app, your system, the state and rough sizes of your index, memory and tasks, whether the hooks ran, and what broke\. The program sends it, also from an agent’s session start while the app is closed\./);
    const whole = await openExact(app, 'usage');
    assert.match(whole, /a random id of this install/);
    assert.ok(app.$$('#exact-usage li').length >= 8, 'a list, an item a line');
    assert.equal(app.document.activeElement, exactOf(app, 'usage'), 'the focus stays on its button');
    await app.click(exactOf(app, 'usage'));
    assert.equal(app.has('#exact-usage'), false);
    app.close();
});

test('also over the network: a short line each; the library tools’ list at most once a day, said in it', async () => {
    const app = await settings();
    const list = app.text('#set-network');
    assert.match(list, /The list of the library tools is asked for at [^ ]+\/mcp at most once a day, signed in or not; no switch stops it\./);
    assert.doesNotMatch(list, /At every agent start/);
    assert.match(list, /GitHub is asked for the app’s releases while it runs/);
    for (const id of ['account', 'library', 'limits', 'updates', 'terminal']) assert.ok(exactOf(app, `net-${id}`), id);
    assert.match(await openExact(app, 'net-library'), /at most once a day and keeps it on this computer, with your sign-in, and also when you are signed out; no switch stops it\. When your agent calls one of them/);
    assert.doesNotMatch(await openExact(app, 'net-limits'), /tier/);
    app.close();
});

test('Disconnect: the window says the plan limits’ recording stops and the status line comes back, when Plan limits records', async () => {
    const answers = typicalAnswers();
    answers.status = { ...result('status'), signed_in: true };
    const app = await settings(answers);
    // Plan limits read once (it records here): the window says it as a fact.
    await app.go('limits');
    await app.go('settings');
    await app.click('[data-action="disconnect"]');
    const modal = app.text('.modal');
    assert.match(modal, /Plan limits records: it stops recording: your own status line in Claude Code is put back, and the samples stay\. Connecting again does not start it; Plan limits does\./);
    assert.doesNotMatch(modal, /goes on recording|keepplain limits uninstall/);
    // Signed out, the usage reports wait for a sign-in (finding 8.4 of the recheck's network report).
    assert.match(modal, /asking for prices \(no account\)\. The usage reports, if they are on, stay on, and go only once you sign in again\./);
    // Send my numbers is off in the recording: not spoken of (finding 5: only when it is on, or not known).
    assert.doesNotMatch(modal, /Send my numbers/);
    await app.click('.modal [data-action="modal-cancel"]');
    assert.equal(app.calls('disconnect').length, 0, 'Cancel disconnects nothing');
    app.close();
});

// Дополнение 26: the theme, one row of three in This computer; a choice asks the app for it and stays chosen.
test('Theme: System, Light, Dark in This computer; a choice sends it, and is the one pressed on coming back', async () => {
    const answers = typicalAnswers();
    let kept = 'system';
    answers.theme = () => raw(kept);
    answers.setTheme = (p) => {
        kept = p.theme;
        return typicalAnswers().setTheme(p);
    };
    const app = await settings(answers);
    const pressed = () => app.$$('#set-theme [data-action="theme"][aria-pressed="true"]').map((b) => b.dataset.id);
    assert.deepEqual(app.$$('#set-theme [data-action="theme"]').map((b) => b.textContent), ['System', 'Light', 'Dark']);
    assert.deepEqual(pressed(), ['system'], 'the system’s by default');
    assert.match(app.text('#set-theme'), /Applies at once\./);
    const groups = app.$$('.set-group').map((g) => g.textContent);
    const list = app.$$('.set-list')[groups.indexOf('This computer')];
    assert.ok(list.querySelector('#set-theme'), 'in This computer');
    assert.equal(app.$$('[data-action="theme"]').length, 3, 'nowhere else');
    await app.click('#set-theme [data-action="theme"][data-id="dark"]');
    assert.deepEqual(app.calls('setTheme'), [{ theme: 'dark' }]);
    assert.deepEqual(pressed(), ['dark']);
    await app.go('home');
    await app.go('settings');
    assert.deepEqual(pressed(), ['dark'], 'still Dark, as the app keeps it');
    app.close();
});

test('Home’s “Change” lands on where sessions go', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    await app.click('.home-status [data-action="set-go"]');
    assert.equal(app.screen(), 'settings');
    assert.ok(app.has('#set-sending'));
    app.close();
});
