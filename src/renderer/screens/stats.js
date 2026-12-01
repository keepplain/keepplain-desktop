// Statistics: the tokens the agents spent on this computer and their API equivalent (the same tokens at the API's list
// prices: estimated, never what the person paid), for a period (7, 30, 90 days, all time, in this computer's days).
// First the main figures, then the days, then the kinds of tokens and the tables by model, agent and project (sorted by
// a click on a column; a model's price a click away; an agent or a project to its sessions); what the figures could not
// know and where the prices are from, below. Through `keepplain serve`: stats.usage, stats.prices (parts/prices.js).
// Words and figures: ../stats-view.js (Дополнение 18). Its state is state.stats.
import { addIcons, agentName, esc, icon, mark, AGENTS, LOCALE } from '../lib/html.js';
import { dayLongText, dayText } from '../lib/dates.js';
import { render, serve, state } from '../core.js';
import { projectLabel } from '../memory.js';
import { newerHtml } from '../parts/local-index.js';
import { loadPrices, onPricesChanged, pricesLineHtml } from '../parts/prices.js';
import { indexState } from '../setup.js';
import { registerScreen } from '../shell.js';
import { COST_WORDS, PERIODS, allNotes, barShare, costOf, costShare, dayIn, dayTip, familyNote, familyOf, fillDays, kindRows, localZone, longModels, money, niceScale, noteMarks, noteText, priceRows, quietLine, recountText, sessionsPeriod, sortRows, subagentsPart, tokens, tokensFull, usageParams } from '../stats-view.js';
import { openSessionsWith } from './sessions.js';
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
    /** The days drawn by cost or by tokens; the models whose price is open; every project shown. */
    metric: 'usd',
    open: {},
    allProjects: false,
    /** Each table's sort: {key: name | tokens | cost, dir}; none: as the program gives it (the most tokens first). */
    sort: { models: null, agents: null, projects: null },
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
    } else sx.problem = problemOf(r);
    render();
}

/* ---------- what the program says unasked ---------- */

