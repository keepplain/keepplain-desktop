// The Statistics screen (src/renderer/stats-view.js, screens/stats.js) from what `keepplain serve`'s stats.usage and
// stats.prices answer, as the plugin's scripts/local/serve.mjs describes them ("Statistics: tokens and cost", 28.11).
// What is checked is the owner's first requirement, honest figures: the screen says plainly they are API list prices,
// not what was paid; a model without a price is "No price", never $0 or a guess, and a total missing some is marked
// incomplete with how many tokens; the notes are said in words; a model's price is shown whole, its long-prompt
// threshold too, and a model priced by its family's entry says so; where the table is from is said for each source;
// the cache written for five minutes, an hour, and of no stated lifetime are apart; a period is the computer's days.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COST_WORDS, NOTES, checkedText, costOf, familyNote, familyOf, fillDays, kinds, longModels, noteText, priceRows, recountText, sourceText, subagentsPart, tokens, usageParams } from '../src/renderer/stats-view.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const spend = (over) => ({ input: 0, cache_write: 0, cache_read: 0, output: 0, tokens: 0, cache_write_5m: 0, cache_write_1h: 0, long_tokens: 0, usd: 0, unpriced: 0, notes: [], ...over });

test('the cost is named what it is: the API equivalent, estimated, at list prices and not what was paid (Дополнение 18)', () => {
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'stats.js'), 'utf8');
    assert.deepEqual(COST_WORDS, { label: 'API equivalent', badge: 'estimated', hint: 'At API list prices, not what you paid' });
    // By the main figure, in its words and its tooltip; no plaque above the screen.
    const totals = screen.slice(screen.indexOf('function totalsHtml'), screen.indexOf('function daysHtml'));
    assert.match(totals, /<div class="stat stx-cost" title="\$\{esc\(COST_WORDS\.hint\)\}"><strong>\$\{costHtml\(t\)\}<\/strong><span>\$\{esc\(COST_WORDS\.label\)\} <span class="badge">\$\{esc\(COST_WORDS\.badge\)\}<\/span>/);
    assert.doesNotMatch(screen, /stx-listprice|banner warn/);
});

test('a model without a price is "No price", never $0 or a guess; a total missing some says so, with how many tokens', () => {
    const none = costOf(spend({ tokens: 22_190_327, unpriced: 22_190_327, usd: null }));
    assert.equal(none.text, 'No price');
    assert.ok(none.incomplete);
    const part = costOf(spend({ tokens: 55_356_132_496, usd: 27866.284942, unpriced: 22_190_327 }));
    assert.equal(part.text, '$27,866.28');
    assert.ok(part.incomplete);
    assert.equal(part.note, 'Without 22,190,327 tokens of models the price table does not have');
    const whole = costOf(spend({ tokens: 1_825_261_325, usd: 1374.77489 }));
    assert.deepEqual(whole, { text: '$1,374.77', incomplete: false, note: '' });
    assert.equal(costOf(spend({ tokens: 10, usd: 0.0004 })).text, '<$0.01');
    assert.equal(tokens(55_356_132_496), '55.4B');
    assert.equal(tokens(837_686_291), '838M');
    assert.equal(tokens(4_206_529), '4.2M');
});

test('the notes are said in words, an unknown one as it is', () => {
    // Every note stats.usage gives (the contract's Spend.notes, with the three of 1.12.2026).
    assert.deepEqual(Object.keys(NOTES).sort(), ['cache_ttl_unknown', 'fast_price_unknown', 'fast_unknown', 'long_context_unknown', 'long_threshold_changed', 'priced_by_family']);
    assert.match(noteText('fast_unknown'), /did not say which calls ran fast: all of them are priced at the normal rates/);
    assert.match(noteText('fast_price_unknown'), /no fast price for this model: they are priced at the normal rates/);
    assert.match(noteText('cache_ttl_unknown'), /without saying for how long: it is priced as five minutes/);
    assert.match(noteText('long_context_unknown'), /do not say which calls passed it: all of them are priced at the lower rates/);
    assert.match(noteText('long_threshold_changed'), /file is gone, so it cannot be counted again/);
    assert.match(noteText('something_new'), /something_new/);
});

