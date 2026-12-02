// The Session screen's arithmetic, with no window: which turns of a session are here, what the list of turns is made of
// (blocks the site's code draws, and gaps not read yet), how tall each is guessed to be, and which part of the session
// to ask `keepplain serve` for (sessions.turns) to show a turn, or to fill a gap the person scrolled to. The screen
// (screens/session.js) keeps the DOM; the tests run this under Node.
//
// A session comes in parts: sessions.turns answers turns from..to-1, each with its cursor (its place in the session).
// What is here is a list of ranges [from, to), kept sorted and merged; the list drawn is, from turn 0 to the last, the
// blocks of each range (transcriptBlocks of the site: a run of tool turns is one block, any other turn a block of its
// own) and one gap for each stretch not read yet.
import { transcriptBlocks } from './lib/site/transcript-html.js';
import { markTerms } from './search-view.js';

/** How many turns one part asks for (serve's default; a part goes on to the end of a run of tool turns). */
export const PART = 100;

/** A session's turns as they come: the turns by cursor (holes where none came yet) and the ranges that are here. */
export function emptyTurns(total) {
    return { total, turns: new Array(total), ranges: [] };
}

/**
 * Puts a part (sessions.turns' answer) in: its turns by cursor, its range merged with those it touches. Returns the
 * range it ended up in. A part of another session, or one with turns out of the session, is refused (null).
 */
export function addPart(store, part) {
    const { from, to, turns } = part;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > store.total || to < from || turns.length !== to - from) return null;
    for (const turn of turns) store.turns[turn.cursor] = turn;
    const ranges = [...store.ranges, [from, to]].sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
        const last = merged.at(-1);
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else merged.push([...r]);
    }
    store.ranges = merged;

    return merged.find((r) => r[0] <= from && to <= r[1]);
}

/**
 * The session holds fewer turns than when it was opened ($total, from a part's answer: re-read shorter, its rewound turns
 * dropped): the store ends there. Turns and read stretches past it go, so no gap is left past the end to be read again.
 */
export function endAt(store, total) {
    store.total = total;
    store.turns.length = total;
    store.ranges = store.ranges.filter(([from]) => from < total).map(([from, to]) => [from, Math.min(to, total)]);

    return store;
}

/** Whether the turn at $cursor is here. */
export const hasTurn = (store, cursor) => store.ranges.some(([from, to]) => from <= cursor && cursor < to);

/**
 * The list to draw: {kind: 'block', from, to, key} for the blocks of each range, {kind: 'gap', from, to, key} for each
 * stretch between them. A block's key stays while its turns do; a run of tool turns cut by a part's end (serve does not
 * cut one shorter than 400 turns past its limit) grows into one block once the next part comes. tail: the session has
 * subagents no call starts; once its last turn is read (or it has none), they come last, as one block after it
 * ({kind: 'block', tail: true, from: total, to: total + 1, key: 'tail'}: a place after the last turn, no turn of it).
 */
export function itemsOf(store, { tail = false } = {}) {
    const items = [];
    let at = 0;
    for (const [from, to] of store.ranges) {
        if (from > at) items.push({ kind: 'gap', from: at, to: from, key: `gap:${at}` });
        for (const [a, b] of transcriptBlocks(store.turns.slice(from, to))) items.push({ kind: 'block', from: from + a, to: from + b, key: `b:${from + a}-${from + b}` });
        at = to;
    }
    if (at < store.total) items.push({ kind: 'gap', from: at, to: store.total, key: `gap:${at}` });
    else if (tail) items.push({ kind: 'block', tail: true, from: store.total, to: store.total + 1, key: 'tail' });

    return items;
}

/** The item a turn is in (its index in $items), or -1 when the list does not reach it. Items are in order of cursor. */
export function itemOf(items, cursor) {
    let lo = 0;
    let hi = items.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cursor < items[mid].from) hi = mid - 1;
        else if (cursor >= items[mid].to) lo = mid + 1;
        else return mid;
    }

    return -1;
}

