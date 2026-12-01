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

/**
 * A list the program gives a page at a time, answered as the program does from what was recorded (cut to its first
 * items): the page at offset, as long as limit, and the total of what there is. Asked past the end, an empty page.
 */
export function paged(result, key, { total = ['total'] } = {}) {
    const all = result[key];
    return ({ offset = 0, limit = all.length } = {}) => ({ ...result, ...Object.fromEntries(total.map((t) => [t, all.length])), [key]: all.slice(offset, offset + limit) });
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

    return {
        ...out,
        // Home asks the flat list, the Sessions screen the trees (tree: true): each as recorded.
        // total: the trees; found: every session in them.
        'sessions.list': (p) => {
            if (!p.tree) return paged(out['sessions.list'], 'sessions', { total: ['total', 'found'] })(p);
            const page = paged(out['sessions.list:tree'], 'sessions')(p);
            const count = (list) => list.reduce((n, x) => n + 1 + count(x.nested ?? []), 0);
            return { ...page, found: count(out['sessions.list:tree'].sessions) };
        },
        'tasks.list': paged(out['tasks.list'], 'tasks'),
        'tasks.doubts': paged(out['tasks.doubts'], 'doubts'),
        'memory.list': paged(out['memory.list'], 'records'),
        // The recorded session as long as its turns recorded: its parts by cursor or before, its prompts alone by kind.
        ...sessionOf(out['sessions.get'], out['sessions.turns']),
        'sessions.calls': lastPage(out['sessions.calls']),
        'sessions.find': lastPage(out['sessions.find'], 'next_cursor', 'items'),
        'sessions.changes': lastPage(out['sessions.changes'], 'next_offset'),
        'search.query': lastPage(out['search.query']),
        // Signed in, the site answering, an agent connected (the sandbox it was recorded in had none connected).
        status: { ...out.status, agents },
        whoami: { username: out.status.account?.username ?? 'tester' },
        init: raw({ cli: { path: 'keepplain.exe', version: out.status.version }, cliError: null, app: '0.4.0', platform: 'win32' }),
        updateState: raw({ state: 'idle' }),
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
