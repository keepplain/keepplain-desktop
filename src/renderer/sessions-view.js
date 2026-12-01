// The Sessions list's filters and names (Дополнение 17), from what `keepplain serve`'s sessions.list takes and gives:
// project, agent, since and until are its own filters; the words typed are matched in the list the screen holds. A
// name that says nothing ("[image]", one word, a bare link, none) is replaced by the best the program gives: its task's
// name. No DOM: test/sessions-view.test.mjs.

/** The periods offered, as sessions.list's since/until reads them. */
export const PERIODS = [
    { id: 'any', label: 'Any time' },
    { id: 'today', label: 'Today' },
    { id: '7d', label: 'Last 7 days' },
    { id: '30d', label: 'Last 30 days' },
    { id: 'range', label: 'Dates…' },
];

/** The filters as they are with none on. */
export const NO_FILTERS = Object.freeze({ query: '', project: null, agent: 'all', period: 'any', from: '', to: '' });

const DAY = 86_400_000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** A date input's value ("2026-11-28") as that day's start here. */
const dayStart = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/**
 * The period as sessions.list's since and until (ISO; until is the start of the day after the last one chosen). Today,
 * 7 and 30 days count whole days here, today one of them. Dates with no start or end are open on that side.
 */
export function periodRange({ period = 'any', from = '', to = '' } = {}, now = new Date()) {
    const today = midnight(now);
    if (period === 'today') return { since: today.toISOString() };
    if (period === '7d') return { since: new Date(today.getTime() - 6 * DAY).toISOString() };
    if (period === '30d') return { since: new Date(today.getTime() - 29 * DAY).toISOString() };
    if (period !== 'range') return {};
    const start = dayStart(from);
    const end = dayStart(to);
    const range = {};
    if (start) range.since = start.toISOString();
    // A day after the end, by the calendar (a change of clocks makes some days 23 or 25 hours).
    if (end) range.until = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1).toISOString();

    return range;
}

/** sessions.list's parameters for the filters (each session under the one that started it). */
export function listParams(f, now = new Date()) {
    return {
        ...(f.project ? { project: f.project } : {}),
        ...(f.agent && f.agent !== 'all' ? { agent: f.agent } : {}),
        ...periodRange(f, now),
        tree: true,
    };
}

/** Whether any filter is on (the count then says "N of M", and one button clears them). */
export const filtersOn = (f) => Boolean(f.query?.trim()) || Boolean(f.project) || (f.agent ?? 'all') !== 'all' || Object.keys(periodRange(f)).length > 0;

/**
 * A name that tells nothing of the session: none, a placeholder in brackets ("[image]", "[Request interrupted]"), a
 * bare link, the program's "Untitled session", or one word ("Ошибка", "/reload-plugins").
 */
export function saysNothing(title) {
    const t = String(title ?? '').trim();
    if (!t) return true;
    if (/^\[[^\]]*\]$/.test(t)) return true;
    if (/^https?:\/\/\S+$/i.test(t)) return true;
    // The program's own word for a session or task with no name.
    if (/^untitled( session| task)?$/i.test(t)) return true;

    return !/\s/.test(t);
}

/**
 * The name a row shows: the session's own (its agent's, else its first prompt's first line: title_from), or, when that
 * says nothing, its task's name when that one says something else; nothing better, the session's own as it is.
 * {text, from: agent|prompt|message|task|null, own}: own, the session's own name when another is shown.
 */
export function bestTitle(x) {
    const own = x.title ? String(x.title).trim() : '';
    if (!saysNothing(own)) return { text: own, from: x.title_from ?? null, own: null };
    const task = x.task?.title ? String(x.task.title).trim() : '';
    if (task && !saysNothing(task) && task !== own) return { text: task, from: 'task', own: own || null };

    return { text: own || 'Untitled session', from: own ? x.title_from ?? null : null, own: null };
}
