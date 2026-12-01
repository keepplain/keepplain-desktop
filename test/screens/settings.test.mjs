// Settings, run as the window runs it (test/dom/app.mjs): each setting sends its own command with what was chosen and
// reads the status again; words to hide added several at once; "Try it on a text" asks the program's check; a refusal
// said in words; Home's links landing where they say.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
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

test('Home’s “Change” lands on where sessions go', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    await app.click('.home-status [data-action="set-go"]');
    assert.equal(app.screen(), 'settings');
    assert.ok(app.has('#set-sending'));
    app.close();
});
