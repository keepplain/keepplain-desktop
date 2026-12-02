// The Statistics screen (screens/stats.js) as words and plain data, from what `keepplain serve`'s stats.usage and
// stats.prices answer (the plugin's scripts/local/serve.mjs, "Statistics: tokens and cost"): the periods and what they
// ask for, tokens and dollars written one way, the kinds of tokens, a model's price in words, where the price table is
// from, the notes a figure carries, and the days of a period with the empty ones in their places. The figures are list
// prices, never what the person paid: every text here keeps to that. No DOM: test/stats-view.test.mjs checks it.
import { dayText, momentText } from './lib/dates.js';

const n =(value) => Number(value ?? 0).toLocaleString('en-US');

/* ---------- periods ---------- */

/** The periods offered, the last 7, 30 and 90 of the person's days (today among them), and everything the index has. */
export const PERIODS = [
    { id: '7', days: 7, label: '7 days' },
    { id: '30', days: 30, label: '30 days' },
    { id: '90', days: 90, label: '90 days' },
    { id: 'all', days: null, label: 'All time' },
];

/** This computer's time zone, the one its days are counted in. */
export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * stats.usage's params for a period and the filters: since is the start of the first of the last N days on this
 * computer's clock (tz is this computer's zone, so the program's days are the same days).
 */
export function usageParams({ period = '30', model = null, agent = null, project = null } = {}, { now = new Date(), tz = localZone() } = {}) {
    const p = { tz };
    const days = PERIODS.find((x) => x.id === period)?.days ?? null;
    if (days) {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
        p.since = start.toISOString();
    }
    if (model) p.model = model;
    if (agent) p.agent = agent;
    if (project) p.project = project;

    return p;
}

/* ---------- numbers ---------- */

/** Tokens short: "55.4B", "841.9M", "4.2K", "512". */
export function tokens(value) {
    const v = Math.max(0, Number(value) || 0);
    for (const [unit, size] of [['B', 1e9], ['M', 1e6], ['K', 1e3]]) {
        if (v >= size * 0.9995) {
            const x = v / size;
            return `${x >= 100 ? Math.round(x) : x.toFixed(1).replace(/\.0$/, '')}${unit}`;
        }
    }

    return String(v);
}
export const tokensFull = (value) => `${n(value)} token${Number(value) === 1 ? '' : 's'}`;