/**
 * The part to ask for to show turn $cursor (sessions.turns' params, without the session's id), or null when it is here
 * already. A turn near the end asks for the part above the end, so the end shows full; any other, the part from it on
 * (serve starts it at the run of tool turns the turn is in).
 */
export function partFor(store, cursor, limit = PART) {
    if (cursor < 0 || cursor >= store.total || hasTurn(store, cursor)) return null;
    if (cursor >= store.total - limit) return { before: store.total, limit };

    return { cursor, limit };
}

/**
 * The part that fills a gap the person sees: [top, bottom) is where the gap is drawn, [viewTop, viewBottom) what the
 * view shows, both in the list's pixels. The turns read already above it in view: the part after them; below it in
 * view: the part above those; the view inside the gap (the person dragged the scrollbar there): the turn at the view's
 * top, guessed from where it is in the gap, and the part from it on.
 */
export function gapPart(gap, { top, bottom, viewTop, viewBottom }, limit = PART) {
    const above = top >= viewTop - 1;
    const below = bottom <= viewBottom + 1;
    if (above && (!below || top - viewTop <= viewBottom - bottom)) return { cursor: gap.from, limit };
    if (below) return { before: gap.to, limit };
    const share = bottom > top ? (viewTop - top) / (bottom - top) : 0;
    const cursor = Math.min(gap.to - 1, Math.max(gap.from, gap.from + Math.floor(share * (gap.to - gap.from))));

    return { cursor, limit };
}

/**
 * sessions.get's list to jump by, as the site's list of prompts: the person's prompts ({kind: 'prompt', cursor, n}) and
 * the messages other sessions sent ({kind: 'message', cursor, m, from}), in the session's order. A program from before
 * messages gives prompts without kind. Each kind is counted apart: the anchors are kt-p-<n> and kt-m-<m>.
 */
export const promptsIn = (list) => list.filter((p) => p.kind !== 'message');
export const messagesIn = (list) => list.filter((p) => p.kind === 'message');

/** How many of the session's prompts (sessions.get's prompts: {cursor, n}, in order) come before turn $cursor. */
export function promptsBefore(prompts, cursor) {
    let lo = 0;
    let hi = prompts.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (prompts[mid].cursor < cursor) lo = mid + 1;
        else hi = mid;
    }

    return lo;
}

/** The last prompt at or before turn $cursor (its index in $prompts), or -1 before the first. */
export const promptAt = (prompts, cursor) => promptsBefore(prompts, cursor + 1) - 1;

/**
 * A block's height before it is drawn, in pixels, from its turns: a guess the screen scales by how drawn blocks
 * compare with their guesses. A run of more than five tool calls is folded to one line (the site's renderTools).
 */
export function guessBlock(turns) {
    const first = turns[0];
    if (!first) return 60;
    if (first.role === 'tool') {
        const calls = turns.filter((t) => t.call || t.commit).length;
        return 18 + (calls > 5 ? 42 : 36 * Math.max(1, calls));
    }
    if ((first.flags ?? []).includes('interrupted')) return 36;
    const text = String(first.text ?? '');
    const lines = text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 95)), 0);
    // A long prompt shows its start and a "show all" (the site's prompt()).
    const shown = first.role === 'user' ? Math.min(lines, 14) : lines;

    return (first.role === 'user' ? 92 : 56) + shown * 22;
}

/** How tall the group of subagents no call starts is guessed before it is drawn: its line and a folded block or two. */
const TAIL_GUESS = 160;

/**
 * Where each item starts, from the heights measured so far (by key) and guesses for the rest: blocks by guessBlock,
 * scaled by how the measured ones compare with their guesses; gaps by the measured height of a turn on average.
 * Returns {offsets, perTurn}: offsets[i] the top of item i, offsets[n] the height of the list.
 */
