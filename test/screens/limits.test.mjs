// Plan limits, run as the window runs it (test/dom/app.mjs): what was recorded, then the fit of it, each for the agent
// chosen; recording started with one click; sending switched here; a command line too old said in plain words.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

async function limits(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('limits');
    return app;
}

test('what was recorded, then the fit of it: the windows drawn with what a percent is worth', async () => {
    const app = await limits();
    assert.deepEqual(app.calls('limitsStatus').at(-1), { agent: 'claude' });
    assert.deepEqual(app.calls('limitsFit').at(-1), { agent: 'claude' });
    const st = result('limitsStatus');
    assert.match(app.text('.main'), new RegExp(`${st.samples.toLocaleString('en-US')} samples since`));
    assert.match(app.text('.main'), /Weekly window Estimate: rough · typical miss 23%/);
    assert.match(app.text('.main'), /The whole window, 100 such ≈ \$/);
    app.close();
});

// Дополнение 24, finding 8 and the fit's new answer (fit.mjs analyze, 1.12.2026): each way a window comes out, from the
// program's answers (scripts/record-limits-fits.mjs: real ones over a copy of the samples, and its own synthetic weeks).
const FITS = JSON.parse(readFileSync(new URL('../fixtures/screens/limits-fits.json', import.meta.url), 'utf8'));

async function limitsWith(fit, { share = false } = {}) {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    answers.limitsStatus = { ...st, share: { ...st.share, on: share } };
    answers.limitsFit = fit;
    return limits(answers);
}

/** The weekly window's card, as read. */
const weekly = (app) => app.text(app.$$('.main .card').find((c) => /^Weekly window/.test(app.text(c))));

test('one answer: a typical 1% with its spread, the window as a hundred such and what that is not, quality and weights', async () => {
    const w = FITS.answer.seven_day;
    const app = await limitsWith(FITS.answer);
    const card = weekly(app);
    const usd = (v) => `\\$${v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2)}`;
    assert.match(card, new RegExp(`A typical 1% of your work ≈ ${usd(w.m0.dollarsPerPercent)} at API list prices · 90% between ${usd(w.m0.low)} and ${usd(w.m0.high)}`));
    assert.match(card, new RegExp(`The whole window, 100 such ≈ ${usd(w.m0.dollarsPerPercent * 100)}`));
    assert.match(card, /Not a sum of what you spent/);
    assert.match(card, /Estimate: rough · typical miss 23%/, 'a 23% miss over 312 steps: rough');
    assert.ok(app.$$('.lm-weight').length > 0, 'the weights, with an answer');
    // The price of the work together is for checking, never shown.
    assert.doesNotMatch(card, new RegExp(usd(w.m0.sumsDollarsPerPercent)));
    await app.click('[data-action="limits-how"][data-id="seven_day"]');
    assert.match(weekly(app), /The typical 1% is the middle of your steps’ prices, each step counted by its dollars/);
    assert.match(weekly(app), /both are shown and none is picked/);
    app.close();
});

// Дополнение 26: the word by the owner's thresholds, its class with it, the miss beside it; the line of how, open.
test('the quality word at its thresholds: good, rough, early, each with its miss and its look', async () => {
    const at = async (error, kept) => {
        const fit = structuredClone(FITS.answer);
        Object.assign(fit.seven_day, { kept, m0: { ...fit.seven_day.m0, error } });
        const app = await limitsWith(fit);
        const badge = app.$('.main .lm-quality');
        const seen = { cls: badge.className, text: app.text(badge) };
        app.close();
        return seen;
    };
    assert.deepEqual(await at(0.149, 312), { cls: 'lm-quality good', text: 'Estimate: good · typical miss 14.9%' });
    assert.deepEqual(await at(0.15, 312), { cls: 'lm-quality rough', text: 'Estimate: rough · typical miss 15%' });
    assert.deepEqual(await at(0.35, 312), { cls: 'lm-quality rough', text: 'Estimate: rough · typical miss 35%' });
    assert.deepEqual(await at(0.351, 312), { cls: 'lm-quality early', text: 'Estimate: early · typical miss 35.1%' });
    assert.deepEqual(await at(0.1, 23), { cls: 'lm-quality early', text: 'Estimate: early · typical miss 10%' });
    assert.deepEqual(await at(0.1, 24), { cls: 'lm-quality good', text: 'Estimate: good · typical miss 10%' });
    const app = await limitsWith(FITS.answer);
    await app.click('[data-action="limits-how"][data-id="seven_day"]');
    assert.match(weekly(app), /Estimate: good from 24 steps with a typical miss below 15%; rough with a miss from 15% to 35%; early with fewer steps or a wider miss\./);
    app.close();
});

