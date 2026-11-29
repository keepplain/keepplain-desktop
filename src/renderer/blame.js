// The Blame screen's parts that need no window: a file as `keepplain serve` gives it in two steps (blame.file: its lines
// and commits; blame.edits: the agent's edit behind each line, the plugin's scripts/local/serve.mjs, "Blame"), turned
// into the runs of lines the gutter labels, the map of the file, the bar of who wrote what, the "why" panel of what is
// selected, and the file picker's fuzzy match. The code is the person's own file and the requests and names are from
// sessions, so everything is escaped. The screen (screens/blame.js) keeps the state and the DOM.

import { AGENTS, LOCALE } from './lib/html.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** git blame's commit of the lines not committed yet. */
export const UNCOMMITTED = '0'.repeat(40);
/** A run of the same edit this many lines or fewer below its last run says so instead of repeating the request. */
export const AGAIN_WITHIN = 14;

const NAMES = Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [id, a.name]));
const agentName = (id) => NAMES[id] ?? (id ? String(id) : 'An agent');

/** The class that gives an agent its colour (style.css, --ag-*): the five the app knows, any other, or none. */
export const agentClass = (agent) => (NAMES[agent] ? `ag-${agent}` : agent ? 'ag-other' : 'ag-none');

/** An agent's mark in its colour (its two letters), a person's initials in a circle, a session no longer here. */
export const agentMark = (agent, cls = '') => `<span class="am ${agentClass(agent)}${cls ? ` ${cls}` : ''}" aria-hidden="true">${esc(AGENTS[agent]?.mark ?? '··')}</span>`;
const initials = (name) => String(name ?? '?').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const personMark = (name, cls = '') => `<span class="am person${cls ? ` ${cls}` : ''}" aria-hidden="true">${esc(initials(name))}</span>`;
const goneMark = (cls = '') => `<span class="am gone${cls ? ` ${cls}` : ''}" aria-hidden="true">··</span>`;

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

const day = (iso) => (iso ? new Date(iso).toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
const when = (iso) => (iso ? new Date(iso).toLocaleString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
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
    return { file: r.file, root: r.root, rev: r.rev ?? 'HEAD', ticket: r.ticket ?? null, lines: r.lines ?? [], commits: r.commits ?? {}, edits: null, lineEdits: null, project: null, keptSince: null, sessions: [] };
}

/**
 * The file with blame.edits' answer: each commit with what the second step adds, each line's edit (or why none) beside
 * it, by the line's number. The two together are `keepplain blame --json`.
 */
export function withEdits(doc, e) {
    const commits = {};
    for (const [sha, c] of Object.entries(doc.commits)) commits[sha] = { ...c, ...(e.commits?.[sha] ?? {}) };
    const byN = new Map((e.lines ?? []).map((l) => [l.n, l]));

    return { ...doc, commits, edits: e.edits ?? {}, lineEdits: doc.lines.map((l) => byN.get(l.n) ?? { n: l.n, edit: null, none: 'not_asked' }), project: e.project ?? null, keptSince: e.kept_since ?? null, sessions: e.sessions ?? [] };
}

/** Where a line is in the file's list: its number less the first one's. */
export const indexOf = (doc, lineNumber) => lineNumber - (doc.lines[0]?.n ?? 1);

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
    const unc = line.commit === UNCOMMITTED;
    const unit = `n:${le.none ?? 'none'}:${unc ? 'unc' : line.commit}`;

    return { kind: 'none', key: unit, unit, none: le.none ?? 'not_asked', last: le.last ?? null, commit: line.commit };
}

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

/** Why no agent edit wrote a line, in the gutter's few words and the panel's full ones. */
const NONE_WORDS = {
    before_index: { t: 'before KeepPlain', meta: 'older than the index' },
    no_session: { t: 'no session', meta: 'no agent session' },
    not_in_edits: { t: 'not an agent edit', meta: 'by hand or a command' },
    cut: { t: 'not checked', meta: 'the edit’s diff is cut' },
    withheld: { t: 'content not kept', meta: 'may hold secrets' },
    session_gone: { t: 'Session no longer here', meta: '' },
    not_asked: { t: 'not looked up', meta: 'beyond the newest 300 commits' },
    uncommitted: { t: 'not committed', meta: 'no agent edit since the last commit' },
};

