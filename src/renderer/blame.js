// The Blame screen's parts that need no window: a file as `keepplain serve` gives it in two steps (blame.file: its lines
// and commits; blame.edits: the agent's edit behind each line, the plugin's scripts/local/serve.mjs, "Blame"), turned
// into the runs of lines the gutter labels, the bar of who wrote what, the "why" panel of what is
// selected, and the file picker's fuzzy match. The code is the person's own file and the requests and names are from
// sessions, so everything is escaped. The screen (screens/blame.js) keeps the state and the DOM.

import { AGENTS, LOCALE, agentClass } from './lib/html.js';
import { clockText, dayText, momentText } from './lib/dates.js';
import { indexStateWords } from './setup.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** git blame's commit of the lines not committed yet. */
export const UNCOMMITTED = '0'.repeat(40);
/** A run of the same edit this many lines or fewer below its last run says so instead of repeating the request. */
export const AGAIN_WITHIN = 14;

const NAMES = Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [id, a.name]));
const agentName = (id) => NAMES[id] ?? (id ? String(id) : 'An agent');

/** The class that gives an agent its colour (style.css, --ag-*): the five the app knows, any other, or none. */
// The agent's colour class: lib/html.js, the one place every screen takes it from.
export { agentClass };

/** An agent's mark in its colour (its two letters), a person's initials in a circle, a session no longer here. */
export const agentMark = (agent, cls = '') => `<span class="am ${agentClass(agent)}${cls ? ` ${cls}` : ''}" aria-hidden="true">${esc(AGENTS[agent]?.mark ?? '··')}</span>`;
const initials = (name) => String(name ?? '?').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const personMark = (name, cls = '') => `<span class="am person${cls ? ` ${cls}` : ''}" aria-hidden="true">${esc(initials(name))}</span>`;
/** The person at this computer, as the mockup marks "You · by hand". */
const youMark = (cls = '') => `<span class="am you${cls ? ` ${cls}` : ''}" aria-hidden="true">you</span>`;
const goneMark = (cls = '') =>`<span class="am gone${cls ? ` ${cls}` : ''}" aria-hidden="true">··</span>`;

const KEYWORDS = 'import|from|export|default|const|let|var|async|function|fn|func|def|await|return|yield|if|else|elif|for|foreach|while|do|switch|match|case|break|continue|new|null|nil|None|true|false|True|False|class|interface|trait|enum|struct|type|extends|implements|public|private|protected|static|readonly|abstract|final|use|namespace|package|try|catch|finally|throw|throws|this|self|in|of|as|is|not|and|or';
const TOKENS = new RegExp(
    `(^\\s*(?:\\/\\/|#(?!\\[)|--|\\/\\*|\\*).*$|\\/\\/.*$)|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\`)|\\b(${KEYWORDS})\\b|\\b(\\d[\\d_.]*)\\b|([A-Za-z_$][\\w$]*)(?=\\()`,
    'g',
);

/**
 * One line of code as HTML: comments, strings, keywords, numbers and called names in spans (tok-c, tok-s, tok-k,
 * tok-n, tok-f), the rest escaped. A line at a time, so a comment or a string over several lines is plain after its
 * first; a line that starts a comment's own way (//, #, --, /*, a docblock's *) is a comment.
 */
export function highlight(line) {
    let out = '';
    let last = 0;
    for (const m of String(line).matchAll(TOKENS)) {
        out += esc(line.slice(last, m.index));
        const kind = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 'n' : 'f';
        out += `<span class="tok-${kind}">${esc(m[0])}</span>`;
        last = m.index + m[0].length;
    }

    return out + esc(String(line).slice(last));
}

const day = (iso) => dayText(iso);
const clock = (iso) => clockText(iso);
export const when = (iso) => momentText(iso);
const n = (v) => Number(v ?? 0).toLocaleString('en-US');