/** Dollars: "$27,866.28", "<$0.01", "$0"; null (no price) is not a sum and has no text here. */
export function money(usd) {
    if (usd === null || usd === undefined) return null;
    const v = Number(usd);
    if (v > 0 && v < 0.005) return '<$0.01';

    return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * A Spend's cost for the person: {text, incomplete, note}. No priced token at all: "No price" (never $0). Some tokens
 * without a price: the dollars are a part, said so with how many tokens are not in them.
 */
export function costOf(spend) {
    const unpriced = Number(spend?.unpriced ?? 0);
    const usd = spend?.usd ?? null;
    if (usd === null) return { text: unpriced || Number(spend?.tokens) ? 'No price' : money(0), incomplete: unpriced > 0, note: unpriced ? `${tokens(unpriced)} tokens of models the price table does not have` : '' };
    if (!unpriced) return { text: money(usd), incomplete: false, note: '' };

    return { text: money(usd), incomplete: true, note: `Without ${tokensFull(unpriced)} of models the price table does not have` };
}

/**
 * The part of a Spend (stats.usage's total, a model) Claude Code's subagents spent ({tokens, usd}: usd 0 with none,
 * null when none of it is priced): {tokens, cost, share} to say "of which subagents", or null when they spent none
 * (or a program before 28.11.2026 does not tell). Their tokens are their session's, in its cost.
 */
export function subagentsPart(spend) {
    const sub = spend?.subagents;
    const t = Number(sub?.tokens ?? 0);
    if (!t) return null;
    const all = Number(spend.tokens ?? 0);

    return { tokens: t, cost: sub.usd === null || sub.usd === undefined ? null : money(sub.usd), share: all ? t / all : 0 };
}

/* ---------- kinds of tokens ---------- */

/**
 * The kinds of tokens of a Spend, as rows {id, label, value, hint}: what was not read from the cache, the cache written
 * (for five minutes and an hour apart, where the agent said; the rest of no stated lifetime), read from it, the output.
 */
export function kinds(spend) {
    const s = spend ?? {};
    const write = Number(s.cache_write ?? 0);
    const w5 = Number(s.cache_write_5m ?? 0);
    const w1 = Number(s.cache_write_1h ?? 0);
    const unknown = Math.max(0, write - w5 - w1);
    const rows = [
        { id: 'input', label: 'Input', value: Number(s.input ?? 0), hint: 'Prompt tokens not read from the cache.' },
        { id: 'cache_write_5m', label: 'Cache write, 5 minutes', value: w5, hint: 'Put in the cache to be kept five minutes.' },
        { id: 'cache_write_1h', label: 'Cache write, 1 hour', value: w1, hint: 'Put in the cache to be kept an hour: it costs more to write.' },
    ];
    if (unknown) rows.push({ id: 'cache_write_unknown', label: 'Cache write, lifetime not stated', value: unknown, hint: 'The agent did not say how long (Codex, Pi): priced as five minutes.' });
    rows.push(
        { id: 'cache_read', label: 'Cache read', value: Number(s.cache_read ?? 0), hint: 'Prompt tokens read back from the cache: the cheapest kind.' },
        { id: 'output', label: 'Output', value: Number(s.output ?? 0), hint: 'What the model wrote, its thinking included.' },
    );
    const total = rows.reduce((sum, r) => sum + r.value, 0);

    return rows.map((r) => ({ ...r, share: total ? r.value / total : 0 }));
}

/** The six kinds stats.usage gives (new 1.12.2026), in its order: their words and what each is. */
const KIND_WORDS = {
    input: ['Input', 'Prompt tokens not read from the cache.'],
    cache_write_5m: ['Cache write, 5 minutes', 'Put in the cache to be kept five minutes.'],
    cache_write_1h: ['Cache write, 1 hour', 'Put in the cache to be kept an hour: it costs more to write.'],
    cache_write_unknown: ['Cache write, time not said', 'The agent did not say how long the cache is kept: priced as five minutes.'],
    cache_read: ['Cache read', 'Prompt tokens read back from the cache: the cheapest kind.'],
    output: ['Output', 'What the model wrote, its thinking included.'],
};

/**
 * The kinds of tokens of the period with their share of the tokens and of the cost: from stats.usage kinds (each kind's
 * tokens and usd, priced as the total is), "time not said" only when it has any. costShare: null when none of a kind's
 * tokens has a price; the shares of the cost are of the priced part. A program from before gives no kinds: kinds(total)
 * as before, with no share of the cost (byCost false).
 */
export function kindRows(u) {
    if (!Array.isArray(u?.kinds)) return { byCost: false, rows: kinds(u?.total).map((r) => ({ ...r, usd: null, costShare: null })) };
    const list = u.kinds.filter((k) => KIND_WORDS[k.kind] && (k.kind !== 'cache_write_unknown' || Number(k.tokens)));
    const tokensAll = list.reduce((s, k) => s + Number(k.tokens ?? 0), 0);
    const usdAll = list.reduce((s, k) => s + (k.usd === null || k.usd === undefined ? 0 : Number(k.usd)), 0);
    const rows = list.map((k) => {
        const [label, hint] = KIND_WORDS[k.kind];
        const usd = k.usd === null || k.usd === undefined ? null : Number(k.usd);
        return { id: k.kind, label, hint, value: Number(k.tokens ?? 0), share: tokensAll ? Number(k.tokens ?? 0) / tokensAll : 0, usd, costShare: usd === null ? null : usdAll ? usd / usdAll : 0 };
    });

    return { byCost: true, rows };
}

/** A day's figures in the chart's tooltip: its date, cost, tokens, and (new 1.12.2026) how many sessions spent them. */
export function dayTip(d, { date, cost, part = '', tokensText, raised = false }) {
    if (d.empty) return `${date} · no tokens`;
    const sessions = Number.isFinite(Number(d.sessions)) && d.sessions !== undefined && d.sessions !== null ? ` · ${Number(d.sessions).toLocaleString('en-US')} ${Number(d.sessions) === 1 ? 'session' : 'sessions'}` : '';
    return `${date} · ${cost}${part} · ${tokensText} tokens${sessions}${raised ? ' · too small to see at this scale: drawn at the least height' : ''}`;
}

/* ---------- notes ---------- */

/**
 * What a figure could not know, in words: the one dictionary of the screen, for every note stats.usage gives (the
 * contract's Spend.notes; Дополнение 24: fast_unknown, fast_price_unknown and priced_by_family, new 1.12.2026).
 */
export const NOTES = {
    cache_ttl_unknown: 'Some cache was written without saying for how long: it is priced as five minutes, where an hour costs more.',
    long_context_unknown: 'This model costs more above a prompt length, but the agent’s counts do not say which calls passed it: all of them are priced at the lower rates.',
    long_threshold_changed: 'The price table moved this model’s long-prompt threshold, and the session’s file is gone, so it cannot be counted again: priced as it was counted.',
    fast_unknown: 'This model costs more in fast mode, but the agent did not say which calls ran fast: all of them are priced at the normal rates.',
    fast_price_unknown: 'Some calls ran in fast mode, but the price table has no fast price for this model: they are priced at the normal rates.',
    priced_by_family: 'The price table has no price of its own for this model: it is priced as its family (“Priced as …” by its name), and its real price may differ.',
};
export const noteText = (note) => NOTES[note] ?? `KeepPlain notes: ${note}.`;

/**
 * The notes of a model said by its name, beside “Priced as …” (its title the note's words): what its cost could not
 * know of fast mode. The family has its own mark (familyOf); the rest are said below the tables.
 */
export const NOTE_MARKS = { fast_unknown: 'Fast mode not said', fast_price_unknown: 'No fast price' };
export const noteMarks = (model) => (model?.notes ?? []).filter((n) => NOTE_MARKS[n]).map((n) => ({ note: n, label: NOTE_MARKS[n], text: noteText(n) }));

/** Every note of a Spend and the lists' Spends, once each. */
export function allNotes(usage) {
    const seen = new Set(usage?.total?.notes ?? []);
    for (const list of [usage?.days, usage?.models, usage?.agents, usage?.projects]) for (const x of list ?? []) for (const note of x.notes ?? []) seen.add(note);

    return [...seen];
}

/* ---------- a model's price ---------- */

const rate = (v) => (v === null || v === undefined ? 'not sold' : `$${Number(v).toLocaleString('en-US', { maximumFractionDigits: 4 })}`);

/**
 * A model's price in words, dollars per million tokens: {rows: [[label, value]], long: {above, rows}|null, entry} or null
 * without a price. A cache price the provider does not sell is said so (the table's null).
 */
export function priceRows(model) {
    const p = model?.price;
    if (!p) return null;
    const rowsOf = (x) => [
        ['Input', rate(x.input)],
        ['Output', rate(x.output)],
        ['Cache read', rate(x.cache_read)],
        ['Cache write, 5 minutes', rate(x.cache_write_5m)],
        ['Cache write, 1 hour', rate(x.cache_write_1h)],
    ];

    return { rows: rowsOf(p), long: p.long ? { above: Number(p.long.above), rows: rowsOf(p.long) } : null, entry: model.price_entry ?? model.price_key ?? null };
}

/**
 * Whether the model is priced by another entry of the table than its own name (its family's): words for it, or ''.
 * price_entry is the entry that applied (newer programs; null: no price), price_key the model as the table names it.
 */
export function familyNote(model) {
    if (!model?.price) return '';
    const entry = familyOf(model);
    if (!entry) return '';

    return `The price table has no price of its own for ${model.price_key}: it is priced as its family, ${entry}. Its real price may differ.`;
}
/**
 * The family's entry a model is priced by, or null when it has its own (or no price). The program says it (by_family,
 * new 1.12.2026: a model's own key without its date is no family, though its price_entry differs from price_key); a
 * program from before does not, and then an entry other than its key is taken for its family, as before.
 */
export const familyOf = (model) => {
    if (!model?.price || !model.price_entry) return null;
    if ('by_family' in model) return model.by_family ? model.price_entry : null;
    return model.price_key && model.price_entry !== model.price_key ? model.price_entry : null;
};

/**
 * stats.usage's recount_waiting for the person, or '' when none waits: sessions counted at another long-prompt threshold
 * than the table's now, priced by the old split until a run of everything counts them again.
 */
export function recountText(waiting) {
    const n2 = Number(waiting ?? 0);
    if (!n2) return '';

    return `${n(n2)} session${n2 === 1 ? ' was' : 's were'} counted at another long-prompt threshold than the price table has now: until ${n2 === 1 ? 'it is' : 'they are'} counted again, ${n2 === 1 ? 'its' : 'their'} cost uses the old split between the lower and the higher rates. Indexing every session counts ${n2 === 1 ? 'it' : 'them'} again (minutes for hundreds of sessions).`;
}

/** The models whose calls went past their long-prompt threshold, with those tokens: "Haiku 5.5 (58.7M)". */
export const longModels = (models) => (models ?? []).filter((m) => Number(m.long_tokens) > 0).map((m) => `${m.name ?? m.model} (${tokens(m.long_tokens)})`);

/* ---------- where the prices are from ---------- */

// The one form of a date of the window (lib/dates.js); not a time: null, or the value as it came for a table's version.
const when = (value) => momentText(value) || null;
const dateOf = (value) => dayText(value) || String(value ?? '');
/** Words ended as a sentence: a full stop unless they end in one already (the program's error may end in "?"). */
const sentence = (text) => (/[.?!]$/.test(text) ? text : `${text}.`);
const hostOf = (url) => {
    try {
        return new URL(url).host;
    } catch {
        return url ?? 'KeepPlain’s site';
    }
};

/**
 * PriceSource for the person: {kind: site | saved | built_in, title, detail}. Where the table is from, of when, when it
 * was last checked, and why it is not the site's now.
 */
export function sourceText(prices, { locale = 'en-GB', url = null } = {}) {
    const p = prices ?? {};
    const version = p.version ? dateOf(p.version, locale) : 'an unknown date';
    // Where the table came from, and the failure as it was: the address asked and what went wrong (PriceSource.failed;
    // an older program gives failed_at alone, said without an address).
    const from = hostOf(p.site ?? url);
    const asked = hostOf(url ?? p.site);
    const failure = p.failed ? `${hostOf(p.failed.site)} did not answer on ${when(p.failed.at, locale)}: ${String(p.failed.error ?? 'no reason given').trim()}` : p.failed_at ? `Asking the site for prices last failed on ${when(p.failed_at, locale)}` : null;
    if (p.from === 'site') {
        return { kind: 'site', title: `Prices: KeepPlain’s table of ${version}`, detail: `From ${from}, checked ${when(p.checked_at ?? p.fetched_at, locale) ?? 'just now'}.` };
    }
    if (p.from === 'saved') {
        const elsewhere = p.site && url && asked !== from ? `It came from ${from}; this KeepPlain asks ${asked}, which has not sent one yet` : null;
        const why = p.online === false ? 'Asking the site is off' : failure ?? elsewhere ?? 'The site has not been asked since';
        return { kind: 'saved', title: `Prices: the table saved on ${when(p.fetched_at, locale) ?? 'an earlier day'} (of ${version})`, detail: `${sentence(why)} The costs use the table ${from} last sent${p.checked_at ? `, last checked ${when(p.checked_at, locale)}` : ''}.` };
    }
    const why = p.online === false ? 'Asking the site is off' : failure ?? `${asked} has not been reached yet`;

    return { kind: 'built_in', title: `Prices: the program’s own table of ${version}`, detail: `${sentence(why)} The costs use the table that came with KeepPlain: it may be older than the providers’ prices.` };
}

/** The stats.prices notification after "Check now", for the person: {kind: ok | warn, text}. */
export function checkedText(note, { locale = 'en-GB', words = (error) => error } = {}) {
    const a = note?.asked ?? {};
    const version = note?.prices?.version ? dateOf(note.prices.version, locale) : null;
    if (a.status === 'failed' || a.error) {
        // The program's error in the app's words when it has them (core.js friendly: the site not reached); else as it is.
        const said = a.error ? words(a.error) : null;
        return { kind: 'warn', text: said && said !== a.error ? `${said} The costs stay at the table you have.` : `The site did not answer${a.error ? ` (${a.error})` : ''}. The costs stay at the table you have.` };
    }
    if (a.asked === false) return { kind: 'warn', text: a.why === 'no_site' ? 'There is no site to ask.' : 'The site was not asked: asking is off.' };
    const moved = note?.thresholds_changed ? ' A model’s long-prompt threshold moved: its sessions are counted again at the next indexing.' : '';
    if (a.changed) return { kind: 'ok', text: `A new price table${version ? ` of ${version}` : ''} came: the costs are counted with it.${moved}` };

    return { kind: 'ok', text: `The table${version ? ` of ${version}` : ''} is current.${moved}` };
}

/* ---------- days ---------- */

const shift = (date, by) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + by);
    return d.toISOString().slice(0, 10);
};
/** "YYYY-MM-DD" of a moment in a time zone. */
export const dayIn = (moment, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);

