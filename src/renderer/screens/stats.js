// Statistics: the tokens the agents spent on this computer and what they would cost at the API's list prices, for a
// period (7, 30, 90 days, all time, in this computer's days), by day, model, agent and project, each list narrowing the
// rest; the kinds of tokens; each model's price; where the price table is from, checking it now, and the switch that
// lets the program ask the site at all. Through `keepplain serve`: stats.usage, stats.prices (and its notification).
// Words and figures: ../stats-view.js. Its state is state.stats.
import { addIcons, agentName, esc, icon, mark, AGENTS, LOCALE } from '../lib/html.js';
import { render, serve, state, toast } from '../core.js';
import { projectLabel } from '../memory.js';
import { indexNote, newerHtml } from '../parts/local-index.js';
import { indexState } from '../setup.js';
import { registerScreen } from '../shell.js';
import { PERIODS, allNotes, checkedText, costOf, dayIn, familyNote, familyOf, fillDays, kinds, localZone, longModels, money, noteText, priceRows, recountText, sourceText, subagentsPart, tokens, tokensFull, usageParams } from '../stats-view.js';
import './stats.css';

addIcons({
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
});

/** Projects shown before "All N projects". */
const TOP_PROJECTS = 8;
/** While an index run goes and the screen shows, its figures are read again at most this often. */
const GOING_REFRESH_MS = 10_000;

state.stats = {
    period: '30',
    /** The narrowing: a model's id, an agent's id, a project's key; with the words shown for each. */
    model: null,
    agent: null,
    project: null,
    labels: {},
    /** stats.usage's answer for the period and narrowing on screen, and when it was read. */
    usage: null,
    at: 0,
    loading: false,
    /** Why the screen cannot show: {kind: noindex | old | failed, text}. */
    problem: null,
    /** stats.prices's answer ({prices, online, url, asking}); "Check now" out; its outcome; the switch being set. */
    prices: null,
    checking: false,
    checked: null,
    switching: false,
    /** The days drawn by cost or by tokens; the models whose price is open; every project shown. */
    metric: 'usd',
    open: {},
    allProjects: false,
};
const sx = state.stats;
const here = () => state.view === 'stats';

/* ---------- reading ---------- */

const problemOf = (r) => (r.code === -32008 ? { kind: 'newer' } : r.code === -32005 ? { kind: 'noindex' } : r.code === 'old_program' || r.code === -32601 ? { kind: 'old' } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });

let generation = 0;
/** Reads the figures for what is on screen; an answer to an older ask (another period, another narrowing) is dropped. */
async function load({ quiet = false } = {}) {
    const mine = ++generation;
    sx.loading = true;
    if (!quiet) render();
    const r = await serve('stats.usage', usageParams(sx));
    if (mine !== generation) return;
    sx.loading = false;
    sx.at = Date.now();
    if (r.ok) {
        sx.usage = r.result;
        sx.problem = null;
        if (r.result.prices && sx.prices) sx.prices = { ...sx.prices, prices: r.result.prices };
    } else sx.problem = problemOf(r);
    render();
}

async function loadPrices() {
    const r = await serve('stats.prices', {});
    if (r.ok) sx.prices = r.result;
    render();
}

/* ---------- what the program says unasked ---------- */

window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'stats.prices') {
        // Another table, or where it is from changed, or the person's "Check now" was answered: the costs are read again.
        if (sx.prices) sx.prices = { ...sx.prices, prices: params?.prices ?? sx.prices.prices };
        if (sx.checking) {
            sx.checking = false;
            sx.checked = checkedText(params, { locale: LOCALE });
        }
        if (here()) load({ quiet: true });
        else sx.at = 0;
        render();
    } else if (method === 'index.finished') {
        if (params?.run?.scope === 'sessions' && !here()) return;
        if (here()) load({ quiet: true });
        else sx.at = 0;
    } else if (method === 'index.progress' && here() && !sx.loading && Date.now() - sx.at > GOING_REFRESH_MS) {
        load({ quiet: true });
    }
});

/* ---------- the person's choices ---------- */

function narrow(kind, id, label) {
    sx[kind] = sx[kind] === id ? null : id;
    if (sx[kind]) sx.labels[kind] = label;
    sx.open = {};
    sx.allProjects = false;
    load();
}

