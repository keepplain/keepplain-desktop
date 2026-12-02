// The real answers of the program made up in everything that could be someone's (scripts/record-screen-answers.mjs).
// Дополнение 28 (finding 4 of the recheck): nothing of the original can be got back from what is written.
// - Every word of the person's and their agents' text (titles, prompts, quotes, diffs, outputs) becomes a word drawn at
//   random (crypto), of a length of its own, in the same script (Latin stays Latin, Cyrillic stays Cyrillic). No hash,
//   no seed: the draw is kept only while one recording runs, so the same word is the same invented one within it (a
//   project named in two answers is still one project) and no one can redo the draw afterwards.
// - A path is made up by its parts: a drive letter drawn, each folder a drawn name (its length and its dots, digits and
//   dashes not kept), a file's extension of a known kind kept (a .js is still code). The same part is the same name
//   wherever it is, a root's or a file's, whatever its case, so a file still lies under its project's root.
// - Ids, keys and commits (uuids, hex of 7 and more, an agent's call ids) are drawn anew in the same form and replaced
//   the same in every answer: a short commit or a session's first 8 stay the start of their whole one.
// - The shape, the numbers and times, and the program's own words (kinds, states, agents, models, tools) stay.
import { randomInt } from 'node:crypto';

/** Keys whose values are the program's own words or times: kept (ids in them drawn anew, paths in them made up). */
const KEEP = new Set([
    'actions', 'agent', 'agent_name', 'agents', 'at', 'auto', 'code', 'created_at', 'updated_at', 'ended_at', 'started_at',
    'finished_at', 'last_at', 'confirmed_at', 'edited_at', 'deferred_at', 'date', 'day', 'event', 'faults', 'flags', 'id', 'ids', 'in',
    'kind', 'kinds', 'methods', 'model', 'models', 'op', 'ops', 'price_entry', 'price_key', 'quote_state', 'role', 'scope', 'screens',
    'server', 'session_id', 'source', 'status', 'state', 'task', 'task_link', 'title_from', 'tz', 'variables', 'version', 'way',
    'window', 'call', 'tool', 'continues', 'restart', 'notes', 'notice', 'why', 'key', 'keys', 'site', 'url', 'what_leaves', 'error',
    'type', 'mode', 'sort', 'phase', 'started_by', 'stack', 'stacks', 'confirmed_by', 'archive_reason', 'parent', 'unit', 'currency',
    'username', 'platform', 'arch', 'os', 'protocol', 'reason_code', 'store', 'part', 'parts', 'store_kind', 'cursor', 'anchor', 'commit',
    'sha', 'short', 'edit', 'session', 'ticket', 'of', 'install', 'by_id', 'mark',
]);
/** Who did something, in the program's words; anything else under "by" is a name (a session's, a person's). */
const BY = new Set(['agent', 'person', 'user', 'you', 'program', 'site', 'hook', 'app', 'session', 'team', 'import', 'command']);
/** Keys whose values are a path or a part of one: made up by their parts. */
const PATHS = new Set(['root', 'cwd', 'home', 'file', 'files', 'folder', 'path', 'paths', 'program', 'project', 'dir', 'worktree', 'repository']);
/** Agents' names (the key name holds these and projects' names alike). */
const AGENT_NAMES = new Set(['Claude Code', 'Codex', 'Cursor', 'Pi', 'Antigravity', 'Gemini', 'Gemini CLI']);
/** Words the screens look for in text, kept wherever they are. */
const KEEP_WORDS = new Set(['REDACTED', 'person', 'example', 'com']);
/** Extensions of a kind of file, kept: what a file is, not whose. */
const EXTENSIONS = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'vue', 'php', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'cs', 'c', 'h', 'cpp', 'swift', 'md', 'txt', 'json', 'jsonl', 'yml', 'yaml', 'toml', 'xml', 'html', 'css', 'scss', 'sql', 'sh', 'ps1', 'lock', 'png', 'jpg', 'svg', 'pdf', 'csv', 'ini', 'env', 'blade']);