/**
 * What the gutter says of a run: {cls, mark, t, when, meta, dot, title}. KeepPlain's: the person's request that led to
 * the edit, the agent's mark, how long ago; the agent, the turn and the commit below. Lines no edit wrote: their
 * commit's author and why, never "by hand" (the program cannot tell a person's hand from an agent's command). git's: the
 * author and the day, the commit below.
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
            cls: `ag-person person${unc ? ' unc' : ''}${o.kind === 'pending' ? ' pending' : ''}`, mark: '', t: who,
            when: unc ? '' : esc(c.short ?? ''), meta: !unc && len > 1 && c.subject ? `<span class="mono">${esc(c.subject)}</span>` : '', dot: false,
            title: unc ? 'Not committed yet' : `${c.short} ${c.subject ?? ''} — ${c.author ?? ''}, ${day(c.author_time)}`,
        };
    }
    if (o.kind === 'edit') {
        const e = doc.edits[o.edit];
        const weak = o.match === 'past_cut';
        const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);
        const turn = (e.subagent ? e.subagent.cursor : e.cursor) + 1;
        const ask = e.request?.text ? oneLine(e.request.text) : null;
        return {
            cls: `${agentClass(e.agent)}${unc ? ' unc' : ''}${weak ? ' weak' : ''}${e.subagent ? ' sub' : ''}`,
            mark: agentMark(e.agent),
            t: ask ? `<span class="q">${esc(ask)}</span>` : `<span class="muted">${esc(e.title || 'Untitled session')}</span>`,
            when: esc(shortAgo(e.at, now)),
            dot: unc && len === 1,
            meta: `<b>${esc(who)}</b> · turn ${n(turn)} · ${sha}${weak ? ' · <span class="nc">not checked</span>' : ''}`,
            title: `${who} · “${e.title || 'Untitled session'}”, turn ${n(turn)}${ask ? `: ${ask.slice(0, 300)}` : ''}${unc ? ' (not committed yet)' : ''}${weak ? ' — not checked: past the part of the diff kept' : ''}`,
        };
    }
    const words = NONE_WORDS[o.none] ?? NONE_WORDS.not_asked;
    if (o.none === 'session_gone') {
        return {
            cls: 'ag-gone gone', mark: goneMark(), t: `<span class="muted">${words.t}</span>`, when: esc(shortAgo(c.committed_at ?? c.author_time, now)),
            meta: `commit ${sha}${trailer(c) ? ` · session <span class="mono">${esc(trailer(c))}</span>` : ''}`, dot: false,
            title: `Commit ${c.short ?? ''} names session ${trailer(c) ?? ''}, which is not on this computer`,
        };
    }
    const author = unc ? 'Not committed' : (c.author ?? '?');
    const reason = o.none === 'uncommitted' || (unc && o.none === 'not_in_edits') ? 'no agent edit' : words.t;

    return {
        cls: `ag-person person${unc ? ' unc' : ''} nn-${o.none}`,
        mark: unc ?'<span class="am person unc" aria-hidden="true">±</span>' : personMark(c.author),
        t: `<span class="wh">${esc(author)}</span> <span class="muted">· ${esc(reason)}</span>`,
        when: esc(shortAgo(unc ? null : (c.committed_at ?? c.author_time), now)),
        dot: unc && len === 1,
        meta: unc ? `${sha} · ${o.none === 'uncommitted' ? 'none since the last commit' : 'by hand or a command'}` : `commit ${sha}${words.meta ? ` · ${esc(words.meta)}` : ''}`,
        title: `${author}: ${noneSentence(doc, o)}`,
    };
}

/* ---------- the whole file: its map, its bar, who wrote it ---------- */

