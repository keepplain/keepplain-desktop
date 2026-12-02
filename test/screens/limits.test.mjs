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
    // The recorded answer is of a program from before method 3 (no m0.days): a typical step, no window total.
    assert.match(app.text('.main'), /A typical step of 1% ≈ \$/);
    assert.doesNotMatch(app.text('.main'), /The whole window/);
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

const usd = (v) => `\\$${v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2)}`;

test('one answer (method 3): 1% of your work with its band over days, the window at this mix, quality and weights', async () => {
    const w = FITS.answer.seven_day;
    const app = await limitsWith(FITS.answer);
    const card = weekly(app);
    assert.match(card, new RegExp(`1% of your work here ≈ ${usd(w.m0.dollarsPerPercent)} at Claude API list prices · 90%: ${usd(w.m0.low)} to ${usd(w.m0.high)}, over ${w.m0.days} days`));
    assert.match(card, new RegExp(`The whole window, at this mix of work, ≈ ${usd(w.m0.dollarsPerPercent * 100)}`));
    assert.doesNotMatch(card, /typical 1%|100 such/);
    assert.match(card, new RegExp(`Estimate: good · typical miss ${Math.round(w.m0.error * 100)}%`), 'a 5% miss over 266 steps: good');
    assert.ok(app.$$('.lm-weight').length > 0, 'the weights, with an answer');
    assert.match(card, /The dollars of the steps that fit, at list prices, over the percent they raised; the band from whole days\./);
    await app.click('[data-action="limits-how"][data-id="seven_day"]');
    assert.match(weekly(app), /The price is the dollars of the steps that fit over the percent they raised/);
    // The program's models hold 1 for those too little of which ran here (Sonnet, Haiku): said as list price, not as a weight found.
    assert.match(weekly(app), /each model’s dollars weighed by how the plan counts that model \(Fable 1\.84, Opus 0\.73, Sonnet and Haiku at list price: too little of them to tell\)/);
    assert.match(app.text('.main'), /is left out where a whole step rose by it; while work ran here it cannot be told apart, and a percent then looks cheaper than it is\./);
    app.close();
});

test('the answer of an older program (method 2): its typical step, said as that, and no window total', async () => {
    // Method 2 had no m0.days and no models: the recorded answer as it would have come.
    const old = structuredClone(FITS.answer);
    for (const w of [old.seven_day, old.five_hour]) if (w?.enough) {
        delete w.m0.days;
        delete w.models;
    }
    const w = old.seven_day;
    const app = await limitsWith(old);
    const card = weekly(app);
    assert.match(card, new RegExp(`A typical step of 1% ≈ ${usd(w.m0.dollarsPerPercent)} at Claude API list prices · 90% of steps between ${usd(w.m0.low)} and ${usd(w.m0.high)}`));
    assert.match(card, /This keepplain program prices a typical step, not the window\./);
    assert.doesNotMatch(card, /The whole window|Models against/);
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

test('Codex: its own status and fit, not Claude Code’s', async () => {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    answers.limitsStatus = ({ agent }) => (agent === 'codex' ? { ...st, plan: null } : st);
    answers.limitsFit = ({ agent }) => (agent === 'codex' ? FITS.few : FITS.answer);
    const app = await limits(answers);
    assert.doesNotMatch(weekly(app), /steps of 1% with work here so far/);
    await app.click('[data-action="limits-agent"][data-agent="codex"]');
    assert.deepEqual(app.calls('limitsStatus').at(-1), { agent: 'codex' });
    assert.match(weekly(app), new RegExp(`${FITS.few.seven_day.usable} steps of 1% with work here so far`), 'the fit of Codex drawn');
    app.close();
});

test('Codex with nothing recorded yet: says to work in Codex, not in Claude Code', async () => {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    answers.limitsStatus = ({ agent }) => (agent === 'codex' ? { ...st, samples: 0, first: null } : st);
    const app = await limits(answers);
    await app.click('[data-action="limits-agent"][data-agent="codex"]');
    assert.match(app.text('.main'), /No Codex session of the last four weeks on this computer has its limits yet: work in Codex for a while\./);
    assert.doesNotMatch(app.text('.main'), /use Claude Code/);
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

test('sending switched on Plan limits: limitsShare with the switch’s state, and the page as the program then says', async () => {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    let on = Boolean(st.share?.on);
    answers.limitsStatus = () => ({ ...st, share: { ...st.share, on, sentAt: on ? Date.UTC(2026, 11, 1, 0, 4, 11) : null } });
    answers.limitsShare = (p) => ((on = p.on), { on: p.on });
    const app = await limits(answers);
    const sw = app.$('[data-action="limits-share"]');
    const was = sw.checked;
    await app.choose(sw, !was);
    assert.deepEqual(app.calls('limitsShare'), [{ on: !was }]);
    assert.equal(app.$('[data-action="limits-share"]').checked, !was, 'the switch as the status read after says');
    if (!was) assert.match(app.text('.main'), /Last sent 1 Dec 2026/, 'what the status read after says was sent');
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