export function layoutOf(items, store, measured, guesses = new Map()) {
    let guessed = 0;
    let found = 0;
    let turns = 0;
    const guess = (item) => {
        let g = guesses.get(item.key);
        if (g === undefined) {
            g = guessBlock(store.turns.slice(item.from, item.to));
            guesses.set(item.key, g);
        }
        return g;
    };
    for (const item of items) {
        // The group after the last turn has no turns: it says nothing of how tall turns are.
        if (item.kind !== 'block' || item.tail) continue;
        const h = measured.get(item.key);
        if (h === undefined) continue;
        guessed += guess(item);
        found += h;
        turns += item.to - item.from;
    }
    const scale = guessed > 0 ? found / guessed : 1;
    const perTurn = turns > 0 ? found / turns : 70;
    const offsets = new Array(items.length + 1);
    offsets[0] = 0;
    items.forEach((item, i) => {
        const h = item.kind === 'gap' ? (item.to - item.from) * perTurn : (measured.get(item.key) ?? (item.tail ? TAIL_GUESS : guess(item) * scale));
        offsets[i + 1] = offsets[i] + h;
    });

    return { offsets, perTurn };
}

/** Where turn $cursor is drawn (the list's pixels): its block's top, or its place in a gap, guessed. */
export function topOf(items, offsets, cursor) {
    const i = itemOf(items, cursor);
    if (i < 0) return cursor <= 0 ? 0 : offsets[items.length];
    const item = items[i];
    if (item.kind === 'block') return offsets[i];

    return offsets[i] + ((cursor - item.from) / (item.to - item.from)) * (offsets[i + 1] - offsets[i]);
}

/**
 * What keeps the view still while the list changes under it (a part came, a block was measured): the first turn that
 * starts in view, [viewTop, viewBottom), or else the one the view's top is in, and how far below its top the view's top
 * is (negative: the turn starts lower). The turns above it may turn out taller or shorter: it stays where it is. A view
 * showing only a gap keeps the turn guessed from its place in it.
 */
export function anchorAt(items, offsets, viewTop, viewBottom = viewTop) {
    if (!items.length) return null;
    let lo = 0;
    let hi = items.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (offsets[mid + 1] > viewTop) hi = mid;
        else lo = mid + 1;
    }
    // A turn jumped to shows a little below the view's top, under the end of the turn or the gap before it: it holds.
    for (let i = lo; i < items.length && offsets[i] < viewBottom; i++) {
        if (items[i].kind === 'block' && offsets[i] >= viewTop) return { cursor: items[i].from, delta: viewTop - offsets[i], gap: false };
    }
    const item = items[lo];
    if (item.kind === 'block') return { cursor: item.from, delta: viewTop - offsets[lo], gap: false };
    const h = offsets[lo + 1] - offsets[lo];
    const share = h > 0 ? Math.max(0, Math.min(1, (viewTop - offsets[lo]) / h)) : 0;
    const cursor = Math.min(item.to - 1, item.from + Math.floor(share * (item.to - item.from)));

    return { cursor, delta: viewTop - topOf(items, offsets, cursor), gap: true };
}

/**
 * Where the view's top is once the list is laid out as $offsets, while the person scrolls: the item $index, which was
 * $screenTop pixels below the view's top (negative: above it), stays there (the browser's scroll anchoring keeps it), so
 * the view's top is that much above the item's new place. The items to draw are those around this, not around the old
 * scrollTop: after a change above the view, those would leave out the very item the browser holds the view by.
 */
export const viewTopKeeping = (offsets, index, screenTop) => offsets[index] - screenTop;

/**
 * Where the view's top goes for $anchor (anchorAt's) once the list changed: the same distance below its turn. A turn
 * guessed in a gap that is now drawn shows at its block's top.
 */
export function anchorTop(items, offsets, anchor) {
    const i = itemOf(items, anchor.cursor);
    const top = topOf(items, offsets, anchor.cursor);
    if (anchor.gap && i >= 0 && items[i].kind === 'block') return top;

    return top + anchor.delta;
}