/** The kind a line counts as in the bar: its edit's agent, uncommitted for one not committed no edit wrote, else none. */
export function kindOf(doc, i) {
    const o = lineOwner(doc, i);
    if (o.kind === 'pending') return null;
    if (o.kind === 'edit') {
        const agent = doc.edits[o.edit].agent;
        return NAMES[agent] ? agent : 'other';
    }

    return o.commit === UNCOMMITTED ? 'uncommitted' : 'none';
}

const KIND_ORDER = [...Object.keys(NAMES), 'other', 'none', 'uncommitted'];
const kindLabel = (k) => ({ none: 'No agent edit', uncommitted: 'Not committed, no agent edit', other: 'Other agents' })[k] ?? agentName(k);
const kindClass = (k) => (k === 'none' ? 'ag-person person' : k === 'uncommitted' ? 'ag-person person unc' : agentClass(k));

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
    if (o.kind === 'edit') return `s:${doc.edits[o.edit].session}`;
    if (o.commit === UNCOMMITTED) return 'unc';
    if (o.none === 'session_gone') return 'gone';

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
        if (o.who.startsWith('s:')) {
            const e = o.edit;
            m = agentMark(e.agent);
            t = esc(e.title || 'Untitled session');
            cls = agentClass(e.agent);
            meta = `${esc(agentName(e.agent))} · ${o.units.size} ${o.units.size === 1 ? 'edit' : 'edits'} · ${esc(shortAgo(o.at, now))} ago${o.unc ? ' · <span class="nc">not committed</span>' : ''}`;
        } else if (o.who === 'unc') {
            m = '<span class="am person unc" aria-hidden="true">±</span>';
            t = 'Not committed, no agent edit';
            cls = 'ag-person person';
            meta = 'Changed since the last commit: by hand, or by a command';
        } else if (o.who === 'gone') {
            m = goneMark();
            t = 'Sessions no longer here';
            cls = 'ag-gone';
            meta = 'Named by their commits, not on this computer';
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
        <div class="tip">${agents ? 'Click a line, or the words beside it, to see why it is there: what was asked, what the agent said, and the edit itself.' : 'No agent edit wrote any line of it that this computer’s index holds. Click a line to see its commit and why.'}${keysHtml()}</div>`;
}

/** The keys of the screen, as small key caps. */
export const keysHtml = (cls = '') => `<div class="keys${cls ? ` ${cls}` : ''}"><span><span class="kbd">J</span><span class="kbd">K</span> between edits</span><span><span class="kbd">Enter</span> why</span><span><span class="kbd">Esc</span> close</span><span><span class="kbd">Shift</span> + click a range</span><span><span class="kbd">Ctrl P</span> another file</span></div>`;

/** The map of the whole file: each run of lines as its colour, at its place: [{top, height, cls}] in % of the file. */
export function mapOf(doc, groups, mode = 'sessions') {
    const total = doc.lines.length || 1;

    return groups.map((g) => {
        const o = g.owner;
        const unc = o.commit === UNCOMMITTED;
        const cls = mode === 'git' || o.kind === 'pending' ? 'ag-person person' : o.kind === 'edit' ? agentClass(doc.edits[o.edit].agent) : o.none === 'session_gone' ? 'ag-gone gone' : 'ag-person person';
        return { top: ((g.first) / total) * 100, height: ((g.to - g.from + 1) / total) * 100, cls: `${cls}${unc ? ' unc' : ''}` };
    });
}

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
        case 'no_session': return `no agent session is behind commit ${sha} in the time the index holds: committed by hand, or by a session this computer never had.`;
        case 'not_in_edits': return o.commit === UNCOMMITTED
            ? 'changed since the last commit, but no agent edit since then wrote this line as it is: changed by hand, or by a command an agent ran. KeepPlain does not read the snapshots that would tell which.'
            : `agents edited the file for commit ${sha}, but none of their edits wrote this line as it is: changed by hand, or by a command an agent ran. KeepPlain does not read the snapshots that would tell which.`;
        case 'cut': return 'the edit that may have written it keeps its diff only in part (300 lines or 20,000 characters), and this line is past that part: not checked.';
        case 'withheld': return 'the file may hold secrets, so KeepPlain keeps no content of its edits: no line can be matched to one.';
        case 'session_gone': return `commit ${sha} names agent session ${trailer(c) ?? ''} in its Agent-Session line, and that session is not on this computer: it ran on another one, or is past the time sessions are kept here.`;
        case 'uncommitted': return 'changed since the last commit, and no agent edited the file since then: by hand, or by a command.';
        default: return 'not looked up: only the newest 300 commits of a file are.';
    }
}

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
export function hunkMarks(h, texts) {
    const marks = new Set();
    if (!h.lines || !texts.length) return marks;
    const after = h.lines.map((l, i) => ({ i, k: l[0], text: l.slice(1) })).filter((x) => x.k !== '-');
    for (let p = 0; p + texts.length <= after.length; p++) {
        if (texts.every((t, j) => after[p + j].text === t)) {
            for (let j = 0; j < texts.length; j++) marks.add(after[p + j].i);
            return marks;
        }
    }
    let p = 0;
    for (const t of texts) {
        const at = after.findIndex((x, j) => j >= p && x.text === t);
        if (at < 0) continue;
        marks.add(after[at].i);
        p = at + 1;
    }

    return marks;
}

/** One hunk of an edit, before → after: numbers where the edit gave them (as they were then), the lines marked (here). */
export function hunkHtml(h, marks = new Set()) {
    if (!h.lines) return `<pre class="diff"><span class="h">${esc(h.header ?? '@@ @@')}</span><span class="x"><i></i><em></em><span class="faint">None of its lines is in the file now.</span></span></pre>`;
    let o = h.old_start;
    let nw = h.new_start;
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
};
const MATCH = {
    text: 'Its diff, laid over the file with the lines around it, holds these lines at this one place.',
    neighbors: 'A blank line or a bracket between lines its diff holds so, in the same commit.',
    repeated: 'It wrote this text at several places alike: this line is one of them.',
    past_cut: 'Not checked: it made the file (or wrote it over whole) and is the only such edit of the commit, but its diff is kept only in part and these lines are past it. On this computer’s index, eight lines in ten of a diff cut on purpose were the edit’s; none was another edit’s.',
};

/** The commit of the lines, as a second line under the answer. */
function commitHtml(doc, sha) {
    if (sha === UNCOMMITTED) return '<div class="commit nc"><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg><div class="grow"><span class="sha">not committed</span> <span class="subj">In your working tree</span><div class="small faint">Git has no commit for these lines yet: commit them, and Blame again.</div></div></div>';
    const c = doc.commits[sha] ?? {};
    const trailers = (c.agent_sessions ?? []).map((s) => String(s).slice(0, 8));

    return `<div class="commit"><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M3 12h5.5M15.5 12H21"/></svg><div class="grow"><span class="sha">${esc(c.short ?? sha.slice(0, 7))}</span> <span class="subj">${esc(c.subject ?? 'No title')}</span><div class="small faint">${esc(c.author ?? '')} · ${esc(day(c.committed_at ?? c.author_time))}${trailers.length ? ` · Agent-Session ${esc(trailers.join(', '))}` : ''}</div></div></div>`;
}