async function checkNow() {
    if (sx.checking) return;
    sx.checking = true;
    sx.checked = null;
    render();
    const r = await serve('stats.prices', { refresh: true });
    if (!r.ok) {
        sx.checking = false;
        sx.checked = { kind: 'warn', text: `Could not ask: ${r.error}` };
    } else {
        sx.prices = r.result;
        // Not asked (asking is off, or no site): no notification follows.
        if (!r.result.asking) {
            sx.checking = false;
            sx.checked = { kind: 'warn', text: r.result.online ? 'There is no site to ask.' : 'Asking the site is off: switch it on to check.' };
        }
    }
    render();
}

async function setOnline(on) {
    if (sx.switching) return;
    sx.switching = true;
    render();
    const r = await serve('stats.prices', { online: on });
    sx.switching = false;
    if (r.ok) {
        sx.prices = r.result;
        sx.checked = null;
        toast(on ? 'KeepPlain may ask its site for prices' : 'KeepPlain no longer asks its site for prices');
        load({ quiet: true });
    } else {
        toast(r.code === -32001 ? 'This window was started from an agent’s environment: the switch is yours to set in KeepPlain opened on its own.' : `Could not set it: ${r.error}`, 'bad');
    }
    render();
}

/* ---------- HTML ---------- */

const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const projectName = (p) => (p ? projectLabel(p) : 'No project');
const periodWords = () => (sx.period === 'all' ? 'all the time the index has' : `the last ${PERIODS.find((p) => p.id === sx.period)?.label}`);

function costHtml(spend, cls = '') {
    const c = costOf(spend);
    return c.text === 'No price' ? `<span class="stx-noprice ${cls}" title="${esc(c.note)}">No price</span>` : `<span class="${cls}">${esc(c.text)}${c.incomplete ? `<span class="stx-plus" title="${esc(c.note)}">+</span>` : ''}</span>`;
}

function headHtml() {
    return `<header class="page-head"><div class="grow"><h1>Statistics</h1><p class="sub">The tokens your agents spent on this computer, and what they would cost bought from the API. Read from the sessions in the index; none of it is sent.</p></div></header>
        <div class="banner warn stx-listprice" role="note"><span class="dot">${icon('alert', 'sm')}</span><div class="grow"><strong>API list prices, not what you paid</strong>
            <p class="small m0">Each cost here is the provider’s list price for these tokens. On a subscription (Claude Max, ChatGPT Plus or Pro, Cursor) you pay the plan, whatever the same tokens would cost from the API.</p></div></div>`;
}

function toolbarHtml() {
    const chips = [['model', 'Model'], ['agent', 'Agent'], ['project', 'Project']]
        .filter(([k]) => sx[k])
        .map(([k, word]) => `<span class="chip stx-chip">${word}: ${esc(sx.labels[k] ?? sx[k])}<button class="stx-x" id="stx-clear-${k}" data-action="stx-clear" data-part="${k}" aria-label="Show every ${word.toLowerCase()} again">${icon('x', 'sm')}</button></span>`)
        .join('');

    return `<div class="toolbar stx-bar">
        <div class="pills" role="group" aria-label="Period">${PERIODS.map((p) => `<button id="stx-period-${p.id}" class="${sx.period === p.id ? 'on' : ''}" data-action="stx-period" data-id="${p.id}" aria-pressed="${sx.period === p.id}">${p.label}</button>`).join('')}</div>
        ${chips ? `<div class="stx-chips">${chips}</div>` : ''}
        ${sx.loading ? '<span class="spinner" aria-label="Reading"></span>' : ''}
    </div>`;
}

