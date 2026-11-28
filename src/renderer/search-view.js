// The Search screen's parts that need no window (screens/search.js draws them): the searcher that asks `keepplain
// serve`'s search.query as the person types and lets no answer to an older query land over a newer one, what a query
// asks for, what an answer says in words, where a found session opens, and an excerpt with the person's words marked.
// Everything from the index is the person's own text: all of it goes through esc.
import { esc } from './lib/html.js';

/** Tasks one search.query asks for (its most). */
export const PAGE = 10;

/**
 * Asks one question at a time and only the newest one counts. The program answers one request at a time, in the order
 * they came, so a request per key would queue: while one is out, a newer question waits in its place (the older waiting
 * one is dropped unasked), and an answer to a question asked before the newest is thrown away.
 *
 * ask(params) → the answer ({ok, result} or {ok: false, …} as serve() gives it), or null when a newer question came
 * meanwhile (the caller draws nothing). drop(): what is out or waiting counts no more (the field was emptied).
 * busy(): a question is out or waiting (more of the list is asked only when the answer shown is the newest).
 */
export function createSearcher(send) {
    let newest = 0;
    let out = false;
    /** {n, params, resolve}: the one question waiting for the one out. */
    let waiting = null;

    async function run(n, params, resolve) {
        out = true;
        let answer;
        try {
            answer = await send(params);
        } catch (error) {
            answer = { ok: false, error: String(error?.message ?? error), code: 'failed' };
        }
        out = false;
        resolve(n === newest ? answer : null);
        if (waiting) {
            const next = waiting;
            waiting = null;
            run(next.n, next.params, next.resolve);
        }
    }

    return {
        ask(params) {
            const n = ++newest;
            return new Promise((resolve) => {
                if (!out) return run(n, params, resolve);
                waiting?.resolve(null);
                waiting = { n, params, resolve };
            });
        },
        drop() {
            newest++;
            waiting?.resolve(null);
            waiting = null;
        },
        busy: () => out || waiting !== null,
    };
}

/**
 * The params of search.query for what the screen shows: the words typed, and the project chosen (scope project) or
 * none (all projects). Null when there is nothing to ask: no words and no project (the program lists a project's
 * latest tasks without words, never all of them).
 */
export function queryParams({ query = '', project = null, cursor = null } = {}) {
    const words = String(query).slice(0, 500);
    if (!words.trim() && !project) return null;

    return { query: words, ...(project ? { project, scope: 'project' } : { scope: 'all' }), limit: PAGE, ...(cursor ? { cursor } : {}) };
}

/**
 * What an answer of search.query is, for the screen to say: results (tasks for the words), recent (no words: the
 * project's latest tasks), common (words too common to search by: the latest tasks), none (nothing anywhere searched),
 * none_here (nothing in the project: search everywhere), and partial: the best results miss one of the words.
 */
export function outcome(answer, params) {
    const words = Boolean(String(params?.query ?? '').trim());
    if (answer.status === 'not_found_in_project') return { kind: 'none_here' };
    if (!answer.tasks?.length) return { kind: 'none' };
    if (!words) return { kind: 'recent' };
    if (answer.words_matched === 'none') return { kind: 'common' };

    return { kind: 'results', partial: answer.words_matched === 'all_but_one' };
}

/** Where a found session opens: its turn with the words (the excerpt's), or the turn that made the change. */
export function openAt(match) {
    const cursor = match?.excerpt?.cursor ?? match?.change?.cursor ?? null;

    return { id: match.session_id, cursor: Number.isInteger(cursor) ? cursor : null };
}

/** Where in the session the words are, in words. */
export const WHERE = { title: 'In the title', text: 'In the text', change: 'In a change' };

/**
 * Whose turn the excerpt is from: {label, other}. other: the person did not write it (another session's message, a
 * subagent's report, the app's event, a scheduled run), which the screen marks.
 */
export function whoseTurn(excerpt) {
    if (!excerpt) return null;
    const from = excerpt.from;
    const name = from?.name ? ` · ${from.name}` : '';
    if (from?.kind === 'session') return { label: `Message from a session${name}`, other: true };
    if (from?.kind === 'subagent') return { label: `Subagent’s report${name}`, other: true };
    if (from?.kind === 'app') return { label: `The app’s event${name}`, other: true };
    if (from?.kind === 'scheduled') return { label: `Scheduled run${name}`, other: true };
    if (from) return { label: `Not written by you${name}`, other: true };
    if (excerpt.role === 'user') return { label: 'Your prompt', other: false };
    if (excerpt.role === 'assistant') return { label: 'Agent’s reply', other: false };
    if (excerpt.role === 'tool') return { label: 'Tool output', other: false };

    return null;
}

/**
 * The tasks of a page added to those shown, each once (a task indexed meanwhile can move one from a page to the next).
 */
export function addPage(shown, page) {
    const seen = new Set(shown.map((t) => t.id));

    return [...shown, ...page.filter((t) => !seen.has(t.id))];
}

/* ---------- the words marked ---------- */

const fold = (text) => text.toLowerCase().replace(/ё/g, 'е');
const LETTER = /[\p{L}\p{N}_]/u;
const LOWER = /[\p{Ll}\p{N}]/u;

/**
 * What to look for in an excerpt for the typed words: each word (split as the program splits a query: spaces, commas,
 * brackets, quotes) and, for a long word, its beginning, since the program finds another form of it ("памяти" for
 * "память"). The program does not say where in the excerpt its words are, so this marks what was typed, not its
 * stems: a form whose beginning differs (a translation never is) stays unmarked.
 */
export function markTerms(query) {
    const words = fold(String(query ?? '').slice(0, 200)).split(/[\s,;!?"«»()[\]{}<>]+/u).map((w) => w.replace(/^[.:'`*]+|[.:'`*]+$/g, '')).filter((w) => w.length >= 2);
    const terms = new Set();
    for (const word of words.slice(0, 8)) {
        terms.add(word);
        const cyrillic = /^\p{Script=Cyrillic}+$/u.test(word);
        if (word.length > 5) terms.add(word.slice(0, Math.max(cyrillic ? 5 : 4, word.length - 3)));
        else if (cyrillic && word.length > 3) terms.add(word.slice(0, word.length - 1));
    }

    return [...terms].sort((a, b) => b.length - a.length);
}

/**
 * The excerpt as HTML with the typed words in <mark>: a term found inside a word is marked to the end of that word's
 * lower-case run ("matcher" marks "Matcher" in TaskMatcherFactory), a term of two letters only at a word's start.
 */
export function markedHtml(text, query) {
    const source = String(text ?? '');
    const terms = markTerms(query);
    if (!terms.length) return esc(source);
    const low = fold(source);
    const marks = [];
    for (const term of terms) {
        for (let at = low.indexOf(term); at !== -1; at = low.indexOf(term, at + 1)) {
            const start = at === 0 || !LETTER.test(source[at - 1]) || (/\p{Lu}/u.test(source[at]) && /\p{Ll}/u.test(source[at - 1]));
            if (term.length < 3 && !start) continue;
            let end = at + term.length;
            while (end < source.length && LOWER.test(source[end])) end++;
            marks.push([at, end]);
            if (marks.length > 400) break;
        }
    }
    marks.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let html = '';
    let last = 0;
    for (const [from, to] of marks) {
        if (from < last) continue;
        html += `${esc(source.slice(last, from))}<mark>${esc(source.slice(from, to))}</mark>`;
        last = to;
    }

    return html + esc(source.slice(last));
}