/** The request before an edit: whose (the person's numbered prompt, or another session's message), and the short one after. */
function askHtml(e) {
    const r = e.request;
    if (!r?.text) return `<div class="note-box">No request found before this edit: KeepPlain takes a person’s prompt or a session’s message of 20 characters or more.</div>`;
    const cap = r.from === 'session'
        ? `<b>${esc(r.by || 'Another session')} asked</b>${Number.isInteger(r.message) ? ` · message ${n(r.message)}` : ''}`
        : r.from === 'person'
            ? `<b>You asked</b>${Number.isInteger(r.prompt) ? ` · prompt ${n(r.prompt)}${e.prompts ? ` of ${n(e.prompts)}` : ''}` : ''}`
            : '<b>Asked</b>';
    const then = e.then?.text ? `<p class="then"><b>Then you said</b>${Number.isInteger(e.then.prompt) ? ` · prompt ${n(e.then.prompt)}` : ''}: “${esc(e.then.text)}”</p>` : '';

    return `<figure class="ask"><div class="cap"><span class="dot"></span>${cap}</div><blockquote>${esc(r.text)}</blockquote>${then}</figure>`;
}

/** What the edit's diff cannot say, said under it. */
function limitsOf(e, matches) {
    const out = [];
    if (e.truncated) out.push('The diff is cut at 300 lines or 20,000 characters: lines past it are not checked.');
    if (e.withheld) out.push('The file may hold secrets: KeepPlain keeps no content of its edits.');
    if (e.before === 'unknown') out.push('The file was written over whole: only its new content is known, not what it replaced.');
    if (e.unconfirmed) out.push('The tool’s answer did not say it applied: as asked, not confirmed.');
    if (e.basis === 'call') out.push('Read from the call, as asked: no line numbers, and not what the tool did.');
    if (matches.has('past_cut')) out.push('The lines you picked are past the part of the diff kept: likely this edit’s, not checked.');
    if (matches.has('repeated')) out.push('This edit wrote the same text at several places alike: the line you picked is one of them, and which one the diff does not say, so it is not marked.');

    return out;
}