function totalsHtml(u) {
    const t = u.total;
    const c = costOf(t);
    const s = Number(u.sessions) === 1 ? 'session' : 'sessions';
    const days = sx.period === 'all' ? `${s}, on ${n(u.days.length)} day${u.days.length === 1 ? '' : 's'}` : `${s} in ${periodWords()}`;

    return `<section class="card stx-totals" aria-label="In the period">
        <div class="stats">
            <div class="stat stx-cost"><strong>${costHtml(t)}</strong><span>at API list prices</span></div>
            <div class="stat"><strong title="${esc(tokensFull(t.tokens))}">${esc(tokens(t.tokens))}</strong><span>tokens</span></div>
            <div class="stat"><strong>${n(u.sessions)}</strong><span>${esc(days)}</span></div>
        </div>
        ${subsHtml(t)}
        ${c.incomplete ? `<p class="small warn-text stx-incomplete">${icon('alert', 'sm')} Incomplete: ${esc(c.note)}. Their tokens are counted; their cost is not guessed.</p>` : ''}
    </section>`;
}

/**
 * "Of which subagents": the tokens and cost the subagents of Claude Code sessions spent (the Agent tool, workflows),
 * counted with the session that ran them; said once in full under the totals, and as a short line under each model.
 */
function subsHtml(spend, { short = false } = {}) {
    const s = subagentsPart(spend);
    if (!s) return '';
    const pct = `${(s.share * 100).toFixed(s.share < 0.01 ? 2 : 1)}%`;
    const what = `${esc(tokens(s.tokens))} tokens${s.cost ? ` (${esc(s.cost)})` : ''}`;
    if (short) return `<p class="small muted m0 stx-subs" title="${esc(tokensFull(s.tokens))}">${icon('users', 'sm')}Of which subagents: ${what}, ${pct}</p>`;

    return `<p class="small muted stx-subs" title="${esc(tokensFull(s.tokens))}">${icon('users', 'sm')}<span>Of these, ${what}, ${pct} of the tokens, were spent by subagents: the calls your Claude Code sessions made through their subagents (the Agent tool, workflows). They are counted in the session that ran them.</span></p>`;
}

function kindsHtml(u) {
    const t = u.total;
    const rows = kinds(t);
    const long = Number(t.long_tokens ?? 0);
    const whose = longModels(u.models);

    return `<section class="card stx-kinds" aria-labelledby="stx-h-kinds"><h2 id="stx-h-kinds">Kinds of tokens</h2>
        <div class="stx-rows">${rows.map((r) => `<div class="stx-row" title="${esc(r.hint)}"><span class="stx-name"><span class="stx-dot stx-k-${r.id}" aria-hidden="true"></span>${esc(r.label)}</span><span class="stx-num" title="${esc(tokensFull(r.value))}">${esc(tokens(r.value))}</span><span class="stx-pct small muted">${(r.share * 100).toFixed(r.share < 0.01 && r.share > 0 ? 2 : 1)}%</span>
            <span class="stx-mini" aria-hidden="true"><span data-grow="${r.share.toFixed(5)}"></span><span data-grow="${(1 - r.share).toFixed(5)}"></span></span></div>`).join('')}</div>
        <p class="small muted m0 mt-s">${long ? `${esc(tokens(long))} of these tokens (${esc(tokensFull(long))}) were in calls whose prompt was over the model’s long-prompt threshold${whose.length ? `: ${esc(whose.join(', '))}` : ''}. Those calls are priced at the higher rates, their output too.` : 'No call was priced at a model’s higher long-prompt rates.'}</p>
    </section>`;
}

