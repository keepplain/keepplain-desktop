// The answers of a typical computer for a screen test (test/dom/app.mjs): a person signed in, agents found, the index
// built, a memory with what waits. The program's answers are real ones with every word made up
// (test/fixtures/screens/typical.json, scripts/record-screen-answers.mjs); the app's own methods (main.mjs) as the app
// gives them. A test changes what it needs: {...typicalAnswers(), 'sessions.list': …}, or app.answer({…}) while open.
import { readFileSync } from 'node:fs';
import { fail, raw } from './app.mjs';

const FILE = new URL('../fixtures/screens/typical.json', import.meta.url);
let recorded = null;
/** A fresh copy each time: a test may change what it was given. */
export const recordedAnswers = () => structuredClone((recorded ??= JSON.parse(readFileSync(FILE, 'utf8'))));

/** When the answers were recorded: the time a screen test's window has (openApp's now), unless it says otherwise. */
export const recordedAt = () => recordedAnswers().recorded.result.at;

/** The result of a recorded method, as the program gave it (a copy). */
export const result = (method) => {
    const a = recordedAnswers()[method];
    if (!a?.ok) throw new Error(`No recorded result for ${method}.`);
    return a.result;
};

/** A parameter the program turns down (serve.mjs: -32602 names what is wrong). */
export const refused = (words) => fail(words, -32602);

/** The project an item is of (a session, a task, a doubt's session, a file, a record): its keys. */
const keysOf = (item) => {
    const p = item?.project ?? item?.session?.project ?? null;
    return p ? [p.key, ...(p.keys ?? [])] : [];
};

/**
 * A list the program gives a page at a time, answered as the program does (serve.mjs) from what was recorded (cut to
 * its first items): limit (1..max, its default def) and offset (from 0) checked and refused as the program refuses
 * them; project (a key of projects, else refused) and agent (one or a list) keep what is of them; a key the program does
 * not know is not read, as the program does not read it. The page at offset, as long as limit, and the total of what
 * the filters take. Asked past the end, an empty page.
 */
export function paged(result, key, { total = ['total'], max = 500, def = 100, projects = null } = {}) {
    const all = result[key];
    const known = projects ?? new Set(all.flatMap(keysOf));
    return (p = {}) => {
        const { offset = 0, limit = def } = p;
        if (!Number.isInteger(limit) || limit < 1 || limit > max) return refused(`limit is a whole number from 1 to ${max}.`);
        if (!Number.isInteger(offset) || offset < 0) return refused('offset is a whole number from 0.');
        let list = all;
        if (p.project !== undefined) {
            if (typeof p.project !== 'string' || !known.has(p.project)) return refused(`The index has no project "${p.project}".`);
            list = list.filter((x) => keysOf(x).includes(p.project));
        }
        if (p.agent !== undefined) {
            const agents = [p.agent].flat();
            list = list.filter((x) => agents.includes(x.agent ?? x.session?.agent));
        }
        return { ...result, ...Object.fromEntries(total.map((t) => [t, list.length])), [key]: list.slice(offset, offset + limit) };
    };
}

/** The statuses of a record (serve.mjs STATUSES). */
export const STATUSES = ['candidate', 'active', 'rejected', 'archived', 'superseded', 'expired', 'crowded_out', 'revised'];

/**
 * memory.list as the program answers it: status "all", one or a list (by default those waiting and in force: candidate,
 * active), project (its own records and everywhere's; area "own" its own only), limit 1..1000 (200), offset.
 */
export function memoryList(result) {
    const all = result.records;
    const known = new Set(all.flatMap(keysOf));
    return (p = {}) => {
        const statuses = p.status === undefined ? ['candidate', 'active'] : p.status === 'all' ? STATUSES : [p.status].flat();
        if (!statuses.length || statuses.some((s) => !STATUSES.includes(s))) return refused(`status is "all", or one or more of ${STATUSES.join(', ')}.`);
        const area = p.area ?? 'all';
        if (!['all', 'own'].includes(area)) return refused('area is "all" or "own".');
        if (p.project !== undefined && !known.has(p.project)) return refused(`The memory knows no project "${p.project}".`);
        let list = all.filter((r) => statuses.includes(r.status));
        if (p.project !== undefined) list = list.filter((r) => keysOf(r).includes(p.project) || (area === 'all' && r.scope !== 'project'));
        return paged({ records: list }, 'records', { max: 1000, def: 200 })({ offset: p.offset, limit: p.limit });
    };
}

/**
 * A list the program gives on by a cursor: the recorded page, the last one (nothing after it). A test that pages on
 * gives its own answer.
 */
export const lastPage = (result, next = 'next_cursor', list = null) => ({ ...result, [next]: null, ...(list && 'total' in result ? { total: result[list].length } : {}) });

/**
 * sessions.get and sessions.turns of the recorded session, as long as the turns recorded (its first part): the program
 * pages a session's turns by cursor (from it on) or before (the ones above), and lists its prompts alone with kind
 * "prompt" (serve.mjs, sessions.turns); the session's total and its list of prompts are cut to the turns there are.
 */
