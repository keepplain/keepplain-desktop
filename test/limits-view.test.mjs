// The Plan limits screen (src/renderer/limits.js), from what `keepplain limits status --json` and `limits fit --json` give.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meterLevel, money, notEnoughWords, nowHtml, planName, resetsIn, shareHtml, tokens, windowHtml } from '../src/renderer/limits.js';
import { readFileSync } from 'node:fs';

const NOW = Date.parse('2026-11-08T12:00:00Z');

const fitted = {
    enough: true,
    kept: 14,
    risen: 15.3,
    outside: 2,
    outliers: 1,
    falls: 0,
    tokensPerPercent: 2_450_000,
    m0: { dollarsPerPercent: 11.84, low: 10.9, high: 12.7, error: 0.07 },
    kinds: {
        error: 0.05,
        weights: {
            read: { relative: 0.48, low: 0.4, high: 0.56, share: 0.62, thin: false },
            output: { relative: 1.02, low: 0.95, high: 1.1, share: 0.3, thin: false },
            input: { relative: 3.1, low: 0, high: 9, share: 0.002, thin: true },
        },
    },
    families: { error: 0.06, weights: { opus: { relative: 1, low: 0.9, high: 1.1, share: 0.7, thin: false }, '<fable>': { relative: 1, share: 1, thin: false } } },
};

test('no estimate yet: the program’s reason said apart, with the usable steps — few, elsewhere, no price (finding 8)', () => {
    assert.equal(notEnoughWords({ reason: 'few', intervals: 2, usable: 2 }, 'Claude Code'), '2 steps of 1% with work here so far; a fit needs 3. A few days of ordinary work in Claude Code will give them.');
    assert.equal(notEnoughWords({ reason: 'outside', intervals: 314, usable: 0, outside: 314 }, 'Claude Code'), 'None of its 314 steps of 1% had work in Claude Code on this computer; a fit needs 3. The percent rose by use elsewhere (claude.ai, another computer), and the estimate comes from work in Claude Code here.');
    assert.match(notEnoughWords({ reason: 'outside', intervals: 40, usable: 2, outside: 38 }, 'Codex'), /^Only 2 of its 40 steps of 1% had work in Codex on this computer; a fit needs 3\./);
    assert.equal(notEnoughWords({ reason: 'unpriced', intervals: 39, usable: 0, unpricedSteps: 39 }, 'Claude Code', { 'claude-zzz-9': 4000 }), '39 steps of 1% had work here only by models without a list price (claude-zzz-9), and 0 steps with priced work; a fit needs 3. A price for those models would make the estimate; more work with them will not.');
    // A program from before the reasons: its steps, as it said.
    assert.equal(notEnoughWords({ enough: false, intervals: 2 }, 'Claude Code'), '2 steps of 1% so far. It takes a few days of ordinary work in Claude Code.');
});

test('two answers, not one: both readings with their spread and steps, why two, what tells them apart; no quality, no weights', () => {
    const w = { enough: false, reason: 'ambiguous', intervals: 89, usable: 89, readings: { dollars: { dollarsPerPercent: 23.83, low: 23.49, high: 24.16, steps: 28, dollars: 668.09 }, steps: { dollarsPerPercent: 0.0253, low: 0.0242, high: 0.0287, steps: 40, dollars: 0.95 } } };
    const html = windowHtml('Weekly window', w, 'claude', { share: true });
    assert.match(html, /No one answer yet/);
    assert.match(html, /By the dollars of your work here: 1% ≈ \$23\.83<\/strong> <span class="muted">\(90%: \$23\.49 to \$24\.16\), from 28 steps with \$668 of work/);
    assert.match(html, /By the steps: 1% ≈ \$0\.025<\/strong> <span class="muted">\(90%: \$0\.024 to \$0\.029\), from 40 steps with \$0\.95 of work/);
    assert.match(html, /Either most of the percent rose by use elsewhere .* then the first is right; or the plan counted much of your work here for little, and then the second\. A few days of work in Claude Code here, without using the plan elsewhere at the same time, will tell them apart\./);
    assert.match(html, /your numbers go to the site without a price for this window/);
    assert.doesNotMatch(windowHtml('Weekly window', w, 'claude', { share: false }), /go to the site/, 'said only while sending is on');
    assert.doesNotMatch(html, /Estimate:|lm-weight|100 such|A typical 1%/);
});

