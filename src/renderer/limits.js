// The Plan limits screen's HTML (app.js viewLimits): `keepplain limits status --json` and `limits fit --json`, shown
// as numbers and bars. Pure functions of their arguments; everything shown is escaped. Bars carry their length in
// data-grow (the window's CSP forbids inline styles; render() sets them).

import { LOCALE } from './lib/html.js';
import { momentText } from './lib/dates.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex' };
/** Claude's plans as the plugin names them (limits/cli.mjs planFrom); ChatGPT's as Codex does (plan_type). */
export const PLANS = {
    claude: { pro: 'Pro', max_5x: 'Max 5x', max_20x: 'Max 20x', max: 'Max', ultra: 'Ultra', team: 'Team', enterprise: 'Enterprise' },
    codex: { free: 'Free', go: 'Go', plus: 'Plus', prolite: 'Pro Lite', pro: 'Pro', promax: 'Pro Max', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' },
};
export const planName = (agent, plan) => PLANS[agent]?.[plan] ?? (plan ? plan.replace(/_/g, ' ') : 'Plan unknown');
const KINDS = { input: 'Uncached input', write: 'Cache writes', read: 'Cache reads', output: 'Output' };
const MODELS = { fable: 'Fable', opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', astra: 'Astra', sol: 'Sol', terra: 'Terra', luna: 'Luna', 'gpt-5': 'GPT-5' };

export const money = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v >= 100 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(2)}`);
export const tokens = (v) => (!v ? '—' : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}K`);
const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);

/** "in 3 h 20 min", "in 2 days": when a window resets, from its epoch seconds. */
export function resetsIn(seconds, now = Date.now()) {
    if (!Number.isFinite(seconds)) return '';
    const min = Math.max(0, Math.round((seconds * 1000 - now) / 60_000));
    if (min < 60) return `resets in ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 48) return `resets in ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;

    return `resets in ${Math.round(h / 24)} days`;
}

/**
 * How full a window is, by its percent: attention from 75 %, an error from 95 % (the bar's colour and a word beside it:
 * not by colour alone); below, the bar in the brand's colour.
 */
export const LIMIT_WARN = 75;
export const LIMIT_BAD = 95;
export function meterLevel(percent) {
    const p = Number(percent);
    if (!Number.isFinite(p)) return null;
    return p >= LIMIT_BAD ? 'bad' : p >= LIMIT_WARN ? 'warn' : null;
}
const LEVEL_WORDS = { warn: '<span class="badge warn">Close to the limit</span>', bad: '<span class="badge danger">At the limit</span>' };

/**
 * The windows now, from the last sample ([percent, resets_at]): the percent, its bar coloured by the thresholds, what is
 * left and when it resets. A window the plan has not (the fit found none: absent) is one quiet line.
 */
export function nowHtml(status, now = Date.now(), fit = null) {
    const one = (title, w, absent, none) => {
        if (absent) return `<p class="small faint lm-absent">${none}</p>`;
        if (!w) return `<div class="lm-now"><div class="small muted">${title}</div><div class="lm-big faint">—</div></div>`;
        const level = meterLevel(w[0]);
        const left = Math.max(0, 100 - Number(w[0]));
        const resets = resetsIn(w[1], now);
        return `<div class="lm-now"><div class="small muted">${title}</div><div class="lm-big">${esc(w[0])}%${LEVEL_WORDS[level] ?? ''}</div><div class="lm-meter${level ? ` ${level}` : ''}"><span data-grow="${Math.min(100, Math.max(0, w[0]))}"></span><span data-grow="${left}"></span></div><div class="small muted">${esc(`${Math.round(left)}% left`)}${resets ? ` · ${esc(resets.charAt(0).toUpperCase() + resets.slice(1))}` : ''}</div></div>`;
    };

    return `<div class="lm-grid">${one('This week', status.week, fit?.seven_day?.absent && !status.week, 'No weekly window on this plan')}${one('Five hours', status.fiveHour, fit?.five_hour?.absent && !status.fiveHour, 'No five-hour window on this plan')}</div>`;
}

/**
 * How good the estimate is, by the fit's own figures: not enough data (no fit yet); early, with fewer steps than
 * QUALITY.steps or a typical miss above QUALITY.miss; good. {word, miss}: miss, the typical miss (0 to 1) or null.
 */
export const QUALITY = { steps: 24, miss: 0.3 };
export function quality(w) {
    if (!w?.enough) return { word: 'not enough data', miss: null };
    const miss = Number(w.m0?.error);
    const good = Number(w.kept) >= QUALITY.steps && Number.isFinite(miss) && miss <= QUALITY.miss;

    return { word: good ? 'good' : 'early', miss: Number.isFinite(miss) ? miss : null };
}

/**
 * A weight's place on the chart: the list price (1.00) in the middle, a quarter of it at the left end, four times it at
 * the right (each step twice the one before: 0.5 as far left as 2 is right). 0 to 1.
 */