const LATIN = 'bcdfghjklmnprstvz';
const LATIN_V = 'aeiou';
const CYR = 'бвгдклмнпрстфхчш';
const CYR_V = 'аеиоуя';
const HEX = '0123456789abcdef';
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** A run of hex of 7 and more with a digit and a letter in it, on its own: a commit, a key, a hash, an id's start. */
const HEXRUN = /(?<![\p{L}\p{N}])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,64}(?![\p{L}\p{N}])/giu;
/** An agent's id of a call, a message or a request: toolu_01Ab…, msg_…, req_…. */
const CALLID = /(?<![\p{L}\p{N}_])([A-Za-z]{2,8}_)([A-Za-z0-9]{16,})(?![\p{L}\p{N}])/gu;
/** An address of mail: one made-up address for all (an invented one still looks like mail to a privacy check). */
const EMAIL = /[\p{L}0-9._%+-]+@[\p{L}0-9.-]+\.\p{L}{2,}/gu;
/** A path in a text: from a drive, a share, a home or ~, to the next space or quote. */
const PATH = /(?:\b[A-Za-z]:[\\/]|\\\\[^\\\s]|\/(?:home|Users)\/|~[\\/])[^\s'"`,;)]*/g;
const ISO_TIME = /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/;

const pick = (set) => set[randomInt(set.length)];
const drawn = (set, n) => Array.from({ length: n }, () => pick(set)).join('');

/**
 * One recording's made-up world: what each word, part of a path and id became, drawn at random and kept only in this
 * object (never written). made(answers) makes up a whole set of answers; text(s) a text.
 */
export function createMadeUp() {
    const words = new Map();
    const parts = new Map();
    const drives = new Map();
    const ids = new Map();

    const wordOf = (script) => {
        const [c, v] = script === 'cyr' ? [CYR, CYR_V] : [LATIN, LATIN_V];
        const n = 2 + randomInt(9);
        let out = '';
        for (let i = 0; i < n; i++) out += pick(i % 2 === randomInt(2) ? c : v);
        return out;
    };
    const cased = (like, word) => (like.length > 1 && like === like.toUpperCase() && like !== like.toLowerCase() ? word.toUpperCase() : like[0] !== like[0].toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word);
    const word = (w) => {
        if (KEEP_WORDS.has(w)) return w;
        const key = w.toLowerCase();
        if (!words.has(key)) words.set(key, wordOf(/[Ѐ-ӿ]/.test(w) ? 'cyr' : 'lat'));
        return cased(w, words.get(key));
    };

    /** An id drawn anew in its form: the same each time; a shorter one that starts a known one, that one's start. */
    const hexOf = (h) => {
        const key = h.toLowerCase();
        if (!ids.has(key)) {
            const whole = [...ids.keys()].find((k) => k.length > key.length && k.replace(/-/g, '').startsWith(key));
            ids.set(key, whole ? ids.get(whole).replace(/-/g, '').slice(0, key.length) : drawn(HEX, key.length));
        }
        const out = ids.get(key);
        return h === h.toUpperCase() && /[A-F]/.test(h) ? out.toUpperCase() : out;
    };
    const uuidOf = (u) => {
        const key = u.toLowerCase();
        if (!ids.has(key)) ids.set(key, `${drawn(HEX, 8)}-${drawn(HEX, 4)}-4${drawn(HEX, 3)}-${pick('89ab')}${drawn(HEX, 3)}-${drawn(HEX, 12)}`);
        return ids.get(key);
    };
    const callOf = (prefix, rest) => {
        const key = `${prefix}${rest}`;
        if (!ids.has(key)) ids.set(key, `${prefix}${drawn(ALNUM, rest.length)}`);
        return ids.get(key);
    };
    /** Every id in a text drawn anew; what is between them given to $between. */
    const withIds = (s, between = (x) => x) => {
        const out = [];
        let at = 0;
        const all = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})|(?<![\p{L}\p{N}_])([A-Za-z]{2,8}_)([A-Za-z0-9]{16,})(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])((?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,64})(?![\p{L}\p{N}])/giu;
        for (const m of s.matchAll(all)) {
            out.push(between(s.slice(at, m.index)));
            out.push(m[1] ? uuidOf(m[1]) : m[2] ? callOf(m[2], m[3]) : hexOf(m[4]));
            at = m.index + m[0].length;
        }
        out.push(between(s.slice(at)));
        return out.join('');
    };

    /** A part of a path: an id stays an id (drawn anew), anything else a drawn name, a known extension kept. */
    const partOf = (p) => {
        if (!/\p{L}/u.test(p) || p === '…' || p === '.' || p === '..') return p;
        if (/^[0-9a-f-]{7,}$/i.test(p) && /\d/.test(p)) return withIds(p);
        const dot = p.lastIndexOf('.');
        const ext = dot > 0 && EXTENSIONS.has(p.slice(dot + 1).toLowerCase()) ? p.slice(dot) : '';
        const stem = ext ? p.slice(0, -ext.length) : p;
        const key = stem.toLowerCase();
        if (!parts.has(key)) parts.set(key, `${stem.startsWith('.') ? '.' : ''}${wordOf(/[Ѐ-ӿ]/.test(stem) ? 'cyr' : 'lat')}`);
        const name = parts.get(key);
        return (stem === stem.toLowerCase() ? name : name[0] === '.' ? `.${name[1].toUpperCase()}${name.slice(2)}` : name[0].toUpperCase() + name.slice(1)) + ext;
    };
    const path = (s) =>
        s.replace(/^([A-Za-z]):(?=[\\/])/, (_, d) => {
            const key = d.toUpperCase();
            if (!drives.has(key)) drives.set(key, pick('DEFGHJKLMNPQRSTUVWXYZ'));
            return `${d === key ? drives.get(key) : drives.get(key).toLowerCase()}:`;
        }).split(/([\\/])/).map((x, i) => (i % 2 ? x : i === 0 && /^[A-Za-z]:$/.test(x) ? x : partOf(x))).join('');

    /** A text with its paths, ids, mail and words made up; punctuation, digits, spaces and line breaks as they were. */
    const text = (s) =>
        s.replace(EMAIL, 'person@example.com').split(PATH_SPLIT).map((piece, i) => (i % 2 ? path(piece) : withIds(piece, (x) => x.replace(/\p{L}+/gu, word)))).join('');

    function made(value, { most = 60, chars = 2000 } = {}) {
        // First every whole id there is, the longest first: a shorter one that starts it then takes its start.
        const found = [];
        const collect = (v) => {
            if (Array.isArray(v)) return v.forEach(collect);
            if (v && typeof v === 'object') return Object.entries(v).forEach(([k, x]) => (collect(k), collect(x)));
            if (typeof v === 'string') for (const m of v.matchAll(UUID)) found.push(m[0]);
        };
        collect(value);
        for (const u of found) uuidOf(u);
        const hexes = [];
        const collectHex = (v) => {
            if (Array.isArray(v)) return v.forEach(collectHex);
            if (v && typeof v === 'object') return Object.entries(v).forEach(([k, x]) => (collectHex(k), collectHex(x)));
            if (typeof v === 'string') for (const m of v.replace(UUID, ' ').matchAll(HEXRUN)) hexes.push(m[0]);
        };
        collectHex(value);
        hexes.sort((a, b) => b.length - a.length).forEach(hexOf);

        const walk = (v, key) => {
            if (Array.isArray(v)) return v.slice(0, most).map((x) => walk(x, key));
            if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [withIds(k), walk(x, k)]));
            if (typeof v !== 'string') return v;
            if (ISO_TIME.test(v)) return v;
            if (key === 'by' && !BY.has(v)) return text(v);
            // The program's own words keep, but a path or an id in them (a folder named in a note) is someone's.
            if (KEEP.has(key) || (key === 'by' && BY.has(v))) return v.split(PATH_SPLIT).map((piece, i) => (i % 2 ? path(piece) : withIds(piece))).join('');
            if (key === 'name' && AGENT_NAMES.has(v)) return v;
            const s = v.length > chars ? v.slice(0, chars) : v;
            // A path, or a part of one (a project's name is its folder's).
            if (PATHS.has(key) || (key === 'name' && !/\s/.test(s))) return s.split(/\n/).map(path).join('\n');
            return text(s);
        };

        return walk(value, '');
    }

    return { made, text };
}