/** How long ago, as short as the gutter has room for: "40 min", "5 h", "9 d", "7 wk", "2 mo", "1 y". */
export function shortAgo(iso, now = Date.now()) {
    const ms = now - Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const min = Math.max(0, Math.round(ms / 60_000));
    if (min < 60) return `${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `${h} h`;
    const d = Math.round(h / 24);
    if (d < 21) return `${d} d`;
    if (d < 60) return `${Math.round(d / 7)} wk`;
    if (d < 365) return `${Math.round(d / 30)} mo`;

    return `${Math.round(d / 365)} y`;
}

/** The first line of a request, as the gutter quotes it. */
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/* ---------- the file, in two steps ---------- */

/**
 * A file as blame.file gives it, before its edits: {file (its path in the repository), root, rev, ticket, lines,
 * commits, edits: null, lineEdits: null}. The lines' numbers are the file's (a part asked with from..to starts at from).
 */
export function fileDoc(r) {
    // tracked false: git does not know the file (new and not added, or, ignored, one its .gitignore leaves out).
    return { file: r.file, root: r.root, rev: r.rev ?? 'HEAD', ticket: r.ticket ?? null, lines: r.lines ?? [], commits: r.commits ?? {}, edits: null, lineEdits: null, project: null, keptSince: null, sessions: [], tracked: r.tracked !== false, ignored: r.ignored === true };
}

/**
 * What the head says of a file git does not know (blame.file tracked false), in place of "blamed at HEAD" and "N lines
 * not committed": {badge, text}; null for a file git tracks.
 */
export function untrackedWords(doc) {
    if (!doc || doc.tracked !== false) return null;

    return doc.ignored
        ? { badge: 'Git ignores this file', text: 'Its .gitignore leaves it out, so none of its lines is ever committed: each is put to the agents’ edits since the last commit.' }
        : { badge: 'Git does not know this file', text: 'It is new and not added to git yet: none of its lines is committed, each is put to the agents’ edits since the last commit.' };
}

/**
 * The file with blame.edits' answer: each commit with what the second step adds, each line's edit (or why none) beside
 * it, by the line's number. The two together are `keepplain blame --json`.
 */
export function withEdits(doc, e) {
    const commits = {};
    for (const [sha, c] of Object.entries(doc.commits)) commits[sha] = { ...c, ...(e.commits?.[sha] ?? {}) };
    const byN = new Map((e.lines ?? []).map((l) => [l.n, l]));

    return { ...doc, commits, edits: e.edits ?? {}, lineEdits: doc.lines.map((l) => byN.get(l.n) ?? { n: l.n, edit: null, none: 'not_asked' }), project: e.project ?? null, keptSince: e.kept_since ?? null, sessions: e.sessions ?? [], indexing: e.indexing ?? null, index: e.index ?? null, changed: e.changed === true, team: e.team ?? null };
}

/**
 * Whether the git snapshots saw the agent change a file by a command (sessions.files by_command: a change no edit call of
 * its shows), said for what it is: beside edit calls, "also by a command"; with none, "by a command". Not "this file was
 * changed by commands", which most of them were not.
 */
export function commandBadge(f) {
    if (!f?.by_command) return '';
    const also = Number(f.edits ?? 0) > 0;

    return `<span class="badge" title="${also ? 'Besides its edit calls, the git snapshots saw the agent change this file by a command: a change no edit call of its shows' : 'The git snapshots saw the agent change this file by a command: no edit call of its shows it'}">${also ? 'also by a command' : 'by a command'}</span>`;
}

/**
 * Whether a file a session changed (sessions.files) has a way into Blame: "blame" (on this computer, in a git
 * repository), "not_git" (on this computer, in no repository: Blame cannot tell of it), "away" (not on this computer).
 */
export function blameWay(f) {
    if (!f?.file || f.repository === null) return 'away';

    return f.repository === false ? 'not_git' : 'blame';
}

/** How far from their old place lines picked are looked for by their text, once the file changed (followLines). */
export const FOLLOW_WITHIN = 200;

/**
 * The lines picked, found again in the file as it is now by their text: {from, to, found}. The nearest place within
 * FOLLOW_WITHIN lines where all of them stand in a row as they were; not found (they changed, or are gone): the same
 * line numbers, found false, and the screen says so rather than "the lines you picked".
 */
export function followLines(picked, lines) {
    const texts = picked?.texts ?? [];
    if (!texts.length || !lines?.length) return { from: picked?.from ?? null, to: picked?.to ?? null, found: false };
    const first = lines[0].n;
    const at = (n) => lines[n - first]?.text;
    const fits = (from) => texts.every((t, k) => at(from + k) === t);
    for (let d = 0; d <= FOLLOW_WITHIN; d++) {
        for (const from of d ? [picked.from + d, picked.from - d] : [picked.from]) {
            if (from >= first && fits(from)) return { from, to: from + texts.length - 1, found: true };
        }
    }

    return { from: picked.from, to: picked.to, found: false };
}

/**
 * What the bar above the code says of the file on the disk: {kind, text, action|null}, or null. changed (blame.edits):
 * the file changed since Blame read it, the answer is of the text shown — Blame again. again: it changed, and is shown
 * again as it is now, at the lines picked (said once).
 */
export function diskNote(doc, again = false) {
    if (doc?.changed) return { kind: 'warn', text: 'The file changed on the disk since Blame read it: what is shown is the file as it was then.', action: { name: 'bl-again', label: 'Blame again' } };
    // again: true (nothing was picked), {found, moved, from} (the lines picked, found by their text or not).
    if (again && again.found === false) return { kind: 'info', text: 'The file changed on the disk: it is shown again as it is now, at the same line numbers. The lines you picked are not there as they were.', action: null };
    if (again?.moved) return { kind: 'info', text: `The file changed on the disk: it is shown again as it is now, with the lines you picked, now at line ${again.from.toLocaleString('en-US')}.`, action: null };
    if (again?.found) return { kind: 'info', text: 'The file changed on the disk: it is shown again as it is now, with the lines you picked.', action: null };
    if (again) return { kind: 'info', text: 'The file changed on the disk: it is shown again as it is now.', action: null };

    return null;
}

/** Whether the answer is of an index that has not read this computer's sessions through (IndexState complete false). */
const unreadIndex = (doc) => doc?.index?.complete === false;

/** Why the index has not read the sessions through (IndexState.why), as a sentence's start. */
const INDEX_WHY = {
    new: 'the index has not read all your sessions yet: its first indexing is not over',
    cleared: 'the index was cleared on the Storage page and has not read your sessions back',
    rebuild: 'the index is read again from the start, and that is not over',
    upgrade: 'the index reads your sessions again after an update of KeepPlain, and that is not over',
    failed: 'the index could not read some of your sessions, which wait to be read again',
    stopped: 'the last indexing stopped before the end',
};
const indexWhy = (doc) => INDEX_WHY[doc?.index?.why] ?? 'the index has not read all your sessions yet';

/**
 * What Blame says above the code of the index behind its answer: {kind: info | warn, title, text, action: {name,
 * label} | null}, or null when there is nothing to say. An index that has not read the sessions through (doc.index
 * complete false: new, cleared, rebuild, upgrade) says so and what to do: read the sessions back after a clear, see
 * how far a run is, go on with one stopped half way, or Blame again once it is done. Otherwise, an answer given
 * during an index run says what is missing from it (indexingNote). going: whether a run is going on now; run: the
 * last run (index.status), which, when it read every session after the answer came (doc.answeredAt), makes it old.
 */
export function indexNote(doc, going, run = null) {
    if (!unreadIndex(doc)) {
        const ix = indexingNote(doc, going);
        return ix ? { kind: 'info', ...ix, action: { name: 'bl-reload', label: 'Blame again' } } : null;
    }
    const why = doc.index.why;
    const unread = (doc.lineEdits ?? []).filter((l) => l.none === 'not_read_yet').length;
    const lines = unread ? `${unread.toLocaleString('en-US')} ${unread === 1 ? 'line is' : 'lines are'} of sessions it has not read: ${unread === 1 ? 'it says' : 'they say'} so, not who wrote ${unread === 1 ? 'it' : 'them'}.` : 'Lines of sessions it has not read would say so, not who wrote them.';
    // A run of every session started after this answer and read them all: the answer is from before it.
    const readSince = !going && run?.status === 'done' && run.scope === 'all' && !Number(run.failed) && doc.answeredAt && run.started_at > doc.answeredAt;
    if (readSince) return { kind: 'info', title: 'Indexing is done.', text: 'This answer is from before it: Blame again for what it read.', action: { name: 'bl-reload', label: 'Blame again' } };
    if (going) {
        const title = { new: 'Your sessions are being indexed for the first time.', cleared: 'Your sessions are being read back.', rebuild: 'The index is being read again from the start.', upgrade: 'The index is being updated: it reads your sessions again.', failed: 'The sessions not read are being read.', stopped: 'Indexing goes on where it stopped.' }[why] ?? 'Your sessions are being indexed.';
        return { kind: 'info', title, text: `${lines} Blame again once it is done.`, action: { name: 'ix-toggle', label: 'See how far it is' } };
    }
    // The answer came during a run that is over now: what it read since is not in this answer.
    if (doc.indexing) return { kind: 'info', title: 'Indexing is done.', text: `This answer is from while it was going. ${lines} Blame again for what it read.`, action: { name: 'bl-reload', label: 'Blame again' } };
    // The same words as the sidebar, Home and Storage (setup.js indexStateWords): by why (new, cleared, rebuild,
    // upgrade, stopped) and by the sessions a run could not write (a full disk, a held index, other).
    const w = indexStateWords(doc.index, { error: run?.error ?? null });

    return { kind: 'warn', title: w.title, text: `${lines} ${w.text} Blame again once ${w.why === 'upgrade' ? 'it is done' : 'they are read'}.`, action: w.action ? { name: w.action[0], label: w.action[1] } : null, detail: w.detail };
}

/** Where a line is in the file's list: its number less the first one's. */
export const indexOf = (doc, lineNumber) => lineNumber - (doc.lines[0]?.n ?? 1);

/**
 * What the bar above the code says of an address from an editor (keepplain://blame): {kind: info | warn, text}, or
 * null when Blame was not opened from one. editor: {line, to} as asked, or {refused}; total: the lines the file has.
 */
export function editorNote(editor, total = null) {
    if (!editor) return null;
    if (editor.refused) return { kind: 'warn', text: 'Your editor sent an address KeepPlain could not read: nothing was opened from it.' };
    const range = editor.to && editor.to !== editor.line;
    const at = editor.line ? (range ? `lines ${editor.line.toLocaleString('en-US')}–${editor.to.toLocaleString('en-US')}` : `line ${editor.line.toLocaleString('en-US')}`) : null;
    if (editor.line && Number.isInteger(total) && editor.line > total) {
        return { kind: 'warn', text: `Your editor asked for ${at}, but the file has ${total.toLocaleString('en-US')} ${total === 1 ? 'line' : 'lines'}: it is shown from the start.` };
    }

    return { kind: 'info', text: `Opened from your editor${at ? ` at ${at}` : ''}.` };
}

/**
 * What Blame says of an index run, when its answer came during one (doc.indexing): {title, text}. going: whether the
 * run is still going now (the sidebar's index state). Still going: sessions not read yet are missing; done since: the
 * answer is from before it ended, Blame again for what it read. null: the answer was not during a run.
 */
export function indexingNote(doc, going) {
    if (!doc?.indexing) return null;
    const unread = (doc.lineEdits ?? []).filter((l) => l.none === 'not_indexed_yet').length;
    const lines = `${unread.toLocaleString('en-US')} ${unread === 1 ? 'line' : 'lines'}`;
    if (going) return { title: 'Your sessions are being indexed.', text: `Sessions not read yet are missing from this answer${unread ? `: ${lines} ${unread === 1 ? 'names one' : 'name them'}` : ''}. Blame again once it is done.` };

    return { title: 'Indexing is done.', text: `This answer is from while it was going${unread ? `: ${lines} named sessions it had not read then` : ''}. Blame again for what it read.` };
}

/** Every part of a long file of $lines lines, in order, $size lines each (the last what is left): [{from, to}]. */
export function partsOf(lines, size) {
    const out = [];
    for (let from = 1; from <= lines; from += size) out.push({ from, to: Math.min(lines, from + size - 1) });

    return out;
}

/** The part of a long file of $lines lines that holds line $n, on the parts' own bounds ($size: 1–10,000, 10,001–20,000, …). */
export function partAt(n, lines, size) {
    const from = Math.floor((Math.min(n, lines) - 1) / size) * size + 1;

    return { from, to: Math.min(lines, from + size - 1) };
}

/** The reasons a line has no edit but a change the git snapshots saw (LineEdit.hand). */
const HANDS = new Set(['by_hand', 'between_turns', 'during_turns']);

/**
 * What a line is in KeepPlain's gutter: the agent's edit that wrote it (edit: its key, match: how sure), why there is
 * none (none, last), or pending while the second step has not answered. key: what puts lines in one run: an edit's lines
 * not checked (past_cut) are a run apart, so "not checked" is said of them alone; lines with no edit go by their
 * reason and their commit (a commit's author is the run's name).
 */
export function lineOwner(doc, i) {
    const line = doc.lines[i];
    const le = doc.lineEdits?.[i];
    if (!le) return { kind: 'pending', key: `c:${line.commit}`, commit: line.commit };
    if (le.edit && doc.edits[le.edit]) {
        const weak = le.match === 'past_cut';
        return { kind: 'edit', key: `e:${le.edit}${weak ? '|cut' : ''}`, unit: `e:${le.edit}`, edit: le.edit, match: le.match, hunk: le.hunk ?? null, commit: line.commit };
    }
    // Changed by the person (by_hand), between the agent's turns while other sessions were at work (between_turns), or in
    // the agent's own turns with no command of its writing the file while others were at work (during_turns): what the
    // git snapshots saw (hand), who did it said as far as it is known.
    if (HANDS.has(le.none) && le.hand && doc.edits[le.hand]) {
        return { kind: 'hand', key: `h:${le.hand}`, unit: `h:${le.hand}`, none: le.none, hand: le.hand, match: le.match ?? null, hunk: le.hunk ?? null, commit: line.commit };
    }
    // A commit no session here made, whose session the site names (team blame: a teammate's, or the person's own from
    // another computer): that session's, at its commit.
    if (le.none === 'team_session' && teamOf(doc, line.commit)) return { kind: 'team', key: `t:${line.commit}`, unit: `t:${line.commit}`, none: 'team_session', commit: line.commit };
    const unc = line.commit === UNCOMMITTED;
    // Lines the snapshots saw nothing of and lines of sessions with none are told apart: a run each.
    const unit = `n:${le.none ?? 'none'}:${unc ? 'unc' : line.commit}${le.snapshots === true ? ':s' : le.snapshots === false ? ':x' : le.snapshots === 'cleared' ? ':c' : ''}`;

    return { kind: 'none', key: unit, unit, none: le.none ?? 'not_asked', last: le.last ?? null, snapshots: le.snapshots ?? null, commit: line.commit };
}

/**
 * The site's session behind commit $sha (the program's team blame: commits[sha].team, else .closed): {closed, agent,
 * author, title?, url, mine?}, or null. Its words come from the network: always escaped where drawn.
 */
export function teamOf(doc, sha) {
    const c = doc.commits?.[sha];
    const t = c?.team?.[0];
    if (t) return { ...t, closed: false };
    const closed = c?.closed?.[0];

    return closed ? { ...closed, closed: true } : null;
}

/** Who the site's session is, as said: the person's own from another computer, a teammate by name. */
const teamWho = (t) => (t.mine ? 'You, on another computer' : (t.author ?? 'A teammate'));
const teamHost = (t) => {
    try {
        return new URL(t.url).host;
    } catch {
        return 'the site';
    }
};

/**
 * The runs of lines the gutter labels, in order: {i, key, from, to (line numbers), first (index of from), owner}. In
 * git's mode a run is one commit's lines; in KeepPlain's, one edit's (lineOwner). again: the first line of an earlier
 * run of the same edit (or commit) ending AGAIN_WITHIN lines or fewer above, said instead of its request again; only
 * for an agent's edit and git's commits (a person's short name is repeated).
 */
export function groupsOf(doc, mode = 'sessions') {
    const groups = [];
    const last = new Map();
    doc.lines.forEach((line, i) => {
        const owner = mode === 'git' ? { kind: 'commit', key: `c:${line.commit}`, unit: `c:${line.commit}`, commit: line.commit } : lineOwner(doc, i);
        const prev = groups.at(-1);
        if (prev && prev.key === owner.key) {
            prev.to = line.n;
            return;
        }
        groups.push({ i: groups.length, key: owner.key, from: line.n, to: line.n, first: i, owner, again: null });
    });
    for (const g of groups) {
        const before = last.get(g.key);
        const repeatable = g.owner.kind === 'edit' || (g.owner.kind === 'commit' && g.owner.commit !== UNCOMMITTED);
        if (before && repeatable && g.from - before.to - 1 <= AGAIN_WITHIN) g.again = before.again ?? before.from;
        last.set(g.key, g);
    }

    return groups;
}

/** The trailers' sessions of a commit, shortened: "efaf2f8e". */
const trailer = (c) => (c?.agent_sessions?.[0] ? String(c.agent_sessions[0]).slice(0, 8) : null);

/** A line past a change the snapshots saw and kept only in part (cut, its last a stretch they saw): it names nobody. */
const cutSeen = (doc, o) => Boolean(o.none === 'cut' && o.last?.edit && (doc.edits[o.last.edit]?.basis === 'snapshot' || doc.edits[o.last.edit]?.by === 'person'));

/**
 * Why no agent edit wrote a line, in a few words, the same in the gutter, the panel and the cards: "likely, not
 * checked" only of an edit cut short (a change the snapshots kept in part names nobody, so not "likely").
 */
const noneWord = (doc, o) => (cutSeen(doc, o) ? 'not checked' : (NONE_WORDS[o.none]?.t ?? ''));

/** Why no agent edit wrote a line, in the gutter's few words and the panel's full ones. */
const NONE_WORDS = {
    before_index: { t: 'before KeepPlain', meta: 'older than the index' },
    no_session: { t: 'no session found', meta: '' },
    not_in_edits: { t: 'no agent wrote it as it is', meta: 'by hand or a command' },
    cut: { t: 'likely, not checked', meta: 'the edit’s diff is cut' },
    withheld: { t: 'content not kept', meta: 'may hold secrets' },
    session_gone: { t: 'Session no longer here', meta: '' },
    not_indexed_yet: { t: 'session not indexed yet', meta: '' },
    not_read_yet: { t: 'not read yet', meta: 'the index is still reading' },
    not_asked: { t: 'not looked up', meta: 'beyond the newest 300 commits' },
    team_session: { t: 'a teammate’s session', meta: 'on the site' },
    uncommitted: { t: 'not committed', meta: 'no agent edit since the last commit' },
};

/**
 * What is said of a run: {cls, mark, t, when, ago?, word?, meta, dot, title}. The gutter draws only its mark and its
 * time (ago in git's); its word (what wrote lines no agent edit did) and its title are said on hover (gutterTitle), t and
 * meta by the sticky label's title and the tests. KeepPlain's: the agent's mark, the request, the turn and the commit.
 * Lines no edit wrote: their commit's author (initials as the mark) and why, never "by hand" (the program cannot tell a
 * person's hand from an agent's command). git's: the author's initials, the day, the commit.
 */
export function labelOf(doc, g, { mode = 'sessions', now = Date.now() } = {}) {
    const o = g.owner;
    const c = doc.commits[o.commit] ?? {};
    const unc = o.commit === UNCOMMITTED;
    const len = g.to - g.from + 1;
    const sha = unc ? '<span class="nc">not committed</span>' : esc(c.short ?? String(o.commit).slice(0, 7));
    if (mode === 'git' || o.kind === 'pending') {
        const who = unc ? '<span class="wh">Not committed yet</span>' : `<span class="wh">${esc(c.author ?? '?')}</span> <span class="muted">· ${esc(day(c.author_time))}</span>`;
        return {
            cls: `ag-person person${unc ? ' unc' : ''}${o.kind === 'pending' ? ' pending' : ''}`, mark: o.kind === 'pending' ? goneMark() : unc ? '<span class="am person unc" aria-hidden="true">±</span>' : personMark(c.author), t: who, word: unc ? 'Not committed yet' : (c.author ?? '?'),
            ago: unc ? '' : esc(shortAgo(c.author_time, now)),
            when: unc ? '' : esc(c.short ?? ''), meta: !unc && len > 1 && c.subject ? `<span class="mono">${esc(c.subject)}</span>` : '', dot: false,
            title: unc ? 'Not committed yet' : `${c.short} ${c.subject ?? ''} — ${c.author ?? ''}, ${day(c.author_time)}`,
        };
    }
    if (o.kind === 'edit') {
        const e = doc.edits[o.edit];
        const weak = o.match === 'past_cut';
        const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);
        const turn = (e.subagent ? e.subagent.cursor : e.cursor) + 1;
        // The person's request, in their words; a request another session sent (its message, often the same brief for
        // hundreds of lines): the session's own name instead, the message is the panel's.
        const ask = e.request?.text && e.request.from !== 'session' ? oneLine(e.request.text) : null;
        // What the git snapshots saw change in the working tree while the session worked, no edit call of it writing
        // it: weaker than an edit (another program, a person, a session beside it could have changed it then), said so.
        const snap = e.basis === 'snapshot';
        // A command of the agent's whose text writes the file (the program's command.writes): said as that, still no
        // edit call; otherwise only that no edit call wrote it.
        const byCommand = snap && e.command?.writes === 'writes';
        // A line no edit holds whose text a shell command of the session's holds word for word (match script): likely
        // that command's, not checked; said so, apart from an edit call.
        const script = e.basis === 'command';
        return {
            cls: `${agentClass(e.agent)}${unc ? ' unc' : ''}${weak || snap || script ? ' weak' : ''}${e.subagent ? ' sub' : ''}${snap ? ' snap' : ''}${script ? ' script' : ''}`,
            mark: agentMark(e.agent),
            t: ask ? `<span class="q">${esc(ask)}</span>` : `<span class="muted">${esc(e.title || 'Untitled session')}</span>`,
            when: esc(shortAgo(e.at, now)),
            dot: unc && len === 1,
            meta: `<b>${esc(who)}</b> · ${esc(requestPlace(e, turn))} · ${sha}${weak ? ' · <span class="nc">likely, not checked</span>' : ''}${snap ? ` · <span class="nc">${byCommand ? 'by a command' : 'no edit call'}</span>` : ''}${script ? ' · <span class="nc">likely by its command, not checked</span>' : ''}`,
            title: `${who} · “${e.title || 'Untitled session'}”, turn ${n(turn)}${/^turn /.test(requestPlace(e, turn)) ? '' : `, ${requestPlace(e, turn)}`}${ask ? `: ${ask.slice(0, 300)}` : ''} · ${unc ? 'not committed yet' : `commit ${c.short ?? String(o.commit).slice(0, 7)}`}${weak ? ' — likely, not checked: past the part of the diff kept' : ''}${snap ? ` — changed in the working tree while this session worked (git snapshots); no edit call of its wrote it${byCommand ? ', a command of its writes the file' : ''}` : ''}${script ? ` — likely written by a command of its, not checked: no edit call holds this line, and its text is word for word in: ${String(e.command?.command ?? e.command?.text ?? '').slice(0, 300)}` : ''}`,
        };
    }
    if (o.kind === 'team') {
        const t = teamOf(doc, o.commit);
        const what = t.closed ? 'a session you may not read' : (t.title || 'Untitled session');
        return {
            cls: `${agentClass(t.agent)} team${t.closed ? ' closed' : ''}`, mark: agentMark(t.agent),
            t: `<span class="wh">${esc(teamWho(t))}</span> <span class="muted">· ${esc(what)}</span>`, word: teamWho(t),
            when: esc(shortAgo(c.committed_at ?? c.author_time, now)), dot: false,
            meta: `<b>${esc(agentName(t.agent))}</b> · commit ${sha} · on ${esc(teamHost(t))}`,
            title: `${teamWho(t)} · ${agentName(t.agent)}${t.closed ? ': the team’s settings do not let you read this session' : ` · “${what}”`} · commit ${c.short ?? String(o.commit).slice(0, 7)}`,
        };
    }
    if (o.kind === 'hand') {
        const h = doc.edits[o.hand];
        const mine = o.none === 'by_hand';
        const during = o.none === 'during_turns';
        const others = h.others ?? [];
        // Who else was at work: one session by its title, several by their number.
        const or = others.length === 1 ? `“${others[0].title || 'Untitled session'}”` : others.length ? `one of ${n(others.length)} sessions` : 'a session';
        // The same words as the panel and the bar's legend say it (handName), short enough for the gutter's line.
        const t = `<span class="wh">${esc(handName(doc, o))}</span>${mine && unc ? ' <span class="muted">· not committed</span>' : ''}`;
        // Short enough for the gutter beside the panel; that they were at work then is the title's and the panel's.
        const at = others.length ? `${n(others.length)} other ${others.length === 1 ? 'session' : 'sessions'}` : 'other sessions';
        const meta = mine ? 'no session at work' : `not sure who · ${at}`;
        return {
            cls: `ag-person person you${unc ? ' unc' : ''}${mine ? '' : ' between'}${during ? ' during' : ''}`,
            mark: mine ? youMark() : whoMark(),
            t,
            word: handName(doc, o),
            when: esc(shortAgo(h.at ?? h.between?.to, now)),
            dot: unc && len === 1,
            meta: `${unc ? sha : `commit ${sha}`} · ${meta}`,
            title: mine
                ? `Changed by hand${unc ? ', not committed' : ''}: the git snapshots saw it change after the agent stopped, while no session of this computer was at work`
                : during
                    ? `Changed while “${h.title || 'Untitled session'}” worked, with no edit call of its; ${commandWords(h)}; other sessions were at work: its agent, or ${or}`
                    : `Changed between turns, while other sessions were at work: by hand, or ${or}`,
        };
    }
    const words = NONE_WORDS[o.none] ?? NONE_WORDS.not_asked;
    // The index has not read the sessions of this line's time (IndexState): not "by hand", not "no session", only that.
    if (o.none === 'not_read_yet') {
        return {
            cls: `ag-gone gone nn-not_read_yet${unc ? ' unc' : ''}`, mark: goneMark(), t: '<span class="muted">Not read yet</span>', word: 'Not read yet', when: esc(shortAgo(unc ? null : (c.committed_at ?? c.author_time), now)),
            meta: `${unc ? sha : `commit ${sha}`} · ${doc.index?.why === 'cleared' ? 'the index was cleared' : 'the index is reading'}`, dot: false,
            title: `Not read yet: ${noneSentence(doc, o)}`,
        };
    }
    if (o.none === 'not_indexed_yet') {
        return {
            cls: 'ag-gone gone nn-not_indexed_yet', mark: goneMark(), t: '<span class="muted">Session not indexed yet</span>', word: 'Session not indexed yet', when: esc(shortAgo(c.committed_at ?? c.author_time, now)),
            meta: `commit ${sha}${trailer(c) ? ` · session <span class="mono">${esc(trailer(c))}</span>` : ''}`, dot: false,
            title: `Commit ${c.short ?? ''} names session ${trailer(c) ?? ''}: it is on this computer, and the index has not read it yet`,
        };
    }
    if (o.none === 'session_gone') {
        return {
            cls: 'ag-gone gone', mark: goneMark(), t: `<span class="muted">${words.t}</span>`, word: words.t, when: esc(shortAgo(c.committed_at ?? c.author_time, now)),
            meta: `commit ${sha}${trailer(c) ? ` · session <span class="mono">${esc(trailer(c))}</span>` : ''}`, dot: false,
            title: `Commit ${c.short ?? ''} names session ${trailer(c) ?? ''}, which is not on this computer`,
        };
    }
    const author = unc ? 'Not committed' : (c.author ?? '?');
    // Below it: why, or what of the snapshots is gone (cleared), or the stretch they saw kept in part (cut, no session).
    const lastSeen = cutSeen(doc, o);
    const reason = o.none === 'uncommitted' || (unc && o.none === 'not_in_edits') ? 'no agent edit' : noneWord(doc, o);
    const why = o.snapshots === 'cleared' ? 'snapshots cleared' : lastSeen ? 'its change kept only in part' : words.meta;

    return {
        cls: `ag-person person${unc ? ' unc' : ''} nn-${o.none}${o.snapshots === true ? ' snaps-yes' : o.snapshots === false ? ' snaps-no' : o.snapshots === 'cleared' ? ' snaps-cleared' : ''}`,
        mark: unc ?'<span class="am person unc" aria-hidden="true">±</span>' : personMark(c.author),
        t: `<span class="wh">${esc(author)}</span> <span class="muted">· ${esc(reason)}</span>`,
        // Its word in the gutter's title (gutterTitle): why no agent edit, short; the author is the mark's initials.
        word: capitalFirst(reason === 'no agent wrote it as it is' ? 'no agent edit' : reason),
        when: esc(shortAgo(unc ? null : (c.committed_at ?? c.author_time), now)),
        dot: unc && len === 1,
        meta: unc ? `${sha} · ${o.snapshots === 'cleared' ? 'snapshots cleared' : o.none === 'uncommitted' ? 'none since the last commit' : 'by hand or a command'}` : `commit ${sha}${why ? ` · ${esc(why)}` : ''}`,
        title: `${author}${unc ? '' : `, commit ${c.short ?? String(o.commit).slice(0, 7)}`}: ${noneSentence(doc, o)}`,
    };
}

/**
 * The words of a run's gutter, said on hover and to a screen reader: the kind of its lines where no agent edit wrote
 * them (the gutter shows only their mark), that it is the same edit as a run above, then its title (the request, the
 * prompt, the commit).
 */
export function gutterTitle(lb, g, mode = 'sessions') {
    const sameAs = g.again ? `The same ${mode === 'git' ? 'commit' : 'edit'} as line ${g.again.toLocaleString('en-US')}. ` : '';
    const word = lb.word && !lb.title.startsWith(lb.word) ? `${lb.word}. ` : '';

    return `${word}${sameAs}${lb.title}`;
}

/* ---------- the whole file: its map, its bar, who wrote it ---------- */

/** The kind a line counts as in the bar: its edit's agent, uncommitted for one not committed no edit wrote, else none. */
export function kindOf(doc, i) {
    const o = lineOwner(doc, i);
    if (o.kind === 'pending') return null;
    if (o.kind === 'edit') {
        const e = doc.edits[o.edit];
        // Likely by a command of the agent's, not checked: not counted with its edits.
        if (e.basis === 'command') return 'script';
        return NAMES[e.agent] ? e.agent : 'other';
    }
    if (o.kind === 'hand') return HAND_KIND[o.none];
    if (o.kind === 'team') {
        const agent = teamOf(doc, o.commit)?.agent;
        return NAMES[agent] ? agent : 'other';
    }
    if (o.none === 'not_read_yet') return 'unread';

    return o.commit === UNCOMMITTED ? 'uncommitted' : 'none';
}

const HAND_KIND = { by_hand: 'hand', between_turns: 'between', during_turns: 'during' };
const KIND_ORDER = [...Object.keys(NAMES), 'other', 'script', 'hand', 'between', 'during', 'unread', 'none', 'uncommitted'];
const kindLabel = (k) => ({ none: 'No agent edit', uncommitted: 'Not committed, no agent edit', other: 'Other agents', hand: 'You, by hand', between: 'By hand or another session', during: 'An agent or another session', unread: 'Not read by the index yet', script: 'Likely an agent’s command, not checked' })[k] ?? agentName(k);
// The person's kinds told apart in the bar by their own pattern (k-hand, k-between, k-during: screens/blame.css).
const kindClass = (k) => (k === 'none' || k === 'hand' || k === 'between' || k === 'during' ? `ag-person person${k === 'none' ? '' : ` you k-${k}`}` : k === 'uncommitted' ? 'ag-person person unc' : k === 'unread' ? 'ag-gone gone k-unread' : k === 'script' ? 'ag-person person you k-script' : agentClass(k));

/** The lines by kind, in the bar's order: [{kind, lines}] (none before the second step). */
export function summaryOf(doc) {
    if (!doc.lineEdits) return [];
    const counts = new Map();
    doc.lines.forEach((_, i) => {
        const k = kindOf(doc, i);
        counts.set(k, (counts.get(k) ?? 0) + 1);
    });

    return KIND_ORDER.filter((k) => counts.get(k)).map((kind) => ({ kind, lines: counts.get(kind) }));
}

/**
 * The bar of who wrote what and its legend; each part of the legend a button that shows where its lines are (on: the
 * kind shown). Before the second step: the bar empty and what is being done.
 */
export function summaryHtml(doc, { on = null } = {}) {
    const parts = summaryOf(doc);
    if (!parts.length) return `<div class="bl-summary"><div class="bl-bar"></div><div class="bl-legend"><span class="faint bl-counting">${doc.lineEdits ? 'An empty file.' : '<span class="spinner"></span>Finding the agent’s edit behind each line…'}</span></div></div>`;
    const total = doc.lines.length || 1;

    return `<div class="bl-summary"><div class="bl-bar" aria-hidden="true">${parts.map((p) => `<span class="${kindClass(p.kind)}" data-grow="${p.lines}"></span>`).join('')}</div>`
        + `<div class="bl-legend">${parts.map((p) => `<button type="button" class="${kindClass(p.kind)}${on === `k:${p.kind}` ? ' on' : ''}" data-action="bl-legend" data-kind="${p.kind}" aria-pressed="${on === `k:${p.kind}`}" title="Show where in the file: ${n(p.lines)} ${p.lines === 1 ? 'line' : 'lines'}"><i></i>${esc(kindLabel(p.kind))} <span class="pct">${Math.max(1, Math.round((p.lines / total) * 100))}%</span></button>`).join('')}</div></div>`;
}

/** Who a line is in "Who wrote" and its highlight: s:<session>, p:<author> (a commit's lines no edit wrote), unc. */
export function whoOf(doc, i) {
    const o = lineOwner(doc, i);
    if (o.kind === 'pending') return null;
    if (o.kind === 'edit') return `${doc.edits[o.edit].basis === 'command' ? 'c' : 's'}:${doc.edits[o.edit].session}`;
    if (o.kind === 'hand') return { by_hand: 'you', between_turns: 'between', during_turns: 'during' }[o.none];
    if (o.kind === 'team') {
        const t = teamOf(doc, o.commit);
        return `t:${t.closed ? t.url : t.id}`;
    }
    if (o.none === 'not_read_yet') return 'unread';
    if (o.commit === UNCOMMITTED) return 'unc';
    if (o.none === 'session_gone' || o.none === 'not_indexed_yet') return 'gone';

    return `p:${doc.commits[o.commit]?.author ?? '?'}`;
}

/** Whether line $i is one of what $on names: a kind of the legend (k:…) or one who wrote (whoOf). */
export const isOf = (doc, i, on) => (on?.startsWith('k:') ? kindOf(doc, i) === on.slice(2) : whoOf(doc, i) === on);

/** The sessions and the people of a file, the most lines first: [{who, lines, units, …}]. */
export function ownersOf(doc) {
    const owners = new Map();
    doc.lines.forEach((line, i) => {
        const who = whoOf(doc, i);
        if (!who) return;
        const o = owners.get(who) ?? { who, lines: 0, units: new Set(), unc: false, at: null };
        const own = lineOwner(doc, i);
        o.lines++;
        o.units.add(own.unit);
        if (line.commit === UNCOMMITTED) o.unc = true;
        if (own.kind === 'edit') {
            const e = doc.edits[own.edit];
            o.edit ??= e;
            if (!o.at || e.at > o.at) o.at = e.at;
        } else o.commit ??= doc.commits[line.commit];
        owners.set(who, o);
    });

    return [...owners.values()].sort((a, b) => b.lines - a.lines);
}

/** "Who wrote <file>": each session and person, with their lines and share; a click shows where (on: the one shown). */
export function ownersHtml(doc, { on = null, now = Date.now() } = {}) {
    const total = doc.lines.length || 1;
    const name = String(doc.file).split('/').at(-1);
    const rows = ownersOf(doc).map((o) => {
        let m;
        let t;
        let meta;
        let cls;
        if (o.who.startsWith('c:')) {
            const e = o.edit;
            m = agentMark(e.agent);
            t = esc(e.title || 'Untitled session');
            cls = agentClass(e.agent);
            meta = `${esc(agentName(e.agent))} · likely by its commands, not checked · ${o.units.size} ${o.units.size === 1 ? 'command' : 'commands'}`;
        } else if (o.who.startsWith('s:')) {
            const e = o.edit;
            m = agentMark(e.agent);
            t = esc(e.title || 'Untitled session');
            cls = agentClass(e.agent);
            meta = `${esc(agentName(e.agent))} · ${o.units.size} ${o.units.size === 1 ? 'edit' : 'edits'} · ${esc(shortAgo(o.at, now))} ago${o.unc ? ' · <span class="nc">not committed</span>' : ''}`;
        } else if (o.who === 'you') {
            m = youMark();
            t = 'You, by hand';
            cls = 'ag-person person';
            meta = `${o.units.size} ${o.units.size === 1 ? 'change' : 'changes'} the snapshots saw while no session was at work${o.unc ? ' · <span class="nc">not committed</span>' : ''}`;
        } else if (o.who === 'between') {
            m = whoMark();
            t = 'By hand or another session';
            cls = 'ag-person person';
            meta = 'Changed between turns while other sessions were at work';
        } else if (o.who === 'during') {
            m = whoMark();
            t = 'An agent or another session';
            cls = 'ag-person person';
            meta = 'Changed while a session worked, with no edit call of its, and others at work';
        } else if (o.who === 'unread') {
            m = goneMark();
            t = 'Not read by the index yet';
            cls = 'ag-gone';
            meta = `${capitalFirst(indexWhy(doc))}: whose these lines are cannot be told yet`;
        } else if (o.who === 'unc') {
            m = '<span class="am person unc" aria-hidden="true">±</span>';
            t = 'Not committed, no agent edit';
            cls = 'ag-person person';
            meta = 'Changed since the last commit: by hand, or by a command';
        } else if (o.who.startsWith('t:')) {
            const s = o.commit?.team?.[0] ? { ...o.commit.team[0], closed: false } : { ...o.commit?.closed?.[0], closed: true };
            m = agentMark(s.agent);
            t = esc(s.closed ? 'A session you may not read' : (s.title || 'Untitled session'));
            cls = agentClass(s.agent);
            meta = `${esc(teamWho(s))} · ${esc(agentName(s.agent))} · on ${esc(teamHost(s))}`;
        } else if (o.who === 'gone') {
            m = goneMark();
            t = 'Sessions not in the index';
            cls = 'ag-gone';
            meta = 'Named by their commits: not on this computer, or not read yet';
        } else {
            m = personMark(o.commit?.author);
            t = esc(o.commit?.author ?? '?');
            cls = 'ag-person person';
            meta = `No agent edit · ${o.units.size} ${o.units.size === 1 ? 'commit' : 'commits'}`;
        }
        return `<button type="button" class="owner ${cls}${on === o.who ? ' on' : ''}" data-action="bl-owner" data-who="${esc(o.who)}" aria-pressed="${on === o.who}">${m}<span class="ot">${t}</span><span class="ol">${n(o.lines)}</span><span class="om">${meta}</span><span class="share"><i data-width="${((o.lines / total) * 100).toFixed(2)}"></i></span></button>`;
    });
    const agents = ownersOf(doc).some((o) => o.who.startsWith('s:'));

    return `<p class="eyebrow">Who wrote ${esc(name)}</p><div class="owners">${rows.join('')}</div>
        <div class="tip">${agents ? 'Click a line, or the words beside it, to see why it is there: what was asked, what the agent said, and the edit itself.' : unreadIndex(doc) ? `No agent edit holds a line of it in what the index has read so far: ${indexWhy(doc)}. Click a line to see its commit.` : 'No agent edit wrote any line of it that this computer’s index holds. Click a line to see its commit and why.'} <span class="muted">The keys: <span class="kbd">?</span></span></div>`;
}

/** The keys of the screen, as small key caps. */
export const keysHtml = (cls = '') => `<div class="keys${cls ? ` ${cls}` : ''}"><span><span class="kbd">J</span><span class="kbd">K</span> between groups of lines</span><span><span class="kbd">Enter</span> why (opens the panel)</span><span><span class="kbd">H</span> why or earlier versions</span><span><span class="kbd">[</span><span class="kbd">]</span> between earlier versions</span><span><span class="kbd">Esc</span> close, then back to the files</span><span><span class="kbd">Shift</span> + click a range</span><span><span class="kbd">Ctrl P</span> another file</span><span><span class="kbd">Ctrl B</span> fold the menu</span><span><span class="kbd">?</span> these keys</span></div>`;

/* ---------- the "why" panel ---------- */

const rangeWords = (a, b) => (a === b ? `Line ${n(a)}` : `Lines ${n(a)}–${n(b)}`);
const md = (text) => esc(text).replace(/`([^`\n]+)`/g, '<code class="inl">$1</code>');
const nums = (a, d) => `<span class="nums"><span class="a">+${n(a)}</span> <span class="d">−${n(d)}</span></span>`;

/** Why a line has no edit, said whole. */
function noneSentence(doc, o) {
    const c = doc.commits[o.commit] ?? {};
    const sha = c.short ?? String(o.commit).slice(0, 7);
    switch (o.none) {
        case 'before_index': return `committed ${day(c.committed_at ?? c.author_time)} in ${sha}, before this computer’s index holds sessions of the project${doc.keptSince ? ` (since ${day(doc.keptSince)})` : ''}. An agent may have written it then; nothing here can say.`;
        case 'no_session': return o.snapshots === 'cleared'
            ? `commit ${sha} names no session, and no agent edit holds this line. Sessions of the project were at work in the commit’s time, but what their git snapshots saw was cleared on the Storage page${CLEARED_BACK}: who changed it cannot be told now.`
            : seenInCommit(doc, o.commit)
                ? `commit ${sha} names no session. The git snapshots saw other lines of this commit change while sessions were at work, but none holds this one: the change they kept is cut short before it, or it changed outside the commit’s time. Who wrote it, nothing here says.`
                : `the index holds no session behind commit ${sha}, in all the time it covers: committed by hand, or by a session this computer never had.`;
        case 'not_in_edits': return (o.commit === UNCOMMITTED
            ? 'changed since the last commit, but no agent edit since then wrote this line as it is'
            : `agents edited the file for commit ${sha}, but none of their edits wrote this line as it is`) + snapshotWords(o);
        case 'not_read_yet': {
            const held = Number(doc.index?.sessions ?? 0);
            return `${indexWhy(doc)}${held ? ` (it holds ${n(held)} ${held === 1 ? 'session' : 'sessions'} so far)` : ''}: ${o.commit === UNCOMMITTED ? 'the sessions since the last commit' : `the sessions of commit ${sha}’s time`} may not be read yet, so which edit wrote this line, or whether one did, cannot be told until it has.`;
        }
        case 'not_indexed_yet': return `commit ${sha} names agent session ${trailer(c) ?? ''} in its Agent-Session line: it is on this computer, and the index has not read it yet (during the first indexing, or before the next run).`;
        case 'cut': {
            // A commit no session made, its file changed in a stretch the snapshots saw but kept only in part: the time
            // and the session at work said, the line put to nobody.
            const e = o.last?.edit ? doc.edits[o.last.edit] : null;
            if (e?.basis === 'snapshot' || e?.by === 'person') {
                const span = e.between ? ` between ${when(e.between.from)} and ${when(e.between.to)}` : '';
                return `the git snapshots saw the file change${span}, while “${e.title || 'Untitled session'}” (${agentName(e.agent)}) was at work, but kept that change only in part (300 lines or 20,000 characters), and this line is past that part: whose it is cannot be told.`;
            }
            return 'the edit that may have written it keeps its diff only in part (300 lines or 20,000 characters), and this line is past that part: not checked.';
        }
        case 'withheld': return 'the file may hold secrets, so KeepPlain keeps no content of its edits: no line can be matched to one.';
        case 'session_gone': return `commit ${sha} names agent session ${trailer(c) ?? ''} in its Agent-Session line, and that session is not on this computer: it ran on another one, or is past the time sessions are kept here.`;
        case 'uncommitted': return `changed since the last commit, and no agent edited the file since then${snapshotWords(o)}`;
        case 'team_session': return `commit ${sha} came from a session on the site, not on this computer.`;
        default: return 'not looked up: only the newest 300 commits of a file are.';
    }
}

/** What the git snapshots of the sessions could tell of a line no edit wrote (LineEdit.snapshots). */
function snapshotWords(o) {
    if (o.snapshots === true) return '. Those sessions’ git snapshots were taken, and this line is not in them: it changed outside the sessions’ turns.';
    if (o.snapshots === false) return '. Those sessions had no git snapshots: there is nothing to tell by how it changed.';
    if (o.snapshots === 'cleared') return `. Those sessions had git snapshots, but what they saw was cleared on the Storage page${CLEARED_BACK}: whether they saw this line change cannot be told now.`;

    return ': changed by hand, or by a command an agent ran.';
}

/** What comes back of what the snapshots saw, once cleared (storage.clear "worktree"): a session's part, read again. */
const CLEARED_BACK = ' (for sessions of the last 14 days it can be brought back on the Storage page, while their snapshots are kept)';

/** The lines of a selection, each with its owner: [{line, i, owner}]. */
function selected(doc, sel) {
    const out = [];
    for (let k = indexOf(doc, sel.from); k <= indexOf(doc, sel.to); k++) if (doc.lines[k]) out.push({ line: doc.lines[k], i: k, owner: lineOwner(doc, k) });

    return out;
}

/** The runs of numbers: "17–20, 24". */
function runsWords(numbers) {
    const runs = [];
    for (const x of numbers) {
        const last = runs.at(-1);
        if (last && last[1] === x - 1) last[1] = x;
        else runs.push([x, x]);
    }

    return runs.map(([a, b]) => (a === b ? n(a) : `${n(a)}–${n(b)}`)).join(', ');
}

/**
 * Which lines of a hunk are the selected lines it holds: their texts found in its after side (added and context lines)
 * in a row, where it holds them so; else one after another in order. A set of indexes into h.lines.
 */
export function hunkMarks(h, numbers) {
    const marks = new Set();
    if (!h.lines || !Array.isArray(h.places)) return marks;
    // places: beside lines, the file's line each added line is at now (at one place only), null for the others.
    h.places.forEach((n, i) => {
        if (Number.isInteger(n) && numbers.has(n)) marks.add(i);
    });

    return marks;
}

/** One hunk of an edit, before → after: numbers where the edit gave them (as they were then), the lines marked (here). */
export function hunkHtml(h, marks = new Set(), { from = 0, to = Infinity } = {}) {
    if (!h.lines) return `<pre class="diff"><span class="h">${esc(h.header ?? '@@ @@')}</span><span class="x"><i></i><em></em><span class="faint">None of its lines is in the file now.</span></span></pre>`;
    // Numbers where the hunk has them (null: none drawn); from..to: the part of its lines drawn, numbered as in the whole.
    let o = Number.isInteger(h.old_start) ? h.old_start : null;
    let nw = Number.isInteger(h.new_start) ? h.new_start : null;
    const out = [`<span class="h">${esc(h.header ?? '@@ @@')}</span>`];
    h.lines.forEach((raw, i) => {
        const k = raw[0];
        const text = raw.slice(1);
        let num = '';
        if (k === '-') num = o === null ? '' : o++;
        else {
            num = nw === null ? '' : nw++;
            if (k === ' ' && o !== null) o++;
        }
        if (i < from || i > to) return;
        const cls = k === '+' ? 'a' : k === '-' ? 'd' : 'x';
        out.push(`<span class="${cls}${marks.has(i) ? ' here' : ''}"><i>${num}</i><em>${k === '+' ? '+' : k === '-' ? '−' : ''}</em>${esc(text) || ' '}</span>`);
    });

    return `<pre class="diff">${out.join('')}</pre>`;
}

const FOUND = {
    commit: (sha) => `The session made commit ${sha} itself.`,
    agent_session: (sha) => `Commit ${sha} names this session in its Agent-Session line.`,
    edits_before: (sha) => `Commit ${sha} was made by hand, or names no session that wrote these lines: this session’s agent edited the file after the commit before it (within 7 days), up to this one.`,
    path: (sha) => `The session changed this file before commit ${sha}.`,
    after_last_commit: () => 'Not committed yet: a session of this working tree edited the file after its last commit.',
    // Found by what the git snapshots saw change in the commit's time, not by an edit of an agent's.
    snapshots_before: (sha) => `This session was found by the git snapshots, not by an edit of an agent’s: they saw the file change while it was at work, after the commit before ${sha} (within 7 days), up to ${sha}.`,
};

/**
 * How the session of a change the snapshots saw (or of the person's) was found for commit $sha, as a paragraph of "How
 * KeepPlain knows": the program gives found_by always for what holds a line (commit, agent_session, edits_before,
 * path, snapshots_before). Not said for lines not committed: the panel says that already.
 */
function foundHtml(doc, e, sha) {
    if (sha === UNCOMMITTED || !e.found_by || e.found_by === 'after_last_commit') return '';

    return `<p>${esc((FOUND[e.found_by] ?? FOUND.path)(doc.commits[sha]?.short ?? ''))}</p>`;
}

/** Whether the git snapshots saw some line of commit $sha change in a session's stretch (step 5: a commit with no session). */
const seenInCommit = (doc, sha) => doc.lineEdits?.some((le, k) => doc.lines[k]?.commit === sha && (le.hand || (le.edit && doc.edits[le.edit]?.basis === 'snapshot')));
const MATCH = {
    text: 'Its diff, laid over the file with the lines around it, holds these lines at this one place.',
    neighbors: 'A blank line or a bracket between lines its diff holds so, in the same commit.',
    repeated: 'It wrote this text at several places alike: this line is one of them.',
    past_cut: 'Not checked: it made the file (or wrote it over whole) and is the only such edit of the commit, but its diff is kept only in part and these lines are past it. On this computer’s index, eight lines in ten of a diff cut on purpose were the edit’s; none was another edit’s.',
};

/** The commit of the lines, as a second line under the answer. */
function commitHtml(doc, sha) {
    // A file git does not know: no commit of it at all (new, not added), or never one (ignored).
    const untracked = untrackedWords(doc);
    if (sha === UNCOMMITTED) return `<div class="commit nc"><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg><div class="grow"><span class="sha">not committed</span> <span class="subj">${untracked ? esc(untracked.badge) : 'In your working tree'}</span><div class="small faint">${untracked ? esc(untracked.text) : 'Git has no commit for these lines yet: commit them, and Blame again.'}</div></div></div>`;
    const c = doc.commits[sha] ?? {};
    const trailers = (c.agent_sessions ?? []).map((s) => String(s).slice(0, 8));

    return `<div class="commit"><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg><div class="grow"><span class="sha">${esc(c.short ?? sha.slice(0, 7))}</span> <span class="subj">${esc(c.subject ?? 'No title')}</span><div class="small faint">${esc(c.author ?? '')} · ${esc(day(c.committed_at ?? c.author_time))}${trailers.length ? ` · Agent-Session ${esc(trailers.join(', '))}` : ''}</div></div></div>`;
}

/** The request before an edit: whose (the person's numbered prompt, or another session's message), and the short one after. */
/**
 * Whose a request is, said above it: "You asked · prompt 3 of 6", "<session> asked · message 2" (a way to that session
 * where the index has it), "Asked"; each with its time. then: the request after a change the snapshots saw ("Then …").
 */
function askCap(r, prompts, { then = false } = {}) {
    // A message of another session: by its name, a way to it where the index has it (by_session).
    const by = r.by_session
        ? `<button class="link" type="button" data-action="bl-open-by" data-id="${esc(r.by_session)}" title="${esc(r.by_id ?? r.by_session)}">${esc(r.by || 'Another session')}</button>`
        : `<span${r.by_id ? ` title="${esc(r.by_id)}"` : ''}>${esc(r.by || 'Another session')}</span>`;
    const sent = r.at ? ` · ${esc(when(r.at))}` : '';
    const lead = then ? 'Then ' : '';

    return r.from === 'session'
        ? `<b>${lead}${by} asked</b>${Number.isInteger(r.message) ? ` · message ${n(r.message)}` : ''}${sent}`
        : r.from === 'person'
            ? `<b>${then ? 'Then you' : 'You'} asked</b>${Number.isInteger(r.prompt) ? ` · prompt ${n(r.prompt)}${prompts ? ` of ${n(prompts)}` : ''}` : ''}${sent}`
            : `<b>${then ? 'Then asked' : 'Asked'}</b>${sent}`;
}

/**
 * The request's words: its start (a few lines, blame.css) and a button that shows it whole in place, put there by the
 * screen once it sees the words go past that start (screens/blame.js, fitAsks). No scroll of its own: only the panel
 * scrolls. $key: what the screen keeps it open by while the panel is drawn again.
 */
export function quoteHtml(text, key, from = 'person') {
    return `<blockquote>${esc(text)}</blockquote><button class="link ask-more" type="button" data-action="bl-ask-full" data-ask="${esc(key)}" hidden>${from === 'session' ? 'Show the whole message' : 'Show full prompt'}</button>`;
}

function askHtml(e) {
    const r = e.request;
    if (!r?.text) return `<div class="note-box">No request found before this edit: KeepPlain takes a person’s prompt or a session’s message of 20 characters or more.</div>`;
    const cap = askCap(r, e.prompts);
    const then = e.then?.text ? `<p class="then"><b>Then you said</b>${Number.isInteger(e.then.prompt) ? ` · prompt ${n(e.then.prompt)}` : ''}${e.then.at ? ` · ${esc(when(e.then.at))}` : ''}: “${esc(e.then.text)}”</p>` : '';

    return `<figure class="ask" data-ask="${esc(e.key)}"><div class="cap"><span class="dot"></span>${cap}</div>${quoteHtml(r.text, e.key, r.from)}${then}</figure>`;
}

/** A shell call's command as typed: the call's text is its tool's name and its input ("Bash {"command": "…"}"). */
export function commandOf(text) {
    const s = String(text ?? '');
    const at = s.indexOf('{');
    if (at < 0) return s;
    try {
        const input = JSON.parse(s.slice(at));
        return typeof input.command === 'string' ? input.command : typeof input.cmd === 'string' ? input.cmd : s;
    } catch {
        // The program gives a call's text cut short: the command's string as far as it goes, its escapes read.
        const m = s.match(/"(?:command|cmd)"\s*:\s*"((?:[^"\\]|\\.)*)/);
        if (!m) return s;
        try {
            return `${JSON.parse(`"${m[1].replace(/\\$/, '')}"`)}…`;
        } catch {
            return m[1];
        }
    }
}