function sessionOf(got, part) {
    const turns = part.turns;
    const total = turns.length;
    const prompts = got.prompts.filter((p) => p.cursor < total);
    const turnsOf = ({ cursor = 0, before = null, limit = 100, kind = null } = {}) => {
        if (kind === 'prompt') {
            const all = prompts.filter((p) => p.cursor >= cursor).slice(0, limit);
            const items = all.map((p) => ({ ...turns.find((t) => t.cursor === p.cursor), cursor: p.cursor, prompt: p.n }));
            const next = prompts.find((p) => p.cursor > (all.at(-1)?.cursor ?? Infinity));
            return { session_id: part.session_id, total: prompts.length, turns: items, next_cursor: next ? next.cursor : null };
        }
        const from = before !== null ? Math.max(0, before - limit) : Math.min(cursor, total);
        const to = before !== null ? before : Math.min(total, from + limit);
        return { session_id: part.session_id, from, to, total, turns: turns.slice(from, to), next_cursor: to < total ? to : null, before: from > 0 ? from : null };
    };

    return { 'sessions.get': { ...got, total, prompts }, 'sessions.turns': turnsOf };
}

/**
 * The index with more than one agent's sessions (Sessions offers its agent filter then): the recorded agents and Cursor
 * and Pi. The sandbox the answers are recorded in reads Claude Code's sessions alone.
 */
export function severalAgents(answers) {
    const st = answers['index.status'];
    const have = new Set(st.agents.map((a) => a.agent));
    const more = [{ agent: 'cursor', agent_name: 'Cursor', sessions: 3 }, { agent: 'pi', agent_name: 'Pi', sessions: 2 }].filter((a) => !have.has(a.agent));
    answers['index.status'] = { ...st, agents: [...st.agents, ...more] };
    return answers;
}

export function typicalAnswers() {
    const out = {};
    for (const [method, a] of Object.entries(recordedAnswers())) out[method] = a.ok ? a.result : fail(a.error, a.code);
    const agents = out.status.agents.map((a) => (a.present ? { ...a, connected: true } : a));

    // The projects the index knows: a filter by another is refused.
    const projects = new Set(out['sessions.projects'].projects.map((p) => p.key));
    const sid = out['sessions.get'].session.id;
    const changes = out['sessions.changes'];

    return {
        ...out,
        // Home asks the flat list, the Sessions screen the trees (tree: true): each as recorded.
        // total: the trees; found: every session in them.
        'sessions.list': (p) => {
            if (!p.tree) return paged(out['sessions.list'], 'sessions', { total: ['total', 'found'], projects })(p);
            const page = paged(out['sessions.list:tree'], 'sessions', { projects })(p);
            if (!page.sessions) return page;
            const count = (list) => list.reduce((n, x) => n + 1 + count(x.nested ?? []), 0);
            return { ...page, found: count(out['sessions.list:tree'].sessions) };
        },
        'tasks.list': paged(out['tasks.list'], 'tasks', { projects }),
        'tasks.doubts': paged(out['tasks.doubts'], 'doubts', { projects }),
        'memory.list': memoryList(out['memory.list']),
        // Files agents changed lately, of a project or all (limit 1..200, 30 by default).
        'changes.recent': paged(out['changes.recent'], 'files', { total: [], max: 200, def: 30, projects }),
        // The recorded session as long as its turns recorded: its parts by cursor or before, its prompts alone by kind.
        ...sessionOf(out['sessions.get'], out['sessions.turns']),
        'sessions.calls': lastPage(out['sessions.calls']),
        'sessions.find': lastPage(out['sessions.find'], 'next_cursor', 'items'),
        // Its changes by offset: another session's id is unknown (-32002), a page past the end empty.
        'sessions.changes': (p = {}) => {
            if (p.id !== sid) return fail(`No session ${p.id}.`, -32002);
            const page = paged(changes, 'changes')(p);
            if (!page.changes) return page;
            const end = (p.offset ?? 0) + page.changes.length;
            return { ...page, next_offset: end < changes.changes.length ? end : null };
        },
        // The keeping time: asked, or set to one of the program's choices (anything else refused).
        'storage.keep': (p = {}) => {
            if (p.days === undefined) return out['storage.keep'];
            if (![null, 30, 90, 365].includes(p.days)) return refused('days is null, 30, 90 or 365.');
            return { ...out['storage.keep'], days: p.days };
        },
        'search.query': lastPage(out['search.query']),
        // Signed in, the site answering, an agent connected (the sandbox it was recorded in had none connected).
        status: { ...out.status, agents },
        whoami: { username: out.status.account?.username ?? 'tester' },
        init: raw({ cli: { path: 'keepplain.exe', version: out.status.version }, cliError: null, app: '0.4.0', platform: 'win32' }),
        updateState: raw({ state: 'idle' }),
        // How a session goes on in its agent (main.mjs): none, unless a test gives one.
        resumeWay: raw(null),
        cloudAnswer: raw({ answer: 'off', at: '2026-11-20T10:00:00.000Z' }),
        usageAnswer: raw({ answer: 'off', at: '2026-11-20T10:00:00.000Z' }),
        blameOpened: raw([]),
        // The files opened in Blame, kept by the app: the list after adding one.
        setBlameOpened: (p) => raw(p?.add ? [p.add] : []),
        // The app's theme as main.mjs keeps it (src/main/prefs.mjs theme): what is set, or null for what is not a theme.
        theme: raw('system'),
        setTheme: (p) => raw(['system', 'light', 'dark'].includes(p?.theme) ? p.theme : null),
        linkReady: raw(null),
        linkPeek: raw(null),
        'usage.count': {},
        // A count of what waits, in a process of its own: its answer comes as index.counted (not sent here).
        'index.count': { started: true },
    };
}