test('a model shows its whole price, its long-prompt threshold and rates, and the family entry it is priced by', () => {
    const astra = { model: 'gpt-6-astra', name: 'gpt-6-astra', price_key: 'gpt-6-astra', price: { input: 10, output: 50, cache_read: 1, cache_write_5m: 12.5, cache_write_1h: null, long: { above: 272000, input: 20, output: 75, cache_read: 2, cache_write_5m: 25, cache_write_1h: null } } };
    const p = priceRows(astra);
    assert.deepEqual(p.rows, [['Input', '$10'], ['Output', '$50'], ['Cache read', '$1'], ['Cache write, 5 minutes', '$12.5'], ['Cache write, 1 hour', 'not sold']]);
    assert.equal(p.long.above, 272000);
    assert.deepEqual(p.long.rows[0], ['Input', '$20']);
    assert.equal(priceRows({ model: 'codex-auto-review', price: null }), null);
    // Priced by the family's entry (price_entry): said, with what it means; by its own, or with no price_entry: nothing.
    const opus = { model: 'claude-opus-4-8', price_key: 'claude-opus-4-8', price_entry: 'claude-opus-4', price: astra.price };
    assert.equal(familyOf(opus), 'claude-opus-4');
    assert.equal(familyNote(opus), 'The price table has no price of its own for claude-opus-4-8: it is priced as its family, claude-opus-4. Its real price may differ.');
    assert.equal(priceRows(opus).entry, 'claude-opus-4');
    assert.equal(familyNote({ ...opus, price_entry: 'claude-opus-4-8' }), '');
    assert.equal(familyNote({ ...opus, price_entry: undefined }), '');
    assert.equal(familyNote({ ...opus, price: null, price_entry: null }), '');
    // The program says it (by_family, 1.12.2026): its own key without the date is no family, its word taken over the keys.
    assert.equal(familyOf({ ...opus, by_family: true }), 'claude-opus-4');
    assert.equal(familyOf({ model: 'claude-opus-5-5-20261101', price_key: 'claude-opus-5-5-20261101', price_entry: 'claude-opus-5-5', price: astra.price, by_family: false }), null);
    // The screen says it in the model's own row, not only in its price opened.
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'stats.js'), 'utf8');
    const row = screen.slice(screen.indexOf('function modelsHtml'), screen.indexOf('function agentsHtml'));
    assert.match(row, /entry \? `<span class="badge warn stx-family" title="\$\{esc\(family\)\}">Priced as \$\{esc\(entry\)\}<\/span>`/);
    assert.ok(row.indexOf('stx-family') < row.indexOf('priceHtml(m)'));
});

test('sessions counted at an old long-prompt threshold are said, with the run that counts them again', () => {
    assert.equal(recountText(0), '');
    assert.match(recountText(748), /^748 sessions were counted at another long-prompt threshold than the price table has now: until they are counted again, their cost uses the old split/);
    assert.match(recountText(1), /^1 session was counted/);
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'stats.js'), 'utf8');
    assert.match(screen, /id="stx-recount" data-action="ix-run"/);
    // The long-prompt line names the models whose calls went past it.
    assert.deepEqual(longModels([{ model: 'claude-haiku-5-5', name: 'Haiku 5.5', long_tokens: 58_733_339 }, { model: 'x', long_tokens: 0 }]), ['Haiku 5.5 (58.7M)']);
});

// L3 gate, finding 2: after Check now with no network Settings said "(connect ECONNREFUSED 127.0.0.1:9 (through the proxy …))".
test('Check now that did not reach the site: said as the app says a site it cannot reach; another failure as it is', async () => {
    const { friendly, state } = await import('../src/renderer/core.js');
    state.status = { site: 'http://127.0.0.1:9' };
    const failed = (error) => checkedText({ asked: { asked: true, status: 'failed', error } }, { words: friendly }).text;
    assert.equal(failed('connect ECONNREFUSED 127.0.0.1:9 (through the proxy 127.0.0.1:9)'), "Can't reach 127.0.0.1:9. Check your internet connection and try again. The costs stay at the table you have.");
    // No proxy: the program's runtime says it so.
    assert.equal(failed('Unable to connect. Is the computer able to access the url?'), "Can't reach 127.0.0.1:9. Check your internet connection and try again. The costs stay at the table you have.");
    assert.equal(failed('the site answered 503'), 'The site did not answer (the site answered 503). The costs stay at the table you have.');
    state.status = null;
});