/**
 * A change the git snapshots saw while the session worked: what is known (the working tree changed between two of its
 * snapshots, up to its turn; no edit call wrote it), and, apart, as a hint, not a cause, the last shell command of that
 * stretch that names the file (it may only read it: a grep, a test run).
 */
/**
 * A line no edit holds whose text a shell command of the session's holds word for word (match script; Edit basis
 * "command", no diff): likely that command's, not checked — it may hold the text only to find it. The command as typed,
 * the turn it ran at, and the turn that wrote the script it ran, each a way into the session.
 */
export function scriptHtml(e, attrs = '') {
    const c = e.command ?? {};
    const typed = esc(oneLine(c.command ?? commandOf(c.text) ?? ''));
    const arrow = '<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    const ran = Number.isInteger(c.cursor) ? c.cursor : e.cursor;
    const wrote = Number.isInteger(c.script) ? `<button class="btn sm" type="button" data-action="bl-open-session" data-key="${esc(e.key)}" data-turn="${c.script}"${attrs}>Open the turn that wrote the script (turn ${n(c.script + 1)}) ${arrow}</button>` : '';

    return `<div class="note-box warn script-box"><strong>Likely written by a command of the agent’s — not checked.</strong> No edit call holds this text, but a shell command of the session holds it word for word${Number.isInteger(c.script) ? ', a script the session wrote and then ran' : ''}, at turn ${n(ran + 1)}: <code class="inl">${typed}</code>. It may hold the text only to find it, so this is not checked.</div>
        <div class="row script-ways"><button class="btn sm open-turn" type="button" data-action="bl-open-session" data-key="${esc(e.key)}" data-turn="${ran}"${attrs}>Open the session at the command (turn ${n(ran + 1)}) ${arrow}</button>${wrote}</div>`;
}