/** The panel for lines of one agent's edit. */
function whyEdit(doc, picked, sel) {
    const own = picked[0].owner;
    const e = doc.edits[own.edit];
    const sha = picked[0].line.commit;
    const unc = sha === UNCOMMITTED;
    const turn = e.cursor + 1;
    const who = e.subagent ? `Subagent · ${e.subagent.name || 'unnamed'}` : agentName(e.agent);
    const matches = new Set(picked.map((p) => p.owner.match));
    const wrote = e.lines > picked.length ? ` · this edit wrote ${n(e.lines)} lines here` : '';
    // The hunks that hold the lines picked (each line names its hunk), first; the picked lines marked in each where the
    // diff says which they are: a line the edit wrote at several places alike (repeated) is one of them, not marked as
    // one; a line past the part of the diff kept (past_cut) is in none.
    const marked = new Map();
    for (const p of picked) {
        const k = Number.isInteger(p.owner.hunk) ? p.owner.hunk : null;
        if (k === null || p.owner.match === 'repeated' || p.owner.match === 'past_cut') continue;
        marked.set(k, [...(marked.get(k) ?? []), p.line.text]);
    }
    const holding = new Set(picked.map((p) => p.owner.hunk).filter(Number.isInteger));
    const marksOf = (h) => hunkMarks(h, marked.get(e.hunks.indexOf(h)) ?? []);
    const holds = e.hunks.filter((h, k) => holding.has(k) && h.lines);
    const shown = holds.length ? holds : e.hunks.filter((h) => h.lines).slice(0, 1);
    const rest = e.hunks.filter((h) => !shown.includes(h));
    const limits = limitsOf(e, matches);
    // Where the picked lines are, against the part shown: its numbers are the file's as it was after the edit.
    const markCount = shown.reduce((s, h) => s + marksOf(h).size, 0);
    const unmarked = picked.length - markCount;
    const where = `The diff’s numbers are the file’s lines after turn ${n(turn)}${e.subagent ? ` (the subagent’s turn ${n(e.subagent.cursor + 1)})` : ''}; the ${picked.length === 1 ? 'line' : 'lines'} you picked ${picked.length === 1 ? 'is' : 'are'} ${rangeWords(sel.from, sel.to).toLowerCase()} now.`
        + (markCount && !unmarked ? ' Marked: where the diff holds them.' : markCount ? ` Marked: ${n(markCount)} of them, where the diff holds them; the other ${n(unmarked)} ${unmarked === 1 ? 'is' : 'are'} not marked (below).` : ' None of them is marked: the diff shown does not say which of its lines they are (below).');
    const found = (FOUND[e.found_by] ?? FOUND.path)(doc.commits[sha]?.short ?? '');

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}${wrote}</p></div>
        <div class="who-line ${agentClass(e.agent)}">${agentMark(e.agent, 'lg')}<div class="grow"><div class="name">${esc(who)}</div><div class="stitle">“${esc(e.title || 'Untitled session')}” · ${esc(when(e.at))}</div></div>${unc ? '<span class="badge warn">Not committed yet</span>' : ''}</div>
        ${askHtml(e)}
        ${e.said ? `<div class="said ${agentClass(e.agent)}"><div class="cap"><span class="sq"></span><b>${esc(e.subagent ? 'The subagent' : agentName(e.agent))} said</b> · before the edit, ${e.subagent ? `its turn ${n(e.subagent.cursor + 1)}` : `turn ${n(turn)}`}</div><p>${md(e.said)}</p></div>` : ''}
        <div class="chg"><div class="chg-head"><span class="p" title="${esc(e.path)}">${esc(e.path)}</span>${nums(e.additions, e.deletions)}</div>
            ${shown.map((h) => hunkHtml(h, marksOf(h))).join('')}
            ${rest.length ? `<details class="more-hunks"><summary>${rest.length} more ${rest.length === 1 ? 'part' : 'parts'} of this edit</summary>${rest.map((h) => hunkHtml(h, marksOf(h))).join('')}</details>` : ''}
            <div class="chg-foot">${esc(where)}${limits.map((l) => `<span class="limit">${esc(l)}</span>`).join('')}</div></div>
        <button class="btn primary open-turn" type="button" data-action="bl-open-session" data-key="${esc(e.key)}">${e.subagent ? 'Open the subagent at this edit' : 'Open the session at this turn'} <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
        ${commitHtml(doc, sha)}
        <details class="how"><summary>How KeepPlain knows</summary><p>${esc(found)} Of the session’s edits to this file, this is the last one that wrote these lines as they are.</p>${[...matches].map((m) => `<p>${esc(MATCH[m] ?? '')}</p>`).join('')}</details>`;
}

/** The panel for lines no agent edit wrote: their commit's author and why, with what an agent wrote there when it did. */
function whyNone(doc, picked, sel) {
    const o = picked[0].owner;
    const sha = o.commit;
    const c = doc.commits[sha] ?? {};
    const unc = sha === UNCOMMITTED;
    const head = o.none === 'session_gone'
        ? `<div class="who-line">${goneMark('lg')}<div class="grow"><div class="name">An agent session</div><div class="stitle">Not on this computer</div></div></div>`
        : unc
            ? '<div class="who-line"><span class="am person unc lg" aria-hidden="true">±</span><div class="grow"><div class="name">Not committed</div><div class="stitle">No agent edit wrote it</div></div><span class="badge warn">Not committed yet</span></div>'
            : `<div class="who-line">${personMark(c.author, 'lg')}<div class="grow"><div class="name">${esc(c.author ?? '?')}</div><div class="stitle">Committed it · ${esc(NONE_WORDS[o.none]?.t ?? '')}</div></div></div>`;
    // What an agent wrote at this place, and what the file has now (not_in_edits), or the edit cut short (cut).
    const lasts = picked.filter((p) => p.owner.last?.edit && doc.edits[p.owner.last.edit]);
    const last = lasts[0]?.owner.last ?? null;
    const le = last ? doc.edits[last.edit] : null;
    const wrote = lasts.filter((p) => typeof p.owner.last.wrote === 'string');
    const compare = wrote.length
        ? `<div class="chg"><div class="chg-head"><span class="p">${esc(doc.file)}</span><span class="small faint">the agent wrote → the file has</span></div><pre class="diff">${wrote.slice(0, 12).map((p) => `<span class="d"><i>${p.line.n}</i><em>−</em>${esc(p.owner.last.wrote) || ' '}</span><span class="a here"><i>${p.line.n}</i><em>+</em>${esc(p.line.text) || ' '}</span>`).join('')}</pre>${wrote.length > 12 ? `<div class="chg-foot">And ${n(wrote.length - 12)} more lines.</div>` : ''}</div>`
        : '';
    const open = le ? `<button class="btn open-turn" type="button" data-action="bl-open-session" data-key="${esc(le.key)}">Open the agent’s edit at turn ${n(le.cursor + 1)} <svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : '';
    const lastWords = le ? ` The last agent edit here: ${agentName(le.agent)} in “${le.title || 'Untitled session'}”, turn ${n(le.cursor + 1)}.` : '';
    const warn = o.none === 'not_in_edits' || o.none === 'cut';
    const storage = o.none === 'session_gone' ? '<div class="row"><button class="btn sm" type="button" data-action="go" data-view="storage">How long sessions are kept…</button></div>' : '';

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div>${head}
        <div class="note-box${warn ? ' warn' : ''}"><strong>${esc(capitalFirst(noneTitle(o)))}</strong> ${esc(capitalFirst(noneSentence(doc, o)))}${esc(lastWords)}</div>
        ${compare}${open}${storage}
        ${commitHtml(doc, sha)}
        <details class="how"><summary>How KeepPlain knows</summary><p>${esc(howNone(doc, o))}</p></details>`;
}

const capitalFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const noneTitle = (o) => ({
    before_index: 'Before KeepPlain.',
    no_session: 'No agent session.',
    not_in_edits: 'No agent edit wrote this as it is.',
    cut: 'Not checked.',
    withheld: 'Content not kept.',
    session_gone: 'The session is not on this computer.',
    uncommitted: 'No agent edit since the last commit.',
})[o.none] ?? 'Not looked up.';

function howNone(doc, o) {
    const c = doc.commits[o.commit] ?? {};
    if (o.commit === UNCOMMITTED) return 'Git says these lines changed in your working tree. Each agent edit of the file since its last commit, by a session of this working tree, was laid over the file: none holds these lines as they are now.';
    if (o.none === 'before_index') return `The index holds this project’s sessions since ${day(doc.keptSince) || 'it started'}; commit ${c.short} is older.`;
    if (o.none === 'session_gone') return `Commit ${c.short}’s Agent-Session line names a session this computer’s index does not have, and no other session edited the file in its time.`;
    if (o.none === 'not_asked') return 'Only the newest 300 commits of a file are looked up in the index.';

    return `KeepPlain looked for the sessions behind commit ${c.short}: those it names, the one that made it, and those whose agent edited the file after the commit before it (within 7 days). ${o.none === 'no_session' ? 'There are none.' : 'Their edits were laid over the file, and none holds these lines as they are.'}`;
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
            return `<button type="button" class="edit-card ${agentClass(e.agent)}${o.commit === UNCOMMITTED ? ' unc' : ''}" data-action="bl-pick" data-from="${u.lines[0]}">${agentMark(e.agent)}<div class="grow"><div class="q2">${text}</div><div class="m">${where} · ${esc(agentName(e.agent))} · turn ${n(e.cursor + 1)} · ${esc(shortAgo(e.at, now))} ago${o.commit === UNCOMMITTED ? ' · <span class="nc">not committed</span>' : ''}</div></div></button>`;
        }
        const c = doc.commits[o.commit] ?? {};
        const name = o.commit === UNCOMMITTED ? 'Not committed' : o.none === 'session_gone' ? 'A session not on this computer' : (c.author ?? '?');
        return `<button type="button" class="edit-card ag-person person${o.commit === UNCOMMITTED ? ' unc' : ''}" data-action="bl-pick" data-from="${u.lines[0]}">${o.none === 'session_gone' ? goneMark() : personMark(c.author)}<div class="grow"><div class="q2">${esc(name)} <span class="muted">· ${esc(NONE_WORDS[o.none]?.t ?? '')}</span></div><div class="m">${where}${o.commit === UNCOMMITTED ? '' : ` · commit ${esc(c.short ?? '')}`}</div></div></button>`;
    });

    return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)} · ${units.size} ${units.size === 1 ? 'edit' : 'edits'}</p></div>
        <p class="small muted">These lines come from ${units.size} different edits or commits, in ${commits.size} ${commits.size === 1 ? 'commit' : 'commits'}${unc ? ' and changes not committed yet' : ''}. Pick one to see why.</p>
        <div class="edits">${cards.join('')}</div>`;
}

