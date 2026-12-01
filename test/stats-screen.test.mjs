// Statistics (Дополнение 18), from its requirements: one quiet line of what is not in the figures; the chart's axis of
// even steps, a small day still seen, the scale kept; a row's share of the cost, not of the tokens; the tables sorted
// by a click, no price last; the prices' state in one line, with no answer's code; a day, an agent or a project to
// Sessions with that filter.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MIN_BAR, barShare, costShare, kinds, niceScale, priceStatus, quietLine, sessionsPeriod, sortRows } from '../src/renderer/stats-view.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');

test('one quiet line by the figures: the figures still grow, tokens with no price are not in the cost', () => {
    assert.equal(quietLine({ tokens: 10, unpriced: 0 }), null);
    assert.equal(quietLine({ unpriced: 0 }, { going: true }), 'Partial data: indexing goes on');
    assert.equal(quietLine({ unpriced: 22_190_327 }), '22.2M tokens of models with no price are not in the cost');
    assert.equal(quietLine({ unpriced: 4_200 }, { going: true }), 'Partial data: indexing goes on · 4.2K tokens of models with no price are not in the cost');
});

test('the days’ axis has 4 even round steps; a day too small to see is drawn at the least height, the scale kept', () => {
    assert.deepEqual(niceScale(811.18), { top: 1000, ticks: [0, 250, 500, 750, 1000] });
    assert.deepEqual(niceScale(3_900_000_000).ticks, [0, 1e9, 2e9, 3e9, 4e9]);
    assert.deepEqual(niceScale(70), { top: 80, ticks: [0, 20, 40, 60, 80] });
    assert.deepEqual(niceScale(0), { top: 1, ticks: [0, 0.25, 0.5, 0.75, 1] });
    assert.deepEqual(barShare(500, 1000), { share: 0.5, raised: false });
    assert.deepEqual(barShare(11.35, 1000), { share: MIN_BAR, raised: true }, 'seen, and said to be raised');
    assert.deepEqual(barShare(0, 1000), { share: 0, raised: false }, 'a day of none has no bar');
    assert.equal(barShare(999, 1000).share, 0.999, 'the others as the scale says');
    const screen = read('screens/stats.js');
    assert.match(screen, /const scale = niceScale\(Math\.max\(\.\.\.days\.map\(value\), 0\)\);/);
    assert.match(screen, /const b = barShare\(value\(d\), scale\.top\);/);
    assert.match(screen, /dayTip\(d, \{ date: dateWords\(d\.date\), cost, part, tokensText: tokens\(d\.tokens\), raised: b\.raised \}\)/);
    assert.match(read('stats-view.js'), /\$\{raised \? ' · too small to see at this scale: drawn at the least height' : ''\}/);
});

test('a row’s share is of the cost, not of the tokens: cache reads are most tokens and little money', () => {
    const total = { tokens: 1000, usd: 100 };
    assert.equal(costShare({ tokens: 900, usd: 10 }, total), 0.1);
    assert.equal(costShare({ tokens: 100, usd: 90 }, total), 0.9);
    assert.equal(costShare({ tokens: 5, usd: null }, total), null, 'no price: no share');
    assert.equal(costShare({ tokens: 5, usd: 1 }, { usd: 0 }), null);
    // The kinds of tokens are shares of the tokens, and say they are not of the cost.
    const k = kinds({ input: 1, cache_read: 978, output: 4, cache_write: 17, cache_write_5m: 7, cache_write_1h: 10 });
    assert.equal(k.find((x) => x.id === 'cache_read').share, 0.978);
    assert.match(read('screens/stats.js'), /A share of the tokens is not a share of the cost: cache reads are most of the tokens and the cheapest kind\./);
});

test('a table sorts by the column clicked, again the other way; no price stays last', () => {
    const rows = [{ name: 'B', tokens: 5, usd: 2 }, { name: 'A', tokens: 9, usd: null }, { name: 'C', tokens: 1, usd: 7 }];
    assert.deepEqual(sortRows(rows).map((r) => r.name), ['B', 'A', 'C'], 'none: as the program gives them');
    assert.deepEqual(sortRows(rows, 'cost', 'desc').map((r) => r.name), ['C', 'B', 'A']);
    assert.deepEqual(sortRows(rows, 'cost', 'asc').map((r) => r.name), ['B', 'C', 'A']);
    assert.deepEqual(sortRows(rows, 'tokens', 'desc').map((r) => r.name), ['A', 'B', 'C']);
    assert.deepEqual(sortRows(rows, 'name', 'asc').map((r) => r.name), ['A', 'B', 'C']);
    assert.deepEqual(rows.map((r) => r.name), ['B', 'A', 'C'], 'the answer itself is left as it came');
});

test('the prices’ state is one line, with no address and no answer’s code; the details hold them', () => {
    const failed = { from: 'saved', version: '2026-11-28', online: true, fetched_at: 1, failed: { at: 1, site: 'http://127.0.0.1:9', error: 'the site answered 404' }, failed_at: 1 };
    const line = priceStatus(failed).line;
    assert.equal(line, 'Prices as of 28 Nov 2026 · the price service did not answer, using the saved table');
    assert.doesNotMatch(line, /404|127\.0\.0\.1|http/);
    assert.equal(priceStatus({ ...failed, online: false }).line, 'Prices as of 28 Nov 2026 · asking the site is off, using the saved table');
    assert.equal(priceStatus({ from: 'built_in', version: '2026-11-28' }).line, 'Prices as of 28 Nov 2026 · the site not asked yet, using the table that came with KeepPlain');
    assert.match(priceStatus({ from: 'site', version: '2026-11-28', checked_at: Date.UTC(2026, 10, 30, 12) }).line, /^Prices as of 28 Nov 2026 · checked 30 Nov 2026/);
    // The switch and what the request carries are in Settings.
    assert.match(read('screens/settings.js'), /\$\{pricesSettingsHtml\(\)\}/);
    assert.doesNotMatch(read('screens/stats.js'), /data-action="(stx|prices)-online"/);
});

test('a day, an agent or a project opens Sessions with that filter and the period', () => {
    const now = new Date(2026, 11, 1, 10);
    assert.deepEqual(sessionsPeriod('30', { day: '2026-11-16' }), { period: 'range', from: '2026-11-16', to: '2026-11-16' });
    assert.deepEqual(sessionsPeriod('7'), { period: '7d', from: '', to: '' });
    assert.deepEqual(sessionsPeriod('30'), { period: '30d', from: '', to: '' });
    assert.deepEqual(sessionsPeriod('90', { now }), { period: 'range', from: '2026-09-03', to: '2026-12-01' });
    assert.deepEqual(sessionsPeriod('all'), { period: 'any', from: '', to: '' });
    const screen = read('screens/stats.js');
    assert.match(screen, /'stx-day': \(el\) => toSessions\(\{ day: el\.dataset\.date \}\)/);
    assert.match(screen, /'stx-project-sessions': \(el\) => toSessions\(\{ project: el\.dataset\.id \}\)/);
    assert.match(read('screens/sessions.js'), /export function openSessionsWith\(filters = \{\}\) \{\s*Object\.assign\(ix, NO_FILTERS, filters/);
});