/* ---------- a search hit, found again in the turn drawn ---------- */

/**
 * Which change of $path in a block the turn at $cursor is: 0 for the block's first change of that file, -1 when none
 * is there up to it. A change is told on the reply that follows its call (turn.change), and the block draws each one
 * as a "changed <path>" line in that call, in order: the n-th such line of the file is this change. turns: the
 * session's turns by cursor; from: the block's first.
 */
export function changeNth(turns, from, cursor, path) {
    if (!path) return -1;
    let n = 0;
    for (let c = from; c <= cursor; c++) if (turns[c]?.change?.path === path) n++;

    return n - 1;
}

/** The shortest piece of an excerpt worth looking for, and the longest (a window around the words). */
const NEEDLE_MIN = 8;
const NEEDLE_MAX = 80;

/**
 * What to look for in a turn as the site draws it to find where an excerpt of search.query is (its text: about 320
 * characters of the turn's own text, "…" where cut). The site draws a tool's output as it is, but a reply's markdown as
 * HTML: the pieces of the excerpt's lines between markdown's own characters are what both keep. Those with the words
 * searched first (a window around the first word of a long one), then the longest; a file's path for a change.
 */
export function findNeedles(text, query, { path = null } = {}) {
    const terms = markTerms(query);
    const has = (s) => terms.find((t) => s.toLowerCase().replace(/ё/g, 'е').includes(t));
    const pieces = String(text ?? '')
        .replace(/^…|…$/g, '')
        .split('\n')
        // A call's input is JSON in the excerpt and its keys and values on lines when drawn (callBody): cut at its
        // punctuation and escapes too.
        .flatMap((line) => line.split(/[`*_#>|[\]]+|\]\(|^\s*[-+]\s+|^\s*\d+[.)]\s+|\\[nrt"\\]|"\s*:\s*"?|"?\s*,\s*"|\{"|"\}/))
        .map((s) => s.trim())
        .filter((s) => s.length >= NEEDLE_MIN);
    const cut = (s) => {
        if (s.length <= NEEDLE_MAX) return s;
        const term = has(s);
        const at = term ? s.toLowerCase().replace(/ё/g, 'е').indexOf(term) : 0;
        const from = Math.max(0, Math.min(s.length - NEEDLE_MAX, at - 20));
        return s.slice(from, from + NEEDLE_MAX);
    };
    const ranked = [...pieces.filter(has).sort((a, b) => b.length - a.length), ...pieces.filter((s) => !has(s)).sort((a, b) => b.length - a.length)];

    return [...new Set([...(path ? [path] : []), ...ranked.map(cut)])].slice(0, 8);
}

/* ---------- Дополнение 17: the head's figures, the ways to look at a session, what the privacy check did ---------- */

const num = (value) => Number(value ?? 0).toLocaleString('en-US');
const word = (value, one, many = `${one}s`) => (Number(value) === 1 ? one : many);

/**
 * The head's figures, each a figure and its word, in one even row (sessions.get: stats, tokens, total): prompts, the
 * messages other sessions sent, tool calls, files changed, turns, tokens, subagents. A figure of none is left out but
 * prompts, tool calls and turns; what subagents did of it is said in its title. tokensText: how tokens are written short.
 */
export function headFigures(stats = {}, tokensUsed = null, total = 0, tokensText = (v) => num(v), changed = null) {
    const sub = (part, all, what) => (part ? `${num(all)} ${what}, ${num(part)} of them by subagents` : null);
    const t = Number(tokensUsed?.total ?? 0);
    const st = Number(tokensUsed?.subagents ?? 0);
    const figures = [
        { id: 'prompts', value: num(stats.prompts), word: word(stats.prompts ?? 0, 'prompt') },
        ...(stats.messages ? [{ id: 'messages', value: num(stats.messages), word: word(stats.messages, 'message from sessions', 'messages from sessions') }] : []),
        { id: 'calls', value: num(stats.calls), word: word(stats.calls ?? 0, 'tool call'), title: sub(stats.subagent_calls, stats.calls, 'tool calls'), note: callsNote(stats) },
        ...(changed ? filesFigure(changed) : stats.files ? [{ id: 'files', value: num(stats.files), word: word(stats.files, 'file changed', 'files changed'), title: sub(stats.subagent_files, stats.files, 'files changed') }] : []),
        { id: 'turns', value: num(total), word: word(total, 'turn') },
        ...(t ? [{ id: 'tokens', value: tokensText(t), word: 'tokens', title: `${num(t)} tokens${st ? `, ${num(st)} of them its subagents spent (${st / t < 0.01 ? '<1' : Math.round((st / t) * 100)}%): counted with this session` : ''}` }] : []),
        ...(stats.subagents ? [{ id: 'subagents', value: num(stats.subagents), word: word(stats.subagents, 'subagent') }] : []),
    ];

    return figures.map((f) => ({ title: null, ...f }));
}

/**
 * The calls of a session that ran subagents, said apart beside the head's figure (Дополнение 23, finding 7: the head
 * said 920 and the Tool calls tab 913, both right): "913 of its own, 7 by subagents"; null without subagents' calls.
 */
export function callsNote(stats = {}) {
    const by = Number(stats.subagent_calls ?? 0);
    if (!by) return null;
    return `${num(Number(stats.calls ?? 0) - by)} of its own, ${num(by)} by subagents`;
}

/**
 * The Tool calls tab's line: its own calls (sessions.calls lists those) and how many failed, and, when its subagents
 * made some, how many more they made and where to read them, in the same words as the head (callsNote).
 */
export function callsLine({ calls = 0, failed = 0 } = {}, stats = {}) {
    const by = Number(stats.subagent_calls ?? 0);
    const own = `${num(calls)} ${word(calls, 'tool call')}${by ? ' of its own' : ''}, ${num(failed)} failed.`;
    return by ? `${own} ${num(by)} more by its subagents, in their blocks in the conversation.` : own;
}

/**
 * "N files changed" from one answer of sessions.files (new 1.12.2026: files and outside): the files in its folders and
 * those outside them, one number of the two and its title saying each; [] when it changed none.
 */
export function filesFigure({ files = [], outside = [] } = {}) {
    const f = filesCount(files.length, outside.length);
    return f ? [{ id: 'files', value: num(f.all), word: f.word, title: f.title }] : [];
}

/**
 * One count of the files a session changed, for its head (sessions.files: files and outside) and its row in Sessions
 * (sessions.list: files_changed and files_outside, the same two by the program's one rule, schema 24; Дополнение 24,
 * finding 5: the row said 28 and the head 74): {all, word, title} with the two said apart, or null when none.
 */
export function filesCount(inside, out) {
    const i = Number(inside) || 0;
    const o = Number(out) || 0;
    const all = i + o;
    if (!all) return null;
    const w = word(all, 'file changed', 'files changed');
    return { all, word: w, title: `${num(all)} ${w} — ${num(i)} in its folders, ${num(o)} outside` };
}

/** The ways to look at a session: all of it, the person's prompts alone, the agent's tool calls, the files it changed in order. */
export const SESSION_MODES = [
    { id: 'conversation', label: 'Conversation' },
    { id: 'prompts', label: 'Prompts only' },
    { id: 'calls', label: 'Tool calls' },
    { id: 'changes', label: 'Changes' },
];

/**
 * The ways this program can show (can: whether serve has a method, from serve.hello's methods): Tool calls needs
 * sessions.calls; the others are there with any program, the prompts and the changes as it can give them.
 */
export const modesFor = (can) => SESSION_MODES.filter((m) => m.id !== 'calls' || can('sessions.calls'));

/** Find in this session: "3 of 47" for the match shown (i, from 0) of total; nothing typed: none; none found: "No match". */
export function findCounter({ query = '', total = null, i = -1, loading = false } = {}) {
    if (!String(query).trim()) return '';
    if (total === null) return loading ? 'Finding…' : '';
    if (!total) return 'No match';
    return i < 0 ? `${num(total)} ${word(total, 'match', 'matches')}` : `${num(i + 1)} of ${num(total)}`;
}

/** The next match to show from i (step 1 or -1), round the ends; loaded: how many of total are here. -1 with none. */
export function findStep(i, step, total) {
    if (!total) return -1;
    if (i < 0) return step > 0 ? 0 : total - 1;
    return (i + step + total) % total;
}

/**
 * What a call's summary is: the program says some in brackets instead of the call ("[content not shown, the file may
 * hold secrets]"), shown as it is, quietly, not as a command. {text, quiet}.
 */
export const callSummary = (summary) => {
    const text = String(summary ?? '').trim();
    return { text, quiet: /^\[[^\]]*\]$/.test(text) };
};

/** What a change of sessions.changes says beside its diff, in words: why there is no diff or only part, where it came from. */
export function changeNotes(c = {}) {
    const notes = [];
    if (c.diff === null || c.diff === undefined) {
        notes.push(c.withheld === 'sensitive' ? 'No diff kept: the file may hold secrets' : c.withheld === 'generated' ? 'No diff kept: a generated file' : c.withheld === 'limit' ? 'No diff kept: too large to keep' : 'No diff kept');
    } else if (c.truncated) notes.push('Only part of the diff is kept');
    if (c.outside) notes.push('Outside the session’s folders');
    if (c.subagent) notes.push('By a subagent');
    if (c.by_command) notes.push('Written by a command: the git snapshots saw it, no edit call shows it');
    return notes;
}

/** The files a session changed (sessions.files), in the order it first changed each one. */
export const changesInOrder = (files = []) => [...files].sort((a, b) => (a.first_cursor ?? 0) - (b.first_cursor ?? 0) || String(a.path).localeCompare(String(b.path)));

/**
 * The privacy line and what it means (sessions.get redacted: {values, home_paths}), as the program does it: the check
 * ran when the session was read into the index, so the index on this computer keeps it so; a send runs it again on the
 * agent's file before anything leaves, and keepplain.com checks once more; the agent's own files are only read.
 */
/**
 * The confirmation's heading for what the check before a send hid (the preview's findings, a value each), in the words of
 * a session's own line ("values replaced"), the count not hidden: the check before a send also takes the user name
 * (type USER_NAME), which the index's count does not, so it is said apart ("10 values and your user name").
 */
export function sendFoundLine(findings = []) {
    const user = findings.some((f) => f.type === 'USER_NAME');
    const values = findings.filter((f) => f.type !== 'USER_NAME').length;
    if (!values && !user) return 'No keys, tokens or addresses found';
    if (!values) return 'Your user name replaced with [REDACTED]';

    return `${num(values)} ${word(values, 'value')}${user ? ' and your user name' : ''} replaced with [REDACTED]`;
}

export function privacyWords(redacted = {}) {
    const values = Number(redacted.values ?? 0);
    const homes = Number(redacted.home_paths ?? 0);
    const parts = [
        ...(values ? [`${num(values)} ${word(values, 'value')} replaced with [REDACTED]`] : []),
        ...(homes ? [`${num(homes)} home ${word(homes, 'folder')} shortened to ~`] : []),
    ];
    const line = parts.length ? parts.join(', ') : 'No keys, tokens or addresses found';
    const found = parts.length
        ? 'The privacy check did this when the session was read into the index on this computer: the index keeps it so, and what you read and search here is that copy.'
        : 'The privacy check found nothing to hide when the session was read into the index on this computer.';

    return {
        line,
        more: [
            found,
            'Sending it runs the same check again on your agent’s file before anything leaves this computer, and keepplain.com checks once more.',
            'Your agent’s own files are only read: nothing in them is changed.',
        ],
    };
}