export const weightPlace = (r) => {
    const v = Number(r);
    if (!Number.isFinite(v) || v <= 0) return 0;

    return (Math.min(2, Math.max(-2, Math.log2(v))) + 2) / 4;
};

/**
 * A weight in words, where it is told apart from the list price (its spread does not reach 1.00): "Fable counts about
 * 1.9× its list price against this limit". Thin (too little of the spend to tell) or as priced: null.
 */
export function weightWords(label, v, first = true) {
    if (!v || v.thin || !Number.isFinite(v.relative)) return null;
    if (!(Number(v.low) > 1 || Number(v.high) < 1)) return null;
    const times = v.relative >= 10 ? Math.round(v.relative) : Number(v.relative.toFixed(1));

    // "Cache reads count … their", "Output counts … its".
    const many = /s$/.test(label);

    return first ? `${label} ${many ? 'count' : 'counts'} about ${times}× ${many ? 'their' : 'its'} list price against this limit` : `${label} about ${times}×`;
}

/** One weight: its bar from the middle (1.00) toward cheaper or dearer, its spread under it, its figure; thin: grey. */
function weightRow(label, v) {
    if (v.thin) return `<div class="lm-weight thin"><span>${esc(label)}</span><span class="lm-dev none" aria-hidden="true"></span><span class="small faint">too little to tell</span></div>`;
    const at = weightPlace(v.relative);
    const lo = weightPlace(v.low);
    const hi = weightPlace(v.high);
    const from = Math.min(at, 0.5);
    const to = Math.max(at, 0.5);
    const g = (x) => Math.max(0, x).toFixed(4);
    const cheaper = v.relative < 1;

    return `<div class="lm-weight"><span>${esc(label)}</span>
        <span class="lm-dev" role="img" aria-label="${esc(`${label}: ${v.relative.toFixed(2)} of its list price, from ${Number(v.low).toFixed(2)} to ${Number(v.high).toFixed(2)}`)}">
            <span class="lm-dev-bar ${cheaper ? 'less' : 'more'}"><span data-grow="${g(from)}"></span><span class="fill" data-grow="${g(to - from)}"></span><span data-grow="${g(1 - to)}"></span></span>
            <span class="lm-dev-spread"><span data-grow="${g(lo)}"></span><span class="fill" data-grow="${g(hi - lo)}"></span><span data-grow="${g(1 - hi)}"></span></span>
        </span>
        <span class="mono small">${v.relative.toFixed(2)} <span class="faint">${Number(v.low).toFixed(2)}–${Number(v.high).toFixed(2)}</span></span></div>`;
}

function partHtml(title, part, names) {
    if (!part) return '';
    const shown = Object.entries(names).filter(([id]) => part.weights[id]);
    const words = shown.map(([id, label]) => [label, part.weights[id]]).filter(([label, v]) => weightWords(label, v)).map(([label, v], i) => weightWords(label, v, i === 0));

    return `<div class="lm-part"><div class="lm-part-head small muted"><span>${title}</span><span class="lm-scale faint" aria-hidden="true"><span>cheaper</span><span>list price</span><span>dearer</span></span></div>
        ${shown.map(([id, label]) => weightRow(label, part.weights[id])).join('')}
        ${words.length ? `<p class="small m0 lm-words">${esc(words.join(', '))}.</p>` : ''}</div>`;
}

/**
 * Why a window has no estimate yet, in words (Дополнение 23, finding 8: "314 of the steps it needs so far" when none of
 * them could be used). Waits for the program's fit to say it: of a window not enough, its usable steps, how many it
 * needs, and why the others are not usable (why: few, elsewhere, unpriced). Not wired yet: windowHtml says what it said
 * until the program gives these.
 */
export function notEnoughWords(w, name) {
    const all = Number(w?.intervals ?? 0);
    const usable = Number(w?.usable ?? 0);
    const needed = Number(w?.needed ?? QUALITY.steps);
    if (w?.why === 'elsewhere') return `None of its ${all.toLocaleString('en-US')} steps can be used yet: in each the plan was used elsewhere (claude.ai, another computer), not by ${name} on this computer. It needs ${needed} steps of work here.`;
    if (w?.why === 'unpriced') return `Its ${usable.toLocaleString('en-US')} steps have no list price: the models used in them are not in the price table, so a percent cannot be priced. Statistics shows which.`;

    return `${usable.toLocaleString('en-US')} of the ${needed} steps it needs so far. It takes a few days of ordinary work in ${name}.`;
}

/**
 * One window's fit (fit.mjs analyze): the whole window and 1% at API list prices, estimated; how good the estimate is;
 * the weights; how it is calculated, a click away (open). Not a bill and not a saving: no word says so.
 */