/** The panel for lines likely written by a command of the agent's (match script). */
function whyScript(doc, picked, sel, e) {
    const sha = picked[0].line.commit;
    const unc = sha === UNCOMMITTED;
    const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div>
        <div class="who-line ${agentClass(e.agent)}">${agentMark(e.agent, 'lg')}<div class="grow"><div class="name">${esc(who)}</div><div class="stitle">“${esc(e.title || 'Untitled session')}” · ${esc(when(e.at))}</div></div>${unc ? '<span class="badge warn">Not committed yet</span>' : ''}</div>
        ${askHtml(e)}
        ${scriptHtml(e)}
        ${commitHtml(doc, sha)}`;
}

function snapshotHtml(e) {
    const span = e.between ? ` between ${when(e.between.from)} and ${when(e.between.to)}` : '';
    const c = e.command;
    // Schema 22 says whether the command's text writes the file; before it, the command was only one that names it.
    const told = typeof c?.writes === 'string';
    const typed = c ? esc(oneLine(c.command ?? commandOf(c.text)).slice(0, 300)) : '';
    const at = !c ? '' : c.subagent ? `a subagent’s, its turn ${n(c.subagent.cursor + 1)}` : Number.isInteger(c.cursor) ? `turn ${n(c.cursor + 1)}` : '';
    const hint = !c?.text && !c?.command
        ? 'No command of that time names the file.'
        : !told
            ? `The last command of that time that names the file${at ? `, ${at}` : ''}: <code class="inl">${typed}</code>. It may only read the file.`
            : c.writes === 'writes'
                ? `A command of the agent’s${at ? `, ${at}` : ''}, writes the file by its text: <code class="inl">${typed}</code>.`
                : c.writes === 'unknown'
                    ? `The command of that time that names the file${at ? `, ${at}` : ''}: <code class="inl">${typed}</code>. It may write it (a script or a program), or not: its text does not say.`
                    : `The command of that time that names the file${at ? `, ${at}` : ''}: <code class="inl">${typed}</code>. It only reads it, or names it in a text it writes elsewhere.`;
    // Why it is put to this session: a command of its writes the file, or no other session of this computer was at
    // work then (the program's rule since schema 22); another session's snapshots may be the ones that saw it.
    const why = !told && !Array.isArray(e.subagents) ? ''
        : c?.writes === 'writes' ? ''
            : ' No other session of this computer was at work then, so it is put to this one.';
    const subs = e.subagents?.length ? ` Its subagents at work then: ${esc(e.subagents.map((s) => s.name || 'unnamed').join(', '))}.` : '';
    const seen = e.seen_in ? ` <button class="link" type="button" data-action="bl-open-by" data-id="${esc(e.seen_in)}">Another session’s git snapshots</button> saw the change.` : '';

    return `<div class="note-box"><strong>Changed in the working tree while this session worked.</strong> The git snapshots saw it change${esc(span)}, up to turn ${n(e.cursor + 1)}; no edit call of the agent’s wrote it.${esc(why)}${seen}<p class="small muted snap-hint">${hint}${subs}</p></div>`;
}

/** Why a change the snapshots saw is put to its session, as the program decides it (schema 22; before it, by time). */
function snapshotWhy(e) {
    if (e.command?.writes === 'writes') return e.seen_in ? 'another session’s snapshots saw them change, and a command of this session’s, at work then, writes the file by its text.' : 'they are put to this session because a command of its, at work then, writes the file by its text.';
    if (typeof e.command?.writes === 'string' || Array.isArray(e.subagents)) return 'they are put to this session because it was at work then and no other session of this computer was.';

    return 'they are put to this session because it was at work then.';
}

/** The sessions at work in a stretch (others), each a way to it: its title, its agent, and what its turns there name. */
function othersHtml(others) {
    if (!others?.length) return '';

    return `<ul class="bl-others">${others.map((o) => `<li><button class="link" type="button" data-action="bl-open-by" data-id="${esc(o.id)}" title="${esc(`${o.title || 'Untitled session'} · ${o.id}`)}">${esc(o.title || 'Untitled session')}</button> <span class="muted">· ${esc(agentName(o.agent))}${o.names === 'path' ? ' · its turns mention this file' : o.names === 'folder' ? ' · its turns mention this folder' : ''}</span></li>`).join('')}</ul>`;
}

/** What the edit's diff cannot say, said under it. */
function limitsOf(e, matches) {
    const out = [];
    if (e.truncated) out.push('The diff is cut at 300 lines or 20,000 characters: lines past it are not checked.');
    if (e.withheld) out.push('The file may hold secrets: KeepPlain keeps no content of its edits.');
    if (e.before === 'unknown') out.push('The file was written over whole: only its new content is known, not what it replaced.');
    if (e.unconfirmed) out.push('The tool’s answer did not say it applied: as asked, not confirmed.');
    if (e.basis === 'call') out.push('Read from the call, as asked: no line numbers, and not what the tool did.');
    if (e.basis === 'snapshot') out.push('Weaker than an edit call: this is what the git snapshots saw change in that time, not an edit of the agent’s.');
    if (matches.has('past_cut')) out.push('The lines you picked are past the part of the diff kept: likely this edit’s, not checked.');
    if (matches.has('repeated')) out.push('This edit wrote the same text at several places alike: the line you picked is one of them, and which one the diff does not say, so it is not marked.');

    return out;
}

/** The panel for lines of one agent's edit. */
function whyEdit(doc, picked, sel, all = new Set()) {
    const own = picked[0].owner;
    const e = doc.edits[own.edit];
    if (e.basis === 'command') return whyScript(doc, picked, sel, e);
    const sha = picked[0].line.commit;
    const unc = sha === UNCOMMITTED;
    const turn = e.cursor + 1;
    const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);
    const matches = new Set(picked.map((p) => p.owner.match));
    const wrote = e.lines > picked.length ? `This edit wrote ${n(e.lines)} lines of this file` : '';
    // The hunks that hold the lines picked (each line names its hunk), first; the picked lines marked where the program
    // places them (hunk.places: the file's line of each added line now, at one place only; a line the edit wrote at
    // several places alike, or past the part of the diff kept, has none).
    const numbers = new Set(picked.map((p) => p.line.n));
    const holding = new Set(picked.map((p) => p.owner.hunk).filter(Number.isInteger));
    const marksOf = (h) => hunkMarks(h, numbers);
    const holds = e.hunks.filter((h, k) => holding.has(k) && h.lines);
    const shown = holds.length ? holds : e.hunks.filter((h) => h.lines).slice(0, 1);
    const rest = e.hunks.filter((h) => !shown.includes(h));
    const limits = limitsOf(e, matches);
    // Where the picked lines are, against the part shown: its numbers are the file's as it was after the edit.
    const markCount = shown.reduce((s, h) => s + marksOf(h).size, 0);
    const unmarked = picked.length - markCount;
    const where = `Numbers are as the file was after this edit; your ${picked.length === 1 ? 'line is' : 'lines are'} ${rangeWords(sel.from, sel.to).toLowerCase()} now.`
        + (markCount && !unmarked ? ` The ${picked.length === 1 ? 'line' : 'lines'} you picked ${picked.length === 1 ? 'is' : 'are'} marked.` : markCount ? ` ${n(markCount)} of the lines you picked are marked; the other ${n(unmarked)} ${unmarked === 1 ? 'is' : 'are'} not (below).` : ' None of them is marked: the diff shown does not say which of its lines they are (below).');
    const found = (FOUND[e.found_by] ?? FOUND.path)(doc.commits[sha]?.short ?? '');

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p>${wrote ? `<p class="small muted bl-wrote">${wrote}</p>` : ''}</div>
        <div class="who-line ${agentClass(e.agent)}">${agentMark(e.agent, 'lg')}<div class="grow"><div class="name">${esc(who)}</div><div class="stitle">“${esc(e.title || 'Untitled session')}” · ${esc(when(e.at))}</div></div>${unc ? '<span class="badge warn">Not committed yet</span>' : ''}</div>
        ${e.basis === 'snapshot' ? snapshotHtml(e) : ''}
        ${askHtml(e)}
        ${e.said ? `<div class="said ${agentClass(e.agent)}"><div class="cap"><span class="sq"></span><b>${esc(e.subagent ? 'The subagent' : agentName(e.agent))} said</b> · before the edit, ${e.subagent ? `its turn ${n(e.subagent.cursor + 1)}` : `turn ${n(turn)}`}</div><p>${md(e.said)}</p></div>` : ''}
        <div class="chg"><div class="chg-head"><span class="p" title="${esc(e.path)}">${esc(e.path)}</span>${nums(e.additions, e.deletions)}</div>
            ${shown.map((h) => whyHunkHtml(h, marksOf(h), `w:${e.key}:${e.hunks.indexOf(h)}`, all)).join('')}
            ${rest.length ? `<details class="more-hunks"><summary>${rest.length} more ${rest.length === 1 ? 'part' : 'parts'} of this edit</summary>${rest.map((h) => whyHunkHtml(h, marksOf(h), `w:${e.key}:${e.hunks.indexOf(h)}`, all)).join('')}</details>` : ''}
            <div class="chg-foot">${esc(where)}${limits.map((l) => `<span class="limit">${esc(l)}</span>`).join('')}</div></div>
        ${commitHtml(doc, sha)}
        <button class="btn primary open-turn" type="button" data-action="bl-open-session" data-key="${esc(e.key)}">${e.subagent ? 'Open the subagent at this edit' : e.basis === 'snapshot' ? 'Open the session at that time' : 'Open the session at this turn'} <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        <details class="how"><summary>How KeepPlain knows</summary>${e.basis === 'snapshot'
            ? `<p>${esc(`The agents’ plugin takes a git snapshot of the working tree at each prompt and each stop. Between two snapshots${e.between ? ` (${when(e.between.from)} and ${when(e.between.to)})` : ''} these lines changed, and no edit call of any agent wrote them as they are: ${snapshotWhy(e)} That is weaker than an edit call: what changed the lines is not shown by any call, and a person or a program could have changed them in that time too.`)}</p>${foundHtml(doc, e, sha)}`
            : `<p>${esc(found)} Of the session’s edits to this file, this is the last one that wrote these lines as they are.</p>`}${[...matches].map((m) => `<p>${esc(MATCH[m] ?? '')}</p>`).join('')}</details>`;
}