// Another table, or where it is from changed: the costs are read again.
onPricesChanged(() => (here() ? load({ quiet: true }) : (sx.at = 0)));
window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'index.finished') {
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

/** Sessions, with the period on screen (or a day) and what is chosen: an agent, a project. */
function toSessions({ day = null, agent = sx.agent, project = sx.project } = {}) {
    openSessionsWith({ ...sessionsPeriod(sx.period, { day }), agent: agent ?? 'all', project: project ?? null });
}

/* ---------- HTML ---------- */

const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const projectName = (p) => (p ? projectLabel(p) : 'No project');
const periodWords = () => (sx.period === 'all' ? 'all the time the index has' : `the last ${PERIODS.find((p) => p.id === sx.period)?.label}`);
const pct = (share) => (share === null ? '—' : `${(share * 100).toFixed(share > 0 && share < 0.01 ? 2 : 1)}%`);

function costHtml(spend, cls = '') {
    const c = costOf(spend);
    return c.text === 'No price' ? `<span class="stx-noprice ${cls}" title="${esc(c.note)}">No price</span>` : `<span class="${cls}">${esc(c.text)}${c.incomplete ? `<span class="stx-plus" title="${esc(c.note)}">+</span>` : ''}</span>`;
}

/** The title and the period, one line. */
function headHtml() {
    return `<header class="page-head"><div class="grow"><h1>Statistics</h1><p class="sub">The tokens your agents spent on this computer, from the sessions in the index. None of it is sent.</p></div>
        <div class="head-actions">${sx.loading ? '<span class="small muted stx-reading" role="status"><span class="spinner"></span> Reading…</span>' : ''}<div class="pills" role="group" aria-label="Period">${PERIODS.map((p) => `<button id="stx-period-${p.id}" class="${sx.period === p.id ? 'on' : ''}" data-action="stx-period" data-id="${p.id}" aria-pressed="${sx.period === p.id}">${p.label}</button>`).join('')}</div></div></header>`;
}

/** What the figures are narrowed to, each with its way back. */
function chipsHtml() {
    const chips = [['model', 'Model'], ['agent', 'Agent'], ['project', 'Project']]
        .filter(([k]) => sx[k])
        .map(([k, word]) => `<span class="chip stx-chip">${word}: ${esc(sx.labels[k] ?? sx[k])}<button class="stx-x" id="stx-clear-${k}" data-action="stx-clear" data-part="${k}" aria-label="Show every ${word.toLowerCase()} again">${icon('x', 'sm')}</button></span>`)
        .join('');

    return chips ? `<div class="stx-chips">${chips}</div>` : '';
}

/** The main figures: the API equivalent (estimated), the tokens, the sessions; one quiet line of what is not in them. */
function totalsHtml(u) {
    const t = u.total;
    // The sessions counted are those with token counts (Дополнение 23, finding 12: "479 sessions" here, 555 in Sessions
    // for the same days); the others are said under the figures, by agent.
    const s = `${Number(u.sessions) === 1 ? 'session' : 'sessions'} with token counts`;
    const days = sx.period === 'all' ? `${s}, on ${n(u.days.length)} day${u.days.length === 1 ? '' : 's'}` : `${s} in ${periodWords()}`;
    const without = Number(u.without_tokens?.sessions ?? 0);
    const withoutLine = without ? `${n(without)} more ${without === 1 ? 'session' : 'sessions'} of the period have no token counts (${(u.without_tokens.agents ?? []).map((a) => `${a.agent_name} ${n(a.sessions)}`).join(', ')}): not in these figures.` : '';
    const quiet = quietLine(t, { going: indexState(state.local.status) === 'going' });
    const recount = recountText(u.recount_waiting);
    const going = indexState(state.local.status) === 'going' || state.local.busy === 'run';
    const sub = subagentsPart(t);

    return `<section class="card stx-totals" aria-label="In the period">
        <div class="stats">
            <div class="stat stx-cost" title="${esc(COST_WORDS.hint)}"><strong>${costHtml(t)}</strong><span>${esc(COST_WORDS.label)} <span class="badge">${esc(COST_WORDS.badge)}</span></span></div>
            <div class="stat"><strong title="${esc(tokensFull(t.tokens))}">${esc(tokens(t.tokens))}</strong><span>tokens</span></div>
            <div class="stat"><strong>${n(u.sessions)}</strong><span>${esc(days)}</span></div>
        </div>
        ${quiet ? `<p class="small muted stx-quiet">${esc(quiet)}</p>` : ''}
        ${withoutLine ? `<p class="small muted stx-quiet">${esc(withoutLine)}</p>` : ''}
        ${sub ? `<p class="small muted stx-quiet" title="${esc(tokensFull(sub.tokens))}">Of these, ${esc(tokens(sub.tokens))} tokens${sub.cost ? ` (${esc(sub.cost)})` : ''} were spent by subagents of Claude Code sessions, counted in the session that ran them.</p>` : ''}
        ${recount ? `<p class="small muted stx-quiet" title="${esc(recount)}">${n(u.recount_waiting)} sessions wait to be counted again at the price table’s long-prompt threshold. ${going ? '<button class="link" data-action="ix-toggle">See how far it is</button>' : `<button class="link" id="stx-recount" data-action="ix-run" ${state.local.busy ? 'disabled' : ''}>Count them again</button>`}</p>` : ''}
    </section>`;
}

/**
 * The days: a bar each on an axis of 4 even steps, its figures in a tooltip, the empty days in their places. A day too
 * small to see at the scale is drawn at the least height (stats-view.js barShare), its tooltip says so; a click opens
 * its sessions.
 */
function daysHtml(u) {
    const first = sx.period === 'all' ? null : u.period?.since ? dayIn(new Date(u.period.since), u.period.tz ?? localZone()) : null;
    const days = fillDays(u.days, { first, last: sx.period === 'all' ? null : dayIn(new Date(), u.period?.tz ?? localZone()) });
    if (!days.length) return '';
    const byCost = sx.metric === 'usd';
    const value = (d) => Number(byCost ? d.usd ?? 0 : d.tokens ?? 0);
    const scale = niceScale(Math.max(...days.map(value), 0));
    const tick = (v) => (byCost ? `$${v >= 1000 ? `${(v / 1000).toLocaleString('en-US')}K` : v.toLocaleString('en-US')}` : tokens(v));
    const dateWords = (date) => dayLongText(`${date}T12:00:00`);
    const bars = days.map((d) => {
        const b = barShare(value(d), scale.top);
        const cost = d.usd === null ? 'no price' : money(d.usd ?? 0);
        const part = Number(d.unpriced ?? 0) ? ` (without ${tokens(d.unpriced)} tokens of no price)` : '';
        const tip = dayTip(d, { date: dateWords(d.date), cost, part, tokensText: tokens(d.tokens), raised: b.raised });
        return `<button type="button" class="stx-day${d.empty ? ' stx-none' : ''}${b.raised ? ' raised' : ''}" data-action="stx-day" data-date="${esc(d.date)}" data-tip="${esc(tip)}" aria-label="${esc(tip)}"${d.empty ? ' disabled' : ''}><span data-grow="${(1 - b.share).toFixed(4)}"></span><span class="stx-fill" data-grow="${b.share.toFixed(4)}"></span></button>`;
    }).join('');
    const label = (d) => dayText(`${d.date}T12:00:00`, { short: true });
    const mid = days[Math.floor(days.length / 2)];

    return `<section class="card stx-days-card" aria-labelledby="stx-h-days"><div class="card-head"><h2 id="stx-h-days" class="grow">By day</h2>
            <div class="pills sm" role="group" aria-label="Draw the days by"><button id="stx-metric-usd" class="${byCost ? 'on' : ''}" data-action="stx-metric" data-id="usd" aria-pressed="${byCost}">Cost</button><button id="stx-metric-tokens" class="${byCost ? '' : 'on'}" data-action="stx-metric" data-id="tokens" aria-pressed="${!byCost}">Tokens</button></div></div>
        <div class="stx-plot">
            <div class="stx-y small faint" aria-hidden="true">${scale.ticks.map((v, i) => `<span class="y${i}">${esc(tick(v))}</span>`).join('')}</div>
            <div class="stx-chart" role="group" aria-label="${esc(`${days.length} days by ${byCost ? 'API equivalent' : 'tokens'}`)}">
                <div class="stx-lines" aria-hidden="true"><i class="y1"></i><i class="y2"></i><i class="y3"></i><i class="y4"></i></div>
                ${bars}
                <div class="stx-tip small" role="tooltip" hidden></div>
            </div>
            <table class="sr"><caption>By day</caption><thead><tr><th scope="col">Day</th><th scope="col">API equivalent</th><th scope="col">Tokens</th></tr></thead><tbody>${days.filter((d) => !d.empty).map((d) => `<tr><th scope="row">${esc(dateWords(d.date))}</th><td>${esc(d.usd === null ? 'no price' : money(d.usd ?? 0))}</td><td>${esc(tokens(d.tokens))}</td></tr>`).join('')}</tbody></table>
        </div>
        <div class="stx-axis small faint"><span>${esc(label(days[0]))}</span>${days.length > 2 ? `<span>${esc(label(mid))}</span>` : ''}<span>${esc(label(days.at(-1)))}</span></div>
        <p class="small faint m0">Days are this computer’s (${esc(u.period?.tz ?? localZone())}). A day opens its sessions.</p>
    </section>`;
}

/**
 * The kinds of tokens, each with its share of the tokens and (a program of 1.12.2026 on) of the cost beside it: cache
 * reads are most of the tokens and a small part of the cost, which the two columns show at a glance.
 */
function kindsHtml(u) {
    const t = u.total;
    const { byCost, rows } = kindRows(u);
    const long = Number(t.long_tokens ?? 0);
    const whose = longModels(u.models);

    return `<section class="card stx-kinds" aria-labelledby="stx-h-kinds"><div class="card-head"><h2 id="stx-h-kinds" class="grow">Kinds of tokens</h2></div>
        <div class="stx-rows${byCost ? ' stx-by-cost' : ''}"><div class="stx-row stx-kinds-head small muted" aria-hidden="true"><span></span><span class="stx-num">Tokens</span><span class="stx-pct">Of tokens</span>${byCost ? '<span class="stx-pct">Of cost</span>' : ''}</div>${rows.map((r) => `<div class="stx-row" title="${esc(r.hint)}"><span class="stx-name"><span class="stx-dot stx-k-${r.id}" aria-hidden="true"></span>${esc(r.label)}</span><span class="stx-num" title="${esc(tokensFull(r.value))}">${esc(tokens(r.value))}</span><span class="stx-pct small muted" aria-label="${esc(`${pct(r.share)} of the tokens`)}">${pct(r.share)}</span>${byCost ? `<span class="stx-pct small" ${r.costShare === null ? 'title="No price for these tokens"' : `title="${esc(money(r.usd) ?? '')}" aria-label="${esc(`${pct(r.costShare)} of the cost`)}"`}>${r.costShare === null ? 'no price' : pct(r.costShare)}</span>` : ''}
            <span class="stx-mini" aria-hidden="true"><span data-grow="${r.share.toFixed(5)}"></span><span data-grow="${(1 - r.share).toFixed(5)}"></span></span>${byCost ? `<span class="stx-mini stx-mini-cost" aria-hidden="true"><span data-grow="${(r.costShare ?? 0).toFixed(5)}"></span><span data-grow="${(1 - (r.costShare ?? 0)).toFixed(5)}"></span></span>` : ''}</div>`).join('')}</div>
        <p class="small faint m0 mt-s">${byCost ? 'The upper bar is the share of the tokens, the lower one the share of the cost: cache reads are most of the tokens and the cheapest kind.' : 'A share of the tokens is not a share of the cost: cache reads are most of the tokens and the cheapest kind.'} ${long ? `${esc(tokens(long))} tokens were in calls over a model’s long-prompt threshold${whose.length ? ` (${esc(whose.join(', '))})` : ''}, priced at its higher rates.` : ''}</p>
    </section>`;
}

/** A table's head: its columns, each a button that sorts by it (again: the other way). */
function headRow(table, cols) {
    const s = sx.sort[table];
    const th = ([key, label, cls = '']) => {
        if (!key) return `<span class="${cls}">${label}</span>`;
        const on = s?.key === key;
        return `<button type="button" class="stx-th ${cls}${on ? ' on' : ''}" data-action="stx-sort" data-table="${table}" data-key="${key}" aria-sort="${on ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none'}" title="Sort by ${label.toLowerCase()}">${label}${on ? (s.dir === 'asc' ? ' ↑' : ' ↓') : ''}</button>`;
    };

    return `<div class="stx-tr stx-thead">${cols.map(th).join('')}</div>`;
}

/** A row's figures: tokens, API equivalent, its part of the period's cost with a thin bar. */
function figuresHtml(row, total) {
    const share = costShare(row, total);

    return `<span class="stx-num" title="${esc(tokensFull(row.tokens))}">${esc(tokens(row.tokens))}</span><span class="stx-usd">${costHtml(row)}</span>
        <span class="stx-share"><span class="stx-mini" aria-hidden="true"><span data-grow="${(share ?? 0).toFixed(5)}"></span><span data-grow="${(1 - (share ?? 0)).toFixed(5)}"></span></span><span class="small muted">${pct(share)}</span></span>`;
}

const COLS = (first) => [['name', first, 'stx-c-name'], ['tokens', 'Tokens', 'stx-c-num'], ['cost', 'Cost', 'stx-c-num'], [null, 'Share of cost', 'stx-c-share'], [null, '', 'stx-c-act']];

function modelsHtml(u) {
    const rows = sortRows(u.models, sx.sort.models?.key, sx.sort.models?.dir, (m) => m.name ?? m.model).map((m) => {
        const open = Boolean(sx.open[m.model]);
        const family = familyNote(m);
        const entry = familyOf(m);
        const on = sx.model === m.model;
        return `<div class="stx-item${on ? ' on' : ''}">
            <div class="stx-tr">
                <button class="stx-name stx-pick stx-c-name" data-action="stx-model" data-id="${esc(m.model)}" data-label="${esc(m.name ?? m.model)}" aria-pressed="${on}" title="${on ? 'Show every model again' : `Only ${esc(m.name ?? m.model)}: every figure narrowed to it`}"><span>${esc(m.name ?? m.model)}</span>${entry ? `<span class="badge warn stx-family" title="${esc(family)}">Priced as ${esc(entry)}</span>` : ''}${noteMarks(m).map((x) => `<span class="badge stx-note-mark" title="${esc(x.text)}">${esc(x.label)}</span>`).join('')}</button>
                ${figuresHtml(m, u.total)}
                <button class="btn ghost xs stx-c-act stx-pricebtn" data-action="stx-price" data-id="${esc(m.model)}" aria-expanded="${open}" aria-label="The price of ${esc(m.name ?? m.model)}">Price${icon('chevron', 'sm')}</button>
            </div>
            ${open ? `<div class="stx-open"><p class="small faint m0 mono">${esc(m.model)}</p>${priceHtml(m)}${subLine(m)}${family ? `<p class="small muted m0">${esc(family)}</p>` : ''}${(m.notes ?? []).filter((x) => !(family && x === 'priced_by_family')).map((x) => `<p class="small muted m0">${esc(noteText(x))}</p>`).join('')}</div>` : ''}
        </div>`;
    }).join('');

    return `<section class="card stx-models stx-table" aria-labelledby="stx-h-models"><h2 id="stx-h-models">By model</h2>
        ${rows ? `${headRow('models', COLS('Model'))}<div class="stx-list">${rows}</div>` : '<p class="muted small">No model spent tokens.</p>'}</section>`;
}

function subLine(spend) {
    const s = subagentsPart(spend);
    return s ? `<p class="small muted m0">Of which subagents: ${esc(tokens(s.tokens))} tokens${s.cost ? ` (${esc(s.cost)})` : ''}, ${pct(s.share)}</p>` : '';
}

function priceHtml(m) {
    const p = priceRows(m);
    if (!p) return `<p class="small muted m0">The price table has no entry for <span class="mono">${esc(m.model)}</span>: its tokens are counted, its cost is not guessed.</p>`;
    const table = (rows) => `<dl class="stx-price">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;

    return `<div class="stx-price-box"><p class="small muted m0">Per million tokens${p.entry ? `, by the table’s entry <span class="mono">${esc(p.entry)}</span>` : ''}:</p>${table(p.rows)}
        ${p.long ? `<p class="small muted m0">Above ${esc(n(p.long.above))} tokens of prompt (the whole call at these rates):</p>${table(p.long.rows)}` : '<p class="small faint m0">No long-prompt rates: one price at any length.</p>'}</div>`;
}

function agentsHtml(u) {
    const rows = sortRows(u.agents, sx.sort.agents?.key, sx.sort.agents?.dir, (a) => a.agent_name || agentName(a.agent)).map((a) => {
        const name = a.agent_name || agentName(a.agent);
        const on = sx.agent === a.agent;
        return `<div class="stx-tr${on ? ' on' : ''}"><button class="stx-name stx-pick stx-c-name" data-action="stx-agent-sessions" data-id="${esc(a.agent)}" title="${esc(name)}’s sessions of the period">${AGENTS[a.agent] ? mark(a.agent, 'xs') : ''}<span>${esc(name)}</span></button>
            ${figuresHtml(a, u.total)}
            <button class="btn ghost xs stx-c-act" data-action="stx-agent" data-id="${esc(a.agent)}" data-label="${esc(name)}" aria-pressed="${on}" title="${on ? 'Every agent again' : `Every figure here narrowed to ${esc(name)}`}">${on ? 'All agents' : 'Only this'}</button></div>`;
    }).join('');
    const w = u.without_tokens;
    const without = w?.sessions
        ? `<p class="small faint m0 mt-s">${n(w.sessions)} session${w.sessions === 1 ? '' : 's'} of the period have no token counts: ${esc(w.agents.map((a) => `${a.agent_name || agentName(a.agent)} ${n(a.sessions)}`).join(', '))}. Cursor’s files never carry them; another agent’s session gives none when no model answered in it.</p>`
        : '';

    return `<section class="card stx-agents stx-table" aria-labelledby="stx-h-agents"><h2 id="stx-h-agents">By agent</h2>
        ${rows ? `${headRow('agents', COLS('Agent'))}<div class="stx-list">${rows}</div>` : '<p class="muted small">No agent spent tokens.</p>'}${without}</section>`;
}

function projectsHtml(u) {
    const sorted = sortRows(u.projects, sx.sort.projects?.key, sx.sort.projects?.dir, (p) => projectName(p.project));
    const list = sx.allProjects ? sorted : sorted.slice(0, TOP_PROJECTS);
    const rows = list.map((p) => {
        const key = p.project?.key ?? '';
        const name = projectName(p.project);
        const on = Boolean(key) && sx.project === key;
        return `<div class="stx-tr${on ? ' on' : ''}" title="${esc(p.project?.root ?? '')}">${key ? `<button class="stx-name stx-pick stx-c-name" data-action="stx-project-sessions" data-id="${esc(key)}" title="${esc(name)}’s sessions of the period">` : '<span class="stx-name stx-c-name">'}<span>${esc(name)}</span>${key ? '</button>' : '</span>'}
            ${figuresHtml(p, u.total)}
            ${key ? `<button class="btn ghost xs stx-c-act" data-action="stx-project" data-id="${esc(key)}" data-label="${esc(name)}" aria-pressed="${on}" title="${on ? 'Every project again' : `Every figure here narrowed to ${esc(name)}`}">${on ? 'All projects' : 'Only this'}</button>` : '<span class="stx-c-act"></span>'}</div>`;
    }).join('');
    const more = u.projects.length > TOP_PROJECTS
        ? `<button class="link stx-more" id="stx-all-projects" data-action="stx-all-projects" aria-expanded="${sx.allProjects}">${sx.allProjects ? `Show the first ${TOP_PROJECTS}` : `All ${n(u.projects.length)} projects`}</button>`
        : '';

    return `<section class="card stx-projects stx-table" aria-labelledby="stx-h-projects"><h2 id="stx-h-projects">By project</h2>
        ${rows ? `${headRow('projects', COLS('Project'))}<div class="stx-list${sx.allProjects ? ' stx-scroll' : ''}" ${sx.allProjects ? 'data-scroll tabindex="0" aria-label="Every project"' : ''}>${rows}</div>` : '<p class="muted small">No project spent tokens.</p>'}${more}</section>`;
}

/** What the figures could not know: quiet, below the tables. */
function notesHtml(u) {
    // The family said once, naming its models (the program's priced_by_family note says it without them).
    const family = u.models.filter((m) => familyOf(m));
    // A note of models (fast mode, long prompts…) names them: "This model" alone says nothing below the tables.
    const named = (note) => {
        const of = u.models.filter((m) => (m.notes ?? []).includes(note)).map((m) => m.name ?? m.model);
        return of.length ? `${of.join(', ')}: ${noteText(note)}` : noteText(note);
    };
    const notes = allNotes(u).filter((x) => !(family.length && x === 'priced_by_family')).map(named);
    if (family.length) notes.push(`${family.map((m) => m.name ?? m.model).join(', ')} ${family.length === 1 ? 'is' : 'are'} priced as ${family.length === 1 ? 'its' : 'their'} family: the table has no price of ${family.length === 1 ? 'its' : 'their'} own, and the real one may differ.`);
    if (!notes.length) return '';

    return `<div class="stx-notes small muted"><p class="m0"><strong>What these figures could not know</strong></p><ul>${notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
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
    if (sx.problem) return `<div class="page wide stx-page">${headHtml()}${problemHtml()}</div>`;
    const u = sx.usage;
    if (!u) return `<div class="page wide stx-page">${headHtml()}<div class="stats">${'<div class="stat skeleton"></div>'.repeat(3)}</div></div>`;
    if (!Number(u.total.tokens)) {
        const narrowed = sx.model || sx.agent || sx.project;
        return `<div class="page wide stx-page">${headHtml()}${chipsHtml()}
            <div class="empty-state">${icon('chart')}<h2>No tokens in ${esc(periodWords())}${narrowed ? ' for what is chosen' : ''}</h2>
            <p class="muted">${going ? 'Indexing is reading your sessions: their tokens show up as it goes.' : 'No session of the index spent tokens then.'}</p>
            ${sx.period !== 'all' ? '<button class="btn" id="stx-show-all" data-action="stx-period" data-id="all">Show all time</button>' : ''}</div>
            ${u.without_tokens?.sessions ? `<p class="small muted">${n(u.without_tokens.sessions)} sessions of the period have no token counts (${esc(u.without_tokens.agents.map((a) => `${a.agent_name} ${n(a.sessions)}`).join(', '))}).</p>` : ''}
            ${pricesLineHtml(u.prices)}</div>`;
    }

    return `<div class="page wide stx-page">${headHtml()}${chipsHtml()}
        ${totalsHtml(u)}
        ${daysHtml(u)}
        <div class="stx-grid">${kindsHtml(u)}${agentsHtml(u)}</div>
        ${modelsHtml(u)}
        ${projectsHtml(u)}
        ${notesHtml(u)}
        ${pricesLineHtml(u.prices)}
        <p class="small faint">Counted the way keepplain.com counts a session’s tokens; read in ${n(u.ms)} ms.</p>
    </div>`;
}

/* ---------- the chart's tooltip ---------- */

/** The tooltip of the bar under the pointer or the keys: its day's figures, placed over it inside the chart. */
function showTip(bar) {
    const chart = bar?.closest('.stx-chart');
    const tip = chart?.querySelector('.stx-tip');
    if (!tip) return;
    tip.textContent = bar.dataset.tip;
    tip.hidden = false;
    const c = chart.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const left = Math.max(0, Math.min(c.width - tip.offsetWidth, b.left - c.left + b.width / 2 - tip.offsetWidth / 2));
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, b.top - c.top + b.height * (1 - Number(bar.lastElementChild?.dataset.grow ?? 0)) - tip.offsetHeight - 6)}px`;
}
const hideTip = (el) => {
    const tip = el?.closest?.('.stx-chart')?.querySelector('.stx-tip');
    if (tip) tip.hidden = true;
};
for (const type of ['mouseover', 'focusin']) {
    document.addEventListener(type, (e) => {
        const bar = e.target.closest?.('.stx-day');
        if (bar) showTip(bar);
    });
}
for (const type of ['mouseout', 'focusout']) {
    document.addEventListener(type, (e) => {
        if (e.target.closest?.('.stx-day') && !e.relatedTarget?.closest?.('.stx-day')) hideTip(e.target);
    });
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
            'stx-agent-sessions': (el) => toSessions({ agent: el.dataset.id }),
            'stx-project-sessions': (el) => toSessions({ project: el.dataset.id }),
            'stx-day': (el) => toSessions({ day: el.dataset.date }),
            'stx-sort': (el) => {
                const { table, key } = el.dataset;
                const now = sx.sort[table];
                // Names from A, figures from the most; the same column again: the other way.
                const dir = now?.key === key ? (now.dir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc';
                sx.sort[table] = { key, dir };
                render();
            },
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
            'stx-retry': () => {
                sx.problem = null;
                load();
            },
        },
    },
});