/** The panel's body for a selection of lines: one edit's answer, one reason's, or a list of the several. */
export function whyHtml(doc, sel, { now = Date.now() } = {}) {
    const picked = selected(doc, sel);
    if (!picked.length) return '';
    if (!doc.lineEdits) return `<div class="why-range"><p class="eyebrow">${rangeWords(sel.from, sel.to)}</p></div><p class="muted"><span class="spinner"></span> Finding the agent’s edit behind these lines…</p>${commitHtml(doc, picked[0].line.commit)}`;
    const units = new Set(picked.map((p) => p.owner.unit));
    if (units.size > 1) return whyMany(doc, picked, sel, now);

    return picked[0].owner.kind === 'edit' ? whyEdit(doc, picked, sel) : whyNone(doc, picked, sel);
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
export function pickSections({ query = '', recent = [], opened = [], files = [], root = null, others = [], limit = 50 }) {
    const byFile = new Map(recent.filter((r) => r.file).map((r) => [String(r.file).replace(/\\/g, '/').toLowerCase(), r]));
    const same = (f) => String(f ?? '').replace(/\\/g, '/').toLowerCase();
    if (!String(query).trim()) {
        const changed = recent.map((r) => ({ path: r.path, file: r.file ?? null, idx: [], recent: r }));
        const seen = new Set(changed.map((x) => same(x.file)));
        const mine = opened.filter((f) => !seen.has(same(f))).map((f) => ({ path: shortPath(f, root), file: f, idx: [], recent: byFile.get(same(f)) ?? null }));
        return [
            ...(changed.length ? [{ title: 'Changed by agents lately', hint: 'newest first', items: changed }] : []),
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
    const inRoot = recent.filter((r) => r.file && same(r.file).startsWith(`${same(root ?? '\0')}/`)).map((r) => r.path);
    const found = fit([...files, ...inRoot], root);
    // What fits in the other projects of this computer: a group each, the best first, a few files of each.
    const elsewhere = others
        .map((o) => ({ o, found: fit(o.files ?? [], o.root) }))
        .filter((x) => x.found.length)
        .sort((a, b) => b.found[0].score - a.found[0].score)
        .slice(0, 6)
        .map(({ o, found: f }) => ({ title: o.name ?? o.root, hint: `${n(f.length)} ${f.length === 1 ? 'file' : 'files'} · another project`, items: f.slice(0, 5), other: true }));

    return [
        ...(found.length || !elsewhere.length ? [{ title: `${n(found.length)} ${found.length === 1 ? 'file' : 'files'}`, hint: 'files agents changed lately come first', items: found.slice(0, limit) }] : []),
        ...elsewhere,
    ];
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
    const by = r ? `<span class="by"><span class="marks">${nums(r.additions ?? 0, r.deletions ?? 0)}${agents.map((a) => agentMark(a)).join('')}</span><span>${esc(r.sessions?.[0]?.agent_name ?? agentName(r.sessions?.[0]?.agent))} · ${esc(shortAgo(r.at, now))} ago${r.uncommitted ? ' · <span class="nc">not committed</span>' : ''}</span></span>` : '';
    const away = x.file ? '' : '<span class="by"><span class="faint">not on this computer</span></span>';

    return `<div class="pal-item${x.file ? '' : ' away'}" role="option" id="bl-pal-${i}" data-i="${i}" aria-selected="${i === active}"${x.file ? '' : ' aria-disabled="true"'}><svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg><span class="nm">${mark(x.path.slice(cut), cut)}</span><span class="dir">${mark(x.path.slice(0, cut) || './', 0)}</span>${by || away}</div>`;
}