/**
 * The days of the period one by one, the empty ones in their places (stats.usage leaves them out): from the period's
 * first day (or the first with tokens) to today (or the last with tokens).
 */
export function fillDays(days, { first = null, last = null } = {}) {
    const by = new Map((days ?? []).map((d) => [d.date, d]));
    const from = first ?? days?.[0]?.date;
    const to = last ?? days?.at(-1)?.date;
    if (!from || !to || from > to) return [];
    const out = [];
    for (let d = from; d <= to && out.length < 3700; d = shift(d, 1)) out.push(by.get(d) ?? { date: d, tokens: 0, usd: 0, unpriced: 0, empty: true });

    return out;
}

/* ---------- Дополнение 18: the cost's name, the quiet line, the chart's scale, the tables, the prices' state ---------- */

/** What the cost is: the same tokens bought from the API, at its list prices, never what the person paid. */
export const COST_WORDS = { label: 'API equivalent', badge: 'estimated', hint: 'At API list prices, not what you paid' };

/**
 * The one quiet line by the main figures, or null: the figures still grow while indexing goes on; tokens of models the
 * price table has no price for are counted, but not in the cost.
 */
export function quietLine(total, { going = false } = {}) {
    const unpriced = Number(total?.unpriced ?? 0);
    const parts = [
        ...(going ? ['Partial data: indexing goes on'] : []),
        ...(unpriced ? [`${tokens(unpriced)} tokens of models with no price are not in the cost`] : []),
    ];

    return parts.length ? parts.join(' · ') : null;
}