/** The panel for lines no agent edit wrote: their commit's author and why, with what an agent wrote there when it did. */
function whyNone(doc, picked, sel) {
    const o = picked[0].owner;
    const sha = o.commit;
    const c = doc.commits[sha] ?? {};
    const unc = sha === UNCOMMITTED;
    const head = o.none === 'not_read_yet'
        ? `<div class="who-line">${goneMark('lg')}<div class="grow"><div class="name">Not read by the index yet</div><div class="stitle">${unc ? 'Not committed' : `Committed by ${esc(c.author ?? '?')}`}</div></div></div>`
        : o.none === 'session_gone' || o.none === 'not_indexed_yet'
        ? `<div class="who-line">${goneMark('lg')}<div class="grow"><div class="name">An agent session</div><div class="stitle">${o.none === 'session_gone' ? 'Not on this computer' : 'On this computer, not indexed yet'}</div></div></div>`
        : unc
            ? '<div class="who-line"><span class="am person unc lg" aria-hidden="true">±</span><div class="grow"><div class="name">Not committed</div><div class="stitle">No agent edit wrote it</div></div><span class="badge warn">Not committed yet</span></div>'
            : `<div class="who-line">${personMark(c.author, 'lg')}<div class="grow"><div class="name">${esc(c.author ?? '?')}</div><div class="stitle">Committed it · ${esc(noneWord(doc, o))}</div></div></div>`;
    // What an agent wrote at this place, and what the file has now (not_in_edits), or the edit cut short (cut).
    const lasts = picked.filter((p) => p.owner.last?.edit && doc.edits[p.owner.last.edit]);
    const last = lasts[0]?.owner.last ?? null;
    const le = last ? doc.edits[last.edit] : null;
    // A bare line (a lone bracket, a blank one) is not compared with what an edit wrote at its place: the text tells
    // nothing of whose it is.
    const wrote = lasts.filter((p) => typeof p.owner.last.wrote === 'string' && !bareLine(p.line.text));
    const bare = o.none === 'not_in_edits' && picked.every((p) => bareLine(p.line.text))
        ? ` ${picked.length === 1 ? 'A line of a lone bracket, or a blank one, says' : 'Lines of lone brackets, or blank ones, say'} too little to tell by the text which edit wrote ${picked.length === 1 ? 'it' : 'them'}.`
        : '';
    const compare = wrote.length
        ? `<div class="chg"><div class="chg-head"><span class="p">${esc(doc.file)}</span><span class="small faint">the agent wrote → the file has</span></div><pre class="diff">${wrote.slice(0, 12).map((p) => `<span class="d"><i>${p.line.n}</i><em>−</em>${esc(p.owner.last.wrote) || ' '}</span><span class="a here"><i>${p.line.n}</i><em>+</em>${esc(p.line.text) || ' '}</span>`).join('')}</pre>${wrote.length > 12 ? `<div class="chg-foot">And ${n(wrote.length - 12)} more lines.</div>` : ''}</div>`
        : '';
    // A stretch the snapshots saw (a commit no session made): no agent's edit to name, the session at work then to open.
    const seen = le && (le.basis === 'snapshot' || le.by === 'person');
    const open = le ? `<button class="btn open-turn" type="button" data-action="bl-open-session" data-key="${esc(le.key)}">${seen ? 'Open the session at that time' : `Open the agent’s edit at turn ${n(le.cursor + 1)}`} <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : '';
    const lastWords = le && !seen ? ` The last agent edit here: ${agentName(le.agent)} in “${le.title || 'Untitled session'}”, turn ${n(le.cursor + 1)}.` : '';
    const warn = o.none === 'not_in_edits' || o.none === 'cut';
    const storage = o.none === 'session_gone'
        ? '<div class="row"><button class="btn sm" type="button" data-action="go" data-view="storage">How long sessions are kept…</button></div>'
        : o.none === 'not_read_yet' && doc.index?.why === 'cleared' ? '<div class="row"><button class="btn sm" type="button" data-action="ix-run">Read my sessions back</button></div>' : '';

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div>${head}
        <div class="note-box${warn ? ' warn' : ''}"><strong>${esc(capitalFirst(noneTitle(o)))}</strong> ${esc(capitalFirst(noneSentence(doc, o)))}${esc(lastWords)}${esc(bare)}</div>
        ${compare}${open}${storage}
        ${commitHtml(doc, sha)}
        <details class="how"><summary>How KeepPlain knows</summary><p>${esc(howNone(doc, o))}</p></details>`;
}

const capitalFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The "?" of a change whose maker is not known for sure (by hand or another session): a word, not a sign. */
const whoMark = (size = '') => `<span class="am person who${size ? ` ${size}` : ''}" aria-hidden="true">who?</span>`;

/**
 * Where an edit's request is, as the person knows it: "prompt 10 of 13" (their own prompts), "message 3" (another
 * session's); the session's turn only where the request has no such number. The turn stays in the title and panel.
 */
export function requestPlace(e, turn) {
    const r = e.request;
    if (r?.from === 'person' && Number.isInteger(r.prompt)) return `prompt ${n(r.prompt)}${e.prompts ? ` of ${n(e.prompts)}` : ''}`;
    if (r?.from === 'session' && Number.isInteger(r.message)) return `message ${n(r.message)}`;

    return `turn ${n(turn)}`;
}

/** A line too bare to tell an edit by its text: blank, or brackets and their punctuation alone ("}", "});"). */
export const bareLine = (text) => /^[\s{}()[\];,]*$/.test(String(text ?? ''));
const noneTitle = (o) => ({
    before_index: 'Before KeepPlain.',
    no_session: 'No session found.',
    not_in_edits: 'No agent edit wrote this as it is.',
    cut: 'Not checked.',
    withheld: 'Content not kept.',
    session_gone: 'The session is not on this computer.',
    not_indexed_yet: 'The session is not indexed yet.',
    not_read_yet: 'Not read yet.',
    uncommitted: 'No agent edit since the last commit.',
    team_session: 'A session on the site.',
})[o.none] ?? 'Not looked up.';

function howNone(doc, o) {
    const c = doc.commits[o.commit] ?? {};
    if (o.none === 'not_read_yet') return `Blame finds the edit behind a line in the sessions this computer’s index has read. ${capitalFirst(indexWhy(doc))}: until it has read them all, a line that no edit read so far holds is put to no one.`;
    if (o.commit === UNCOMMITTED) return 'Git says these lines changed in your working tree. Each agent edit of the file since its last commit, by a session of this working tree, was laid over the file: none holds these lines as they are now.';
    if (o.none === 'before_index') return `The index holds this project’s sessions since ${day(doc.keptSince) || 'it started'}; commit ${c.short} is older.`;
    if (o.none === 'session_gone') return `Commit ${c.short}’s Agent-Session line names a session this computer’s index does not have, and no other session edited the file in its time.`;
    if (o.none === 'not_asked') return 'Only the newest 300 commits of a file are looked up in the index.';
    if (o.none === 'team_session') return `No session in this computer’s index made commit ${c.short}. In a team’s repository, KeepPlain then asks the site which session did: it sends the commit’s sha, its file’s path and title, its Agent-Session line and dates, never the code. The site answers by the team’s settings: a session you may read, one you may only see is there, or nothing. Off in Settings, or with keepplain blame team off.`;

    const seen = o.none === 'no_session' && seenInCommit(doc, o.commit);
    const last = o.last?.edit ? doc.edits[o.last.edit] : null;
    const found = o.none === 'no_session'
        ? (o.snapshots === 'cleared' ? 'What the snapshots saw in that time was cleared on the Storage page.' : seen ? 'None of them holds these lines.' : 'There are none.')
        : o.none === 'cut' && (last?.basis === 'snapshot' || last?.by === 'person')
            ? 'The snapshots saw the file change at one of those times, and kept the change only in part: these lines are past it, so it is not said whose they are.'
            : 'Their edits were laid over the file, and none holds these lines as they are.';

    return `KeepPlain looked for the sessions behind commit ${c.short}: those it names, the one that made it, those whose agent edited the file after the commit before it (within 7 days), and the times in it when the git snapshots saw the file change. ${found}`;
}

