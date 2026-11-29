// A Claude Code session's subagents on the Session screen, drawn by the site's renderer (lib/site/transcript-html.js:
// renderTurns(turns, {subagents})), from what `keepplain serve` gives (sessions.get.subagents, sessions.subagent; the
// contract is the header of the plugin's scripts/local/serve.mjs, "Subagents"). No DOM state here but what a block's
// HTML says: the screen (screens/session.js) keeps the rest.
//
// The renderer takes one Subagents object for the whole session ({subagents, workflows, price}) and the same one in every
// part it draws: a block stands where its call is, folded to three lines; its conversation is the head's turns, empty
// until the block is opened and its turns are read (sessions.subagent, a part at a time).
import { renderTranscriptToc } from './lib/site/transcript-html.js';

/** How many turns of a subagent's conversation are read at a time. */
export const SUB_PART = 100;

/**
 * The renderer's Subagents from sessions.get's: each head with turns [] (the program's turns, the rows of its
 * conversation to read a part at a time, kept as total), its turnCount (turn_count: its turns as the renderer counts
 * them, the site's rule, the same before it is read, read in part and whole) and filesOutside (files_outside: of the
 * files it changed, those outside the project, by the same rule), the workflows, price (the usd the program
 * priced each head's usage at), and unplaced: the subagents and runs no call of the session starts (unplaced in their
 * heads, the site's rule), drawn after the session's last turn. null when the session has none.
 */
export function subagentsOf(info) {
    const given = info?.subagents;
    if (!given || (!given.subagents?.length && !given.workflows?.length)) return null;
    const usd = new WeakMap();
    const subagents = given.subagents.map((h) => {
        const head = { ...h, total: Number(h.turns ?? 0), turns: [], next: 0 };
        if (Number.isInteger(h.turn_count)) head.turnCount = h.turn_count;
        // How many of the files it changed are outside the project, in its whole conversation: said while it is read in
        // part (the renderer's filesOutside), where the part read would say fewer.
        if (Number.isInteger(h.files_outside)) head.filesOutside = h.files_outside;
        if (head.usage && typeof head.usage === 'object') usd.set(head.usage, h.usd ?? null);
        return head;
    });
    const workflows = given.workflows ?? [];
    const unplaced = { subagents: subagents.filter((h) => h.unplaced === true).map((h) => h.id), runs: workflows.filter((w) => w.unplaced === true).map((w) => w.id) };

    return {
        subagents,
        workflows,
        price: (usage) => (usage && typeof usage === 'object' ? (usd.get(usage) ?? null) : null),
        ...(unplaced.subagents.length || unplaced.runs.length ? { unplaced } : {}),
    };
}

/** Whether a session has subagents or runs no call starts: a group after its last turn. */
export const hasUnplaced = (subs) => Boolean(subs?.unplaced && (subs.unplaced.subagents.length || subs.unplaced.runs.length));