/**
 * The chart's scale for its highest day: a top of 4 even steps of a round size (1, 2, 2.5 or 5 times a power of ten),
 * the lines across at each step. {top, ticks: [0, step, 2 step, 3 step, top]}.
 */
export function niceScale(max) {
    const m = Math.max(0, Number(max) || 0);
    if (!m) return { top: 1, ticks: [0, 0.25, 0.5, 0.75, 1] };
    const raw = m / 4;
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((x) => x >= raw - 1e-9);

    return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((k) => Math.round(step * k * 1e6) / 1e6) };
}

/**
 * A day's bar as a share of the chart's top. A day that spent anything, but too little to see at this scale, is drawn
 * at MIN_BAR of the height (raised: said in its tooltip); a day of none has no bar. The scale itself is not changed.
 */
export const MIN_BAR = 0.02;
export function barShare(value, top) {
    const v = Math.max(0, Number(value) || 0);
    if (!v || !top) return { share: 0, raised: false };
    const share = Math.min(1, v / top);

    return share < MIN_BAR ? { share: MIN_BAR, raised: true } : { share, raised: false };
}

/** A list's rows (models, agents, projects) sorted by a column: name, tokens, cost (no price last), or as given. */
export function sortRows(rows, key = null, dir = 'desc', nameOf = (r) => r.name ?? '') {
    if (!key) return [...rows];
    const sign = dir === 'asc' ? 1 : -1;
    const cost = (r) => (r.usd === null || r.usd === undefined ? -Infinity : Number(r.usd));
    const by = {
        name: (a, b) => String(nameOf(a)).localeCompare(String(nameOf(b))) * sign,
        tokens: (a, b) => (Number(a.tokens ?? 0) - Number(b.tokens ?? 0)) * sign,
        cost: (a, b) => {
            const x = cost(a);
            const y = cost(b);
            if (x === y) return 0;
            // No price stays last, whichever way.
            if (x === -Infinity) return 1;
            if (y === -Infinity) return -1;
            return (x - y) * sign;
        },
    }[key];

    return by ? [...rows].sort(by) : [...rows];
}