/** The panel for a range of lines of several edits: one card each, to pick. */
function whyMany(doc, picked, sel, now) {
    const units = new Map();
    for (const p of picked) {
        const u = units.get(p.owner.unit) ?? { owner: p.owner, lines: [] };
        u.lines.push(p.line.n);
        units.set(p.owner.unit, u);
    }
    const commits = new Set(picked.map((p) => p.line.commit).filter((s) => s !== UNCOMMITTED));
    const unc = picked.some((p) => p.line.commit === UNCOMMITTED);
    const cards = [...units.values()].map((u) => {
        const o = u.owner;
        const where = `${u.lines.length === 1 ? 'Line' : 'Lines'} ${runsWords(u.lines)}`;
        if (o.kind === 'edit') {
            const e = doc.edits[o.edit];
            const text = e.request?.text ? `“${esc(oneLine(e.request.text))}”` : esc(e.title || 'Untitled session');
            return `<button type="button" class="edit-card ${agentClass(e.agent)}${o.commit === UNCOMMITTED ? ' unc' : ''}" data-action="bl-pick" data-from="${u.lines[0]}">${agentMark(e.agent)}<div class="grow"><div class="q2">${text}</div><div class="m">${where} · ${esc(agentName(e.agent))} · turn ${n(e.cursor + 1)} · ${esc(shortAgo(e.at, now))} ago${e.basis === 'command' ? ' · <span class="nc">likely by its command, not checked</span>' : ''}${o.commit === UNCOMMITTED ? ' · <span class="nc">not committed</span>' : ''}</div></div></button>`;
        }
        if (o.kind === 'hand') {
            const mine = o.none === 'by_hand';
            return `<button type="button" class="edit-card ag-person person${o.commit === UNCOMMITTED ? ' unc' : ''}" data-action="bl-pick" data-from="${u.lines[0]}">${mine ? youMark() : whoMark()}<div class="grow"><div class="q2">${esc(handName(doc, o))}</div><div class="m">${where} · seen by the git snapshots${o.commit === UNCOMMITTED ? ' · <span class="nc">not committed</span>' : ''}</div></div></button>`;
        }
        const c = doc.commits[o.commit] ?? {};
        const name = o.none === 'not_read_yet' ? 'Not read by the index yet' : o.commit === UNCOMMITTED ? 'Not committed' : o.none === 'session_gone' ? 'A session not on this computer' : o.none === 'not_indexed_yet' ? 'A session not indexed yet' : (c.author ?? '?');
        return `<button type="button" class="edit-card ag-person person${o.commit === UNCOMMITTED ? ' unc' : ''}" data-action="bl-pick" data-from="${u.lines[0]}">${o.none === 'session_gone' || o.none === 'not_read_yet' ? goneMark() : personMark(c.author)}<div class="grow"><div class="q2">${esc(name)} <span class="muted">· ${esc(noneWord(doc, o))}</span></div><div class="m">${where}${o.commit === UNCOMMITTED ? '' : ` · commit ${esc(c.short ?? '')}`}</div></div></button>`;
    });

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)} · ${units.size} ${units.size === 1 ? 'edit' : 'edits'}</p></div>
        <p class="small muted">These lines come from ${units.size} different edits or commits, in ${commits.size} ${commits.size === 1 ? 'commit' : 'commits'}${unc ? ' and changes not committed yet' : ''}. Pick one to see why.</p>
        <div class="edits">${cards.join('')}</div>`;
}

/** The panel's body for a selection of lines: one edit's answer, one reason's, or a list of the several. */
export function whyHtml(doc, sel, { now = Date.now(), all = new Set() } = {}) {
    const picked = selected(doc, sel);
    if (!picked.length) return '';
    if (!doc.lineEdits) return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div><p class="muted"><span class="spinner"></span> Finding the agent’s edit behind these lines…</p>${commitHtml(doc, picked[0].line.commit)}`;
    const units = new Set(picked.map((p) => p.owner.unit));
    if (units.size > 1) return whyMany(doc, picked, sel, now);

    const kind = picked[0].owner.kind;

    return kind === 'edit' ? whyEdit(doc, picked, sel, all) : kind === 'hand' ? whyHand(doc, picked, sel, all) : kind === 'team' ? whyTeam(doc, picked, sel) : whyNone(doc, picked, sel);
}

/**
 * The panel for lines of a commit whose session the site names (team blame): whose, its name where the person may read
 * it, and its page on the site (opened by the app only when it is the site's own: main.mjs, openLink). Which edit wrote
 * each line is not known here: the session's turns are on the site, not on this computer.
 */
function whyTeam(doc, picked, sel) {
    const sha = picked[0].owner.commit;
    const t = teamOf(doc, sha);
    const host = teamHost(t);
    const head = `<div class="who-line">${agentMark(t.agent, 'lg')}<div class="grow"><div class="name">${esc(teamWho(t))}</div><div class="stitle">${esc(agentName(t.agent))}${t.closed ? '' : ` · ${esc(t.title || 'Untitled session')}`}</div></div></div>`;
    const words = t.closed
        ? `This commit came from ${t.author ? `${t.author}’s` : 'a teammate’s'} session in the team${t.team ? ` ${t.team}` : ''}. The team’s settings let you see that it is there, not read it.`
        : t.mine
            ? `This commit came from a session of yours sent to ${host} from another computer: it is not in this computer’s index, so which of its edits wrote each line is not shown here.`
            : `This commit came from ${t.author ? `${t.author}’s` : 'a teammate’s'} session, sent to the team on ${host}. Its turns are there, not on this computer, so which of its edits wrote each line is not shown here.`;
    const open = t.url ? `<button class="btn open-turn" type="button" data-action="open" data-url="${esc(t.url)}">${t.closed ? 'Open its page' : 'Open the session'} on ${esc(host)} <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : '';
    const more = (doc.commits[sha]?.team?.length ?? 0) + (doc.commits[sha]?.closed?.length ?? 0) - 1;

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div>${head}
        <div class="note-box">${esc(words)}${more > 0 ? ` ${esc(`${more} more ${more === 1 ? 'session' : 'sessions'} on ${host} stand behind this commit.`)}` : ''}</div>
        ${open}
        ${commitHtml(doc, sha)}
        <details class="how"><summary>How KeepPlain knows</summary><p>${esc(howNone(doc, { none: 'team_session', commit: sha }))}</p></details>`;
}

/**
 * The panel for lines the person changed (by_hand), or that changed between turns while another session was going on
 * (between_turns): what the git snapshots saw then, between which two of them, and the prompt it led to.
 */
function whyHand(doc, picked, sel, all = new Set()) {
    const o = picked[0].owner;
    const h = doc.edits[o.hand];
    const sha = picked[0].line.commit;
    const unc = sha === UNCOMMITTED;
    const mine = o.none === 'by_hand';
    const numbers = new Set(picked.map((p) => p.line.n));
    const hunks = h.hunks.filter((x) => x.lines);
    const marks = hunks.reduce((s, x) => s + hunkMarks(x, numbers).size, 0);
    const { note, ask, open, how, span } = handParts(doc, o, picked.length);

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div>
        <div class="who-line">${mine ? youMark('lg') : whoMark('lg')}<div class="grow"><div class="name">${esc(handName(doc, o))}</div><div class="stitle">${esc(span ? `Seen ${span}` : 'Seen by the git snapshots')}</div></div>${unc ? '<span class="badge warn">Not committed yet</span>' : ''}</div>
        <div class="note-box warn">${note}</div>
        ${ask}
        ${hunks.length ? `<div class="chg"><div class="chg-head"><span class="p" title="${esc(h.path)}">${esc(h.path)}</span>${nums(h.additions, h.deletions)}</div>${hunks.map((x) => whyHunkHtml(x, hunkMarks(x, numbers), `w:${h.key}:${h.hunks.indexOf(x)}`, all)).join('')}<div class="chg-foot">${esc(`What the snapshots saw change then. Numbers are as the file was after it; your ${picked.length === 1 ? 'line is' : 'lines are'} ${rangeWords(sel.from, sel.to).toLowerCase()} now.${marks ? ` The ${picked.length === 1 ? 'line' : 'lines'} you picked ${picked.length === 1 ? 'is' : 'are'} marked.` : ' The change shown does not say which of its lines they are.'}`)}</div></div>` : ''}
        ${commitHtml(doc, sha)}
        ${open}
        <details class="how"><summary>How KeepPlain knows</summary><p>${esc(`The agents’ plugin takes a git snapshot of the working tree at each prompt and each stop. ${how}`)}</p>${foundHtml(doc, h, sha)}</details>`;
}

/**
 * The pieces of the panel for a change the snapshots saw (by_hand, between_turns, during_turns): its note (who could
 * have done it, the sessions at work), the request before or after it, the way to it, how it is known. count: how many
 * lines it is said of. attrs: more attributes of the way to it (a version of Earlier versions names its own).
 */
function handParts(doc, o, count, attrs = '') {
    const h = doc.edits[o.hand];
    const mine = o.none === 'by_hand';
    const during = o.none === 'during_turns';
    const span = h.between ? `between ${when(h.between.from)} and ${when(h.between.to)}` : '';
    const these = count === 1 ? 'this line' : 'these lines';
    const others = h.others ?? [];
    const list = othersHtml(others);
    const title = `“${esc(h.title || 'Untitled session')}”`;
    const note = mine
        ? `<strong>Changed by hand.</strong> The git snapshots of your working tree saw ${these} change ${esc(span)}: after the agent stopped and before your next prompt, while no session of this computer, in any folder, was at work.`
        : during
            ? `<strong>Changed while ${title} worked.</strong> The git snapshots saw ${these} change ${esc(span)}, in its turns. No edit call of its wrote ${these}, and ${esc(commandWords(h))}. Other sessions of this computer were at work then: its agent, or ${!others.length ? 'one of them.' : others.length === 1 ? 'this one:' : 'one of these:'}${list}`
            : `<strong>Changed between turns.</strong> The git snapshots saw ${these} change ${esc(span)}, after the agent of ${title} stopped and before the next prompt, while other sessions of this computer were at work: by hand, or by ${!others.length ? 'one of them.' : others.length === 1 ? 'this session:' : 'one of these sessions:'}${list}`;
    // The person's change led to their next prompt; one in the agent's turns has the agent's request before it.
    const ask = h.by === 'agent'
        ? askHtml(h)
        : h.request?.text
            ? `<figure class="ask" data-ask="${esc(h.key)}"><div class="cap"><span class="dot"></span>${askCap(h.request, h.prompts, { then: true })}${h.title ? ` · in “${esc(h.title)}”` : ''}</div>${quoteHtml(h.request.text, h.key, h.request.from)}</figure>`
            : '';
    const open = during
        ? `<button class="btn open-turn" type="button" data-action="bl-open-session" data-key="${esc(h.key)}"${attrs}>Open the session at that time <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`
        : h.request ? `<button class="btn open-turn" type="button" data-action="bl-open-session" data-key="${esc(h.key)}"${attrs}>Open the session at the prompt after it <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : '';
    const how = mine
        ? 'Between the agent’s stop and the next prompt this line changed, and no session of this computer, in any folder, was at work then. No edit or command of an agent’s wrote it as it is.'
        : during
            ? `Between two snapshots of the session’s own turns this line changed. No edit call of its wrote it, and ${commandWords(h)}; other sessions of this computer were at work in that time, so which of them changed it is not known.`
            : 'Between the agent’s stop and the next prompt this line changed, while other sessions of this computer were at work. No edit or command of theirs shows writing it, so it was by hand or by one of them.';

    return { note, ask, open, how, span };
}

/**
 * What the commands of a session's stretch tell of the file, for a change the snapshots saw in its turns (Edit.command:
 * the shell call there that names the file, writes first; null, none names it): only what the answer says, never that
 * no command wrote it (a script may write a file it does not name).
 */
export function commandWords(h) {
    const w = h?.command?.writes;
    if (w === 'writes') return 'a command of its writes the file by its text';
    if (w === 'unknown') return 'a command of its names the file and may write it (a script or a program): its text does not tell';
    if (w === 'names') return 'a command of its names the file, but by its text only reads it or mentions it';

    return 'no command of its at that time names the file';
}

/**
 * Who a change the snapshots saw is, in a word, the same in the gutter, the panel and the cards: "You, by hand", "By
 * hand or another session", "Codex or another session" (the bar's legend, of every agent: "An agent or another session").
 */
function handName(doc, o) {
    if (o.none === 'by_hand') return 'You, by hand';
    if (o.none === 'during_turns') return `${agentName(doc.edits[o.hand]?.agent)} or another session`;

    return 'By hand or another session';
}

/* ---------- Earlier versions (blame.history) ---------- */

/** Lines of a hunk drawn before "Show all": a hunk of a whole file written over would put thousands in the page. */
export const HUNK_SHOWN = 24;
/** git's hunk and the change not committed are the block itself, all of it the place: cut only when far longer. */
export const BLOCK_SHOWN = 120;

/**
 * A version of the block (blame.history's Version) as a doc of its own: its lines (as the file was then) with their
 * LineEdits and edits, its commit, so that who wrote them is said by the same functions, in the same words, as the
 * "Why" tab says it of the lines now. keptSince: the file's (blame.edits'), for "before KeepPlain".
 */
export function versionDoc(file, v, keptSince = null, index = null) {
    const sha = v.commit?.sha ?? UNCOMMITTED;
    const c = v.commit;
    const commits = { [sha]: c ? { short: c.short, subject: c.subject, author: c.author, author_time: c.author_time, committed_at: c.committed_at, agent_sessions: c.agent_sessions ?? [] } : { short: '0000000', author: 'Not Committed Yet' } };
    const doc = fileDoc({ file, lines: (v.lines ?? []).map((l) => ({ n: l.n, commit: sha, text: l.text })), commits });

    return withEdits(doc, { lines: (v.lines ?? []).map(({ text, ...le }) => le), edits: v.edits ?? {}, kept_since: keptSince, index });
}

/** The versions of an answer (or several pages of it), the steps of one commit together: [{commit, steps: [Version]} | Version]. */
export function versionGroups(versions) {
    const out = [];
    for (const v of versions) {
        const last = out.at(-1);
        if (v.kind === 'step' && last?.steps && last.commit.sha === v.commit?.sha) last.steps.push(v);
        else if (v.kind === 'step') out.push({ commit: v.commit, key: `c:${v.commit?.sha}`, steps: [v] });
        else out.push(v);
    }
    // The list is newest first; a commit's edits read in the order of the session's turns (the program gives them newest
    // first too).
    for (const g of out) if (g.steps) g.steps.sort((a, b) => a.step.n - b.step.n);

    return out;
}

/**
 * A version's hunk as hunkHtml draws it: its numbers as the program gives them (every hunk alike; null only for an edit
 * that gave none: no number drawn), git's header written as git writes it.
 */
export function versionHunk(h) {
    return { ...h, header: h.header ?? `@@ -${h.old_start ?? 0},${h.old_count ?? 0} +${h.new_start ?? 0},${h.new_count ?? 0} @@` };
}

/** Lines shown around the place asked about in a hunk larger than it. */
export const PLACE_AROUND = 3;

/**
 * A hunk of the "Why" tab, with no scroll of its own (only the panel scrolls): a long one shows the lines picked, marked,
 * with PLACE_AROUND lines round them and the rest folded above and below; one with none of them marked, its first
 * HUNK_SHOWN lines and the rest a click away (all: what the person unfolded, by $id).
 */
function whyHunkHtml(h, marks, id, all) {
    if (!h.lines || h.lines.length <= HUNK_SHOWN) return hunkHtml(h, marks);
    if (marks.size) return placeHunkHtml(h, { from: Math.min(...marks), to: Math.max(...marks) }, id, all, marks);
    if (all.has(id)) return hunkHtml(h, marks);

    return `${hunkHtml(h, marks, { to: HUNK_SHOWN - 1 })}<button class="link small v-all" type="button" data-action="bl-hunk-all" data-id="${esc(id)}">Show the other ${n(h.lines.length - HUNK_SHOWN)} lines</button>`;
}

/**
 * A step's hunk larger than the place asked about (focus: indices into its lines): that place in view and marked (as
 * the "Why" tab marks the lines picked), a few lines around it, the rest folded above and below, each a click away
 * (all: `${id}:above`, `${id}:below`).
 */
function placeHunkHtml(h, focus, id, all, picked = null) {
    const last = h.lines.length - 1;
    const from = all.has(`${id}:above`) ? 0 : Math.max(0, focus.from - PLACE_AROUND);
    const to = all.has(`${id}:below`) ? last : Math.min(last, focus.to + PLACE_AROUND);
    const marks = new Set();
    if (picked) for (const i of picked) marks.add(i);
    else for (let i = focus.from; i <= focus.to; i++) marks.add(i);
    const above = from > 0 ? `<button class="link small v-fold" type="button" data-action="bl-hunk-all" data-id="${esc(`${id}:above`)}">Show the ${n(from)} ${from === 1 ? 'line' : 'lines'} above</button>` : '';
    const below = to < last ? `<button class="link small v-fold" type="button" data-action="bl-hunk-all" data-id="${esc(`${id}:below`)}">Show the ${n(last - to)} ${last - to === 1 ? 'line' : 'lines'} below</button>` : '';

    return `${above}${hunkHtml(h, marks, { from, to })}${below}`;
}

