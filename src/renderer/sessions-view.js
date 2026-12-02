// The Sessions list's filters and names (Дополнение 17), from what `keepplain serve`'s sessions.list takes and gives:
// project, agent, since and until are its own filters, and (new 1.12.2026) its order and the words typed: a program from
// before matches the words in the list the screen holds. A name that says nothing ("[image]", one word, a bare link,
// none) is replaced by the best the program gives: the first prompt's first line, else its task's name. No DOM:
// test/sessions-view.test.mjs.
import { startedWords } from './session-tree.js';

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

/** What the list can be ordered by, as sessions.list's sort takes it (new 1.12.2026), the most first. */
export const SORTS = [
    { id: 'active', label: 'Last active' },
    { id: 'started', label: 'Started' },
    { id: 'prompts', label: 'Most prompts' },
];

/**
 * Whether the program takes sessions.list's sort and query (new 1.12.2026): its sessions carry files_changed. A program
 * from before ignores both, so the screen then keeps its own way: by last activity, the words matched in what it holds.
 */
export const listFresh = (sessions) => Array.isArray(sessions) && sessions.length > 0 && 'files_changed' in sessions[0];

/**
 * sessions.list's parameters for the filters (each session under the one that started it). fresh: the program takes
 * sort and query (listFresh), so the words typed are its to match, and a page of the list is only what they take.
 */
export function listParams(f, now = new Date(), { fresh = false } = {}) {
    const query = String(f.query ?? '').trim();
    return {
        ...(f.project ? { project: f.project } : {}),
        ...(f.agent && f.agent !== 'all' ? { agent: f.agent } : {}),
        ...periodRange(f, now),
        ...(fresh && f.sort && f.sort !== 'active' && SORTS.some((s) => s.id === f.sort) ? { sort: f.sort } : {}),
        ...(fresh && query ? { query: query.slice(0, 200) } : {}),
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
 * The name a session shows, in the list, on Home and in its own head: its own (its agent's, else its first prompt's first
 * line: title_from); when that says nothing, the first line of the person's first prompt that says something
 * (first_prompt_title: the program's, new 1.12.2026; firstPrompt: what the screen has of it, for a program from before),
 * else its task's name when that one says something else; with no name at all, who started it (started_by); nothing
 * better, its own as it is.
 * {text, from: agent|prompt|message|scheduled|first_prompt|task|started_by|null, own}: own, the session's own name when another is shown.
 */
export function bestTitle(x, firstPrompt = null) {
    const own = x.title ? String(x.title).trim() : '';
    if (!saysNothing(own)) return { text: own, from: x.title_from ?? null, own: null };
    // firstPrompt only for a program from before, which gives no first_prompt_title at all: a null from the program is
    // its word (no prompt of a person to name it by), and the head then names it as the list does.
    const first = String(('first_prompt_title' in x ? x.first_prompt_title : firstPrompt) ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
    if (first && !saysNothing(first) && first !== own) return { text: first.slice(0, 120), from: 'first_prompt', own: own || null };
    const task = x.task?.title ? String(x.task.title).trim() : '';
    if (task && !saysNothing(task) && task !== own) return { text: task, from: 'task', own: own || null };
    // Started by another session, a subagent's call or a program, with no name of its own (the program gives none from
    // its prompt then, step 18): who started it says what it is.
    if (x.started_by && !own) return { text: startedWords(x.started_by), from: 'started_by', own: null };

    return { text: own || 'Untitled session', from: own ? x.title_from ?? null : null, own: null };
}

/** Where a name shown comes from, when it is not the session's own: the hint over it (empty: its own). */
export function titleHint(name) {
    const own = name.own ? `; the session’s own name is “${name.own}”` : '';
    if (name.from === 'first_prompt') return `Named after its first prompt${own}`;
    if (name.from === 'task') return `Named after its task${own}`;
    if (name.from === 'started_by') return 'It has no name of its own: named after what started it';

    return '';
}