test('no one answer yet: both readings, their spread and steps, why two and what tells them apart; no quality, no weights', async () => {
    const { dollars, steps } = FITS.ambiguous.seven_day.readings;
    const app = await limitsWith(FITS.ambiguous, { share: true });
    const card = weekly(app);
    assert.match(card, /No one answer yet/);
    assert.match(card, new RegExp(`By the dollars of your work here: 1% ≈ \\$${dollars.dollarsPerPercent.toFixed(2)} \\(90%: \\$${dollars.low.toFixed(2)} to \\$${dollars.high.toFixed(2)}\\), from ${dollars.steps} steps`));
    assert.match(card, new RegExp(`By the steps: 1% ≈ \\$${steps.dollarsPerPercent.toFixed(3)} \\(90%: \\$${steps.low.toFixed(3)} to \\$${steps.high.toFixed(3)}\\), from ${steps.steps} steps`));
    assert.match(card, /Either most of the percent rose by use elsewhere \(claude\.ai, another computer\) while you worked here, and then the first is right; or the plan counted much of your work here for little, and then the second\./);
    assert.match(card, /without using the plan elsewhere at the same time, will tell them apart/);
    // Sending is on: what goes for this window is said (the program sends no price for it).
    assert.match(card, /Until there is one answer, your numbers go to the site without a price for this window\./);
    assert.doesNotMatch(card, /Estimate:|100 such|A typical 1%/);
    assert.equal(app.$$('.lm-weight').length, 0);
    app.close();
});

test('all of it elsewhere: none of the steps had work here, said with their number, not “work some more”', async () => {
    const w = FITS.outside.seven_day;
    const app = await limitsWith(FITS.outside);
    assert.match(weekly(app), new RegExp(`No estimate yet None of its ${w.intervals} steps of 1% had work in Claude Code on this computer; a fit needs 3\\. The percent rose by use elsewhere \\(claude\\.ai, another computer\\)`));
    assert.doesNotMatch(weekly(app), /Estimate:|of the steps it needs/);
    app.close();
});

test('work only by models without a price: a price would make it, more work with them would not', async () => {
    const w = FITS.unpriced.seven_day;
    const app = await limitsWith(FITS.unpriced);
    assert.match(weekly(app), new RegExp(`${w.unpricedSteps} steps of 1% had work here only by models without a list price \\(${Object.keys(FITS.unpriced.unpriced).join(', ')}\\), and ${w.usable} steps with priced work; a fit needs 3\\. A price for those models would make the estimate; more work with them will not\\.`));
    app.close();
});

test('too few steps yet: how many with work here, and how many a fit needs', async () => {
    const w = FITS.few.seven_day;
    const app = await limitsWith(FITS.few);
    assert.match(weekly(app), new RegExp(`${w.usable} steps of 1% with work here so far; a fit needs 3\\. A few days of ordinary work in Claude Code will give them\\.`));
    app.close();
});

test('Codex: asked for Codex', async () => {
    const app = await limits();
    await app.click('[data-action="limits-agent"][data-agent="codex"]');
    assert.deepEqual(app.calls('limitsStatus').at(-1), { agent: 'codex' });
    app.close();
});

test('not recording yet: one button starts it, and the status is read again', async () => {
    const answers = typicalAnswers();
    let installed = false;
    answers.limitsStatus = () => (installed ? result('limitsStatus') : { ...result('limitsStatus'), installed: false, samples: 0 });
    answers.limitsInstall = () => ((installed = true), { installed: true });
    const app = await limits(answers);
    assert.match(app.text('.main'), /Measure your plan/);
    await app.click('[data-action="limits-install"]');
    assert.equal(app.calls('limitsInstall').length, 1);
    assert.match(app.text('.main'), /Weekly window/);
    app.close();
});

test('sending switched on Plan limits: limitsShare with the switch’s state', async () => {
    const answers = typicalAnswers();
    answers.limitsShare = ({ on }) => ({ on });
    const app = await limits(answers);
    const sw = app.$('[data-action="limits-share"]');
    await app.choose(sw, !sw.checked);
    assert.deepEqual(app.calls('limitsShare'), [{ on: !result('limitsStatus').share?.on }]);
    app.close();
});

test('“Last sent” in the one form of a date of the window (finding 15: it was “01/12/2026, 00:04:11”)', async () => {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    answers.limitsStatus = { ...st, share: { ...st.share, on: true, sentAt: Date.UTC(2026, 11, 1, 0, 4, 11) } };
    const app = await limits(answers);
    const line = app.text('.main').match(/Last sent [^.]*\./)?.[0];
    assert.match(line, /^Last sent \d{1,2} Dec 2026, \d\d:\d\d\.$/);
    app.close();
});

test('a command line without limits: what to do, in words', async () => {
    const answers = typicalAnswers();
    answers.limitsStatus = fail('Unknown command "limits".');
    const app = await limits(answers);
    assert.match(app.text('.main'), /This needs a newer KeepPlain command line\./);
    app.close();
});