/**
 * A version's change of the block: its hunks. A step's edit's hunk is shown at the place asked about (focus), the rest
 * folded; git's hunk and the change not committed are the block itself (no mark), cut at HUNK_SHOWN lines unless shown
 * whole (all: `${part}:${version}:${k}`); a place past the part kept (focus null) said so. What its diff cannot say,
 * in the same words as the "Why" tab.
 */
function versionDiffHtml(v, { all = new Set(), path = '', diff = v.diff, part = 'v' } = {}) {
    if (!diff) return `<div class="note-box">${esc(v.why === 'withheld' ? 'The file may hold secrets: KeepPlain keeps no content of its edits.' : 'Its change is not kept.')}</div>`;
    const hunks = diff.hunks.map((raw, k) => {
        const h = versionHunk(raw);
        const id = `${part}:${v.key}:${k}`;
        const f = raw.focus;
        const whole = f && f.from <= 0 && f.to >= h.lines.length - 1;
        if (v.kind === 'step' && part === 'v' && f && !whole) return placeHunkHtml(h, f, id, all);
        const past = f === null && v.kind === 'step' && part === 'v' ? '<p class="small muted v-past">The lines asked about are past the part of this change that was kept: it is shown from its start.</p>' : '';
        const limit = v.kind === 'step' && part === 'v' ? HUNK_SHOWN : BLOCK_SHOWN;
        if (all.has(id) || h.lines.length <= limit) return `${past}${hunkHtml(h)}`;
        return `${past}${hunkHtml(h, new Set(), { to: limit - 1 })}<button class="link small v-all" type="button" data-action="bl-hunk-all" data-id="${esc(id)}">Show the other ${n(h.lines.length - limit)} lines</button>`;
    });
    const adds = diff.hunks.reduce((s, h) => s + h.lines.filter((l) => l[0] === '+').length, 0);
    const dels = diff.hunks.reduce((s, h) => s + h.lines.filter((l) => l[0] === '-').length, 0);
    const limits = diff.truncated ? '<span class="limit">The diff is cut at 300 lines or 20,000 characters: lines past it are not checked.</span>' : '';

    return `<div class="chg"><div class="chg-head"><span class="p" title="${esc(path)}">${esc(path)}</span>${nums(adds, dels)}</div>${hunks.join('')}${limits ? `<div class="chg-foot">${limits}</div>` : ''}</div>`;
}

/**
 * Who wrote a version's lines, and why: a block for each edit (or reason) behind them, put together from the pieces of
 * the "Why" tab (the agent and its session, the request, a change the snapshots saw, by hand / between / during turns,
 * no session, before KeepPlain), and the way to the session's turn. attrs names the version for the way to it.
 */
function versionWhoHtml(vd, attrs) {
    const units = new Map();
    vd.lines.forEach((_, i) => {
        const o = lineOwner(vd, i);
        const u = units.get(o.unit ?? o.key) ?? { owner: o, count: 0 };
        u.count++;
        units.set(o.unit ?? o.key, u);
    });
    const arrow = '<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

    return [...units.values()].map(({ owner: o, count }) => {
        const many = units.size > 1 ? `<p class="eyebrow v-of">${n(count)} ${count === 1 ? 'line' : 'lines'}</p>` : '';
        if (o.kind === 'edit') return `${many}${editWhoHtml(vd.edits[o.edit], o.match, attrs)}`;
        if (o.kind === 'hand') {
            const { note, ask, open, span } = handParts(vd, o, count, attrs);
            return `${many}<div class="who-line">${o.none === 'by_hand' ? youMark() : whoMark()}<div class="grow"><div class="name">${esc(handName(vd, o))}</div><div class="stitle">${esc(span ? `Seen ${span}` : 'Seen by the git snapshots')}</div></div></div>
                <div class="note-box warn">${note}</div>${ask}${open}`;
        }
        const c = vd.commits[o.commit] ?? {};
        const mark = o.none === 'session_gone' || o.none === 'not_indexed_yet' || o.none === 'not_read_yet' ? goneMark() : o.commit === UNCOMMITTED ? '<span class="am person unc" aria-hidden="true">±</span>' : personMark(c.author);
        const name = o.none === 'not_read_yet' ? 'Not read by the index yet' : o.commit === UNCOMMITTED ? 'Not committed' : o.none === 'session_gone' || o.none === 'not_indexed_yet' ? 'An agent session' : (c.author ?? '?');
        const warn = o.none === 'not_in_edits' || o.none === 'cut';
        const last = o.last?.edit ? vd.edits[o.last.edit] : null;
        const open = last ? `<button class="btn sm open-turn" type="button" data-action="bl-open-session" data-key="${esc(last.key)}"${attrs}>${last.basis === 'snapshot' || last.by === 'person' ? 'Open the session at that time' : `Open the agent’s edit at turn ${n(last.cursor + 1)}`} ${arrow}</button>` : '';
        return `${many}<div class="who-line">${mark}<div class="grow"><div class="name">${esc(name)}</div><div class="stitle">${esc(noneWord(vd, o))}</div></div></div>
            <div class="note-box${warn ? ' warn' : ''}"><strong>${esc(capitalFirst(noneTitle(o)))}</strong> ${esc(capitalFirst(noneSentence(vd, o)))}</div>${open}`;
    }).join('');
}

/** An edit behind a version: its agent and session, a change the snapshots saw, the request, the way to its turn. */
function editWhoHtml(e, match, attrs) {
    const arrow = '<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);
    const turn = (e.subagent ? e.subagent.cursor : e.cursor) + 1;
    const snap = e.basis === 'snapshot';
    const label = e.subagent ? 'Open the subagent at this edit' : snap ? 'Open the session at that time' : 'Open the session at this turn';
    const weak = match === 'past_cut' ? '<p class="small muted">The lines are past the part of the diff kept: likely this edit’s, not checked.</p>' : '';
    // Likely by a command of its (match script): said as that, with its ways in, not as an edit's.
    if (e.basis === 'command') {
        return `<div class="who-line ${agentClass(e.agent)}">${agentMark(e.agent)}<div class="grow"><div class="name">${esc(who)}</div><div class="stitle">“${esc(e.title || 'Untitled session')}” · ${esc(when(e.at))}</div></div></div>
        ${askHtml(e)}${scriptHtml(e, attrs)}`;
    }

    return `<div class="who-line ${agentClass(e.agent)}">${agentMark(e.agent)}<div class="grow"><div class="name">${esc(who)}</div><div class="stitle">“${esc(e.title || 'Untitled session')}” · ${esc(when(e.at))} · turn ${n(turn)}</div></div></div>
        ${snap ? snapshotHtml(e) : ''}${askHtml(e)}${weak}
        <button class="btn sm open-turn" type="button" data-action="bl-open-session" data-key="${esc(e.key)}"${attrs}>${label} ${arrow}</button>`;
}

/** A commit's line in the list: the same as the "Why" tab's commit, with the file's name then when it was another. */
function versionCommitHtml(vd, v, file) {
    const sha = v.commit?.sha ?? UNCOMMITTED;
    const now = String(file ?? '').replace(/\\/g, '/');
    const then = v.commit?.path ?? '';
    const named = then && !now.endsWith(then) ? `<p class="small muted v-path">The file was called <span class="mono">${esc(then)}</span> then.</p>` : '';
    const moved = v.commit?.from_path ? `<p class="small muted v-path">This commit renamed it from <span class="mono">${esc(v.commit.from_path)}</span>.</p>` : '';

    return `${commitHtml(vd, sha)}${named}${moved}`;
}

/**
 * Where a step is among its commit's changes, said with it: the list goes newest first, a commit's changes in the
 * order of their turns, so the first and the last say which they are ("the first, before", "the last before").
 */
/**
 * A step's time, the one the steps go by (step.began_at): a call's own; for a change the snapshots saw, the interval
 * it was seen in, from its start to its end (its edit's at), so the order does not look mixed.
 */
export function stepTime(v) {
    const began = v?.step?.began_at;
    const e = v?.edit ? v.edits?.[v.edit] : null;
    if (!began) return e?.at ? when(e.at) : '';
    // One day: its end by its time only ("27 Nov 2026, 20:57 – 21:23"); two days: both whole.
    if (e?.at && e.at !== began && (e.basis === 'snapshot' || e.by === 'person')) return `${when(began)} – ${day(began) === day(e.at) ? clock(e.at) : when(e.at)}`;

    return when(began);
}

const stepWhen = (step) => (step.n === step.of ? 'the last before' : step.n === 1 ? 'the first, before' : 'before');

/**
 * A session opened from Blame's lines ($from: {file, from, to}): the trail at its top, each part a way back (the screen's
 * bl-trail) — Blame (its lists), the file, the lines as they were left — then the session itself, not a link. The back
 * arrow (Esc, Alt+←) is the lines'.
 */
export function blameTrailHtml(from, title) {
    const name = String(from.file ?? '').split(/[\\/]/).pop() || 'the file';
    const lines = from.from ? (from.from === from.to ? `line ${n(from.from)}` : `lines ${n(from.from)}–${n(from.to)}`) : null;
    const sep = '<span class="cs" aria-hidden="true">›</span>';
    const to = (where, words, hint) => `<button class="link" type="button" data-action="bl-trail" data-to="${where}" data-file="${esc(from.file)}"${from.from ? ` data-from="${from.from}" data-to-line="${from.to}"` : ''} title="${esc(hint)}">${esc(words)}</button>`;
    const shown = title.length > 70 ? `${title.slice(0, 69)}…` : title;

    return `<nav class="sv-trail" aria-label="Opened from Blame"><button class="back" type="button" data-action="sv-back" title="Back to ${esc(lines ?? name)} in Blame (Esc, Alt+←)" aria-label="Back"><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button>${to('home', 'Blame', 'Blame’s file lists')}${sep}${to('file', name, from.file)}${lines ? `${sep}${to('lines', lines, `Back to ${lines} of ${name}, as you left them`)}` : ''}${sep}<span class="here" aria-current="page" title="${esc(title)}">${esc(shown)}</span></nav>`;
}

/**
 * The versions shown open: the ones the person opened ($hist.open, kept while more pages come and the panel is drawn
 * again), else only the newest.
 */
export const versionsOpen = (hist) => hist?.open ?? new Set(hist?.versions?.[0] ? [hist.versions[0].key] : []);

/** Who wrote a version's lines, short: the agents' marks and names, or what wrote them when no agent edit did. */
function versionWho(vd, v) {
    const owners = vd.lines.map((_, i) => lineOwner(vd, i));
    const agents = [...new Set(owners.filter((o) => o.kind === 'edit').map((o) => vd.edits[o.edit]?.agent))];
    const stepEdit = !owners.length && v.edit ? v.edits?.[v.edit] : null;
    if (stepEdit) agents.push(stepEdit.agent);
    if (agents.length) return `${agents.map((a) => agentMark(a)).join('')}<span class="v-who">${esc(agents.map(agentName).join(', '))}</span>`;
    const hand = owners.find((o) => o.kind === 'hand');
    if (hand) return `${hand.none === 'by_hand' ? youMark() : whoMark()}<span class="v-who">${esc(handName(vd, hand))}</span>`;
    if (owners.some((o) => o.none === 'not_read_yet')) return `${goneMark()}<span class="v-who muted">Not read yet</span>`;

    return '<span class="v-who muted">No agent edit</span>';
}

/** A version's line in the list: when, who, the commit, the lines it added and removed; a click opens it. */
function versionRowHtml(v, vd, open) {
    const c = v.commit;
    const date = v.kind === 'uncommitted' ? 'Not committed yet' : v.kind === 'step' ? stepTime(v) : day(c?.committed_at ?? c?.author_time);
    const added = v.diff?.hunks.reduce((s, h) => s + h.lines.filter((l) => l[0] === '+').length, 0) ?? 0;
    const removed = v.diff?.hunks.reduce((s, h) => s + h.lines.filter((l) => l[0] === '-').length, 0) ?? 0;
    const sha = v.kind === 'uncommitted' ? '' : `<span class="mono">${esc(c?.short ?? '')}</span>`;

    return `<button class="v-row" type="button" data-action="bl-v-open" data-v="${esc(v.key)}" aria-expanded="${open}" title="${open ? 'Fold this version' : 'Open this version: its change, the request, the session'}"><svg class="i sm v-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><span class="v-date${v.kind === 'uncommitted' ? ' nc' : ''}">${esc(date)}</span><span class="v-tail">${versionWho(vd, v)}${sha}${v.diff ? nums(added, removed) : ''}</span></button>`;
}

/** One version: its line; open, its change of the block, who wrote it and why; a step says which of its commit's edits it is. */
function versionItemHtml(v, { file, keptSince, index, all, focus, lazy, open }) {
    const vd = versionDoc(file, v, keptSince, index);
    const shown = open.has(v.key);
    const row = versionRowHtml(v, vd, shown);
    if (!shown) return `<li class="v ${v.kind} folded${focus === v.key ? ' focus' : ''}" data-v="${esc(v.key)}" tabindex="-1">${row}</li>`;
    const head = v.kind === 'uncommitted'
        ? '<div class="v-head"><span class="small muted">The change in your working tree since the last commit</span></div>'
        : v.kind === 'step'
            ? `<div class="v-head"><span class="badge">Change ${n(v.step.n)} of ${n(v.step.of)}</span><span class="small muted">${stepWhen(v.step)} commit ${esc(v.commit?.short ?? '')}${stepTime(v) ? ` · ${esc(stepTime(v))}` : ''}</span></div>`
            : '';
    // The change not committed yet says so in its head; a step's commit is its group's line.
    const commit = v.kind === 'step' || v.kind === 'uncommitted' ? '' : versionCommitHtml(vd, v, file);
    // lazy: the body (its change, who wrote it) put in the page as it comes near the view (screens/blame.js).
    const body = lazy ? `<div class="v-body" data-v="${esc(v.key)}"></div>` : `<div class="v-body">${versionBodyHtml(file, v, { keptSince, index, all })}</div>`;

    return `<li class="v ${v.kind} opened${focus === v.key ? ' focus' : ''}" data-v="${esc(v.key)}" tabindex="-1">${row}<div class="v-in">${head}${commit}${body}</div></li>`;
}

/** A version's body: its change of the block, what it did, who wrote its lines and why, the way to the session's turn. */
export function versionBodyHtml(file, v, { keptSince = null, index = null, all = new Set() } = {}) {
    const vd = versionDoc(file, v, keptSince, index);
    const attrs = ` data-v="${esc(v.key)}"`;
    // A change with no added line only removed lines; a commit's edit whose lines a later one wrote over has none left.
    const added = v.diff?.hunks.some((h) => h.lines.some((l) => l[0] === '+'));
    const only = v.diff && !added ? '<p class="small muted v-only">It only removed lines here: what it took out is in its change.</p>'
        : !v.lines?.length && v.kind === 'step' ? '<p class="small muted v-only">A later change before the commit wrote over what it wrote here.</p>' : '';
    // Who: its lines' edits (or why none); a step with no line left, its own edit.
    const stepEdit = v.kind === 'step' && !v.lines?.length && v.edit ? v.edits?.[v.edit] : null;
    const who = v.lines?.length ? versionWhoHtml(vd, attrs) : stepEdit ? editWhoHtml(stepEdit, 'text', attrs) : '';

    // The file's name then (git's path of the commit), or as it is now for the change not committed yet.
    const path = v.commit?.path ?? String(file ?? '').split(/[\\/]/).pop();

    return `${versionDiffHtml(v, { all, path })}${only}${who}`;
}

/**
 * The "Earlier versions" tab: the block's versions (blame.history), newest first, the steps of one commit under its
 * line, git's own change of it a click away; what is not known said as such. hist: {versions, next, head, indexing,
 * loading, error}; all: hunks shown whole; focus: the version the keys are on; lazy: each version's body left for the
 * screen to put in as it comes near the view (versionBodyHtml), so a long past is not thousands of nodes at once.
 */
