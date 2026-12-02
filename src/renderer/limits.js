// The Plan limits screen's HTML (app.js viewLimits): `keepplain limits status --json` and `limits fit --json`, shown
// as numbers and bars. Pure functions of their arguments; everything shown is escaped. Bars carry their length in
// data-grow (the window's CSP forbids inline styles; render() sets them).

import { LOCALE } from './lib/html.js';
import { momentText } from './lib/dates.js';
import { exactHtml, goesShort } from './settings-view.js';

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

// Under ten cents with three places: a reading of cents ($0.025) is not rounded to $0.03 against its spread.
export const money = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v >= 100 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${v.toFixed(v > 0 && v < 0.1 ? 3 : 2)}`);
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
 * How good the estimate is, by the fit's own figures (Дополнение 26, the owner's thresholds; the one place of them):
 * good, from QUALITY.steps steps with a typical miss below QUALITY.good; rough, as many steps with a miss from
 * QUALITY.good to QUALITY.rough; early, fewer steps, a wider miss or none known; not enough data with no fit yet.
 * {word, miss}: miss, the typical miss (0 to 1) or null.
 */
export const QUALITY = { steps: 24, good: 0.15, rough: 0.35 };
export function quality(w) {
    if (!w?.enough) return { word: 'not enough data', miss: null };
    const m = Number(w.m0?.error);
    const miss = Number.isFinite(m) ? m : null;
    const enoughSteps = Number(w.kept) >= QUALITY.steps;
    const word = !enoughSteps || miss === null || miss > QUALITY.rough ? 'early' : miss < QUALITY.good ? 'good' : 'rough';

    return { word, miss };
}

/** The typical miss beside the word: whole percents, a tenth where the whole one would land on a threshold. */
export function missText(miss) {
    const whole = Math.round(miss * 100);
    const edge = [QUALITY.good, QUALITY.rough].some((t) => whole === Math.round(t * 100)) && Math.abs(miss * 100 - whole) > 1e-9;

    return edge ? `${(miss * 100).toFixed(1)}%` : `${whole}%`;
}

/** How the word is given, one line of "How this is calculated". */
export const qualityLine = () => {
    const p = (v) => `${Math.round(v * 100)}%`;
    return `Estimate: good from ${QUALITY.steps} steps with a typical miss below ${p(QUALITY.good)}; rough with a miss from ${p(QUALITY.good)} to ${p(QUALITY.rough)}; early with fewer steps or a wider miss.`;
};

/**
 * A weight's place on the chart: the mean of your mix (1.00) in the middle, a quarter of it at the left end, four times
 * it at the right (each step twice the one before: 0.5 as far left as 2 is right). 0 to 1.
 */
export const weightPlace = (r) => {
    const v = Number(r);
    if (!Number.isFinite(v) || v <= 0) return 0;

    return (Math.min(2, Math.max(-2, Math.log2(v))) + 2) / 4;
};

/**
 * A weight in words, where it is told apart from the mean of your mix (its spread does not reach 1.00): "Fable counts
 * about 1.8× the mean of your mix against this limit". Thin (too little of the spend to tell) or not told apart: null.
 */
export function weightWords(label, v, first = true) {
    if (!v || v.thin || !Number.isFinite(v.relative)) return null;
    if (!(Number(v.low) > 1 || Number(v.high) < 1)) return null;
    const times = v.relative >= 10 ? Math.round(v.relative) : Number(v.relative.toFixed(1));

    // "Cache reads count …", "Output counts …".
    const many = /s$/.test(label);

    return first ? `${label} ${many ? 'count' : 'counts'} about ${times}× the mean of your mix against this limit` : `${label} about ${times}×`;
}

/**
 * One weight: its bar from the middle (1.00, the mean of your mix) toward less or more, its spread under it, its figure;
 * a model's own 1% beside it (the price over its weight: what 1% of work by that model alone takes); thin: grey.
 */
function weightRow(label, v, price = null) {
    if (v.thin) return `<div class="lm-weight thin"><span>${esc(label)}</span><span class="lm-dev none" aria-hidden="true"></span><span class="small faint">too little to tell</span></div>`;
    const at = weightPlace(v.relative);
    const lo = weightPlace(v.low);
    const hi = weightPlace(v.high);
    const from = Math.min(at, 0.5);
    const to = Math.max(at, 0.5);
    const g = (x) => Math.max(0, x).toFixed(4);
    const less = v.relative < 1;
    const own = price !== null && v.relative > 0 ? ` <span class="faint">· 1% of its work ≈ ${esc(money(price / v.relative))}</span>` : '';

    return `<div class="lm-weight"><span>${esc(label)}</span>
        <span class="lm-dev" role="img" aria-label="${esc(`${label}: ${v.relative.toFixed(2)} of the mean of your mix, from ${Number(v.low).toFixed(2)} to ${Number(v.high).toFixed(2)}`)}">
            <span class="lm-dev-bar ${less ? 'less' : 'more'}"><span data-grow="${g(from)}"></span><span class="fill" data-grow="${g(to - from)}"></span><span data-grow="${g(1 - to)}"></span></span>
            <span class="lm-dev-spread"><span data-grow="${g(lo)}"></span><span class="fill" data-grow="${g(hi - lo)}"></span><span data-grow="${g(1 - hi)}"></span></span>
        </span>
        <span class="mono small">${v.relative.toFixed(2)} <span class="faint">${Number(v.low).toFixed(2)}–${Number(v.high).toFixed(2)}</span>${own}</span></div>`;
}

/** The weights of one part (kinds or models) against their mean at your mix; $price: a model's own 1% beside it. */
function partHtml(title, part, names, price = null) {
    if (!part) return '';
    const shown = Object.entries(names).filter(([id]) => part.weights[id]);
    const words = shown.map(([id, label]) => [label, part.weights[id]]).filter(([label, v]) => weightWords(label, v)).map(([label, v], i) => weightWords(label, v, i === 0));

    return `<div class="lm-part"><div class="lm-part-head small muted"><span>${title}</span><span class="lm-scale faint" aria-hidden="true"><span>counts less</span><span>your mix</span><span>counts more</span></span></div>
        ${shown.map(([id, label]) => weightRow(label, part.weights[id], price)).join('')}
        ${words.length ? `<p class="small m0 lm-words">${esc(words.join(', '))}.</p>` : ''}</div>`;
}

/**
 * The models' weights the steps were read with (fit models: {family: relative}), "Fable 1.84, Opus 0.73"; null: ''. A
 * model too little of whose work ran here to tell its weight (families.weights[f].thin) is read at its list price, as 1:
 * said so, not as a weight the plan was found to give it.
 */
export function modelWeights(models, families = null) {
    const all = Object.entries(models ?? {});
    const thin = (f) => Boolean(families?.weights?.[f]?.thin);
    const told = all.filter(([f]) => !thin(f)).map(([f, v]) => `${MODELS[f] ?? f} ${Number(v).toFixed(2)}`);
    const rest = all.filter(([f]) => thin(f)).map(([f]) => MODELS[f] ?? f);
    const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

    return [...told, ...(rest.length ? [`${list(rest)} at list price: too little of ${rest.length > 1 ? 'them' : 'it'} to tell`] : [])].join(', ');
}

/** The steps a fit needs before it is tried (fit.mjs analyze: fewer than three is few). */
export const FIT_STEPS = 3;

const count = (n, one, many = `${one}s`) => `${Number(n ?? 0).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;

/** The models without a list price the fit names (report.unpriced: model → answers), in words. */
const unpricedNames = (unpriced) => Object.keys(unpriced ?? {}).join(', ');

/**
 * Why a window has no answer yet (fit.mjs analyze, new 1.12.2026: reason, usable, outside, unpricedSteps; Дополнение 23,
 * finding 8: "314 of the steps it needs so far" when none of them could be used), in words, with the usable steps
 * (work on this computer, priced): few (fewer than three steps yet: more work fills it), outside (the percent rose by use
 * elsewhere), unpriced (a list price for the models that ran here would make it; more work with them will not). A fit
 * of a program from before (no reason): its steps, as before. ambiguous has its own card (ambiguousHtml).
 */
export function notEnoughWords(w, name, unpriced = {}) {
    const usable = Number(w?.usable ?? 0);
    const all = Number(w?.intervals ?? 0);
    if (w?.reason === 'outside') {
        const some = usable ? `Only ${usable.toLocaleString('en-US')} of its ${count(all, 'step')} of 1% had work in ${name} on this computer` : `None of its ${count(all, 'step')} of 1% had work in ${name} on this computer`;
        return `${some}; a fit needs ${FIT_STEPS}. The percent rose by use elsewhere (claude.ai, another computer), and the estimate comes from work in ${name} here.`;
    }
    if (w?.reason === 'unpriced') {
        const models = unpricedNames(unpriced);
        return `${count(w.unpricedSteps, 'step')} of 1% had work here only by models without a list price${models ? ` (${models})` : ''}, and ${count(usable, 'step')} with priced work; a fit needs ${FIT_STEPS}. A price for those models would make the estimate; more work with them will not.`;
    }
    if (w?.reason === 'few') return `${count(usable, 'step')} of 1% with work here so far; a fit needs ${FIT_STEPS}. A few days of ordinary work in ${name} will give them.`;
    // A program from before reason (minor 13 of the recheck): as many steps as a fit needs and still none is no matter
    // of days; this program does not say why, and a newer one does.
    if (all >= FIT_STEPS) return `${count(all, 'step')} of 1% so far, and no estimate: this keepplain program does not say why. A newer one does.`;

    return `${count(all, 'step')} of 1% so far. It takes a few days of ordinary work in ${name}.`;
}

/**
 * The steps hold two answers (reason ambiguous): each reading, by the dollars of the work here and step by step, with
 * its spread and its steps; why there are two and what tells them apart. No one number, no quality, no weights.
 */
export function ambiguousHtml(w, name, { share = false } = {}) {
    const r = w.readings ?? {};
    const reading = (label, x) => (x
        ? `<li><strong>${label}: 1% ≈ ${esc(money(x.dollarsPerPercent))}</strong> <span class="muted">(90%: ${esc(money(x.low))} to ${esc(money(x.high))}), from ${esc(count(x.steps, 'step'))} with ${esc(money(x.dollars))} of work</span></li>`
        : '');

    // The models' weights the steps were read with (new 2.12.2026): those models do not explain the two.
    const read = w.models && Object.keys(w.models).length ? `<p class="small muted m0">Read with the plan’s weights of the models (${esc(modelWeights(w.models))}): the models run here do not explain the two.</p>` : '';

    return `<ul class="lm-readings small">${reading('By the dollars of your work here', r.dollars)}${reading('By the steps', r.steps)}</ul>
        ${read}<p class="small muted m0">Either most of the percent rose by use elsewhere (claude.ai, another computer) while you worked here, and then the first is right; or the plan counted much of your work here for little, and then the second. A few days of work in ${name} here, without using the plan elsewhere at the same time, will tell them apart.</p>
        ${share ? '<p class="small faint m0 mt-s">Until there is one answer, your numbers go to the site without a price for this window.</p>' : ''}`;
}

/**
 * One window's fit (fit.mjs analyze, method 3 of 2.12.2026): what 1% of the work here took at API list prices, at the
 * mix of models and kinds that ran (the kept steps' dollars over their rise), its 90% band over the days resampled, and
 * the window at that mix (a hundred of it: true of that price, no more of a typical step's); how good the estimate is;
 * the weights against their mean at the mix, a model's own 1% beside it; how it is calculated, a short line and the whole
 * a click away (open). Without an answer: why (notEnoughWords), or both readings (ambiguousHtml). A program from before
 * (no m0.days: its price was a typical step's, its band over steps) is read as what it is (oldWindowHtml). Not a bill and
 * not a saving: no word says so.
 */
export function windowHtml(title, w, agent = 'claude', { open = false, id = 'w', unpriced = {}, share = false } = {}) {
    const name = AGENT_NAMES[agent] ?? AGENT_NAMES.claude;
    if (w?.absent) return '';
    if (w?.reason === 'ambiguous') {
        return `<div class="card lm-window lm-two"><div class="lm-head"><h2 class="m0">${title}</h2><span class="lm-quality none">No one answer yet</span></div>
            <p class="small m0 mt-s">The steps say two things, and neither is picked.</p>${ambiguousHtml(w, name, { share })}</div>`;
    }
    if (!w?.enough) {
        return `<div class="card"><div class="lm-head"><h2 class="m0">${title}</h2><span class="lm-quality none">No estimate yet</span></div><p class="small muted m0 mt-s">${esc(notEnoughWords(w, name, unpriced))}</p></div>`;
    }
    if (!Number.isInteger(w.m0?.days)) return oldWindowHtml(title, w, agent, { open, id, unpriced });
    const api = API_NAMES[agent] ?? API_NAMES.claude;
    const price = w.m0.dollarsPerPercent;
    const days = Number(w.m0.days);
    // One day: no band (low and high are the price): said so, not drawn as a spread of nothing.
    const band = days > 1 ? `90%: ${money(w.m0.low)} to ${money(w.m0.high)}, over ${count(days, 'day')}` : 'one day so far: the 90% band needs more days';
    const read = w.models && Object.keys(w.models).length ? `, each model’s dollars weighed by how the plan counts that model (${esc(modelWeights(w.models, w.families))})` : '';
    const how = `<ul class="small muted lm-how-list">
        <li>Every few minutes of work, the percent ${name} reports and the tokens of the same minutes are kept on this computer. Each step of 1% is cut where the percent rose.</li>
        <li>Its work here is priced at ${api} list prices${read}${read ? ', fitted on the steps that are plainly work here' : ''}.</li>
        <li>The price is the dollars of the steps that fit over the percent they raised: ${esc(money(price))} from ${esc(count(w.kept, 'step'))}, ${esc(Number(w.risen).toFixed(1))}% in all. That is what 1% took of your work at its mix, and the window is a hundred of it.</li>
        <li>Left out: ${esc(count(w.outside ?? 0, 'step'))} risen by use elsewhere, with no work here; ${esc(w.outliers ?? 0)} far from that price (the plan counted a heavy answer for little, or the percent rose by use elsewhere while little ran here)${w.unpricedSteps ? `; ${esc(w.unpricedSteps)} with work only by models without a list price` : ''}.${w.falls ? ` The percent fell ${esc(w.falls)} time(s) where no reset time came with it: each is taken as a reset.` : ''}${w.stale ? ` ${esc(w.stale)} sample(s) lower than one before them were left out: another session's older answer.` : ''}</li>
        <li>${days > 1 ? `The 90% band comes from resampling whole days: ${esc(count(days, 'day'))} here.` : 'The 90% band comes from resampling whole days, and there is one so far.'} The typical miss is how far a step lands from the price: ${esc(missText(w.m0.error))}.</li>
        <li>The weights of kinds and models are against their mean at your mix, so spread by spend they make 1.00. 1% of one model’s work is the price over its weight.</li>
        ${w.weightSteps && w.kept < w.weightSteps ? `<li>Models and kinds of tokens show from ${esc(w.weightSteps)} steps (${esc(w.kept)} so far): fewer fit noise.</li>` : ''}
        <li>${unpricedLine(unpriced)}</li>
        <li>${esc(qualityLine())}</li>
    </ul>`;
    const whole = 'What the window holds of work like this: a hundred of that 1%. Another mix of models fills it at another price.';

    return `<div class="card lm-window"><div class="lm-head"><h2 class="m0">${title}</h2>${qualityBadge(w)}</div>
        <div class="lm-main">
            <div class="lm-whole"><div class="small muted">1% of your work here</div><div class="lm-huge">≈ ${esc(money(price))}</div><div class="small faint">at ${api} list prices · ${esc(band)}</div></div>
            <div class="lm-side"><div title="${esc(whole)}">The whole window, at this mix of work, ≈ <strong>${esc(money(price * 100))}</strong></div>
                <div class="small faint lm-hundred">${esc(whole)}</div>
                <div>1% ≈ <strong>${esc(tokens(w.tokensPerPercent))}</strong> tokens of this work</div></div>
        </div>
        ${partHtml('Models against their mean at your mix', w.families, MODELS, price)}
        ${partHtml('Kinds of tokens against their mean at your mix', w.kinds, KINDS)}
        ${howHtml(id, open, how)}
    </div>`;
}

const API_NAMES = { claude: 'Claude API', codex: 'OpenAI API' };

/** The quality word with the typical miss, in the card's head. */
function qualityBadge(w) {
    const q = quality(w);

    return `<span class="lm-quality ${q.word}">Estimate: ${esc(q.word)}${q.miss === null ? '' : ` · typical miss ${esc(missText(q.miss))}`}</span>`;
}

/** The models without a list price, one line of "How this is calculated". */
function unpricedLine(unpriced) {
    const left = Object.entries(unpriced ?? {});

    return left.length ? `No list price for ${left.map(([m, n]) => `${esc(m)} (${esc(n)} answers)`).join(', ')}: their tokens count for nothing here.` : 'Every model has a list price, from the same table as Statistics.';
}

/** "How this is calculated" in two layers: a short line always, the whole a click away. */
function howHtml(id, open, whole) {
    return `<p class="small muted m0 lm-how-short">The dollars of the steps that fit, at list prices, over the percent they raised; the band from whole days. <button class="link small lm-how" type="button" data-action="limits-how" data-id="${esc(id)}" aria-expanded="${open}">How this is calculated</button></p>
        ${open ? whole : ''}`;
}

/**
 * A fit of a keepplain program from before method 3 (no m0.days): its price is a typical step's (the middle of the
 * steps' prices), its band over steps (much too narrow), its weights against list price. Shown as that, with what a newer
 * program says instead: no window total (a hundred typical steps is not what the window holds), no weights.
 */
function oldWindowHtml(title, w, agent, { open, id, unpriced }) {
    const name = AGENT_NAMES[agent] ?? AGENT_NAMES.claude;
    const api = API_NAMES[agent] ?? API_NAMES.claude;
    const how = `<ul class="small muted lm-how-list">
        <li>Every few minutes of work, the percent ${name} reports and the tokens of the same minutes are kept on this computer. A rise of the percent is a step; ${esc(count(w.kept, 'step'))} were fitted, ${esc(Number(w.risen).toFixed(1))}% in all.</li>
        <li>This program gives the middle of the steps’ prices: a typical step’s, not what the window holds of your work, and its band is over steps, narrower than the days allow. A newer keepplain program prices your work as a whole, with a band over days, the window at your mix and the weights of models and kinds.</li>
        <li>Left out: ${esc(count(w.outside ?? 0, 'step'))} with no work here (use elsewhere), ${esc(w.outliers ?? 0)} far off${w.unpricedSteps ? `, ${esc(w.unpricedSteps)} with work only by models without a list price` : ''}.</li>
        <li>${unpricedLine(unpriced)}</li>
        <li>${esc(qualityLine())}</li>
    </ul>`;

    return `<div class="card lm-window"><div class="lm-head"><h2 class="m0">${title}</h2>${qualityBadge(w)}</div>
        <div class="lm-main">
            <div class="lm-whole"><div class="small muted">A typical step of 1%</div><div class="lm-huge">≈ ${esc(money(w.m0?.dollarsPerPercent))}</div><div class="small faint">at ${api} list prices · 90% of steps between ${esc(money(w.m0?.low))} and ${esc(money(w.m0?.high))}</div></div>
            <div class="lm-side"><div class="small muted">This keepplain program prices a typical step, not the window. A newer one says what 1% of your work takes and what the window holds of it.</div></div>
        </div>
        <p class="small muted m0 lm-how-short"><button class="link small lm-how" type="button" data-action="limits-how" data-id="${esc(id)}" aria-expanded="${open}">How this is calculated</button></p>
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

/**
 * The sharing card: the switch, when it last went, and the two pages on the site. Not signed in, the switch is off and
 * $signInAsk (the screen's own sign-in, parts/signin.js) says why the account is needed, with its button.
 */
export function shareHtml(status, { site, signedIn, busy, open = false, signInAsk = '' }) {
    const s = status.share ?? {};
    const when = s.sentAt ? `Last sent ${momentText(s.sentAt)}.` : 'Nothing sent yet.';
    const mine = s.url ?? `${site}/limits/mine`;
    // Дополнение 25: one short line, the whole a click away (open: state.exactOpen['limits-share']).
    const full = '<p class="m0">With your sign-in, to your account: the plan, the agent’s version, how many samples and answers, their dates, and the fitted numbers of each window. A window without one answer sends no number; with nothing recorded, nothing is sent. Never a session. The recording starts the sending, so it goes while you work, not only while the app runs.</p>';

    return `<div class="card">
        <div class="setting"><div class="grow"><strong>Send my numbers to KeepPlain once a day</strong>
            ${exactHtml({ id: 'limits-share', esc, open, short: goesShort.limits(new URL(site).host), full })}
            ${signedIn ? `<div class="small muted">${esc(when)}${s.on && s.error ? ` The last try failed: ${esc(s.error)}` : ''}</div>` : ''}</div>
            ${shareSwitchHtml(status, { signedIn, busy })}</div>
        ${signedIn ? '' : signInAsk}
        <div class="row small mt-s"><button class="link" data-action="open" data-url="${esc(mine)}">Your page on ${esc(new URL(site).host)}</button><button class="link" data-action="open" data-url="${esc(`${site}/limits`)}">Everyone's medians by plan</button></div>
    </div>`;
}
