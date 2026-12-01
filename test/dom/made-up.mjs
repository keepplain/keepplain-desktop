// The real answers of the program made up in everything that could be someone's (scripts/record-screen-answers.mjs):
// the shape, the numbers, the times, the ids and the program's own words (kinds, states, agents, models, tools) stay;
// every word of the person's and their agents' text (titles, prompts, quotes, paths, projects, diffs, outputs) becomes
// an invented word of the same length and script (Latin stays Latin, Cyrillic stays Cyrillic, case kept), the same
// word always the same invented one, so a project named in two answers is still one project. Punctuation, digits, line
// breaks and spaces stay where they were: a diff is still a diff, a path still a path, a long line still as long.
import { createHash } from 'node:crypto';

/** Keys whose values are the program's own words, ids or times: kept as they are. */
const KEEP = new Set([
    'actions', 'agent', 'agent_name', 'agents', 'at', 'auto', 'by', 'code', 'created_at', 'updated_at', 'ended_at', 'started_at',
    'finished_at', 'last_at', 'confirmed_at', 'edited_at', 'deferred_at', 'date', 'day', 'event', 'faults', 'flags', 'id', 'ids', 'in',
    'kind', 'kinds', 'methods', 'model', 'models', 'op', 'ops', 'price_entry', 'price_key', 'quote_state', 'role', 'scope', 'screens',
    'server', 'session_id', 'source', 'status', 'state', 'task', 'task_link', 'title_from', 'tz', 'variables', 'version', 'way',
    'window', 'call', 'tool', 'continues', 'restart', 'notes', 'notice', 'why', 'key', 'keys', 'site', 'url', 'what_leaves', 'error',
    'type', 'mode', 'sort', 'phase', 'started_by', 'stack', 'stacks', 'confirmed_by', 'archive_reason', 'parent', 'unit', 'currency',
    'username', 'platform', 'arch', 'os', 'protocol', 'reason_code', 'store', 'part', 'parts', 'store_kind', 'cursor', 'anchor', 'commit',
]);
/** Agents' names (the key name holds these and projects' names alike). */
const AGENT_NAMES = new Set(['Claude Code', 'Codex', 'Cursor', 'Pi', 'Antigravity', 'Gemini', 'Gemini CLI']);
/** Words the screens look for in text, kept wherever they are. */
const KEEP_WORDS = new Set(['REDACTED']);

const LATIN = 'bcdfghjklmnprstvz';
const LATIN_V = 'aeiou';
const CYR = 'бвгдклмнпрстфхчш';
const CYR_V = 'аеиоуя';

/** The invented word for $word: as long, in its script, with its case, the same each time. */
function wordFor(word) {
    if (KEEP_WORDS.has(word)) return word;
    const cyr = /[Ѐ-ӿ]/.test(word);
    const [c, v] = cyr ? [CYR, CYR_V] : [LATIN, LATIN_V];
    const h = createHash('sha256').update(word.toLowerCase()).digest();
    let out = '';
    for (let i = 0; i < word.length; i++) {
        const set = i % 2 === 0 ? c : v;
        const ch = set[h[i % h.length] % set.length];
        const src = word[i];
        out += src !== src.toLowerCase() ? ch.toUpperCase() : ch;
    }

    return out;
}

/** $text with every word invented; everything between the words as it was. */
export const madeUpText = (text) => text.replace(EMAIL, 'person@example.com').replace(/\p{L}+/gu, (w) => (w === 'person' || w === 'example' || w === 'com' ? w : wordFor(w)));
/** An address of mail: one made-up address for all (an invented one still looks like mail to a privacy check). */
const EMAIL = /[\p{L}0-9._%+-]+@[\p{L}0-9.-]+\.\p{L}{2,}/gu;

/** The answers made up (above); long lists cut to their first $most, long texts to $chars. */
export function madeUp(value, { most = 60, chars = 2000 } = {}) {
    const walk = (v, key) => {
        if (Array.isArray(v)) return v.slice(0, most).map((x) => walk(x, key));
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
        if (typeof v !== 'string') return v;
        // A time or a day, whatever its key: no one's words.
        if (/^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/.test(v)) return v;
        // An id, whatever its key: a session's, a task's, an edit's (session#turn), a commit's or a hash. Other values
        // name it by the same string (an edit's lines name it, its own map keeps it as a key), so it stays as it is.
        if (/^(t-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(#\d+)?$|^[0-9a-f]{7,64}$/.test(v)) return v;
        // The program's own words keep, but a path in them (a folder named in a note) is someone's.
        if (KEEP.has(key)) return v.replace(PATH, (p) => madeUpText(p));
        if (key === 'name' && AGENT_NAMES.has(v)) return v;
        return madeUpText(v.length > chars ? v.slice(0, chars) : v);
    };

    return walk(value, '');
}

/** A path in a text: from a drive, a share, a home or ~, to the next space or quote. */
const PATH = /(?:\b[A-Za-z]:[\\/]|\\\\[^\\\s]|\/(?:home|Users)\/|~[\\/])[^\s'"`,;)]*/g;

/**
 * What must not stay: the user's name (the part after Users in a path), the projects' names (a name beside a root) and
 * the last two parts of each folder the raw answers name, longer than 3 letters; words any system or this app has
 * (home, project, test, …) left out: they are no one's.
 */
export function secretsOf(answers, { home = '' } = {}) {
    const found = new Set(['shevt', 'coders.talk', 'coders-talk', 'byodb']);
    const generic = new Set(['users', 'appdata', 'roaming', 'local', 'temp', 'claude', 'scratchpad', 'program files', 'windows', 'home', 'dev', 'projects', 'project', 'worktrees', 'src', 'docs', 'test', 'tests', 'scripts', 'spec', 'work', 'live', 'sandbox', 'history', 'keepplain', 'scratch', 'demo', 'desk', 'agent', 'limits']);
    const add = (s) => {
        const t = String(s ?? '').trim();
        if (t.length > 3 && !generic.has(t.toLowerCase())) found.add(t);
    };
    const userOf = (path) => {
        const parts = String(path).split(/[\\/]/).filter(Boolean);
        const at = parts.findIndex((p) => p.toLowerCase() === 'users');
        if (at >= 0 && parts[at + 1]) found.add(parts[at + 1]);
        return parts;
    };
    userOf(home);
    const walk = (v) => {
        if (Array.isArray(v)) return v.forEach(walk);
        if (!v || typeof v !== 'object') return;
        if (typeof v.root === 'string' && typeof v.name === 'string') add(v.name);
        for (const [k, x] of Object.entries(v)) {
            if (typeof x === 'string' && ['root', 'cwd', 'home', 'file'].includes(k)) userOf(x).slice(-2).forEach(add);
            else walk(x);
        }
    };
    walk(answers);

    return [...found];
}

/** Which of $secrets the strings of $value still hold, as words of their own (case aside); keys are the program's. */
export function leftovers(value, secrets) {
    const texts = [];
    const walk = (v) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.values(v).forEach(walk);
        else if (typeof v === 'string') texts.push(v.toLowerCase());
    };
    walk(value);
    const all = texts.join('\n');
    const word = (s) => new RegExp(`(^|[^\\p{L}\\p{N}])${String(s).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u');

    return secrets.filter((s) => word(s).test(all));
}