export function versionsHtml(file, hist, sel, { keptSince = null, all = new Set(), focus = null, lazy = false, open = versionsOpen(hist) } = {}) {
    const range = `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)} before now</p></div>`;
    if (hist.error) return `${range}<div class="note-box warn">${esc(hist.error)}</div>`;
    if (!hist.versions.length && hist.loading) return `${range}<p class="muted"><span class="spinner"></span> Reading the lines’ past from git, and the sessions behind each change…</p>`;
    const notes = [];
    const index = hist.index ?? null;
    // The index has not read the sessions through (IndexState): a version's lines say so, not who wrote them.
    if (index?.complete === false) notes.push(`<div class="note-box warn">${esc(capitalFirst(INDEX_WHY[index.why] ?? 'the index has not read all your sessions yet'))}: a version may not name its session yet, and its lines say so rather than who wrote them. Look again once it is done.</div>`);
    else if (hist.indexing) notes.push('<div class="note-box">Your sessions are being indexed: a version may not name its session yet. Look again once it is done.</div>');
    if (hist.head === null) notes.push('<div class="note-box">These lines are all new, not committed yet: git has nothing older for them.</div>');
    const items = versionGroups(hist.versions).map((g) => {
        if (!g.steps) return versionItemHtml(g, { file, keptSince, index, all, focus, lazy, open });
        const vd = versionDoc(file, { ...g.steps[0], lines: [], edits: {} }, keptSince, index);
        // git's own change of the commit here: put in the page only when asked (not by default).
        const id = `cd:${g.commit?.sha}`;
        const diffOpen = all.has(id);
        const whole = g.commit?.diff
            ? `<div class="v-commit-diff"><button class="link small" type="button" data-action="bl-commit-diff" data-id="${esc(id)}" aria-expanded="${diffOpen}">${diffOpen ? 'Hide the commit’s own change here' : 'The commit’s own change here'}</button>${diffOpen ? versionDiffHtml(g.steps[0], { all, path: g.commit.path, diff: g.commit.diff, part: 'c' }) : ''}</div>`
            : '';
        return `<li class="v-commit"><div class="v-head"><span class="small muted">${n(g.steps.length)} ${g.steps.length === 1 ? 'change' : 'changes'} of this place before one commit, in the order of the session’s turns</span></div>${versionCommitHtml(vd, g.steps[0], file)}${whole}
            <ol class="v-steps">${g.steps.map((v) => versionItemHtml(v, { file, keptSince, index, all, focus, lazy, open })).join('')}</ol></li>`;
    });
    const end = hist.next
        ? `<div class="v-more"><button class="btn sm" type="button" data-action="bl-hist-more" ${hist.loading ? 'disabled' : ''}>${hist.loading ? '<span class="spinner"></span> Reading older versions…' : 'Older versions'}</button></div>`
        : hist.versions.length === 1 && hist.head !== null ? '<p class="small muted">No earlier versions: git has nothing older for these lines than this commit.</p>' : '';

    return `${range}${notes.join('')}<ol class="vers">${items.join('')}</ol>${end}
        <p class="small faint">From <span class="mono">git log -L</span> of these lines, each change looked up in this computer’s index, newest first.</p>
        <div class="keys v-keys"><span><span class="kbd">[</span><span class="kbd">]</span> between versions</span><span><span class="kbd">Enter</span> open or fold one</span><span><span class="kbd">H</span> Why</span><span><span class="kbd">Esc</span> close</span></div>`;
}

/**
 * The first run of lines an edit wrote, for opening Blame at it (from a session, from a search): its longest run, where
 * most of it is. at: {session, cursor, subagent?} as the session's change gives it.
 */
export function groupOfEdit(doc, groups, at) {
    if (!doc.edits || !at) return null;
    const longest = (edits) => {
        const keys = new Set(edits.map((e) => e.key));
        const of = groups.filter((g) => g.owner.kind === 'edit' && keys.has(g.owner.edit));
        return of.length ? of.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)) : null;
    };
    const mine = Object.values(doc.edits).filter((e) => e.session === at.session);
    // That very edit: its turn (a subagent's edits are at the turn that started it, told apart by its id).
    const given = (v) => v !== null && v !== undefined;
    const exact = longest(mine.filter((e) => (at.subagent ? e.subagent?.id === at.subagent : true) && (!given(at.cursor) || e.cursor === at.cursor) && (!given(at.subCursor) || e.subagent?.cursor === at.subCursor)));
    if (exact || !at.loose) return exact;
    // loose (a session's file, not one edit): the session's latest edit that still wrote lines of the file as they are.
    for (const e of [...mine].sort((a, b) => String(b.at).localeCompare(String(a.at)))) {
        const g = longest([e]);
        if (g) return g;
    }

    return null;
}

/* ---------- the file picker ---------- */

/**
 * How well $query fits $path, as a file picker matches: each letter in order, more for letters in a row, at a part's
 * start and in the file's own name; null when it does not fit. {score, idx} (idx: the places matched, to mark).
 */
export function fuzzy(query, path) {
    const s = String(path);
    const base = s.lastIndexOf('/') + 1;
    // In the file's own name first: "slimmer" is its letters there, not an s of a folder and the rest after it.
    return lettersIn(query, s, base) ?? lettersIn(query, s, 0);
}

/** fuzzy's match of the query's letters in order, from place $from of the path on: the best of each place it can start. */
function lettersIn(query, s, from) {
    const q = String(query).toLowerCase().replace(/\s+/g, '');
    const t = s.toLowerCase();
    let best = null;
    for (let at = t.indexOf(q[0], from); q && at >= 0; at = t.indexOf(q[0], at + 1)) {
        const m = lettersFrom(q, s, t, at);
        if (m && (!best || m.score > best.score)) best = m;
    }

    return best;
}

function lettersFrom(q, s, t, from) {
    const base = s.lastIndexOf('/') + 1;
    let qi = 0;
    let score = 0;
    let last = -2;
    const idx = [];
    for (let i = from; i < t.length && qi < q.length; i++) {
        if (t[i] !== q[qi]) continue;
        // After the first, a letter counts next to the one before or where a word starts (after / . _ - or a space, or
        // a capital after a small letter): "slimmer" is not an s of "users", an l of "blade" and the rest.
        const starts = i === 0 || '/._- '.includes(s[i - 1]) || '/._-'.includes(t[i]) || (s[i] !== t[i] && s[i - 1] === t[i - 1]);
        if (qi > 0 && i !== last + 1 && !starts) continue;
        let sc = 1;
        if (i === last + 1) sc += 4;
        if (i === 0 || '/._-'.includes(s[i - 1])) sc += 5;
        if (i >= base) sc += 2;
        score += sc;
        idx.push(i);
        last = i;
        qi++;
    }
    if (!q || qi < q.length) return null;
    // A match in the file's own name beats one spread over its folders, and the more of the name it is, the better
    // ("slimmer" puts Slimmer.php before SlimmerTest.php).
    const inName = idx[0] >= base;

    return { score: score - t.length * 0.04 + (inName ? 8 + (10 * q.length) / (t.length - base) : 0), idx };
}

/**
 * The picker's lists: with nothing typed, the files agents changed lately and those opened in Blame; typed, the files
 * of the project that fit, best first (those changed lately a little before). recent: changes.recent's files; opened:
 * whole paths; files: the project's paths from its root (projectFiles); root: the project's folder.
 * → [{title, hint, items: [{path (as shown), file (whole path or null), idx, recent?}]}]
 */
export function pickSections({ query = '', recent = [], opened = [], files = [], root = null, others = [], limit = 50, indexing = false, here = null }) {
    const byFile = new Map(recent.filter((r) => r.file).map((r) => [String(r.file).replace(/\\/g, '/').toLowerCase(), r]));
    const same = (f) => String(f ?? '').replace(/\\/g, '/').toLowerCase();
    // A file of another project than the one listed: its project named on its row.
    const inRoot = (f) => Boolean(root && f && same(f).startsWith(`${same(root).replace(/\/+$/, '')}/`));
    const project = (r) => (r?.file && inRoot(r.file) ? null : (r?.project?.name ?? null));
    if (!String(query).trim()) {
        const changed = recent.map((r) => ({ path: r.path, file: r.file ?? null, idx: [], recent: r, project: project(r) }));
        const seen = new Set(changed.map((x) => same(x.file)));
        const mine = opened.filter((f) => !seen.has(same(f))).map((f) => ({ path: shortPath(f, root), file: f, idx: [], recent: byFile.get(same(f)) ?? null }));
        // While the first indexing reads, the list holds what it has read so far (the oldest sessions come first).
        const hint = indexing ? 'newest first · the index is still reading your sessions: more come as it does' : 'newest first';
        // The project chosen (here: {name, files}, its own changes.recent): its files first, said whose; the others
        // after, under their own title; nothing of another project shown as this one's.
        if (here) {
            const own = (here.files ?? []).map((r) => ({ path: r.path, file: r.file ?? null, idx: [], recent: r, project: null }));
            const ownFiles = new Set(own.map((x) => same(x.file)));
            // Not the chosen project's own files under "other projects" (the general list may hold some its own list has not).
            const rest = changed.filter((x) => !ownFiles.has(same(x.file)) && !inRoot(x.file));
            const shownFiles = new Set([...ownFiles, ...rest.map((x) => same(x.file))]);
            const kept = opened.filter((f) => !shownFiles.has(same(f))).map((f) => ({ path: shortPath(f, root), file: f, idx: [], recent: byFile.get(same(f)) ?? null }));
            const empty = here.files === null
                ? `Reading what agents changed in ${here.name}…`
                : indexing ? `The index has not read ${here.name}’s sessions yet: nothing changed in it is known so far.` : `No file of ${here.name} was changed by an agent lately.`;
            return [
                { title: `Changed by agents lately · in ${here.name}`, hint: own.length ? hint : '', items: own, empty: own.length ? null : empty },
                ...(rest.length ? [{ title: 'In other projects', hint: 'changed by agents lately, newest first', items: rest, other: true }] : []),
                ...(kept.length ? [{ title: 'Opened in Blame', hint: '', items: kept }] : []),
            ];
        }
        return [
            ...(changed.length ? [{ title: 'Changed by agents lately', hint, items: changed }] : []),
            ...(mine.length ? [{ title: 'Opened in Blame', hint: '', items: mine }] : []),
        ];
    }
    // A project's files that fit, best first (those agents changed lately a little before).
    const fit = (paths, base) => {
        const at = (p) => (base ? `${String(base).replace(/[\\/]+$/, '')}/${p}` : null);
        const found = [];
        for (const p of new Set(paths)) {
            const m = fuzzy(query, p);
            if (!m) continue;
            const file = at(p);
            const r = byFile.get(same(file)) ?? null;
            found.push({ path: p, file, idx: m.idx, recent: r, score: m.score + (r ? 4 : 0) });
        }
        return found.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
    };
    const ofRoot = recent.filter((r) => r.file && same(r.file).startsWith(`${same(root ?? '\0')}/`)).map((r) => r.path);
    const found = fit([...files, ...ofRoot], root);
    // What fits in the other projects of this computer: a group each, the best first, a few files of each.
    const elsewhere = others
        .map((o) => ({ o, found: fit(o.files ?? [], o.root) }))
        .filter((x) => x.found.length)
        .sort((a, b) => b.found[0].score - a.found[0].score)
        .slice(0, 6)
        .map(({ o, found: f }) => ({ title: o.name ?? o.root, hint: `${n(f.length)} ${f.length === 1 ? 'file' : 'files'} · another project`, items: f.slice(0, 5), other: true }));
    // Files agents changed lately outside this project's folder and not among the other projects' files found (a
    // worktree's, edited where its repository's main folder is not), found by their name where they were edited; and
    // those no longer on this computer at all (file null), found all the same and said so on their row, rather than
    // "no file matches".
    const listed = new Set([...found, ...elsewhere.flatMap((g) => g.items)].map((x) => same(x.file)));
    const missing = recent
        .filter((r) => !r.file || (!inRoot(r.file) && !listed.has(same(r.file))))
        .map((r) => ({ r, m: fuzzy(query, r.path) }))
        .filter((x) => x.m)
        .sort((a, b) => b.m.score - a.m.score || Boolean(b.r.file) - Boolean(a.r.file))
        .slice(0, 5)
        .map(({ r, m }) => ({ path: r.path, file: r.file ?? null, idx: m.idx, recent: r, project: r.project?.name ?? null }));

    return [
        ...(found.length || (!elsewhere.length && !missing.length) ? [{ title: `${n(found.length)} ${found.length === 1 ? 'file' : 'files'}`, hint: 'files agents changed lately come first', items: found.slice(0, limit) }] : []),
        ...elsewhere,
        ...(missing.length ? [{ title: 'Changed by agents lately', hint: missing.some((x) => x.file) ? 'in other folders' : 'no longer on this computer', items: missing, other: true }] : []),
    ];
}

/**
 * The projects as the picker's choice names them: a name several share told apart by the folder it is in ("project ·
 * F:/dev/shop"), whole when that is shared too. [{…place, label}] in the same order.
 */
export function placeLabels(places) {
    const count = (key) => places.reduce((m, p) => m.set(key(p), (m.get(key(p)) ?? 0) + 1), new Map());
    const names = count((p) => p.name);
    const parent = (p) => String(p.root ?? '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').slice(0, -1).join('/');
    const parents = count((p) => `${p.name}\0${parent(p)}`);

    return places.map((p) => {
        if (names.get(p.name) < 2) return { ...p, label: p.name };
        const where = parents.get(`${p.name}\0${parent(p)}`) < 2 ? parent(p) : String(p.root ?? '').replace(/\\/g, '/');
        return { ...p, label: `${p.name} · ${where}` };
    });
}

/** A whole path as the picker shows it: from the project's folder when it is inside it. */
function shortPath(file, root) {
    const f = String(file).replace(/\\/g, '/');
    const r = root ? String(root).replace(/\\/g, '/').replace(/\/+$/, '') : null;

    return r && f.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? f.slice(r.length + 1) : f;
}

/** One file of the picker: its name and folder with the letters matched marked, who changed it lately and when. */
export function pickItemHtml(x, i, active, now = Date.now()) {
    const marked = new Set(x.idx);
    const cut = x.path.lastIndexOf('/') + 1;
    const mark = (text, offset) => [...text].map((ch, k) => (marked.has(k + offset) ? `<mark>${esc(ch)}</mark>` : esc(ch))).join('');
    const r = x.recent;
    const agents = r ? [...new Set((r.sessions ?? []).map((s) => s.agent))].slice(0, 4) : [];
    // A file that cannot be opened (no longer in any folder where it was edited, nor in its project's: deleted or moved
    // since): said in place of who changed it, and the row drawn as one that does nothing.
    const away = x.file ? '' : `<span class="by"><span class="away-why">No longer on this computer${x.project ? ` · ${esc(x.project)}` : ''}</span></span>`;
    const by = r && x.file ? `<span class="by"><span class="marks">${nums(r.additions ?? 0, r.deletions ?? 0)}${agents.map((a) => agentMark(a)).join('')}</span><span>${esc(r.sessions?.[0]?.agent_name ?? agentName(r.sessions?.[0]?.agent))} · ${esc(shortAgo(r.at, now))} ago${r.by_command ? ` · ${n(r.by_command)} ${Number(r.by_command) === 1 ? 'change' : 'changes'} by its commands` : ''}${r.uncommitted ? ' · <span class="nc">not committed</span>' : ''}</span></span>` : '';
    // Another project's file: its project named before its folder (projects of one name told apart by their folder).
    const proj = x.project && x.file ? `<span class="proj-tag">${esc(x.project)}</span> ` : '';
    const title = x.file ?? x.path;

    return `<div class="pal-item${x.file ? '' : ' away'}" role="option" id="bl-pal-${i}" data-i="${i}" aria-selected="${i === active}" title="${esc(title)}"${x.file ? '' : ' aria-disabled="true"'}><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg><span class="nm">${mark(x.path.slice(cut), cut)}</span><span class="dir">${proj}${mark(x.path.slice(0, cut) || './', 0)}</span>${by || away}</div>`;
}