test('where the price table is from is said for each source, and why it is not the site\'s', () => {
    const base = { version: '2026-11-28T13:06:49Z', site: 'http://localhost:8000', fetched_at: 1795877592376, checked_at: 1795878021307, failed_at: null, online: true };
    const site = sourceText({ ...base, from: 'site' });
    assert.equal(site.kind, 'site');
    assert.match(site.title, /^Prices: KeepPlain’s table of 28 Nov 2026$/);
    assert.match(site.detail, /^From localhost:8000, checked 28 Nov 2026/);
    const off = sourceText({ ...base, from: 'saved', online: false });
    assert.match(off.detail, /^Asking the site is off\. The costs use the table localhost:8000 last sent/);
    // The failure as it was: the address asked and what went wrong (PriceSource.failed).
    const url = 'http://127.0.0.1:9/api/v1/pricing';
    const failed = sourceText({ ...base, from: 'saved', failed_at: 1795878044890, failed: { at: 1795878044890, site: 'http://127.0.0.1:9', error: 'Unable to connect. Is the computer able to access the url?' } }, { url });
    assert.match(failed.detail, /^127\.0\.0\.1:9 did not answer on 28 Nov 2026, \d\d:\d\d: Unable to connect\. Is the computer able to access the url\? The costs use the table localhost:8000 last sent/);
    // A table from another address than the one asked now, nothing failed yet.
    assert.match(sourceText({ ...base, from: 'saved' }, { url }).detail, /^It came from localhost:8000; this KeepPlain asks 127\.0\.0\.1:9, which has not sent one yet/);
    // An older program gives failed_at alone: said without an address.
    assert.match(sourceText({ ...base, from: 'saved', failed_at: 1795878044890 }).detail, /^Asking the site for prices last failed on 28 Nov 2026/);
    const own = sourceText({ ...base, from: 'built_in', site: null, fetched_at: null, checked_at: null, failed_at: 1795878118599, failed: { at: 1795878118599, site: 'http://127.0.0.1:9', error: 'the site answered 503' } }, { url });
    assert.equal(own.kind, 'built_in');
    assert.match(own.title, /the program’s own table of 28 Nov 2026/);
    assert.match(own.detail, /^127\.0\.0\.1:9 did not answer on .*: the site answered 503\. The costs use the table that came with KeepPlain/);
    // What leaves for it is told beside the switch: a GET with no token, nothing of the person, the address alone.
    // In Settings now (Дополнение 18): parts/prices.js.
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'parts', 'prices.js'), 'utf8');
    // What the request carries, as the program's table has it (pricing.mjs: Accept, User-Agent keepplain/<version>, the
    // validators of the table it has; no token).
    assert.match(screen, /a plain GET with no sign-in, which carries only the program’s name and version and which table it already has\. The site also sees your computer’s address\./);
});

test('the kinds of tokens: cache written for five minutes, an hour and of no stated lifetime apart; read; output', () => {
    const k = kinds(spend({ input: 10, cache_write: 100, cache_write_5m: 30, cache_write_1h: 50, cache_read: 1000, output: 40 }));
    assert.deepEqual(k.map((r) => [r.id, r.value]), [['input', 10], ['cache_write_5m', 30], ['cache_write_1h', 50], ['cache_write_unknown', 20], ['cache_read', 1000], ['output', 40]]);
    // When every write's lifetime is known (Claude Code), there is no such row.
    assert.ok(!kinds(spend({ cache_write: 80, cache_write_5m: 30, cache_write_1h: 50 })).some((r) => r.id === 'cache_write_unknown'));
});

test('a period is the last N of this computer\'s days, today among them; the empty days keep their places', () => {
    const now = new Date(2026, 10, 28, 18, 5);
    const p = usageParams({ period: '7', model: 'claude-opus-4-8', project: 'abc' }, { now, tz: 'Europe/Moscow' });
    assert.equal(new Date(p.since).getTime(), new Date(2026, 10, 22).getTime());
    assert.deepEqual([p.tz, p.model, p.project, p.agent], ['Europe/Moscow', 'claude-opus-4-8', 'abc', undefined]);
    assert.equal(usageParams({ period: 'all' }, { now, tz: 'UTC' }).since, undefined);
    const days = fillDays([{ date: '2026-11-26', tokens: 5, usd: 1 }, { date: '2026-11-28', tokens: 7, usd: 2 }], { first: '2026-11-25', last: '2026-11-28' });
    assert.deepEqual(days.map((d) => [d.date, d.tokens, Boolean(d.empty)]), [['2026-11-25', 0, true], ['2026-11-26', 5, false], ['2026-11-27', 0, true], ['2026-11-28', 7, false]]);
});

test('of which subagents: the part of the tokens and the cost the subagents of Claude Code sessions spent', () => {
    // stats.usage on the index of 28.11 (schema 10): the total and its subagents.
    const total = { tokens: 63_130_644_368, usd: 32_294.437119, unpriced: 0, subagents: { tokens: 7_669_426_624, usd: 4_617.202565 } };
    const s = subagentsPart(total);
    assert.deepEqual({ tokens: s.tokens, cost: s.cost, share: s.share.toFixed(3) }, { tokens: 7_669_426_624, cost: '$4,617.20', share: '0.121' });
    assert.equal(tokens(s.tokens), '7.7B');
    // Their tokens with no price: counted, the cost not guessed.
    assert.equal(subagentsPart({ tokens: 100, subagents: { tokens: 40, usd: null } }).cost, null);
    // None spent, or a program from before it told them apart: nothing to say.
    assert.equal(subagentsPart({ tokens: 100, subagents: { tokens: 0, usd: 0 } }), null);
    assert.equal(subagentsPart({ tokens: 100 }), null);
});