function daysHtml(u) {
    const first = sx.period === 'all' ? null : u.period?.since ? dayIn(new Date(u.period.since), u.period.tz ?? localZone()) : null;
    const days = fillDays(u.days, { first, last: sx.period === 'all' ? null : dayIn(new Date(), u.period?.tz ?? localZone()) });
    if (!days.length) return '';
    const byCost = sx.metric === 'usd';
    const value = (d) => Number(byCost ? d.usd ?? 0 : d.tokens ?? 0);
    const max = Math.max(...days.map(value), 0);
    const top = days.reduce((a, d) => (value(d) > value(a) ? d : a), days[0]);
    const dateWords = (date) => new Date(`${date}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const bars = days.map((d) => {
        const share = max ? value(d) / max : 0;
        const cost = d.usd === null ? 'no price' : money(d.usd ?? 0);
        const part = Number(d.unpriced ?? 0) ? ` (without ${tokens(d.unpriced)} tokens of no price)` : '';
        return `<span class="stx-day${d.empty ? ' stx-none' : ''}" title="${esc(d.empty ? `${dateWords(d.date)}: no tokens` : `${dateWords(d.date)}: ${cost}${part}, ${tokens(d.tokens)} tokens`)}"><span data-grow="${(1 - share).toFixed(4)}"></span><span class="stx-fill" data-grow="${share.toFixed(4)}"></span></span>`;
    }).join('');
    const label = (d) => new Date(`${d.date}T12:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
    const mid = days[Math.floor(days.length / 2)];

    return `<section class="card stx-days-card" aria-labelledby="stx-h-days"><div class="card-head"><h2 id="stx-h-days" class="grow">By day</h2>
            <div class="pills sm" role="group" aria-label="Draw the days by"><button id="stx-metric-usd" class="${byCost ? 'on' : ''}" data-action="stx-metric" data-id="usd" aria-pressed="${byCost}">Cost</button><button id="stx-metric-tokens" class="${byCost ? '' : 'on'}" data-action="stx-metric" data-id="tokens" aria-pressed="${!byCost}">Tokens</button></div></div>
        <div class="stx-chart" role="img" aria-label="${esc(`${days.length} days; the most on ${dateWords(top.date)}: ${byCost ? money(top.usd ?? 0) : `${tokens(top.tokens)} tokens`}`)}">${bars}</div>
        <div class="stx-axis small faint"><span>${esc(label(days[0]))}</span>${days.length > 2 ? `<span>${esc(label(mid))}</span>` : ''}<span>${esc(label(days.at(-1)))}</span></div>
        <p class="small muted m0">The most: ${esc(byCost ? money(top.usd ?? 0) ?? '' : `${tokens(top.tokens)} tokens`)} on ${esc(dateWords(top.date))}. Days are this computer’s (${esc(u.period?.tz ?? localZone())}).</p>
    </section>`;
}

function priceHtml(m) {
    const p = priceRows(m);
    if (!p) return `<p class="small muted m0">The price table has no entry for <span class="mono">${esc(m.model)}</span>: its tokens are counted, its cost is not guessed.</p>`;
    const table = (rows) => `<dl class="stx-price">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

    return `<div class="stx-price-box"><p class="small muted m0">Per million tokens${p.entry ? `, by the table’s entry <span class="mono">${esc(p.entry)}</span>` : ''}:</p>${table(p.rows)}
        ${p.long ? `<p class="small muted m0">Above ${esc(n(p.long.above))} tokens of prompt (the whole call at these rates):</p>${table(p.long.rows)}` : '<p class="small faint m0">No long-prompt rates: one price at any length.</p>'}</div>`;
}

function modelsHtml(u) {
    const all = Number(u.total.tokens) || 1;
    const rows = u.models.map((m) => {
        const open = Boolean(sx.open[m.model]);
        const family = familyNote(m);
        const entry = familyOf(m);
        const share = Number(m.tokens) / all;
        const on = sx.model === m.model;
        return `<div class="stx-item${on ? ' on' : ''}">
            <div class="stx-row">
                <button class="stx-name stx-pick" data-action="stx-model" data-id="${esc(m.model)}" data-label="${esc(m.name ?? m.model)}" aria-pressed="${on}" title="${on ? 'Show every model again' : `Only ${esc(m.name ?? m.model)}: every figure narrowed to it`}"><span>${esc(m.name ?? m.model)}</span>${m.name && m.name !== m.model ? `<span class="mono faint small">${esc(m.model)}</span>` : ''}${entry ? `<span class="badge warn stx-family" title="${esc(family)}">Priced as ${esc(entry)}</span>` : ''}</button>
                <span class="stx-num" title="${esc(tokensFull(m.tokens))}">${esc(tokens(m.tokens))}</span>
                <span class="stx-usd">${costHtml(m)}</span>
                <button class="btn ghost sm stx-pricebtn" data-action="stx-price" data-id="${esc(m.model)}" aria-expanded="${open}" aria-label="The price of ${esc(m.name ?? m.model)}">Price${icon('chevron', 'sm')}</button>
                <span class="stx-mini" aria-hidden="true"><span data-grow="${share.toFixed(5)}"></span><span data-grow="${(1 - share).toFixed(5)}"></span></span>
            </div>
            ${subsHtml(m, { short: true })}
            ${family ? `<p class="small warn-text m0">${icon('alert', 'sm')} ${esc(family)}</p>` : ''}
            ${(m.notes ?? []).map((x) => `<p class="small warn-text m0">${icon('alert', 'sm')} ${esc(noteText(x))}</p>`).join('')}
            ${open ? priceHtml(m) : ''}
        </div>`;
    }).join('');

    return `<section class="card stx-models" aria-labelledby="stx-h-models"><div class="card-head"><h2 id="stx-h-models" class="grow">By model</h2><span class="small muted">Tokens · cost · its price</span></div>
        <div class="stx-list">${rows || '<p class="muted small">No model spent tokens.</p>'}</div></section>`;
}

function agentsHtml(u) {
    const all = Number(u.total.tokens) || 1;
    const rows = u.agents.map((a) => {
        const share = Number(a.tokens) / all;
        const on = sx.agent === a.agent;
        return `<div class="stx-row${on ? ' on' : ''}"><button class="stx-name stx-pick" data-action="stx-agent" data-id="${esc(a.agent)}" data-label="${esc(a.agent_name || agentName(a.agent))}" aria-pressed="${on}">${AGENTS[a.agent] ? mark(a.agent, 'xs') : ''}<span>${esc(a.agent_name || agentName(a.agent))}</span></button>
            <span class="stx-num" title="${esc(tokensFull(a.tokens))}">${esc(tokens(a.tokens))}</span><span class="stx-usd">${costHtml(a)}</span>
            <span class="stx-mini" aria-hidden="true"><span data-grow="${share.toFixed(5)}"></span><span data-grow="${(1 - share).toFixed(5)}"></span></span></div>`;
    }).join('');
    const w = u.without_tokens;
    const without = w?.sessions
        ? `<p class="small muted m0 mt-s">${n(w.sessions)} session${w.sessions === 1 ? '' : 's'} of the period have no token counts: ${esc(w.agents.map((a) => `${a.agent_name || agentName(a.agent)} ${n(a.sessions)}`).join(', '))}. Cursor’s files never carry them; another agent’s session gives none when no model answered in it.</p>`
        : '';

    return `<section class="card stx-agents" aria-labelledby="stx-h-agents"><h2 id="stx-h-agents">By agent</h2><div class="stx-list">${rows || '<p class="muted small">No agent spent tokens.</p>'}</div>${without}</section>`;
}

function projectsHtml(u) {
    const all = Number(u.total.tokens) || 1;
    const list = sx.allProjects ? u.projects : u.projects.slice(0, TOP_PROJECTS);
    const rows = list.map((p) => {
        const key = p.project?.key ?? '';
        const share = Number(p.tokens) / all;
        const on = sx.project === key && key;
        return `<div class="stx-row${on ? ' on' : ''}" title="${esc(p.project?.root ?? '')}">${key ? `<button class="stx-name stx-pick" data-action="stx-project" data-id="${esc(key)}" data-label="${esc(projectName(p.project))}" aria-pressed="${Boolean(on)}">` : '<span class="stx-name">'}<span>${esc(projectName(p.project))}</span>${key ? '</button>' : '</span>'}
            <span class="stx-num" title="${esc(tokensFull(p.tokens))}">${esc(tokens(p.tokens))}</span><span class="stx-usd">${costHtml(p)}</span>
            <span class="stx-mini" aria-hidden="true"><span data-grow="${share.toFixed(5)}"></span><span data-grow="${(1 - share).toFixed(5)}"></span></span></div>`;
    }).join('');
    const more = u.projects.length > TOP_PROJECTS
        ? `<button class="link stx-more" id="stx-all-projects" data-action="stx-all-projects" aria-expanded="${sx.allProjects}">${sx.allProjects ? `Show the ${TOP_PROJECTS} biggest` : `All ${n(u.projects.length)} projects`}</button>`
        : '';

    return `<section class="card stx-projects" aria-labelledby="stx-h-projects"><h2 id="stx-h-projects">By project</h2>
        <div class="stx-list${sx.allProjects ? ' stx-scroll' : ''}" ${sx.allProjects ? 'data-scroll tabindex="0" aria-label="Every project"' : ''}>${rows || '<p class="muted small">No project spent tokens.</p>'}</div>${more}</section>`;
}

function sourceHtml() {
    const p = sx.prices?.prices ?? sx.usage?.prices;
    if (!p) return '';
    const s = sourceText(p, { locale: LOCALE, url: sx.prices?.url });
    const online = sx.prices ? sx.prices.online : p.online;
    const url = sx.prices?.url;
    const refused = state.local.hello?.allowed === false;
    const checked = sx.checked ? `<div class="notice ${sx.checked.kind === 'ok' ? 'ok' : 'warn'}" role="status">${icon(sx.checked.kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(sx.checked.text)}</div></div>` : '';

    return `<section class="card stx-source" aria-labelledby="stx-h-source">
        <div class="card-head"><div class="grow"><h2 id="stx-h-source">${icon(s.kind === 'site' ? 'check' : 'alert', 'sm')}${esc(s.title)}</h2><p class="small muted">${esc(s.detail)}</p></div>
            <button class="btn sm" id="stx-check" data-action="stx-check" ${sx.checking || !online ? 'disabled' : ''}>${sx.checking ? '<span class="spinner"></span> Checking…' : 'Check now'}</button></div>
        ${checked}
        <div class="setting stx-online"><div class="grow"><strong>Ask KeepPlain’s site for prices</strong>
            <div class="small muted">Every three hours, and when you press Check now, the program asks ${url ? `<span class="mono">${esc(url)}</span>` : 'the site'} for the table: a plain GET with no token, nothing about you or your sessions. The site sees only your computer’s address. Off, the costs use the table last saved, or the program’s own.${refused ? ' This window was started from an agent’s environment: the switch is yours to set in KeepPlain opened on its own.' : ''}</div></div>
            <label class="switch"><input type="checkbox" id="stx-online" aria-label="Ask KeepPlain’s site for prices" data-action="stx-online" ${online ? 'checked' : ''} ${sx.switching || refused ? 'disabled' : ''}><span></span></label></div>
    </section>`;
}

function notesHtml(u) {
    const notes = allNotes(u).map(noteText);
    const family = u.models.filter((m) => familyOf(m));
    if (family.length) notes.push(`${family.map((m) => m.name ?? m.model).join(', ')} ${family.length === 1 ? 'is' : 'are'} priced as ${family.length === 1 ? 'its' : 'their'} family: the table has no price of ${family.length === 1 ? 'its' : 'their'} own, and the real one may differ.`);
    if (!notes.length) return '';

    return `<div class="notice warn stx-notes" role="note">${icon('alert', 'sm')}<div class="grow"><strong>What these figures could not know</strong><ul>${notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>`;
}

/** Sessions counted at an old long-prompt threshold (stats.usage.recount_waiting): what it means, and the run that counts them again. */
function recountHtml(u) {
    const text = recountText(u.recount_waiting);
    if (!text) return '';
    const going = indexState(state.local.status) === 'going' || state.local.busy === 'run';

    return `<div class="banner warn stx-recount" role="status"><span class="dot">${icon('refresh', 'sm')}</span><div class="grow"><strong>Some costs wait to be counted again</strong><p class="small m0">${esc(text)}</p></div>
        ${going ? '<button class="btn" data-action="ix-toggle">See how far it is</button>' : `<button class="btn" id="stx-recount" data-action="ix-run" ${state.local.busy ? 'disabled' : ''}>Count them again</button>`}</div>`;
}

function problemHtml() {
    const p = sx.problem;
    if (p.kind === 'newer' || state.local.status?.newer) return newerHtml();
    const going = indexState(state.local.status) === 'going';
    if (p.kind === 'noindex') {
        const refused = !going && state.local.hello?.allowed === false;
        return `<div class="card ix-problem">${icon('disk')}<div class="grow"><h2>${going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet'}</h2>
            <p class="muted">${going ? 'The tokens are counted from the index: the figures show here once the first indexing is done. It goes on in the background.' : `The tokens and their cost are counted from the index of your sessions on this computer. None of it leaves it.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`}</p></div>
            ${going ? '<button class="btn" data-action="ix-toggle">See how far it is</button>' : refused ? '' : '<button class="btn primary" data-action="ix-index">Index my sessions</button>'}</div>`;
    }
    if (p.kind === 'old') {
        return `<div class="card ix-problem">${icon('download')}<div class="grow"><h2>Statistics need a newer KeepPlain</h2><p class="muted">The keepplain program on this computer cannot count tokens and their cost yet. Restart the app after it updates, or run <code>keepplain update</code>.</p></div><button class="btn" data-action="ix-update">Check for updates</button></div>`;
    }

    return `<div class="empty-state">${icon('alert')}<h2>Could not read the statistics</h2><p class="muted">${esc(p.text)}</p><button class="btn primary" id="stx-retry" data-action="stx-retry">Try again</button></div>`;
}

function viewStats() {
    const going = indexState(state.local.status) === 'going';
    const note = indexNote('The figures grow as it reads: they are not complete until it is done.');
    if (sx.problem) return `<div class="page stx-page">${headHtml()}${note}${problemHtml()}</div>`;
    const u = sx.usage;
    if (!u) return `<div class="page stx-page">${headHtml()}${note}${toolbarHtml()}<div class="stats">${'<div class="stat skeleton"></div>'.repeat(3)}</div></div>`;
    if (!Number(u.total.tokens)) {
        const narrowed = sx.model || sx.agent || sx.project;
        return `<div class="page stx-page">${headHtml()}${note}${toolbarHtml()}
            <div class="empty-state">${icon('chart')}<h2>No tokens in ${esc(periodWords())}${narrowed ? ' for what is chosen' : ''}</h2>
            <p class="muted">${going ? 'Indexing is reading your sessions: their tokens show up as it goes.' : 'No session of the index spent tokens then.'}</p>
            ${sx.period !== 'all' ? '<button class="btn" id="stx-show-all" data-action="stx-period" data-id="all">Show all time</button>' : ''}</div>
            ${u.without_tokens?.sessions ? `<p class="small muted">${n(u.without_tokens.sessions)} sessions of the period have no token counts (${esc(u.without_tokens.agents.map((a) => `${a.agent_name} ${n(a.sessions)}`).join(', '))}).</p>` : ''}
            ${sourceHtml()}</div>`;
    }

    return `<div class="page stx-page">${headHtml()}${note}${toolbarHtml()}
        ${totalsHtml(u)}
        ${recountHtml(u)}
        ${notesHtml(u)}
        ${daysHtml(u)}
        <div class="stx-grid">${kindsHtml(u)}${agentsHtml(u)}</div>
        ${modelsHtml(u)}
        ${projectsHtml(u)}
        ${sourceHtml()}
        <p class="small faint">Counted the way keepplain.com counts a session’s tokens; read in ${n(u.ms)} ms.</p>
    </div>`;
}

/* ---------- the screen ---------- */

registerScreen({
    id: 'stats',
    nav: { label: 'Statistics', icon: 'chart' },
    view: viewStats,
    enter() {
        load({ quiet: Boolean(sx.usage) });
        loadPrices();
    },
    focus: () => (sx.problem?.kind === 'failed' ? null : load({ quiet: true })),
    actions: {
        click: {
            'stx-period': (el) => {
                sx.period = el.dataset.id;
                load();
            },
            'stx-model': (el) => narrow('model', el.dataset.id, el.dataset.label),
            'stx-agent': (el) => narrow('agent', el.dataset.id, el.dataset.label),
            'stx-project': (el) => narrow('project', el.dataset.id, el.dataset.label),
            'stx-clear': (el) => {
                sx[el.dataset.part] = null;
                load();
            },
            'stx-metric': (el) => {
                sx.metric = el.dataset.id;
                render();
            },
            'stx-price': (el) => {
                sx.open[el.dataset.id] = !sx.open[el.dataset.id];
                render();
            },
            'stx-all-projects': () => {
                sx.allProjects = !sx.allProjects;
                render();
            },
            'stx-check': () => checkNow(),
            'stx-retry': () => {
                sx.problem = null;
                load();
            },
        },
        change: {
            'stx-online': (el) => setOnline(el.checked),
        },
    },
});