/** A head by its block's anchor (kt-s-<n>: the n-th head) or a workflow by its run's (kt-r-<n>). */
export function byAnchor(subs, anchor) {
    const m = String(anchor ?? '').replace(/^#/, '').match(/^kt-([sr])-(\d+)$/);
    if (!subs || !m) return null;
    const i = Number(m[2]) - 1;
    if (m[1] === 's') return subs.subagents[i] ? { kind: 'sub', head: subs.subagents[i], n: i + 1 } : null;

    return subs.workflows[i] ? { kind: 'run', head: subs.workflows[i], n: i + 1 } : null;
}

/** The anchor of a head's block. */
export const anchorOf = (subs, head) => `kt-s-${subs.subagents.indexOf(head) + 1}`;

/**
 * What has to be open, outermost first, for a head's block to show: the subagents it is nested in (parent), and the
 * workflow run it is an agent of. Anchors, then the head's own.
 */
export function pathTo(subs, head) {
    const byId = new Map(subs.subagents.map((s) => [s.id, s]));
    const path = [];
    for (let p = head.parent ? byId.get(head.parent) : null, d = 0; p && d < 10; p = p.parent ? byId.get(p.parent) : null, d++) path.unshift(anchorOf(subs, p));
    const top = path.length ? byAnchor(subs, path[0]).head : head;
    if (top.run) {
        const at = subs.workflows.findIndex((w) => w.id === top.run);
        if (at >= 0) path.unshift(`kt-r-${at + 1}`);
    }

    return [...path, anchorOf(subs, head)];
}

/** The turn of the session a head's block stands at (its call; a nested one's top subagent's; a run's agent's run's). */
export function cursorOf(subs, head) {
    if (Number.isInteger(head.cursor)) return head.cursor;
    const run = head.run ? subs.workflows.find((w) => w.id === head.run) : null;

    return Number.isInteger(run?.cursor) ? run.cursor : null;
}

/**
 * The group "Subagents" under the prompts, as the site's list draws it (unnumbered, a nested one a step in, a workflow
 * run as one entry): '' without subagents.
 */
export function subTocHtml(subs) {
    if (!subs?.subagents.length) return '';
    const html = renderTranscriptToc([], subs);
    const at = html.indexOf('<div class="kt-toc-sub">');

    return at < 0 ? '' : html.slice(at, html.lastIndexOf('</nav>'));
}

/**
 * A stable name for a folded part in a block as drawn: a subagent's or a run's own anchor, else its place among the
 * folded parts of the same conversation (the block's own turns, or one subagent's), so that reading a subagent's turns,
 * which adds folded parts inside it, does not move what is remembered of the others. $scopeOf(el) is the conversation
 * the element is in: {key, el}.
 */
export function detailsKey(details, scopeOf) {
    if (details.id) return `#${details.id}`;
    const scope = scopeOf(details.parentElement);
    if (!scope) return null;
    const peers = [...scope.el.querySelectorAll('details')].filter((d) => !d.id && scopeOf(d.parentElement)?.el === scope.el);

    return `${scope.key}/${peers.indexOf(details)}`;
}

/**
 * A head's conversation read so far, in words, for the end of a block not read to its end: in what the block counts
 * (its turns, the site's rule, and its tool calls), not in the program's rows, which count each call and its result.
 */
export function partWords(head) {
    const n = (v) => Number(v).toLocaleString('en-US');
    const turns = head.turns.filter((t) => t.role !== 'tool').length;
    const calls = head.turns.filter((t) => t.call && t.call !== HAND_BACK).length;
    const allCalls = Number(head.stats?.calls ?? 0);
    const turnWords = Number.isInteger(head.turnCount) ? `${n(turns)} of ${n(head.turnCount)} ${head.turnCount === 1 ? 'turn' : 'turns'}` : `${n(turns)} ${turns === 1 ? 'turn' : 'turns'}`;

    return `Read so far: ${turnWords}, ${n(calls)} of ${n(allCalls)} tool ${allCalls === 1 ? 'call' : 'calls'}.`;
}

/** The call a subagent hands its report back with: its report, not a call (the renderer's HAND_BACK). */
const HAND_BACK = 'SubagentHandback';

/** Whether more of a head's conversation is there to read. */
export const moreToRead = (head) => head.next !== null && head.turns.length < head.total;

/**
 * The renderer's SubagentView.partial on a head as read now: true while its conversation is read in part (some of it,
 * not all), so every number of it (its folded line, its foot, its row in a run, the run's sum) is the head's, not the
 * part's; none before any of it is read (the renderer takes the head's then anyway) or once all of it is. Returns whether
 * it changed: the renderer's index copies the heads, so a change needs a new Subagents object.
 */
export function markPartial(head) {
    const partial = head.turns.length > 0 && moreToRead(head);
    if (Boolean(head.partial) === partial) return false;
    if (partial) head.partial = true;
    else delete head.partial;

    return true;
}

/**
 * Where a background subagent's report came in the session, as the renderer takes it (SubagentView.reported): the turn
 * the program names (report_cursor), at its time (report_at; an older program's: that turn's once it is read, at null
 * before). The renderer puts the anchor kt-sr-<n> on the report turn of that time. undefined for a head without such a turn (a foreground one, an older
 * background one's notification that is no turn): no line, no link to nowhere.
 */
export function reportedOf(head, turns) {
    if (head.background !== true || !Number.isInteger(head.report_cursor)) return undefined;
    // Its time as the program gives it (report_at), at once; else that turn's once it is read.
    if (Number.isFinite(head.report_at)) return { at: head.report_at };
    const turn = turns[head.report_cursor];

    return { at: turn ? (turn.at ?? null) : null };
}