/** A row's part of the period's cost (0 to 1), or null when it has no price or the period none. */
export function costShare(row, total) {
    const all = Number(total?.usd ?? 0);
    if (row?.usd === null || row?.usd === undefined || !all) return null;

    return Number(row.usd) / all;
}

/**
 * Where the prices are from, in one line for the person (no address, no answer's code: those are in its details):
 * {kind: site | saved | built_in, line}.
 */
export function priceStatus(prices, { locale = 'en-GB' } = {}) {
    const p = prices ?? {};
    const of = p.version ? `Prices as of ${dateOf(p.version, locale)}` : 'Prices of an unknown date';
    if (p.from === 'site') return { kind: 'site', line: `${of} · checked ${when(p.checked_at ?? p.fetched_at, locale) ?? 'just now'}` };
    const failed = Boolean(p.failed || p.failed_at);
    const table = p.from === 'saved' ? 'using the saved table' : 'using the table that came with KeepPlain';
    const why = p.online === false ? 'asking the site is off' : failed ? 'the price service did not answer' : p.from === 'saved' ? 'not checked since' : 'the site not asked yet';

    return { kind: p.from === 'saved' ? 'saved' : 'built_in', line: `${of} · ${why}, ${table}` };
}

/**
 * The Sessions list's period for one of Statistics' periods (Sessions offers 7 and 30 days; 90 days is its dates), or
 * a day ("YYYY-MM-DD") as that day alone: {period, from, to}.
 */
export function sessionsPeriod(period, { day = null, now = new Date() } = {}) {
    if (day) return { period: 'range', from: day, to: day };
    if (period === '7') return { period: '7d', from: '', to: '' };
    if (period === '30') return { period: '30d', from: '', to: '' };
    if (period === '90') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89);
        const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        return { period: 'range', from: ymd(start), to: ymd(now) };
    }

    return { period: 'any', from: '', to: '' };
}