test('numbers: dollars, tokens and when a window resets', () => {
    assert.equal(money(11.84), '$11.84');
    assert.equal(money(1184), '$1,184');
    assert.equal(money(null), '—');
    assert.equal(tokens(2_450_000), '2.5M');
    assert.equal(tokens(48_000), '48K');
    assert.equal(resetsIn(NOW / 1000 + 200 * 60, NOW), 'resets in 3 h 20 min');
    assert.equal(resetsIn(NOW / 1000 + 4 * 86400, NOW), 'resets in 4 days');
    assert.equal(resetsIn(null, NOW), '');
});

test('now: both windows with their bars, a dash for a window not seen', () => {
    const html = nowHtml({ week: [41.3, NOW / 1000 + 86400 * 2], fiveHour: null }, NOW);
    assert.match(html, /41\.3%/);
    assert.match(html, /data-grow="41\.3"/);
    assert.match(html, /59% left · Resets in 2 days/);
    assert.match(html, /Five hours<\/div><div class="lm-big faint">—/);
    // A window the plan has not (the fit found none): one quiet line, no block.
    const none = nowHtml({ week: [3, NOW / 1000 + 86400 * 7], fiveHour: null }, NOW, { five_hour: { enough: false, absent: true } });
    assert.match(none, /<p class="small faint lm-absent">No five-hour window on this plan<\/p>/);
    assert.doesNotMatch(none, /Five hours<\/div>/);
});

