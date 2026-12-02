// Plan limits (Дополнение 18), from its requirements: how good the estimate is, in a word by named thresholds and with
// its typical miss; a weight's distance from the mean of your mix (1.00), less left and more right; the noticeable weights in
// plain words, the thin ones grey with no bar; nothing beyond the program's figures.
import assert from 'node:assert/strict';
import test from 'node:test';
import { QUALITY, quality, weightPlace, weightWords, windowHtml } from '../src/renderer/limits.js';

const w = (over = {}) => ({ enough: true, kept: 308, risen: 309, weightSteps: 12, m0: { dollarsPerPercent: 24.8765, low: 24.18, high: 25.6, days: 21, error: 0.263 }, tokensPerPercent: 57_700_000, outside: 0, outliers: 2, ...over });

// Дополнение 26, the owner's thresholds: good below a 15% miss, rough from 15% to 35%, both from 24 steps; early else.
test('the estimate in a word by its steps and its typical miss: good, rough, early, not enough data', () => {
    assert.deepEqual(QUALITY, { steps: 24, good: 0.15, rough: 0.35 });
    const at = (error, kept = 308) => quality(w({ kept, m0: { ...w().m0, error } })).word;
    assert.equal(at(0.149), 'good');
    assert.equal(at(0.15), 'rough', '15% itself is rough');
    assert.equal(at(0.35), 'rough', '35% itself is rough');
    assert.equal(at(0.351), 'early');
    assert.equal(at(0.23), 'rough');
    assert.equal(at(0.1, 23), 'early', 'fewer steps than 24, however small the miss');
    assert.equal(at(0.1, 24), 'good', '24 steps are enough');
    assert.equal(at(0.23, 23), 'early');
    assert.equal(at(0.23, 24), 'rough');
    assert.equal(quality(w({ m0: { ...w().m0, error: undefined } })).word, 'early', 'no miss known');
    assert.deepEqual(quality(w()), { word: 'rough', miss: 0.263 });
    assert.deepEqual(quality({ enough: false, intervals: 2 }), { word: 'not enough data', miss: null });
    assert.deepEqual(quality(null), { word: 'not enough data', miss: null });
    // The miss beside the word, never seeming to contradict it at a threshold.
    assert.match(windowHtml('Weekly window', w()), /<span class="lm-quality rough">Estimate: rough · typical miss 26%<\/span>/);
    assert.match(windowHtml('Weekly window', w({ m0: { ...w().m0, error: 0.149 } })), /<span class="lm-quality good">Estimate: good · typical miss 14\.9%<\/span>/);
    assert.match(windowHtml('Weekly window', w({ m0: { ...w().m0, error: 0.351 } })), /<span class="lm-quality early">Estimate: early · typical miss 35\.1%<\/span>/);
    assert.match(windowHtml('Weekly window', w({ m0: { ...w().m0, error: 0.15 } })), /Estimate: rough · typical miss 15%</);
    assert.match(windowHtml('Weekly window', w({ kept: 10 })), /<span class="lm-quality early">Estimate: early · typical miss 26%<\/span>/);
    // The thresholds in one line of "How this is calculated", from the same place.
    assert.match(windowHtml('Weekly window', w(), 'claude', { open: true }), /Estimate: good from 24 steps with a typical miss below 15%; rough with a miss from 15% to 35%; early with fewer steps or a wider miss\./);
});

test('a weight’s place: the mean of your mix in the middle, less left, more right, 0.5 as far as 2', () => {
    assert.equal(weightPlace(1), 0.5);
    assert.equal(weightPlace(2), 0.75);
    assert.equal(weightPlace(0.5), 0.25);
    assert.equal(weightPlace(4), 1);
    assert.equal(weightPlace(1218), 1, 'far off: at the end');
    assert.equal(weightPlace(0), 0);
    assert.ok(weightPlace(0.8) < 0.5 && weightPlace(1.92) > 0.5);
});

test('a noticeable weight in plain words, against the mean of your mix; one whose spread takes in 1.00, or thin, says nothing', () => {
    assert.equal(weightWords('Fable', { relative: 1.9188, low: 1.842, high: 1.987, thin: false }), 'Fable counts about 1.9× the mean of your mix against this limit');
    assert.equal(weightWords('Opus', { relative: 0.8007, low: 0.782, high: 0.819, thin: false }, false), 'Opus about 0.8×');
    assert.equal(weightWords('Sonnet', { relative: 1.0159, low: 0.548, high: 1.598, thin: true }), null, 'thin: too little to tell');
    assert.equal(weightWords('Write', { relative: 1.05, low: 0.87, high: 1.22, thin: false }), null, 'its spread takes in 1.00');
    assert.equal(weightWords('Output', { relative: 12.4, low: 11, high: 14, thin: false }), 'Output counts about 12× the mean of your mix against this limit');
    assert.equal(weightWords('Cache writes', { relative: 1.17, low: 1.04, high: 1.3, thin: false }), 'Cache writes count about 1.2× the mean of your mix against this limit');
    const families = { error: 0.1, weights: { fable: { relative: 1.9188, low: 1.842, high: 1.987, share: 0.27, thin: false }, opus: { relative: 0.8007, low: 0.782, high: 0.819, share: 0.71, thin: false }, sonnet: { relative: 1.0159, low: 0.548, high: 1.598, share: 0.015, thin: true } } };
    const html = windowHtml('Weekly window', w({ families }));
    assert.match(html, /<p class="small m0 lm-words">Fable counts about 1\.9× the mean of your mix against this limit, Opus about 0\.8×\.<\/p>/);
    // Fable counts more (to the right of the middle), Opus less (to the left); each with its spread; Sonnet grey, no bar.
    assert.match(html, /aria-label="Fable: 1\.92 of the mean of your mix, from 1\.84 to 1\.99">\s*<span class="lm-dev-bar more"><span data-grow="0\.5000"><\/span><span class="fill" data-grow="0\.2351"><\/span>/);
    assert.match(html, /aria-label="Opus: 0\.80 of the mean of your mix, from 0\.78 to 0\.82">\s*<span class="lm-dev-bar less">/);
    // Its spread under it, from low to high, on the same scale.
    assert.match(html, /<span class="lm-dev-spread"><span data-grow="0\.7203"><\/span><span class="fill" data-grow="0\.0273"><\/span>/);
    // Thin is too little to tell, whatever its figures say.
    assert.equal(weightWords('Haiku', { relative: 15.2, low: 2, high: 75, thin: true }), null);
    assert.match(html, /<div class="lm-weight thin"><span>Sonnet<\/span><span class="lm-dev none" aria-hidden="true"><\/span><span class="small faint">too little to tell<\/span><\/div>/);
});
