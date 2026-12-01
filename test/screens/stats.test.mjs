// Statistics, run as the window runs it (test/dom/app.mjs): the program's figures for the period asked, a bar a day as
// tall as its share, a day opening its sessions, narrowing sent to the program, and the words of a failure.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { recordedAt, result, typicalAnswers } from '../dom/answers.mjs';
import { money } from '../../src/renderer/stats-view.js';
import { periodRange } from '../../src/renderer/sessions-view.js';

async function stats(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('stats');
    return app;
}

/** The days drawn: date, the share the fill takes, and whether it is a day with nothing. */
const bars = (app) => app.$$('.stx-day').map((b) => ({ date: b.dataset.date, fill: Number(b.querySelector('.stx-fill').dataset.grow), space: Number(b.querySelector('span:not(.stx-fill)').dataset.grow), empty: b.disabled }));

test('the last 30 days, as the program counted them: the API equivalent and a bar for each day', async () => {
    const app = await stats();
    const asked = app.calls('stats.usage')[0];
    const now = new Date(recordedAt());
    assert.equal(asked.since, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).toISOString(), 'the 30 days start at midnight 29 days back');
    const u = result('stats.usage');
    assert.match(app.text('.main'), new RegExp(money(u.total.usd).replace(/[$.]/g, '\\$&')));
    const drawn = bars(app);
    assert.equal(drawn.length, 30, 'a bar for each of the 30 days, the empty ones too');
    for (const d of u.days) assert.ok(drawn.some((b) => b.date === d.date && !b.empty), `the day ${d.date} is drawn`);
    app.close();
});

test('the sessions counted are said to be those with token counts, and the others under them (finding 12)', async () => {
    const app = await stats();
    const u = result('stats.usage');
    assert.match(app.text('.stx-totals'), new RegExp(`${u.sessions} sessions with token counts in the last 30 days`));
    const w = u.without_tokens;
    assert.match(app.text('.stx-totals'), new RegExp(`${w.sessions} more sessions of the period have no token counts \\(${w.agents.map((a) => `${a.agent_name} ${a.sessions}`).join(', ')}\\): not in these figures\\.`));
    app.close();
});

test('a day’s bar is as tall as its cost: the costliest day the tallest, a day with nothing no fill', async () => {
    const app = await stats();
    const u = result('stats.usage');
    const drawn = bars(app);
    const top = u.days.reduce((a, b) => (b.usd > a.usd ? b : a));
    const low = u.days.reduce((a, b) => (b.usd < a.usd ? b : a));
    const of = (date) => drawn.find((b) => b.date === date);
    assert.ok(of(top.date).fill > of(low.date).fill, 'the costliest day’s fill is above the cheapest’s');
    assert.equal(Math.max(...drawn.map((b) => b.fill)), of(top.date).fill);
    for (const b of drawn) assert.ok(Math.abs(b.fill + b.space - 1) < 1e-3, 'the fill and the space above it make the whole bar');
    for (const b of drawn.filter((x) => x.empty)) assert.equal(b.fill, 0);
    await app.click('#stx-metric-tokens');
    const byTokens = bars(app);
    const most = u.days.reduce((a, b) => (b.tokens > a.tokens ? b : a));
    assert.equal(Math.max(...byTokens.map((b) => b.fill)), byTokens.find((b) => b.date === most.date).fill, 'by tokens: the day of the most tokens the tallest');
    app.close();
});

test('another period goes to the program; All time asks with no start', async () => {
    const app = await stats();
    await app.click('#stx-period-7');
    const now = new Date(recordedAt());
    assert.equal(app.calls('stats.usage').at(-1).since, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).toISOString());
    await app.click('#stx-period-all');
    assert.equal('since' in app.calls('stats.usage').at(-1), false);
    app.close();
});

test('a day opens Sessions with that day only', async () => {
    const app = await stats();
    const day = result('stats.usage').days.at(-1).date;
    await app.click(`.stx-day[data-date="${day}"]`);
    assert.equal(app.screen(), 'sessions');
    const ask = app.calls('sessions.list').filter((p) => p.tree).at(-1);
    const range = periodRange({ period: 'range', from: day, to: day });
    assert.equal(ask.since, range.since);
    assert.equal(ask.until, range.until);
    app.close();
});

test('narrowed to an agent: the program is asked for it, and the chip takes it back', async () => {
    const app = await stats();
    const agent = app.$('[data-action="stx-agent"]');
    await app.click(agent);
    assert.equal(app.calls('stats.usage').at(-1).agent, agent.dataset.id);
    assert.ok(app.has('#stx-clear-agent'));
    await app.click('#stx-clear-agent');
    assert.equal('agent' in app.calls('stats.usage').at(-1), false);
    app.close();
});

test('nothing spent in the period: says so and offers all time', async () => {
    const answers = typicalAnswers();
    const u = result('stats.usage');
    answers['stats.usage'] = { ...u, total: { ...u.total, tokens: 0, usd: 0 }, days: [], models: [], agents: [], projects: [], kinds: [] };
    const app = await stats(answers);
    assert.match(app.text('.main'), /No tokens in the last 30 days/);
    assert.ok(app.has('#stx-show-all'));
    app.close();
});

test('the program fails: its words and Try again; without the index: what to do', async () => {
    const answers = typicalAnswers();
    answers['stats.usage'] = fail('The index is busy.');
    const app = await stats(answers);
    assert.match(app.text('.main'), /Could not read the statistics The index is busy\./);
    answers['stats.usage'] = result('stats.usage');
    await app.click('#stx-retry');
    assert.equal(bars(app).length, 30);
    app.close();
    const none = typicalAnswers();
    none['stats.usage'] = fail('Not built.', -32005);
    const app2 = await stats(none);
    assert.match(app2.text('.main'), /Your sessions are not indexed yet/);
    app2.close();
});

test('back on Statistics: the period chosen is kept', async () => {
    const app = await stats();
    await app.click('#stx-period-90');
    await app.go('home');
    await app.go('stats');
    assert.equal(app.$('#stx-period-90').getAttribute('aria-pressed'), 'true');
    app.close();
});