export function windowHtml(title, w, agent = 'claude', { open = false, id = 'w', unpriced = {} } = {}) {
    const name = AGENT_NAMES[agent] ?? AGENT_NAMES.claude;
    if (w?.absent) return '';
    const q = quality(w);
    const badge = `<span class="lm-quality ${q.word === 'good' ? 'good' : q.word === 'early' ? 'early' : 'none'}">Estimate: ${esc(q.word)}${q.miss === null ? '' : ` · typical miss ${esc(pct(q.miss))}`}</span>`;
    if (!w?.enough) {
        return `<div class="card"><div class="lm-head"><h2 class="m0">${title}</h2>${badge}</div><p class="small muted m0 mt-s">${esc(w?.intervals ?? 0)} of the steps it needs so far. It takes a few days of ordinary work in ${name}.</p></div>`;
    }
    const left = Object.entries(unpriced ?? {});
    const how = `<ul class="small muted lm-how-list">
        <li>Every few minutes of work, the percent ${name} reports and the tokens of the same minutes are kept on this computer. A rise of the percent is a step; ${esc(w.kept)} steps were fitted, ${esc(w.risen.toFixed(1))}% in all.</li>
        <li>1% is the API list price of the tokens a step of 1% took: ${esc(money(w.m0.dollarsPerPercent))}, between ${esc(money(w.m0.low))} and ${esc(money(w.m0.high))} (90% of resamplings). The typical miss is how far a step lands from it: ${esc(pct(w.m0.error))}.</li>
        <li>Left out: ${esc(w.outside ?? 0)} with no work on this computer (use elsewhere), ${esc(w.outliers ?? 0)} far off.${w.falls ? ` The percent fell ${esc(w.falls)} time(s) where no reset time came with it: each is taken as a reset.` : ''}${w.stale ? ` ${esc(w.stale)} sample(s) lower than one before them were left out: another session's older answer.` : ''}</li>
        ${w.weightSteps && w.kept < w.weightSteps ? `<li>Models and kinds of tokens show from ${esc(w.weightSteps)} steps (${esc(w.kept)} so far): fewer fit noise.</li>` : ''}
        <li>${left.length ? `No list price for ${left.map(([m, n]) => `${esc(m)} (${esc(n)} answers)`).join(', ')}: their tokens count for nothing here.` : 'Every model has a list price, from the same table as Statistics.'}</li>
        <li>Estimate: good from ${QUALITY.steps} steps with a typical miss of ${Math.round(QUALITY.miss * 100)}% or less; early below that.</li>
    </ul>`;

    return `<div class="card lm-window"><div class="lm-head"><h2 class="m0">${title}</h2>${badge}</div>
        <div class="lm-main">
            <div class="lm-whole"><div class="small muted">The whole window</div><div class="lm-huge">≈ ${esc(money(w.m0.dollarsPerPercent * 100))}</div><div class="small faint">at API list prices, estimated</div></div>
            <div class="lm-side"><div>1% ≈ <strong>${esc(money(w.m0.dollarsPerPercent))}</strong> <span class="faint">(${esc(money(w.m0.low))}–${esc(money(w.m0.high))})</span></div>
                <div>1% ≈ <strong>${esc(tokens(w.tokensPerPercent))}</strong> tokens at your mix</div></div>
        </div>
        ${partHtml('Models against their list price', w.families, MODELS)}
        ${partHtml('Kinds of tokens against their list price', w.kinds, KINDS)}
        <button class="link small lm-how" type="button" data-action="limits-how" data-id="${esc(id)}" aria-expanded="${open}">How this is calculated</button>
        ${open ? how : ''}
    </div>`;
}

/**
 * The switch that sends the plan's numbers once a day (`keepplain limits share`): one function for Plan limits and
 * Settings' list of what leaves, drawn from the one state (state.limits.status.share), one action (limits-share).
 */
export function shareSwitchHtml(status, { signedIn, busy, label = 'Send my numbers' }) {
    const s = status?.share ?? {};

    return `<label class="switch"><input type="checkbox" aria-label="${esc(label)}" data-action="limits-share" ${s.on ? 'checked' : ''} ${!signedIn || busy || !status ? 'disabled' : ''}><span></span></label>`;
}

/** The sharing card: the switch, when it last went, and the two pages on the site. */
export function shareHtml(status, { site, signedIn, busy }) {
    const s = status.share ?? {};
    const when = s.sentAt ? `Last sent ${momentText(s.sentAt)}.` : 'Nothing sent yet.';
    const mine = s.url ?? `${site}/limits/mine`;

    return `<div class="card">
        <div class="setting"><div class="grow"><strong>Send my numbers to KeepPlain once a day</strong>
            <div class="small muted">Only the fitted numbers, the plan and their dates go to your account, never a session. ${signedIn ? esc(when) : 'Sign in from Home first.'}${s.on && s.error ? ` The last try failed: ${esc(s.error)}` : ''}</div></div>
            ${shareSwitchHtml(status, { signedIn, busy })}</div>
        <div class="row small mt-s"><button class="link" data-action="open" data-url="${esc(mine)}">Your page on ${esc(new URL(site).host)}</button><button class="link" data-action="open" data-url="${esc(`${site}/limits`)}">Everyone's medians by plan</button></div>
    </div>`;
}
