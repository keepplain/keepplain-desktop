// The daily usage report's words (finding 2 and minor 10 of the recheck): Home's question and Settings' card say the
// same, from one source (usage-view.js USAGE_GOES, by the program's code): short, every kind of what goes and who sends
// it; the whole behind "What exactly goes", with the program sending it while the app is closed too; and no promise
// to hold a report until it is looked at.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp, raw } from '../dom/app.mjs';
import { typicalAnswers } from '../dom/answers.mjs';

/** Signed in, the reports off and never answered here: Home asks. */
const asking = () => ({ ...typicalAnswers(), usageAnswer: raw(null), cloudAnswer: raw({ answer: 'off', at: '2026-11-20T10:00:00.000Z' }) });

test('Home asks with the words Settings has: short the same, the whole behind What exactly goes', async () => {
    const app = await openApp({ answers: asking() });
    const card = app.$('.usage-ask');
    const short = app.text(card.querySelector('.set-short'));
    assert.match(short, /a random id of this install, what you use in the app, your system, the state and rough sizes of your index, memory and tasks, whether the hooks ran, and what broke\. The program sends it, also from an agent’s session start while the app is closed\./);
    assert.match(app.text(card), /It never includes your sessions, code, file names or what you search for\./);
    assert.doesNotMatch(app.text(card), /see every report before it goes|the app can send/);
    assert.equal(app.has('#exact-usage-ask'), false, 'the whole is a click away');
    await app.click(card.querySelector('[data-action="exact-toggle"]'));
    const whole = app.text('#exact-usage-ask');
    assert.match(whole, /which screens and actions you used and how often/);
    assert.match(whole, /whether the memory and rules hooks ran/);
    assert.match(whole, /The program sends it, not the app: .* while the app is closed, an agent’s session start runs it in the background\./);
    assert.match(whole, /it goes without waiting for you to look/);

    // Settings' card: the very same short line, and the same whole.
    await app.go('settings');
    const settings = app.text(app.$('.usage-card .set-short'));
    assert.equal(settings.replace(/What exactly goes$/, '').trim(), short.replace(/What exactly goes$/, '').trim());
    await app.click('.usage-card [data-action="exact-toggle"]');
    assert.equal(app.text('#exact-usage'), whole);
    app.close();
});