test('a fitted window: what a percent is worth, the weights, thin ones marked, unknown names left out', () => {
    const html = windowHtml('Weekly window', fitted);
    // A typical 1% first, at list prices, with its spread; the window as a hundred such, said what it is not; its tokens.
    assert.match(html, /A typical 1% of your work<\/div><div class="lm-huge">≈ \$11\.84<\/div><div class="small faint">at API list prices · 90% between \$10\.90 and \$12\.70<\/div>/);
    assert.match(html, /The whole window, 100 such ≈ <strong>\$1,184<\/strong>/);
    assert.match(html, /A hundred typical 1% steps at this price\. Not a sum of what you spent: your own steps cost more or less than the typical one\./);
    assert.match(html, /A typical 1% ≈ <strong>2\.5M<\/strong> tokens at your mix of models and kinds/);
    assert.doesNotMatch(html, /saved|worth it|you save/i, 'not a bill and not a saving');
    assert.match(html, /Cache reads<\/span>\s*<span class="lm-dev"/);
    assert.match(html, /lm-weight thin"><span>[^<]+<\/span><span class="lm-dev none" aria-hidden="true"><\/span><span class="small faint">too little to tell<\/span>/);
    assert.match(html, /Opus/);
    assert.doesNotMatch(html, /<fable>/);
    // How it is calculated: a click away.
    assert.doesNotMatch(html, /Left out:/);
    assert.match(windowHtml('Weekly window', fitted, 'claude', { open: true }), /Left out: 2 with no work on this computer/);
});

test('a fit of few steps gives no weights and says from how many steps they come', () => {
    const html = windowHtml('Weekly window', { ...fitted, kept: 4, weightSteps: 12, kinds: null, families: null });
    assert.match(html, /\$11\.84/);
    assert.match(windowHtml('Weekly window', { ...fitted, kept: 4, weightSteps: 12, kinds: null, families: null }, 'claude', { open: true }), /show from 12 steps \(4 so far\)/);
    assert.doesNotMatch(html, /Cache reads/);
});

test('a window without enough steps says so', () => {
    const few = windowHtml('Five-hour window', { enough: false, reason: 'few', intervals: 2, usable: 2 });
    assert.match(few, /No estimate yet<\/span><\/div><p class="small muted m0 mt-s">2 steps of 1% with work here so far; a fit needs 3\./);
    assert.doesNotMatch(few, /Estimate:/, 'a word of quality only with an answer');
    // A window the plan has not is said once, by the windows now (nowHtml): no card of its own.
    assert.equal(windowHtml('Five-hour window', { enough: false, intervals: 0, absent: true }), '');
});

test('sharing: the switch, its state and the two pages; off without a sign-in', () => {
    const on = shareHtml({ share: { on: true, sentAt: NOW, url: 'https://keepplain.com/limits/mine', error: null } }, { site: 'https://keepplain.com', signedIn: true, busy: false });
    assert.match(on, /data-action="limits-share" checked/);
    assert.match(on, /data-url="https:\/\/keepplain\.com\/limits\/mine"/);
    assert.match(on, /data-url="https:\/\/keepplain\.com\/limits"/);
    const out = shareHtml({ share: { on: false } }, { site: 'https://keepplain.com', signedIn: false, busy: false });
    assert.match(out, /Sign in from Home first/);
    assert.match(out, /data-action="limits-share"  disabled/);
    const failed = shareHtml({ share: { on: true, error: '<b>offline</b>' } }, { site: 'https://keepplain.com', signedIn: true, busy: false });
    assert.match(failed, /&lt;b&gt;offline/);
});

test('Codex: its plans, its model families and its name where a window is missing', () => {
    assert.equal(planName('codex', 'plus'), 'Plus');
    assert.equal(planName('codex', 'self_serve_business_prolite'), 'self serve business prolite');
    assert.equal(planName('claude', 'max_20x'), 'Max 20x');
    assert.equal(planName('claude', null), 'Plan unknown');
    assert.match(windowHtml('Five-hour window', { enough: false, intervals: 1 }, 'codex'), /ordinary work in Codex/);
    const html = windowHtml('Weekly window', { ...fitted, families: { error: 0.05, weights: { sol: { relative: 1, low: 0.9, high: 1.1, share: 0.6, thin: false }, terra: { relative: 0.5, low: 0.4, high: 0.6, share: 0.4, thin: false } } } }, 'codex');
    assert.match(html, /Sol<\/span>/);
    assert.match(html, /Terra<\/span>/);
});

test('a window says how many stale samples were left out, and takes a fall without a reset time as a reset', () => {
    const html = windowHtml('Weekly window', { ...fitted, falls: 1, stale: 3 }, 'claude', { open: true });
    assert.match(html, /fell 1 time\(s\) where no reset time came with it/);
    assert.match(html, /3 sample\(s\) lower than one before them were left out/);
    assert.doesNotMatch(html, /may roll/);
});

test('Дополнение 15: a window’s bar is attention from 75 %, an error from 95 %, said in words too', () => {
    assert.equal(meterLevel(74.9), null);
    assert.equal(meterLevel(75), 'warn');
    assert.equal(meterLevel(94.9), 'warn');
    assert.equal(meterLevel(95), 'bad');
    assert.equal(meterLevel(null), null);
    const html = nowHtml({ week: [80, NOW / 1000 + 86400], fiveHour: [97, NOW / 1000 + 3600] }, NOW);
    assert.match(html, /80%<span class="badge warn">Close to the limit<\/span><\/div><div class="lm-meter warn">/);
    assert.match(html, /97%<span class="badge danger">At the limit<\/span><\/div><div class="lm-meter bad">/);
    assert.match(nowHtml({ week: [40, NOW / 1000 + 86400], fiveHour: null }, NOW), /40%<\/div><div class="lm-meter">/);
    const css = readFileSync(new URL('../src/renderer/style.css', import.meta.url), 'utf8');
    assert.match(css, /\.lm-meter\.warn > span:first-child \{\s*background: var\(--warn\);/);
    assert.match(css, /\.lm-meter\.bad > span:first-child \{\s*background: var\(--danger\);/);
});