const PATH_SPLIT = new RegExp(`(${PATH.source})`, 'g');

/**
 * What must not stay, found on this computer as the answers are recorded, never listed here: the user's name and the
 * computer's, the projects' names (a name beside a root) and every part of each folder the raw answers name, longer than
 * 3 letters; every id of the raw answers; and the person's words (titles, prompts and other text, 5 letters and more)
 * that the program's own words do not also have. extra: more names the caller knows (os.userInfo, the home).
 */
export function secretsOf(answers, { extra = [] } = {}) {
    const names = new Set();
    const idsFound = new Set();
    const personWords = new Set();
    const programWords = new Set();
    const add = (s) => {
        const t = String(s ?? '').trim();
        if (t.length > 3) names.add(t);
    };
    extra.forEach(add);
    const partsOf = (p) => String(p).split(/[\\/]/).filter((x) => x && /\p{L}/u.test(x) && !/^[A-Za-z]:$/.test(x));
    const walk = (v, key) => {
        if (Array.isArray(v)) return v.forEach((x) => walk(x, key));
        if (v && typeof v === 'object') {
            if (typeof v.root === 'string' && typeof v.name === 'string') add(v.name);
            return Object.entries(v).forEach(([k, x]) => {
                for (const w of k.match(/\p{L}+/gu) ?? []) programWords.add(w.toLowerCase());
                walk(x, k);
            });
        }
        if (typeof v !== 'string') return;
        for (const m of v.matchAll(UUID)) idsFound.add(m[0].toLowerCase());
        for (const m of v.replace(UUID, ' ').matchAll(HEXRUN)) idsFound.add(m[0].toLowerCase());
        for (const m of v.matchAll(CALLID)) idsFound.add(m[0]);
        for (const m of v.matchAll(PATH)) partsOf(m[0]).forEach(add);
        if (PATHS.has(key)) partsOf(v).forEach(add);
        const program = KEEP.has(key) || (key === 'by' && BY.has(v)) || (key === 'name' && AGENT_NAMES.has(v));
        for (const w of v.replace(PATH, ' ').match(/\p{L}+/gu) ?? []) if (program || w.length >= 5) (program ? programWords : personWords).add(w.toLowerCase());
    };
    walk(answers, '');
    // A word the program's own words have too (its keys, kinds, states) is no one's: it stays, so it is not looked for.
    for (const w of programWords) personWords.delete(w);
    for (const w of KEEP_WORDS) personWords.delete(w.toLowerCase());
    const own = (n) => /^\p{L}+$/u.test(n) && programWords.has(n.toLowerCase());

    return { names: [...names].filter((n) => !own(n)), ids: [...idsFound], words: [...personWords] };
}

/** Which of $secrets the strings (and keys) of $value still hold, as words of their own, case aside. */
export function leftovers(value, { names = [], ids = [], words = [] }) {
    const texts = [];
    const walk = (v) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => (texts.push(k.toLowerCase()), walk(x)));
        else if (typeof v === 'string') texts.push(v.toLowerCase());
    };
    walk(value);
    const all = texts.join('\n');
    const tokens = new Set(all.match(/[\p{L}\p{N}]+/gu) ?? []);
    const whole = (s) => {
        const t = String(s).toLowerCase();
        if (/^[\p{L}\p{N}]+$/u.test(t)) return tokens.has(t);
        return new RegExp(`(^|[^\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(all);
    };

    return { names: names.filter(whole), ids: ids.filter((i) => all.includes(i.toLowerCase())), words: words.filter(whole) };
}
