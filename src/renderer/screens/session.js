// Session: one session of this computer, read from the local index (`keepplain serve`: sessions.get for its head and
// its prompts, sessions.turns for its turns, a part at a time). The turns are drawn by the site's own code
// (lib/site/transcript-html.js, synced from keepplain.com: npm run desktop:sync there), the way /transcript draws them,
// with its styles (lib/site/transcript.css) on the app's colours.
//
// A session can have thousands of turns, so only what is in view is in the page: the list is the blocks of the parts
// read so far and a gap for each stretch not read yet (../session-view.js does that arithmetic). Scrolling to a gap
// reads the part it stands for; a jump to a prompt or a turn not read yet reads its part first. Each block is measured
// once drawn (and again when it changes: a call opened, the window narrower), and the view keeps the turn it shows
// where it is while things above it change.
//
// The turns are kept out of the shell's render (keepElement): a toast or the index's progress draws the page again
// around them, and what the person opened and where they are stays. Opened from Sessions, from a Memory record (its
// source turn), with openSession(id, {cursor, back}). Its state is state.session.
import '../lib/site/transcript.css';
import { clockText, momentText } from '../lib/dates.js';
import './session.css';
import { renderTurns, renderUnplacedSubagents } from '../lib/site/transcript-html.js';
import { LOCALE, agentName, alertHtml, esc, icon, mark, plural } from '../lib/html.js';
import { startedWords } from '../session-tree.js';
import { tokens } from '../stats-view.js';
import { visibleRange } from '../lib/vlist.js';
import { call, render, serve, siteHost, state, toast } from '../core.js';
import { serves, turnOn, newerHtml } from '../parts/local-index.js';
import { onBuildsChanged, refreshBuilds } from '../parts/sent.js';
import { countAction } from '../parts/usage.js';
import { sentHtml } from '../sent-view.js';
import { blameTrailHtml, blameWay, commandBadge } from '../blame.js';
import { SUB_PART, anchorOf, byAnchor, cursorOf, detailsKey, hasUnplaced, markPartial, moreToRead, partWords, pathTo, reportedOf, subTocHtml, subagentsOf } from '../session-subagents.js';
import { indexState } from '../setup.js';
import { back as stepBack, before, go, keepElement, registerScreen } from '../shell.js';
import { SESSION_MODES, addPart, callSummary, callsLine, changeNotes, findCounter, findStep, modesFor, anchorAt, anchorTop, changeNth, changesInOrder, emptyTurns, endAt, findNeedles, hasTurn, gapPart, headFigures, itemOf, itemsOf, layoutOf, messagesIn, partFor, privacyWords, promptAt, promptsBefore, promptsIn, topOf, viewTopKeeping } from '../session-view.js';
import { bestTitle, titleHint } from '../sessions-view.js';
import { TOC_W, room, tocWidth } from '../room.js';
import { markTerms } from '../search-view.js';
import { UNDO_METHOD, withdrawOutcome } from '../tasks-view.js';
import { openConfirm } from './confirm.js';
import { resumeHtml } from '../resume-view.js';
import { openBlame } from '../blame-link.js';
import { openTask } from '../task-link.js';

/** Pixels drawn above and below the view, so a short scroll finds its turns drawn already. */
const OVERSCAN = 900;
/** Room left above a turn jumped to. */
const JUMP_MARGIN = 12;
/** The list of prompts to jump by shows from this many prompts on (the site's TOC_FROM). */
const TOC_FROM = 3;
/** How long a turn jumped to stays marked. */
const FLASH_MS = 1600;

state.session = null;

/** The screen to go back to, and its words. */
const BACKS = { sessions: 'Sessions', search: 'Search', 'memory-record': 'Memory record', memory: 'Memory', home: 'Home', task: 'Task', tasks: 'Tasks', blame: 'Blame' };

/** The screens that take the page for a while and bring the session back as it was: its turns kept, and its place. */
const KEEPS = ['confirm', 'task', 'blame'];

/**
 * Opens a session: at its start, or at turn $cursor (a prompt, a search hit, a Memory record's source). back: the
 * screen it was opened from: the sidebar lights it (navAs), and the back button goes there when the window's history
 * has nothing before it (a start from an editor's address). Every way back is a step of the one history (shell.js
 * back): to a session left for this one at the turn it was at, to Blame's lines as they were left.
 */
export function openSession(id, { cursor = null, back = 'sessions', find = null } = {}) {
    sessionAt(id, { cursor, back, find });
    countAction('session_open');
    go('session');
}

/**
 * The state of session $id, the one before let go: at turn $cursor; returning (a step back to it), at the place it was
 * left (cursor and delta, as anchorAt keeps one), unmarked. find: what was found at that turn (Search: {text, query,
 * path}), shown once the turn is there (reveal).
 */
function sessionAt(id, { cursor = null, back = 'sessions', find = null, returning = false, delta = null, mode = null } = {}) {
    dropSession();
    state.session = { id, back, cursor, returning, delta: returning ? delta : null, restoreMode: returning ? mode : null, find: find && cursor !== null ? { ...find, cursor } : null, phase: 'loading', info: null, error: null, code: null, startedAt: performance.now(), firstShownMs: null };
}

/**
 * Where the person is in the session shown, as keys (the history's step): its id, the turn in view, its title for "Back
 * to", and the way it was looked at (sv.mode: the tab, finding 6 of the recheck).
 */
function placeOfSession() {
    const sv = state.session;
    if (!sv) return null;
    const at = sv.phase === 'ready' && sv.store?.total ? anchorNow(sv) : null;
    const title = sv.info?.session ? titleOf(sv).text : null;
    return { key: sv.id, id: sv.id, back: sv.back, title, cursor: at ? (at.end ? sv.store.total - 1 : at.cursor) : sv.cursor, delta: at && !at.end ? at.delta : null, mode: sv.mode ?? 'conversation' };
}

// What the site says of this session changed: its state in the head, read again (the turns stay as they are).
onBuildsChanged(async (ids) => {
    const sv = state.session;
    if (!sv?.info?.session?.sent || !ids.includes(sv.id)) return;
    const r = await serve('sessions.get', { id: sv.id });
    if (state.session !== sv || !r.ok) return;
    sv.info.session.sent = r.result.session?.sent ?? null;
    render();
});

/**
 * To a session the head links to (the one this one continues, or was forked from): the back button then returns here,
 * at the turn the view is at now, and from there to where this one was opened from.
 */
function followSession(id, cursor = null) {
    const sv = state.session;
    if (!sv || id === sv.id) return;
    // This one is kept at its turn in the history's step it leaves (placeOfSession): back returns there.
    openSession(id, { cursor, back: sv.back });
}

/**
 * The kinds of link between sessions the head shows, in its words: what the index says this session is to another.
 * started_by by how it was started (StartedBy.kind); continued_by and forked_into, the sessions that go on from this one
 * (sessions.get continued_by, by its how: continues or fork).
 */
const LINKS = { started_by: 'Started by', continues: 'Continues', fork_of: 'Forked from', continued_by: 'Continued in', forked_into: 'Forked into' };
const STARTED = { session: 'Started by', subagent: 'Subagent of', program: 'Run by a program in' };
// The link icon is sent-view.js's (Copy link), which this screen imports: one place for it.

/**
 * The sessions this one is linked to, each a line of the head: the one that started it (session.started_by: at the
 * turn that started this one), the one it continues or was forked from (continues, fork_of), those that continue it
 * or were forked from it (continued_by, each with its how). A link whose session is not in the index is said so. The
 * sessions it started (sessions.get's children) are a list of their own (linksHtml). Titles not given are asked.
 */
async function loadLinks(sv) {
    const s = sv.info.session;
    const links = [];
    const by = s.started_by;
    if (by) links.push({ kind: 'started_by', how: by.kind, id: by.id ?? null, title: by.title ?? sv.info.parent?.title ?? null, agent: sv.info.parent?.agent ?? null, cursor: by.cursor ?? null, missing: !by.id, loading: false });
    for (const kind of ['continues', 'fork_of']) if (s[kind]) links.push({ kind, id: s[kind], title: null, agent: null, cursor: null, missing: false, loading: true });
    // The sessions that go on from this one (sessions.get continued_by: SessionItem & {how: continues | fork}, oldest first).
    for (const c of [].concat(sv.info.continued_by ?? [])) {
        const item = typeof c === 'string' ? { id: c } : c;
        if (item?.id) links.push({ kind: item.how === 'fork' ? 'forked_into' : 'continued_by', id: item.id, title: item.title ?? null, agent: item.agent ?? null, cursor: null, missing: false, loading: !item.title && !item.agent });
    }
    sv.links = links;
    if (!links.length) return;
    render();
    await Promise.all(links.filter((l) => l.loading).map(async (link) => {
        const r = await serve('sessions.get', { id: link.id });
        Object.assign(link, { loading: false, missing: !r.ok && r.code === -32002, title: r.ok ? bestTitle(r.result.session, r.result.prompts?.find((p) => p.kind !== 'message')?.text ?? null).text : null, agent: r.ok ? r.result.session.agent : null });
    }));
    if (state.session === sv) render();
}

/* ---------- subagents: what is kept of them, reading their conversations, going to their blocks ---------- */

/**
 * Per session, for the app's life (the last few): the folded parts the person opened or closed, and the subagents'
 * turns read, so that "back" here finds the blocks as they were left, their conversations without reading them again.
 */
const kept = new Map();
const KEPT_SESSIONS = 8;
function keptOf(id) {
    let k = kept.get(id);
    if (!k) {
        k = { opened: new Map(), turns: new Map() };
        kept.set(id, k);
        if (kept.size > KEPT_SESSIONS) kept.delete(kept.keys().next().value);
    }

    return k;
}

/** The session's Subagents with the turns read of them before (keptOf), or null. */
function withKeptTurns(id, subs) {
    if (!subs) return null;
    const k = keptOf(id);
    for (const head of subs.subagents) {
        const read = k.turns.get(head.id);
        if (!read) continue;
        head.turns.push(...read.turns);
        head.next = read.next;
        // Its whole task and report, read with its turns.
        if (typeof read.task === 'string') head.task = read.task;
        if (read.report !== undefined) head.report = read.report;
        markPartial(head);
    }

    return subs;
}

/** The conversation a folded part is in: one subagent's (its block), or the block of the session's own turns. */
function scopeOf(el) {
    const scope = el?.closest?.('details.kt-sa[id], .sv-item');
    if (!scope) return null;

    return { key: scope.classList.contains('sv-item') ? scope.dataset.key : `#${scope.id}`, el: scope };
}

/**
 * Reads a subagent's conversation, a part at a time (sessions.subagent): the first part when its block is opened, the
 * next one when the person asks; then its block is drawn again where it is.
 */
async function readSub(sv, head, { more = false } = {}) {
    if (head.reading || (!more && head.turns.length) || (more && !moreToRead(head))) return;
    head.reading = true;
    head.error = null;
    paintSub(sv, head);
    const r = await serve('sessions.subagent', { id: sv.id, agent: head.id, cursor: more ? head.next : 0, limit: SUB_PART });
    head.reading = false;
    if (state.session !== sv) return;
    if (!r.ok) head.error = r.error || 'KeepPlain could not read its conversation.';
    else {
        // The renderer holds this very array (its index copies the head, not its turns): added to, never replaced.
        head.turns.push(...r.result.turns);
        // Its whole task and report (the head in sessions.get has their first lines only): the head takes them, and the
        // renderer a new Subagents object, so that its index copies the heads again (the same heads, the same turns).
        const whole = {};
        if (typeof r.result.task === 'string' && r.result.task !== head.task) whole.task = r.result.task;
        if (typeof r.result.report === 'string' && r.result.report !== head.report) whole.report = r.result.report;
        if (Object.keys(whole).length) Object.assign(head, whole, { cut: { task: false, report: false } });
        head.next = r.result.next_cursor;
        head.total = r.result.total ?? head.total;
        // Read in part, or all of it now: its numbers are the head's until it is all read (markPartial).
        if (markPartial(head) || Object.keys(whole).length) sv.subs = { ...sv.subs };
        keptOf(sv.id).turns.set(head.id, { turns: head.turns, next: head.next, task: head.task, report: head.report });
    }
    paintSub(sv, head);
}

/**
 * A subagent's block drawn again where it is, its conversation as read now: only its body is put in, so what is above it
 * does not move, and the block stays where it is on the screen. An agent of a workflow run: the run's first line too
 * (its sum of calls is its agents'), its words put in its summary, which stays (and the focus on it).
 */
function paintSub(sv, head) {
    const anchor = anchorOf(sv.subs, head);
    const at = head.run ? sv.subs.workflows.findIndex((w) => w.id === head.run) : -1;
    const run = at >= 0 ? `kt-r-${at + 1}` : null;
    for (const [key, el] of sv.rendered) {
        const old = el.querySelector(`#${anchor}`);
        if (!old) continue;
        const item = sv.items[sv.index.get(key)];
        if (!item) continue;
        const drawn = blockElement(sv, item);
        const fresh = drawn.querySelector(`#${anchor}`);
        if (run) {
            const line = el.querySelector(`#${run} > summary`);
            const now = drawn.querySelector(`#${run} > summary`);
            if (line && now && line.innerHTML !== now.innerHTML) line.innerHTML = now.innerHTML;
        }
        const body = old.querySelector(':scope > .kt-sa-body');
        const next = fresh?.querySelector(':scope > .kt-sa-body');
        if (!body || !next) continue;
        const summary = old.querySelector(':scope > summary');
        const before = summary.getBoundingClientRect().top;
        // The focus in it (Tab, then Enter on "Read the next part") goes with it: to the same place counted in what can
        // take it (shown: not in a folded part), which is what was read next (the turns before it are as they were; calls
        // read next may go into a folded run of calls above), once it is read.
        const was = focusables(body).indexOf(document.activeElement);
        if (was >= 0) head.focusAt = was;
        body.replaceWith(next);
        if (head.focusAt !== undefined && !head.reading) {
            const to = focusables(next);
            if (document.activeElement === document.body || document.activeElement === null) (to[head.focusAt] ?? to.at(-1))?.focus({ preventScroll: true });
            delete head.focusAt;
        }
        const moved = summary.getBoundingClientRect().top - before;
        if (Math.abs(moved) >= 1) sv.dom.scroll.scrollTop += moved;
    }
}

const focusables = (el) => [...el.querySelectorAll('summary, a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((x) => x.checkVisibility());

/**
 * What the renderer does not draw of a subagent, added to a block as drawn: while its conversation is read, a line
 * saying so; a conversation read in part, how much and the next part; one that could not be read, why.
 */
function decorateSubs(sv, el) {
    if (!sv.subs) return;
    for (const block of el.querySelectorAll('details.kt-sa[id^="kt-s-"]')) {
        const found = byAnchor(sv.subs, block.id);
        if (!found) continue;
        const head = found.head;
        const body = block.querySelector(':scope > .kt-sa-body');
        if (!body) continue;
        // After the conversation read so far: before its report, its last word on how it ended, its foot (not before a
        // line the renderer puts first, as a fork's "A fork: it began with…").
        const kids = [...body.children];
        const talk = kids.findLastIndex((k) => k.matches('.kt-tools, .kt-turn:not(.kt-report)'));
        const end = kids.find((k, i) => i > talk && k.matches('.kt-report, .kt-sa-gone, .kt-sa-foot')) ?? null;
        const add = (html) => (end ? end.insertAdjacentHTML('beforebegin', html) : body.insertAdjacentHTML('beforeend', html));
        if (head.error) add(`<p class="sv-sub-note bad">${esc(head.error)} <button class="link" data-action="sv-sub-more" data-anchor="${block.id}">Try again</button></p>`);
        else if (head.reading) add(`<p class="sv-sub-note"><span class="spinner"></span> Reading its conversation…</p>`);
        // Read in part: how much, and the next part. Its numbers are the head's (markPartial: the renderer says them).
        else if (head.turns.length && moreToRead(head)) add(`<p class="sv-sub-note">${esc(partWords(head))} <button class="btn sm" data-action="sv-sub-more" data-anchor="${block.id}">Read the next part</button></p>`);
    }
}

/**
 * Where each background subagent's report came in the session (the renderer's SubagentView.reported): the turn the
 * program names (report_cursor), at its time once that turn is read (the renderer's anchor kt-sr-<n> is on the turn of
 * that time), at: null before ("Report came later ↓ below"). A head whose turn is not named has none: no line, no link.
 * The renderer copies the heads (its index), so a change gives it a new Subagents object, and the blocks drawn already
 * get the line as it is now.
 */
function setReported(sv) {
    if (!sv.subs) return;
    const changed = [];
    for (const head of sv.subs.subagents) {
        const reported = reportedOf(head, sv.store.turns);
        if (!reported || (head.reported && head.reported.at === reported.at)) continue;
        head.reported = reported;
        changed.push(head);
    }
    if (!changed.length) return;
    sv.subs = { ...sv.subs };
    for (const head of changed) {
        const anchor = anchorOf(sv.subs, head);
        for (const [key, el] of sv.rendered) {
            const old = el.querySelector(`#${anchor} > summary .kt-report-ref`);
            const item = old && sv.items[sv.index.get(key)];
            const fresh = item ? blockElement(sv, item).querySelector(`#${anchor} > summary .kt-report-ref`) : null;
            if (fresh) old.replaceWith(fresh);
        }
    }
}

/** To the turn a background subagent's report came in (#kt-sr-<n>: the n-th head), as a jump goes to a turn. */
function goToReport(sv, href) {
    const head = sv.subs?.subagents[Number(String(href).replace(/^#kt-sr-/, '')) - 1];
    if (Number.isInteger(head?.report_cursor)) jumpTo(sv, head.report_cursor);
}

/**
 * A subagent's block folded from its foot ("↑ fold"). Its head in view stays where it is; a head above the view (a long
 * conversation read to its end) comes down to where the block ended, so what follows the block stays in its place, and
 * the head is at the view's top at the highest.
 */
function foldBlock(sv, block) {
    const { scroll } = sv.dom;
    const summary = block.querySelector(':scope > summary');
    const viewTop = scroll.getBoundingClientRect().top;
    const head = summary.getBoundingClientRect().top;
    const bottom = block.getBoundingClientRect().bottom;
    scroll.style.overflowAnchor = 'none';
    block.open = false;
    const want = head >= viewTop ? head : Math.max(viewTop, head + (bottom - block.getBoundingClientRect().bottom));
    const moved = summary.getBoundingClientRect().top - want;
    if (Math.abs(moved) >= 1) scroll.scrollTop += moved;
    requestAnimationFrame(() => (scroll.style.overflowAnchor = ''));
    drawSoon(sv);
}

/**
 * To a subagent's block (or a workflow run's): the turn of the session it stands at, then each block it is in opened
 * (their conversations read), then the block itself at the top of the view, marked as a jump is.
 */
async function goToSub(sv, href) {
    const anchor = String(href ?? '').replace(/^#/, '');
    const found = byAnchor(sv.subs, anchor);
    if (!found) return;
    const path = found.kind === 'run' ? [anchor] : pathTo(sv.subs, found.head);
    const placed = found.kind === 'run' ? found.head.cursor : cursorOf(sv.subs, found.head);
    // No call starts it (or the one it is in): in the group after the last turn.
    const cursor = Number.isInteger(placed) ? placed : hasUnplaced(sv.subs) ? sv.store.total : null;
    if (!Number.isInteger(cursor)) return toast('KeepPlain does not say where in the session this subagent was started.');
    jumpTo(sv, cursor, { flash: false });
    const target = await openPath(sv, cursor, path, { last: false });
    if (!target) return;
    toPlace(sv, () => target.getBoundingClientRect().top, JUMP_MARGIN);
    target.classList.add('sv-found');
    setTimeout(() => target.classList.remove('sv-found'), FLASH_MS);
    drawSoon(sv);
}

const tick = () => new Promise((r) => setTimeout(r, 25));

/**
 * The view moved so that what $top() measures (a block, a place in it, on the screen) stands $margin below the view's
 * top: the blocks drawn measured first (draw), then the move, then measured and moved again, as heights settle.
 */
function toPlace(sv, top, margin) {
    const { scroll } = sv.dom;
    for (let pass = 0; pass < 3; pass++) {
        draw(sv);
        const delta = top() - scroll.getBoundingClientRect().top - margin;
        if (Math.abs(delta) < 1) break;
        scroll.scrollTop += delta;
    }
    draw(sv);
}

/**
 * The blocks of $path (anchors, outermost first) opened in the block of the session's turn $cursor, once it is drawn,
 * each subagent's conversation read as it opens; the last one opened too when $last. The last block's element.
 */
async function openPath(sv, cursor, path, { last = true } = {}) {
    const here = () => sv.rendered.get(sv.items[itemOf(sv.items, cursor)]?.key);
    // The jump done, the turns above it read too (landing: the jump puts its turn at the top again once they came, which
    // would take the view off a block lower in it).
    for (let t = 0; t < 400 && !(here()?.isConnected && !sv.target && !sv.landing && !sv.loading); t++) await tick();
    for (const step of last ? path : path.slice(0, -1)) {
        const el = here()?.querySelector(`#${step}`);
        if (!el) return null;
        if (!el.open) {
            el.open = true;
            rememberToggle(sv, el);
        }
        const outer = byAnchor(sv.subs, step);
        if (outer?.kind === 'sub') {
            await readSub(sv, outer.head);
            for (let t = 0; t < 400 && outer.head.reading; t++) await tick();
        }
    }

    return here()?.querySelector(`#${path.at(-1)}`) ?? null;
}

/**
 * Words Search found in a subagent's conversation (find.sub: {id, cursor}): its block opened where the session called
 * it, its conversation read up to that turn of it, the place in view and the words marked, as reveal does for the
 * session's own turns.
 */
async function revealSub(sv, cursor) {
    // A change it made (Blame, a search by path): find.path is the file, sub.cursor is not given; its line is found.
    const { text, query, sub, path: file = null } = sv.find;
    sv.find = null;
    const head = sv.subs?.subagents.find((s) => s.id === sub.id);
    if (!head) return;
    const anchors = pathTo(sv.subs, head);
    let block = await openPath(sv, cursor, anchors);
    // The line of the file it changed ("changed <path>"), the first one read so far.
    const rowOf = (b) => (file ? [...(b?.querySelectorAll(':scope > .kt-sa-body .kt-row, :scope > .kt-sa-body summary') ?? [])].find((r) => { const c = r.querySelector('code')?.textContent ?? ''; return c === file || c.endsWith(`/${file}`); }) ?? null : null);
    const enough = () => (Number.isInteger(sub.cursor) ? head.turns.length > sub.cursor : !file || Boolean(rowOf(block)));
    while (block && !enough() && moreToRead(head) && state.session === sv) {
        await readSub(sv, head, { more: true });
        for (let t = 0; t < 400 && head.reading; t++) await tick();
        block = sv.rendered.get(sv.items[itemOf(sv.items, cursor)]?.key)?.querySelector(`#${anchors.at(-1)}`);
    }
    const body = block?.querySelector(':scope > .kt-sa-body');
    if (!body) return;
    const row = rowOf(block);
    const range = row ? locate(row, [row.querySelector('code').textContent]) : locate(body, findNeedles(text, query));
    const from = row ? row.querySelector('code') : (range?.startContainer.parentElement ?? null);
    // The folded parts the place is in, opened as the person's own.
    for (let el = from; el && el !== body; el = el.parentElement) {
        if (el.tagName !== 'DETAILS' || el.open) continue;
        el.open = true;
        rememberToggle(sv, el);
    }
    const unit = from?.closest('.kt-tool, .kt-turn') ?? block;
    // A long output scrolls in its own box: the box goes in view, then the box to the place (as reveal does). The block
    // is as tall as its conversation now: measured before the view moves (a list that still thought it short would take
    // it out of the page, and the place with it), and again after.
    const pre = from?.closest('pre');
    const boxed = pre && pre.scrollHeight > pre.clientHeight;
    toPlace(sv, () => (boxed ? pre : (range ?? unit)).getBoundingClientRect().top, boxed ? JUMP_MARGIN * 4 : sv.dom.scroll.clientHeight / 3);
    if (boxed && range) pre.scrollTop += range.getBoundingClientRect().top - pre.getBoundingClientRect().top - pre.clientHeight / 3;
    unit.classList.add('sv-found');
    setTimeout(() => unit.classList.remove('sv-found'), FLASH_MS);
    if (globalThis.Highlight && CSS.highlights) CSS.highlights.set(FOUND, new Highlight(...wordRanges(unit, query)));
    drawSoon(sv);
}

/** A session kept while its task's page showed, left for another screen from there: its turns are let go. */
export const closeSession = () => dropSession();

/** Forgets the open session and its DOM. */
function dropSession() {
    const sv = state.session;
    if (!sv) return;
    sv.dead = true;
    sv.ro?.disconnect();
    globalThis.CSS?.highlights?.delete(FOUND);
    keepElement('sv-body', null);
    state.session = null;
}

async function loadSession() {
    const sv = state.session;
    if (!sv) return;
    Object.assign(sv, { phase: 'loading', error: null, code: null });
    render();
    const r = await serve('sessions.get', { id: sv.id });
    if (state.session !== sv) return;
    if (!r.ok) {
        sv.code = r.code;
        sv.error = r.error;
        sv.phase = r.code === -32008 ? 'newer' : r.code === -32002 ? 'missing' : r.code === -32005 ? 'noindex' : r.code === 'old_program' ? 'old' : 'failed';
        return render();
    }
    const info = r.result;
    Object.assign(sv, {
        phase: 'ready',
        info,
        // The list to jump by, as the site's list of prompts: the person's prompts (numbered) and the messages other
        // sessions sent (named by the session, not numbered); each kind counted apart for the anchors kt-p-n, kt-m-n.
        prompts: info.prompts ?? [],
        promptList: promptsIn(info.prompts ?? []),
        messageList: messagesIn(info.prompts ?? []),
        store: emptyTurns(info.total ?? 0),
        items: [],
        measured: new Map(),
        guesses: new Map(),
        layout: null,
        rendered: new Map(),
        // What the person opened and closed, by stable names (detailsKey), kept for the session for the app's life: a
        // part drawn again, a subagent's turns read, and a way back here find it as it was.
        opened: keptOf(sv.id).opened,
        expanded: false,
        subs: withKeptTurns(sv.id, subagentsOf(info)),
        loading: null,
        partError: null,
        target: null,
        changed: false,
        current: -1,
    });
    setReported(sv);
    buildBody(sv);
    render();
    // Sent from here: the site asked what became of it (builds.changed answers; at most once a minute).
    if (info.session?.sent) refreshBuilds();
    loadLinks(sv);
    loadResume(sv);
    if (info.stats?.files || serves('sessions.changes')) loadFiles(sv);
    // A search hit or a change in a subagent no call starts (cursor null): its block is in the group after the last
    // turn (the program gives the last turn as the hit's cursor; Blame, the turn of the change, which is no call of it).
    const lead = sv.find?.sub ? sv.subs?.subagents.find((h) => h.id === sv.find.sub.id) : null;
    if (lead && hasUnplaced(sv.subs) && !Number.isInteger(cursorOf(sv.subs, lead))) {
        sv.cursor = sv.store.total;
        sv.find.cursor = sv.store.total;
    }
    // No turns at all: only that group, if there is one (no part is read, so the list is made here).
    if (!sv.store.total) {
        if (!hasUnplaced(sv.subs)) return;
        setItems(sv);
    }
    jumpTo(sv, sv.cursor ?? 0, { flash: sv.cursor !== null && !sv.returning, delta: sv.delta, first: true });
    // Back to it on another tab: that tab again, its list read as a click on it reads it (the turns stay laid out).
    const mode = sv.restoreMode;
    sv.restoreMode = null;
    if (mode && mode !== 'conversation') setMode(mode);
}

/** How it goes on in its agent (main.mjs resumeWay: from the index and this computer, by its id only); null: no way. */
async function loadResume(sv) {
    let way = null;
    try {
        way = await call('resumeWay', { id: sv.id });
    } catch {
        way = null;
    }
    if (state.session !== sv) return;
    sv.resume = way ?? null;
    render();
}

/** A terminal in its folder with its agent's resume command; what went wrong, in a toast. */
async function resumeHere(where) {
    const sv = state.session;
    const way = sv?.resume;
    if (!way || sv.resuming || (where === 'app' ? !way.app : !way.open)) return;
    sv.resuming = true;
    render();
    let r;
    try {
        r = await call(where === 'app' ? 'resumeInApp' : 'resume', { id: sv.id });
    } catch (e) {
        r = { ok: false, error: e.message };
    }
    if (state.session !== sv) return;
    sv.resuming = false;
    render();
    // Only what this app knows: the link went to the app, the terminal opened with the command. Whether the conversation
    // opens (archived, another account) is the app's to say; whether the agent goes on, the window's to show.
    if (where === 'app') {
        if (r?.ok) toast(`Sent to the ${way.app.name} app: it shows the conversation, or says why it cannot.`);
        else toast(`Could not hand it to the ${way.app.name} app: ${r?.error ?? 'no answer'}.`, 'bad');
    } else if (r?.ok) toast(`A terminal opened in ${way.folder} with ${way.name}’s command. What it says stays in that window.`);
    else toast(`Could not open a terminal: ${r?.error ?? 'no answer'}. Copy the command instead.`, 'bad');
    // The one used goes first from now on (main keeps it for the agent): the head asks again.
    if (r?.ok) loadResume(sv);
}

/* ---------- the DOM of the turns, kept across renders ---------- */

/** "Session · name" of a message, as the turn's own heading says it. */
const sessionName = (p) => (p.from ? `Session · ${p.from}` : 'Session');

/**
 * One line of the list to jump by: a prompt of the person's, numbered; a message another session sent, under its name
 * and not numbered (the site's list: kt-toc-m).
 */
function tocItem(p, i) {
    const tab = `tabindex="${i ? -1 : 0}"`;
    const said = esc(p.text) || '<span class="faint">(empty)</span>';
    if (p.kind === 'message') {
        return `<button class="sv-p sv-msg" data-action="sv-prompt" data-i="${i}" ${tab} title="${esc(sessionName(p))}: ${esc(p.text)}"><span class="sv-pn" aria-hidden="true">↳</span><span class="sv-pt"><span class="sv-from">${esc(sessionName(p))}</span><span class="sv-line">${said}</span></span></button>`;
    }

    return `<button class="sv-p" data-action="sv-prompt" data-i="${i}" ${tab} title="${esc(p.text)}"><span class="sv-pn">${p.n}</span><span class="sv-pt">${said}</span></button>`;
}

function buildBody(sv) {
    const body = document.createElement('div');
    // The list to jump by: the prompts (and messages), and under them the subagents, a group of their own.
    const subToc = subTocHtml(sv.subs);
    const withToc = sv.prompts.length >= TOC_FROM || Boolean(subToc);
    body.className = `sv-body${withToc ? ' with-toc' : ''}`;
    const agent = sv.info.session.agent;
    const heading = [`Prompts <span class="faint">${n(sv.promptList.length)}</span>`, ...(sv.messageList.length ? [`Messages <span class="faint">${n(sv.messageList.length)}</span>`] : [])].join(' · ');
    const toc = withToc
        ? `<nav class="sv-toc" aria-label="Prompts, messages and subagents" data-scroll><p class="eyebrow">${heading}</p><ol>${sv.prompts.map((p, i) => `<li>${tocItem(p, i)}</li>`).join('')}</ol>${subToc ? `<div class="sv-toc-sub">${subToc}</div>` : ''}</nav>`
        : '';
    const select = withToc
        ? `<label class="sv-jump"><span class="sr">Jump to a prompt or a message</span><select class="select" data-action="sv-prompt-select">${sv.prompts.map((p, i) => `<option value="${i}">${p.kind === 'message' ? `↳ ${esc(sessionName(p))}: ` : `${p.n}. `}${esc(p.text)}</option>`).join('')}</select></label>`
        : '';
    const grip = withToc ? '<div class="sv-grip" role="separator" aria-orientation="vertical" aria-label="Width of the list of prompts" tabindex="0" title="Drag to widen or narrow the list (← →); double-click: its usual width"></div>' : '';
    body.innerHTML = `${toc}${grip}<div class="sv-col">${select}<div class="sv-scroll kt-doc ag-${esc(AGENT_COLOURS.includes(agent) ? agent : 'other')}" id="sv-turns" tabindex="0" role="region" aria-label="The session's turns" data-scroll><div class="sv-list"><div class="sv-pad"></div><div class="sv-pad"></div></div></div></div>`;
    const scroll = body.querySelector('.sv-scroll');
    const [padTop, padBottom] = body.querySelectorAll('.sv-pad');
    sv.dom = { body, scroll, list: body.querySelector('.sv-list'), padTop, padBottom, toc: body.querySelector('.sv-toc'), select: body.querySelector('select') };
    scroll.classList.toggle('sv-wrap', Boolean(sv.wrap));
    if (withToc) wireToc(sv);

    scroll.addEventListener('scroll', () => drawSoon(sv), { passive: true });
    // The person scrolls on their own: a view kept at the end after End is theirs again, and for a moment after each
    // move of theirs the code writes no scrollTop at all (scrolling, see draw and readPart).
    const theirs = () => {
        sv.stickEnd = false;
        sv.pinned = null;
        // A jump still waiting for the turns above it (settle) is off: the view is the person's now.
        sv.landing = null;
        sv.scrolledAt = performance.now();
    };
    for (const type of ['wheel', 'pointerdown', 'touchstart', 'touchmove']) scroll.addEventListener(type, theirs, { passive: true });
    scroll.addEventListener('keydown', (e) => e.key !== 'End' && e.key !== 'Home' && theirs());
    // The scrollbar's thumb taken: until it is let go, nothing but the mouse moves the view and the list keeps its
    // height (no anchoring, no jump to the end, no part read, heights measured but not laid out), so the thumb maps the
    // mouse as it did when taken. Turns not read show as their gap; once it is let go, the part in view is read.
    scroll.addEventListener('pointerdown', (e) => {
        if (e.offsetX < scroll.clientWidth) return;
        sv.dragging = true;
        sv.heldHeight = sv.dom.list.offsetHeight;
        scroll.classList.add('sv-dragging');
    });
    const letGo = () => {
        if (!sv.dragging) return;
        sv.dragging = false;
        sv.heldHeight = null;
        scroll.classList.remove('sv-dragging');
        // A part that came while it was dragged joins the list now.
        if (sv.partWaiting) setItems(sv);
        sv.partWaiting = false;
        sv.layout = null;
        drawSoon(sv);
    };
    window.addEventListener('pointerup', letGo);
    window.addEventListener('blur', letGo);
    scroll.addEventListener('scrollend', () => sv.dragging && !(sv.buttons > 0) && letGo());
    scroll.addEventListener('pointermove', (e) => (sv.buttons = e.buttons));
    scroll.addEventListener('focus', () => scroll.classList.toggle('sv-tabbed', performance.now() - tabbedAt < 500));
    scroll.addEventListener('blur', () => scroll.classList.remove('sv-tabbed'));
    // What the person opens and closes stays so when the block is drawn again after scrolling away (toggle does not
    // bubble: heard on the way down).
    scroll.addEventListener('toggle', (e) => rememberToggle(sv, e.target), true);
    scroll.addEventListener('click', (e) => copyCode(e));
    // A subagent's block opened or closed stays where it was clicked. Its summary drops two of its lines when open (the
    // site's style), and the browser's own anchoring, which may hold on to one of them, moved the view by their height:
    // for that one toggle it is off, and the summary is put back where it was.
    scroll.addEventListener('click', (e) => {
        const summary = e.target.closest?.('details.kt-sa > summary');
        // A link in it (to where its report came) is no toggle.
        if (!summary || e.target.closest('a')) return;
        const top = summary.getBoundingClientRect().top;
        scroll.style.overflowAnchor = 'none';
        const back = () => requestAnimationFrame(() => (scroll.style.overflowAnchor = ''));
        // No toggle came (the click was taken by something else): anchoring back on all the same.
        const fallback = setTimeout(back, 300);
        summary.parentElement.addEventListener('toggle', () => {
            clearTimeout(fallback);
            const moved = summary.getBoundingClientRect().top - top;
            if (Math.abs(moved) >= 1) scroll.scrollTop += moved;
            back();
        }, { once: true });
    }, true);
    // A link to a subagent's block (the list's group, a report's way back) or to the turn a report came in: the list
    // draws only what is in view, so the page's own anchors would find nothing; the screen goes there itself. "↑ fold"
    // at a block's foot folds it.
    body.addEventListener('click', (e) => {
        const fold = e.target.closest?.('a.kt-fold');
        if (fold) {
            e.preventDefault();
            const block = fold.closest('details.kt-sa');
            if (block) foldBlock(sv, block);
            return;
        }
        const a = e.target.closest?.('a[href^="#kt-s-"], a[href^="#kt-r-"], a[href^="#kt-sr-"]');
        if (!a) return;
        e.preventDefault();
        const href = a.getAttribute('href');
        if (href.startsWith('#kt-sr-')) goToReport(sv, href);
        else goToSub(sv, href);
    });
    // A block that changes height (a call opened, a long prompt shown whole, the window narrower) is measured again,
    // and the turn in view stays where it is.
    sv.ro = new ResizeObserver(() => {
        sv.resized = true;
        drawSoon(sv);
    });
    keepElement('sv-body', body);
}

/**
 * The list of prompts' width the person chose (room.js, kept across restarts), as much of it as the session leaves the
 * turns; none chosen: the stylesheet's. A narrow window has no list (a select over the turns instead).
 */
function fitToc(sv) {
    const body = sv.dom?.body;
    if (!body) return;
    const want = room.tocWidth;
    if (want === null || window.innerWidth <= 900) body.style.removeProperty('--toc-w');
    else body.style.setProperty('--toc-w', `${tocWidth(want, body.clientWidth)}px`);
}

/** The grip between the list and the turns: dragged, or ← → on it (Home or a double-click: the usual width). */
function wireToc(sv) {
    const { body } = sv.dom;
    const grip = body.querySelector('.sv-grip');
    const now = () => sv.dom.toc?.getBoundingClientRect().width || TOC_W.def;
    const keep = (w) => {
        room.tocWidth = w === null ? null : tocWidth(w, body.clientWidth);
        fitToc(sv);
    };
    grip.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        grip.setPointerCapture(ev.pointerId);
        grip.classList.add('on');
        const left = body.getBoundingClientRect().left;
        const move = (m) => body.style.setProperty('--toc-w', `${tocWidth(m.clientX - left, body.clientWidth)}px`);
        const up = () => {
            grip.removeEventListener('pointermove', move);
            grip.classList.remove('on');
            keep(now());
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', up, { once: true });
        grip.addEventListener('lostpointercapture', up, { once: true });
    });
    grip.addEventListener('dblclick', () => keep(null));
    grip.addEventListener('keydown', (ev) => {
        const step = ev.key === 'ArrowRight' ? TOC_W.step : ev.key === 'ArrowLeft' ? -TOC_W.step : 0;
        if (ev.key === 'Home') keep(null);
        else if (step) keep(now() + step);
        else return;
        ev.preventDefault();
        ev.stopPropagation();
    });
    new ResizeObserver(() => fitToc(sv)).observe(body);
    fitToc(sv);
}

const AGENT_COLOURS = ['claude-code', 'codex', 'cursor', 'pi', 'antigravity'];

/**
 * The keys go to the turns (arrows, PageDown, End, j and k work there at once) without the focus ring around them:
 * moved there by the screen, not by Tab. Chromium shows a ring for a focus() made right after the focus was in a field
 * (":focus-visible" follows the field), which drew it around the whole of the turns after "Turn #" and Enter.
 */
const focusTurns = (sv) => sv.dom.scroll.focus({ preventScroll: true, focusVisible: false });

/**
 * Chromium also shows that ring for any focus once a key was pressed in it (j, an arrow): around a whole column of
 * reading, while reading. The turns show it only when Tab brought the focus there (sv-tabbed, session.css).
 */
let tabbedAt = -Infinity;
document.addEventListener('keydown', (e) => e.key === 'Tab' && (tabbedAt = performance.now()), true);

/** draw() at the next frame, once however often it is asked for (each scroll event, each block that resized). */
function drawSoon(sv) {
    if (sv.queued) return;
    sv.queued = true;
    requestAnimationFrame(() => {
        sv.queued = false;
        draw(sv);
    });
}

/** The list's own offset in the scroller (the scroller's padding). */
const listTop = (sv) => sv.dom.list.offsetTop;

function layout(sv) {
    if (!sv.layout) sv.layout = layoutOf(sv.items, sv.store, sv.measured, sv.guesses);

    return sv.layout;
}

function setItems(sv) {
    // Subagents no call starts: a group after the last turn, once that turn is read (itemsOf's tail).
    sv.items = itemsOf(sv.store, { tail: hasUnplaced(sv.subs) });
    sv.index = new Map(sv.items.map((item, i) => [item.key, i]));
    sv.layout = null;
}

/**
 * Where the view's top will be in the list laid out as $offsets: the first turn drawn in view stays where it is on the
 * screen (the browser's anchoring keeps it there as what is above it changes), so the view's top moves by as much as
 * that turn's place in the list. The range is drawn around that, and the turn stays in the page: drawn from the old
 * scrollTop instead, a list whose heights above changed a lot would take that very turn out, and the browser, left with
 * nothing to hold, would let the view go (to the end of the list, when it shrank).
 */
function viewTopFor(sv, offsets) {
    const { scroll, padTop, padBottom } = sv.dom;
    const top = scroll.getBoundingClientRect().top;
    for (let el = padTop.nextSibling; el && el !== padBottom; el = el.nextSibling) {
        if (el.classList.contains('sv-gap')) continue;
        const r = el.getBoundingClientRect();
        if (r.bottom <= top) continue;
        if (r.top >= top + scroll.clientHeight) break;
        const i = sv.index.get(el.dataset.key);
        if (i === undefined) continue;
        return viewTopKeeping(offsets, i, r.top - top);
    }

    return scroll.scrollTop - listTop(sv);
}

/** Whether the person is scrolling the turns themself (the thumb held, or a wheel, a touch, a key a moment ago). */
const scrolling = (sv) => sv.dragging || performance.now() - (sv.scrolledAt ?? -Infinity) < 500;

/** Whether the view is at the end of the list (End, or the scrollbar dragged down): it stays there while it changes. */
function atEnd(sv) {
    const { scroll } = sv.dom;

    return scroll.scrollTop > 0 && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2;
}

/** The turn at the view's top, kept in place while the list changes (anchorAt); or the end, for a view at the end. */
function anchorNow(sv) {
    if (atEnd(sv)) return { end: true };
    const { offsets } = layout(sv);

    const viewTop = sv.dom.scroll.scrollTop - listTop(sv);

    return anchorAt(sv.items, offsets, viewTop, viewTop + sv.dom.scroll.clientHeight);
}

function scrollToAnchor(sv, anchor) {
    if (!anchor) return;
    if (anchor.end) {
        sv.dom.scroll.scrollTop = sv.dom.scroll.scrollHeight;
        return;
    }
    const { offsets } = layout(sv);
    const top = Math.max(0, anchorTop(sv.items, offsets, anchor) + listTop(sv));
    if (Math.abs(sv.dom.scroll.scrollTop - top) > 0.5) sv.dom.scroll.scrollTop = top;
}

/**
 * The site's renderer (lib/site) says its clocks in UTC, so that a page saved from the site says the same to whoever
 * opens it; the window says every time in this computer's zone, as the session's head does. Each <time> is said again
 * from its datetime; the renderer's "at 14:12" in the lines of a subagent (stopped, its report, where it was launched)
 * carries no date, so it is moved by this zone's offset on the day of the block ($near: a moment of it).
 */
const SUB_CLOCKS = '.kt-sa-why, .kt-sa-gone, .kt-report-ref, .kt-back';
function localTimes(el, near) {
    for (const t of el.querySelectorAll('time[datetime]')) t.textContent = clockText(t.dateTime);
    const day = near == null ? null : new Date(near);
    if (!day || !Number.isFinite(day.getTime())) return;
    const local = (_, hh, mm) => `at ${clockText(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), Number(hh), Number(mm)))}`;
    for (const node of el.querySelectorAll(SUB_CLOCKS)) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) if (/\bat \d\d:\d\d\b/.test(t.data)) t.data = t.data.replace(/\bat (\d\d):(\d\d)\b/g, local);
    }
}

/** One block's HTML, as the site draws it, with the copy button the site's page adds to each block of code. */
function blockElement(sv, item) {
    const el = document.createElement('div');
    el.className = 'sv-item';
    el.dataset.key = item.key;
    const turns = sv.store.turns.slice(item.from, item.to);
    // The session's subagents: one object for every part (the renderer's index of them is kept by it).
    const context = { agent: sv.info.session.agent_name ?? agentName(sv.info.session.agent), prompts: sv.info.stats?.prompts ?? sv.promptList.length, before: promptsBefore(sv.promptList, item.from), beforeMessages: promptsBefore(sv.messageList, item.from), ...(sv.subs ? { subagents: sv.subs } : {}) };
    // After the last turn, the subagents and runs no call starts, as the program marks them (unplaced), drawn by the
    // renderer as the site draws them after a session.
    el.innerHTML = item.tail ? renderUnplacedSubagents(context, sv.subs.unplaced) : renderTurns(turns, context);
    localTimes(el, turns.find((t) => t.at != null)?.at ?? sv.info.session.started_at ?? null);
    for (const code of el.querySelectorAll('.kt-code')) {
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'kt-copy';
        copy.textContent = 'Copy';
        code.append(copy);
    }
    // Over each output of a call and each diff: Copy (what it holds, line by line).
    for (const pre of el.querySelectorAll('.kt-out > pre')) {
        const tools = document.createElement('div');
        tools.className = 'sv-out-tools';
        tools.innerHTML = '<button type="button" class="kt-copy sv-copy">Copy</button>';
        pre.before(tools);
    }
    decorateSubs(sv, el);
    for (const d of el.querySelectorAll('details')) {
        const key = detailsKey(d, scopeOf);
        if (key !== null && sv.opened.has(key)) d.open = sv.opened.get(key);
        else if (sv.expanded && d.classList.contains('kt-steps')) d.open = true;
    }
    childLines(sv, el, item);
    blameButtons(sv, el, item);
    // A folded call's command or path, and a run's list of tools, are cut to their line: the whole of each in its title.
    for (const cut of el.querySelectorAll('summary code, summary .kt-what')) if (!cut.title) cut.title = cut.textContent;

    return el;
}

/** The words the renderer heads a changed file with (its OPS): the line of a change, as the block draws it. */
const CHANGE_WORDS = new Set(['new', 'changed', 'deleted', 'moved']);

/**
 * Blame beside each change of a file the session made itself (its own turns, not a subagent's conversation), when the
 * file is on this computer (sessions.files gives its whole path): Blame opens at that edit. The n-th line of a file in
 * the block is the n-th turn of the block that changed it (the renderer draws one line per change, in order).
 */
function blameButtons(sv, el, item) {
    if (!sv.files) return;
    const files = sv.files.filter((f) => blameWay(f) === 'blame');
    if (!files.length) return;
    const shown = (c) => (c.root ? `${c.root}/${c.path}` : c.path);
    // The session's file a change is of: its path from the project's root, or (a subagent's, read from its call) a
    // longer path that ends with it.
    const fileOf = (c) => files.find((f) => f.path === c.path) ?? files.find((f) => shown(c).replace(/\\/g, '/').endsWith(`/${f.path}`)) ?? null;
    // The changes of a conversation in order: the block's own turns, or a subagent's (its turns as read so far).
    const changes = (turns) => turns.filter((t) => t?.change).map((t) => ({ cursor: t.cursor, change: t.change }));
    const own = item.tail ? [] : changes(sv.store.turns.slice(item.from, item.to).map((t, k) => (t ? { ...t, cursor: item.from + k } : t)));
    const seen = new Map();
    for (const head of el.querySelectorAll('p.kt-row, details.kt-tool > summary')) {
        if (!CHANGE_WORDS.has(head.querySelector(':scope > .kt-tn')?.textContent) || head.querySelector(':scope > .sv-blame')) continue;
        // A change in a subagent's conversation: the n-th line of this file in its block is its n-th change of it
        // (sessions.subagent's turns); Blame opens at that very edit (its id, the session's turn that started it, its turn).
        const block = head.closest('details.kt-sa[id^="kt-s-"]');
        const sub = block && sv.subs ? byAnchor(sv.subs, block.id)?.head : null;
        if (block && !sub) continue;
        const path = head.querySelector(':scope > code')?.textContent ?? '';
        const scope = `${block?.id ?? ''}|${path}`;
        const nth = seen.get(scope) ?? 0;
        seen.set(scope, nth + 1);
        const turn = (sub ? changes(sub.turns) : own).filter((t) => shown(t.change) === path)[nth];
        const file = turn ? fileOf(turn.change) : null;
        if (!file) continue;
        const at = sub ? ` data-turn="${cursorOf(sv.subs, sub) ?? ''}" data-sub="${esc(sub.id)}" data-sub-turn="${turn.cursor}"` : ` data-turn="${turn.cursor}"`;
        head.insertAdjacentHTML('beforeend', `<button class="btn xs ghost sv-blame" type="button" data-action="sv-blame" data-path="${esc(file.path)}"${at} title="Blame ${esc(file.path)}, this edit opened">${icon('blame', 'sm')}Blame</button>`);
    }
}

/** Blame of a file this session changed: at the edit given (a turn's change), or at the session's last edit of it. */
function blameFromSession(el, event) {
    event?.preventDefault();
    event?.stopPropagation();
    const sv = state.session;
    const f = sv?.files?.find((x) => x.path === el.dataset.path);
    if (blameWay(f) === 'not_git') return toast('That file is not in a git repository: Blame tells of files in one.', 'bad');
    if (!f?.file) return toast('That file is not on this computer: its project’s folder is elsewhere.', 'bad');
    const given = el.dataset.turn !== undefined && el.dataset.turn !== '';
    const cursor = given ? Number(el.dataset.turn) : el.dataset.sub ? null : f.cursor;
    sv.filesOpen = false;
    // A subagent's change: its id and its own turn say which edit (the session's turn is the call that started it).
    const sub = el.dataset.sub ? { subagent: el.dataset.sub, subCursor: Number(el.dataset.subTurn) } : { subagent: el.dataset.turn === undefined && !f.by_session ? (f.subagents?.[0]?.id ?? null) : null };
    openBlame(f.file, { at: { session: sv.id, cursor, ...sub, loose: el.dataset.turn === undefined }, back: 'session' });
}

/**
 * "Files this session changed" held inside the window: it hangs from its link, which may stand far right in the head.
 * Hung from the link's left edge it would pass the page's right one, so it hangs from the link's right edge instead
 * (to-right). The side is kept with the session, so a page drawn again keeps it.
 */
function placeFilesPop() {
    const sv = state.session;
    const at = document.querySelector('.sv-files-at');
    const pop = document.querySelector('.sv-files-pop');
    const page = document.querySelector('.main');
    if (!sv || !at || !pop || !page) return;
    const link = at.getBoundingClientRect();
    const right = Math.min(window.innerWidth, page.getBoundingClientRect().right) - 16;
    const side = link.left + pop.offsetWidth > right ? 'right' : 'left';
    pop.classList.toggle('to-right', side === 'right');
    if (sv.filesSide !== side) sv.filesSide = side;
}
window.addEventListener('resize', () => requestAnimationFrame(placeFilesPop));

/** The files the session changed (sessions.files), for "N files changed" and the Blame beside each change. */
async function loadFiles(sv) {
    const r = await serve('sessions.files', { id: sv.id });
    if (state.session !== sv) return;
    sv.files = r.ok ? r.result.files : [];
    // A program of 1.12.2026 on: the files outside its folders too, for the head's one number.
    sv.outside = r.ok && Array.isArray(r.result.outside) ? r.result.outside : null;
    sv.filesError = r.ok ? null : r.code === -32601 ? null : (r.error || 'KeepPlain did not answer.');
    for (const [key, el] of sv.rendered) {
        const item = sv.items.find((x) => x.key === key);
        if (item) blameButtons(sv, el, item);
    }
    render();
    requestAnimationFrame(placeFilesPop);
}

/** "N files changed" opened: each file with its lines added and removed, and Blame when the file is on this computer. */
/**
 * A changed file's way into Blame in "Files this session changed": the button, or why there is none — a file in no git
 * repository (Blame cannot tell of it), or one not on this computer.
 */
function fileWayHtml(f) {
    const way = blameWay(f);
    if (way === 'blame') return `<button class="btn xs blame-btn" type="button" data-action="sv-blame" data-path="${esc(f.path)}" title="Blame ${esc(f.path)}, this session’s last edit of it opened">${icon('blame', 'sm')}Blame</button>`;

    return way === 'not_git' ? '<span class="away" title="Blame tells of files in a git repository">not in a git repository</span>' : '<span class="away">not on this computer</span>';
}

function filesHtml(sv) {
    if (!sv.filesOpen) return '';
    const rows = sv.files === undefined || sv.files === null
        ? '<div class="fp"><span class="spinner"></span><span class="muted small">Listing the files…</span></div>'
        : sv.files.length
            ? sv.files.map((f) => `<div class="fp">${icon('file', 'sm')}<span class="p" title="${esc(f.path)}">${esc(f.path)}</span>${commandBadge(f)}<span class="nums"><span class="a">+${n(f.additions)}</span> <span class="d">−${n(f.deletions)}</span></span>${fileWayHtml(f)}</div>`).join('')
            : `<p class="small muted">${esc(sv.filesError ?? 'The index lists no file this session changed.')}</p>`;

    return `<div class="sv-files-pop${sv.filesSide === 'right' ? ' to-right' : ''}" role="dialog" aria-label="Files this session changed"><p class="eyebrow">Files this session changed</p>${rows}</div>`;
}

function gapElement(item) {
    const el = document.createElement('div');
    el.className = 'sv-gap';
    el.dataset.key = item.key;
    el.innerHTML = `<div class="sv-gap-line"><span class="spinner"></span><span>Turns ${(item.from + 1).toLocaleString('en-US')}–${item.to.toLocaleString('en-US')}</span></div>`;

    return el;
}

/**
 * Draws what is in view (and OVERSCAN around it), measures the blocks drawn, then reads the part of a gap in view, and
 * marks the prompt being read.
 *
 * What the person sees stays where it is while heights come in above it (a block drawn for the first time, the guesses
 * of the blocks not drawn yet, a part read): that is the browser's own scroll anchoring (overflow-anchor, session.css),
 * not a scrollTop set here. A scrollTop set by the code stops a smooth scroll of the wheel half way and fights a
 * scrollbar being dragged; the browser's anchoring does neither. For it to work the room of what is not drawn is two
 * spacers around the items (a change of the list's own padding would turn it off) and gaps are never its anchor.
 */
function draw(sv) {
    // Hidden (another way to look at the session shows): nothing is measured, or every turn would be kept as 0 tall.
    if (sv.dead || sv.phase !== 'ready' || !sv.dom.scroll.isConnected || !sv.dom.scroll.clientHeight) return;
    const { scroll, padBottom } = sv.dom;
    // A view at the end stays at the end, whatever the turns above it turn out to measure; not when a turn in it was
    // opened (it opens downwards, as anywhere else), nor while the scrollbar is dragged.
    const stick = sv.stickEnd && !sv.target && !sv.resized && !sv.dragging && atEnd(sv);
    sv.resized = false;
    for (let pass = 0; pass < 6; pass++) {
        const { offsets } = layout(sv);
        const viewTop = stick ? Math.max(0, offsets[sv.items.length] - scroll.clientHeight) : viewTopFor(sv, offsets);
        const usedTop = viewTop + listTop(sv);
        placeAround(sv, offsets, viewTop);
        if (stick) scroll.scrollTop = scroll.scrollHeight;

        let changed = false;
        for (const [key, el] of sv.rendered) {
            if (el.classList.contains('sv-gap')) continue;
            const h = el.getBoundingClientRect().height;
            const known = sv.measured.get(key);
            if (known !== undefined && Math.abs(known - h) < 0.5) continue;
            sv.measured.set(key, h);
            changed = true;
        }
        // A turn drawn for the first time while the thumb is held is as tall as it is, not as guessed: the room below
        // takes the difference, so the list stays as tall as when the thumb was taken.
        if (sv.dragging && sv.heldHeight) {
            const over = sv.dom.list.offsetHeight - sv.heldHeight;
            if (Math.abs(over) >= 1) padBottom.style.height = `${Math.max(0, padBottom.offsetHeight - over)}px`;
        }
        // The browser's anchoring may have moved the view as items came in above it (at the measuring's layout): the
        // range is drawn again for where the view is now, or that frame would show the empty room above the items.
        const moved = !stick && Math.abs(scroll.scrollTop - usedTop) >= 1;
        // While the thumb is dragged the list keeps the height it had (see buildBody).
        if ((!changed || sv.dragging) && !moved) break;
        if (changed && !sv.dragging) sv.layout = null;
    }
    if (stick) scroll.scrollTop = scroll.scrollHeight;
    afterDraw(sv);
}

/**
 * The items of the list laid out as $offsets around a view whose top is $viewTop (OVERSCAN around it) put in the page,
 * the spacers taking the room of the rest.
 */
function placeAround(sv, offsets, viewTop) {
    const { scroll, padTop, padBottom } = sv.dom;
    const height = offsets[sv.items.length];
    const { start, end } = visibleRange(offsets, viewTop, viewTop + scroll.clientHeight, OVERSCAN);
    place(sv, start, end, offsets);
    padTop.style.height = `${offsets[start] ?? 0}px`;
    padBottom.style.height = `${height - (offsets[end] ?? height)}px`;
}

/** Puts items start..end-1 in the list in order, reusing those drawn already; the rest leave the page. */
function place(sv, start, end, offsets) {
    const { list, padTop } = sv.dom;
    const want = new Set();
    for (let i = start; i < end; i++) want.add(sv.items[i].key);
    for (const [key, el] of sv.rendered) {
        if (want.has(key)) continue;
        // The focus on something leaving the page goes to the list, so the keys still scroll it.
        if (el.contains(document.activeElement)) focusTurns(sv);
        sv.ro.unobserve(el);
        el.remove();
        sv.rendered.delete(key);
    }
    let prev = null;
    for (let i = start; i < end; i++) {
        const item = sv.items[i];
        let el = sv.rendered.get(item.key);
        if (!el) {
            el = item.kind === 'gap' ? gapElement(item) : blockElement(sv, item);
            sv.rendered.set(item.key, el);
            if (item.kind === 'block') sv.ro.observe(el);
        }
        if (item.kind === 'gap') {
            el.style.height = `${offsets[i + 1] - offsets[i]}px`;
            el.classList.toggle('failed', Boolean(sv.partError));
        }
        const next = (prev ?? padTop).nextSibling;
        if (el !== next) list.insertBefore(el, next);
        prev = el;
    }
}

function afterDraw(sv) {
    const { scroll } = sv.dom;
    const { offsets } = layout(sv);
    const viewTop = scroll.scrollTop - listTop(sv);
    const viewBottom = viewTop + scroll.clientHeight;
    if (sv.firstShownMs === null && sv.rendered.size && [...sv.rendered.values()].some((el) => el.classList.contains('sv-item'))) {
        sv.firstShownMs = Math.round(performance.now() - sv.startedAt);
        scroll.dataset.firstShown = String(sv.firstShownMs);
    }
    // The prompt being read: the last one above a quarter of the view; at the end, the last one in view (a short last
    // prompt cannot scroll up to that quarter).
    const probe = atEnd(sv) ? viewBottom - 1 : viewTop + scroll.clientHeight / 4;
    markPrompt(sv, sv.pinned ?? anchorAt(sv.items, offsets, probe)?.cursor ?? 0);
    if (sv.loading || sv.partError || sv.target || sv.dragging) return;
    // The gap in view nearest the middle of the view is read first.
    let best = null;
    const middle = (viewTop + viewBottom) / 2;
    sv.items.forEach((item, i) => {
        if (item.kind !== 'gap') return;
        const top = offsets[i];
        const bottom = offsets[i + 1];
        if (bottom < viewTop - OVERSCAN || top > viewBottom + OVERSCAN) return;
        const distance = middle < top ? top - middle : middle > bottom ? middle - bottom : 0;
        if (!best || distance < best.distance) best = { item, top, bottom, distance };
    });
    if (best) loadPart(sv, gapPart(best.item, { top: best.top, bottom: best.bottom, viewTop, viewBottom }));
}

/** Marks the prompt the view is in, in the list of prompts and the select of a narrow window. */
function markPrompt(sv, cursor) {
    const i = promptAt(sv.prompts, cursor);
    const { toc, select } = sv.dom;
    // A list of prompts hidden (a narrow window) is kept in step again once it shows.
    const shown = Boolean(toc?.clientHeight);
    const back = shown && sv.tocHidden;
    sv.tocHidden = !shown;
    if (i === sv.current && !back) return;
    sv.current = i;
    if (toc) {
        toc.querySelector('.sv-p.on')?.classList.remove('on');
        toc.querySelector('.sv-p[aria-current]')?.removeAttribute('aria-current');
        const on = i >= 0 ? toc.querySelector(`.sv-p[data-i="${i}"]`) : null;
        if (on) {
            on.classList.add('on');
            on.setAttribute('aria-current', 'true');
            // Tab comes into the list on the prompt being read (one of the list in the Tab order, the arrows go along
            // it), unless the person is moving along the list already.
            if (!toc.contains(document.activeElement)) {
                for (const b of toc.querySelectorAll('.sv-p[tabindex="0"]')) b.tabIndex = -1;
                on.tabIndex = 0;
            }
            // Kept in view in the list, without moving the page.
            const box = toc.getBoundingClientRect();
            const r = on.getBoundingClientRect();
            if (r.top < box.top + 30) toc.scrollTop -= box.top + 30 - r.top;
            else if (r.bottom > box.bottom - 8) toc.scrollTop += r.bottom - box.bottom + 8;
        }
    }
    if (select && i >= 0) select.value = String(i);
}

/* ---------- reading parts ---------- */

async function loadPart(sv, params) {
    if (sv.loading || sv.dead) return;
    await readPart(sv, params);
    // A jump asked for while this part was read goes on now.
    const next = sv.after;
    sv.after = null;
    if (!sv.dead) next?.();
}

async function readPart(sv, params) {
    sv.loading = params;
    sv.partError = null;
    render();
    const r = await serve('sessions.turns', { id: sv.id, ...params });
    if (sv.dead) return;
    sv.loading = null;
    if (!r.ok) {
        sv.partError = { params, text: r.error, code: r.code };
        // A jump that waited on it is off: the person reads why, and tries again from there.
        sv.target = null;
        sv.landing = null;
        render();
        return draw(sv);
    }
    const part = r.result;
    if (part.total > sv.store.total) {
        // The session went on since it was opened (an agent is still in it): the turns that came are read as the
        // others; its prompts and numbers are as they were when it was opened.
        sv.changed = 'longer';
        sv.store.total = part.total;
        sv.store.turns.length = part.total;
    } else if (part.total < sv.store.total) {
        // It holds fewer turns now (read again shorter): the list ends where it does, or the stretch past its end would
        // stay a gap and be asked for again and again. The turns read before may have moved: it is said, to open again.
        sv.changed = 'shorter';
        endAt(sv.store, part.total);
    }
    const anchor = sv.store.ranges.length ? anchorNow(sv) : null;
    if (!addPart(sv.store, part)) {
        sv.partError = { params, text: 'KeepPlain answered with turns this session does not have. Open it again.', code: 'bad_part' };
        render();
        return;
    }
    if (sv.dragging && !sv.target) {
        // The thumb is held: the list keeps its height until it is let go (see buildBody).
        sv.partWaiting = true;
        return render();
    }
    setItems(sv);
    // A background subagent's report turn read now: its block's line says when it came, and the turn has its anchor.
    setReported(sv);
    render();
    if (sv.target && (hasTurn(sv.store, sv.target.cursor) || atTail(sv, sv.target.cursor))) return settle(sv);
    // A jump not done yet (settle): the turns above the one jumped to came, and it goes to its place among them.
    if (sv.landing && !scrolling(sv)) {
        sv.target = sv.landing;
        sv.landing = null;
        return settle(sv);
    }
    // A view that showed only a gap has no turn in the page for the browser to keep in place: it goes to the turn it
    // was guessed to show. A view at the end stays there. Not while the scrollbar is dragged: the mouse says where.
    if (!scrolling(sv) && (anchor?.gap || (anchor?.end && sv.stickEnd))) scrollToAnchor(sv, anchor);
    draw(sv);
}

/** Whether $cursor is the group of subagents no call starts (after the last turn), and it is in the list now. */
const atTail = (sv, cursor) => cursor === sv.store.total && Boolean(sv.items.at(-1)?.tail);

/**
 * Goes to turn $cursor: at once when it is here, after its part otherwise. end: to the end of the session (the view's
 * bottom at its last turn) instead of to the turn's top.
 */
function jumpTo(sv, cursor, { flash = true, end = false, delta = null } = {}) {
    if (sv.phase !== 'ready') return;
    // The group of subagents no call starts stands at the cursor after the last turn (total): reached by reading the
    // last part.
    const tail = hasUnplaced(sv.subs);
    const c = Math.max(0, Math.min(sv.store.total - (tail ? 0 : 1), cursor));
    // delta: how far below the turn's top the view's top is to stand (a place kept: anchorAt's), instead of the turn a
    // little below the view's top.
    sv.target = { cursor: c, flash, end, delta };
    sv.landing = null;
    const part = c === sv.store.total ? partFor(sv.store, c - 1) : partFor(sv.store, c);
    if (!part) return settle(sv);
    if (sv.loading) {
        // The part being read lands first; the jump follows (its part, if that one was not it).
        sv.after = () => sv.target?.cursor === c && jumpTo(sv, c, { flash, end, delta });
        return;
    }
    sv.partError = null;
    loadPart(sv, part);
}

/** The turn jumped to is here: the view goes to it, and stays there while the blocks around it are measured. */
function settle(sv) {
    const { cursor, flash, end, delta = null } = sv.target;
    const { scroll } = sv.dom;
    if (end) {
        // The last turns, the view at the bottom; draw keeps it there while the turns above are measured, until the
        // person scrolls (stickEnd).
        sv.stickEnd = true;
        sv.target = null;
        render();
        scroll.scrollTop = scroll.scrollHeight;
        return draw(sv);
    }
    // The line jumped to (a prompt, a message) is the one marked in the list, though a short one may show the next one in
    // the top quarter of the view, until the person scrolls.
    sv.pinned = sv.prompts.some((p) => p.cursor === cursor) ? cursor : null;
    // The turns of the place jumped to go in the page before the view goes there. The browser picks what it keeps in
    // place (its scroll anchor) at the first layout after the view moved, and keeps it until the view moves again: with
    // the turns still drawn for where the view was, it would see only the spacers there, which are never an anchor, and
    // take the list itself, which nothing above moves; a later pass that lands on the same scrollTop does not move the
    // view, so the list would stay the anchor and the turns measured above (a block opened there, a part read) would push
    // the place out of view.
    for (let pass = 0; pass < 3; pass++) {
        const { offsets } = layout(sv);
        const at = Math.max(0, topOf(sv.items, offsets, cursor) + listTop(sv) + (delta ?? -JUMP_MARGIN));
        placeAround(sv, offsets, at - listTop(sv));
        scroll.scrollTop = at;
        draw(sv);
    }
    sv.target = null;
    // Turns not read yet in view above it (a gap guessed shorter than they are, a long first message): the jump is done
    // once they came (readPart), unless the person moves first. The browser would not keep the turn in place for them
    // at a scroll of 0, where such a jump often stands.
    const { offsets } = layout(sv);
    const at = itemOf(sv.items, cursor);
    const viewTop = scroll.scrollTop - listTop(sv);
    sv.landing = sv.items.slice(0, Math.max(0, at)).some((item, i) => item.kind === 'gap' && offsets[i + 1] > viewTop) ? { cursor, flash, end: false, delta } : null;
    render();
    const el = sv.rendered.get(sv.items[itemOf(sv.items, cursor)]?.key);
    if (flash && el) {
        el.classList.add('sv-flash');
        setTimeout(() => el.classList.remove('sv-flash'), FLASH_MS);
    }
    draw(sv);
    if (!sv.landing && sv.find?.cursor === cursor) (sv.find.sub ? revealSub(sv, cursor) : reveal(sv, cursor));
}

/** The name of the words found, marked in the turn (CSS custom highlight: the site's markup stays as it is). */
const FOUND = 'sv-found';

/** Where the first of $needles is in $root's text, as a Range; null when none is. */
function locate(root, needles) {
    const nodes = [];
    let all = '';
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        nodes.push([n, all.length]);
        all += n.data;
    }
    const low = all.toLowerCase();
    for (const needle of needles) {
        let at = all.indexOf(needle);
        if (at < 0) at = low.indexOf(needle.toLowerCase());
        if (at < 0) continue;
        const point = (offset) => {
            let i = nodes.length - 1;
            while (i > 0 && nodes[i][1] > offset) i--;
            return [nodes[i][0], Math.min(nodes[i][0].data.length, offset - nodes[i][1])];
        };
        const range = document.createRange();
        range.setStart(...point(at));
        range.setEnd(...point(at + needle.length));
        return range;
    }

    return null;
}

/** The searched words in $root, as ranges to mark. */
function wordRanges(root, query) {
    const terms = markTerms(query);
    const ranges = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n && ranges.length < 300; n = walk.nextNode()) {
        const low = n.data.toLowerCase().replace(/ё/g, 'е');
        for (const term of terms) {
            for (let at = low.indexOf(term); at !== -1 && ranges.length < 300; at = low.indexOf(term, at + term.length)) {
                // A term of two letters (a token of a path or a version: js, db) only where a word starts, as Search's list marks it.
                if (term.length < 3 && at > 0 && /[\p{L}\p{N}_]/u.test(n.data[at - 1]) && !(/\p{Lu}/u.test(n.data[at]) && /\p{Ll}/u.test(n.data[at - 1]))) continue;
                const r = document.createRange();
                r.setStart(n, at);
                r.setEnd(n, at + term.length);
                ranges.push(r);
            }
        }
    }

    return ranges;
}

/**
 * A turn found by Search, shown: the place of its excerpt in the turn as drawn, every folded part around it opened (its
 * tool call in a folded run of calls, a long prompt's hidden lines, a subagent's report), only those; the call (or the
 * turn) marked as a turn jumped to is, and at the view's top, with the place in view (a long output scrolls in its own
 * box); the words searched marked in it. Not found (the excerpt is not in the turn as drawn): the turn as it was jumped to.
 */
function reveal(sv, cursor) {
    const { text, query, path } = sv.find;
    sv.find = null;
    const item = sv.items[itemOf(sv.items, cursor)];
    const key = item?.key;
    const needles = findNeedles(text, query, { path });
    // A change of a file: its "changed <path>" line in the call that made it (the n-th of the block's for that file).
    const nth = item ? changeNth(sv.store.turns, item.from, cursor, path) : -1;
    const changeRow = (block) => (nth < 0 ? null : [...block.querySelectorAll('.kt-tool .kt-row')].filter((r) => r.querySelector('code')?.textContent === path)[nth] ?? null);
    // The place in the block as drawn now: a draw may put the block in the page anew (its opened parts kept, below).
    const here = () => {
        const block = sv.rendered.get(key);
        const row = block?.isConnected ? changeRow(block) : null;
        const range = row ? locate(row, [path]) : block?.isConnected ? locate(block, needles) : null;
        if (!range) return null;
        const from = range.startContainer.parentElement;
        return { block, range, from, unit: from.closest('.kt-tool') ?? from.closest('.kt-row') ?? from.closest('.kt-turn') ?? block };
    };
    const first = here();
    if (!first) return;
    // Only the folded parts the place is in open, kept as the person's own (rememberToggle) when the block is drawn again.
    for (let el = first.from; el && el !== first.block; el = el.parentElement) {
        if (el.tagName !== 'DETAILS' || el.open) continue;
        el.open = true;
        rememberToggle(sv, el);
    }
    // Then the view, as settle puts it (the block's place in the list, as laid out), lower by where the call is in the
    // block: the call at the top, or, below a long one, the place itself in view. Measured again each pass.
    draw(sv);
    const { scroll } = sv.dom;
    let at = null;
    let inBlock = 0;
    for (let pass = 0; pass < 3; pass++) {
        at = here();
        if (at) {
            const b = at.block.getBoundingClientRect().top;
            inBlock = at.unit.getBoundingClientRect().top - b;
            // A tool's output scrolls in its own box (below): its box in view is enough; other text, the place itself.
            const place = (at.from.closest('pre') ?? at.range).getBoundingClientRect();
            if (place.top - b > inBlock + scroll.clientHeight - 2 * JUMP_MARGIN - Math.min(place.height, scroll.clientHeight / 2)) inBlock = place.top - b - scroll.clientHeight / 3 + JUMP_MARGIN;
        }
        const { offsets } = layout(sv);
        scroll.scrollTop = Math.max(0, topOf(sv.items, offsets, cursor) + listTop(sv) + inBlock - JUMP_MARGIN);
        draw(sv);
    }
    at = here();
    if (!at) return;
    // A long output scrolls in its own box to the place; the call is marked as a turn jumped to is; the words searched.
    const pre = at.from.closest('pre');
    if (pre && pre.scrollHeight > pre.clientHeight) pre.scrollTop += at.range.getBoundingClientRect().top - pre.getBoundingClientRect().top - pre.clientHeight / 3;
    if (at.unit !== at.block) {
        at.unit.classList.add('sv-found');
        setTimeout(() => at.unit.classList.remove('sv-found'), FLASH_MS);
    }
    if (globalThis.Highlight && CSS.highlights) CSS.highlights.set(FOUND, new Highlight(...wordRanges(at.unit, query)));
}

function retryPart() {
    const sv = state.session;
    if (!sv?.partError) return;
    const { params } = sv.partError;
    sv.partError = null;
    loadPart(sv, params);
}

/* ---------- what the turns do: copy, open and close ---------- */

function copyCode(event) {
    const copy = event.target.closest?.('.kt-copy');
    // Over an output: the pre after its row of tools; in a block of code, the block's own.
    const code = copy?.closest('.sv-out-tools') ? copy.parentElement.nextElementSibling : copy?.parentElement?.querySelector('pre');
    if (!copy || !code) return;
    // A diff's lines are blocks with no line break between them: the text as shown keeps them apart.
    navigator.clipboard?.writeText(code.innerText || code.textContent || '').then(
        () => {
            copy.textContent = 'Copied';
            // Said aloud too (the toasts are a live region).
            toast('Copied');
            setTimeout(() => (copy.textContent = 'Copy'), 1500);
        },
        () => toast('Could not copy: the clipboard did not take it.', 'bad'),
    );
}

/**
 * A folded part opened or closed: remembered by its stable name (detailsKey). A subagent's block opened reads its
 * conversation, when it is not read yet.
 */
function rememberToggle(sv, details) {
    if (details?.tagName !== 'DETAILS' || !details.closest('.sv-item')) return;
    const key = detailsKey(details, scopeOf);
    if (key === null) return;
    sv.opened.set(key, details.open);
    if (details.open && sv.subs && details.matches('details.kt-sa[id^="kt-s-"]')) {
        const found = byAnchor(sv.subs, details.id);
        if (found && found.head.total > 0 && !found.head.turns.length) readSub(sv, found.head);
    }
}

/** "Show all tool calls": every folded run of calls opens, here and in blocks drawn later; again, they fold back. */
function setExpanded(sv, open) {
    sv.expanded = open;
    for (const el of sv.rendered.values()) {
        for (const d of el.querySelectorAll('details.kt-steps')) {
            d.open = open;
            const key = detailsKey(d, scopeOf);
            if (key !== null) sv.opened.delete(key);
        }
    }
    // What the person set the other way before goes too (subagents' blocks and runs are not runs of calls: kept).
    for (const [key, was] of sv.opened) if (was === !open && !key.startsWith('#')) sv.opened.delete(key);
    render();
}

/* ---------- HTML ---------- */

/** "2 h 14 min", "35 min", "40 s". */
export function duration(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const min = Math.round(s / 60);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    if (h < 48) return `${h} h${min % 60 ? ` ${min % 60} min` : ''}`;

    return `${Math.floor(h / 24)} days ${h % 24} h`;
}

const when = (iso) => momentText(iso);
const n = (value) => Number(value ?? 0).toLocaleString('en-US');

/**
 * The way back, from the step before this one in the window's history: Blame's lines, the trail of where it came from
 * (blame.js); another session, "Back to “its title”"; else the screen's name. Nothing before it: the screen it was
 * opened from (its parent).
 */
function backButton(sv) {
    const prev = before(1);
    const title = sv.info?.session ? titleOf(sv).text : sv.phase === 'ready' ? 'Untitled session' : 'Session';
    if (prev?.view === 'blame' && prev.place?.file) return blameTrailHtml(prev.place, title);
    const other = prev?.view === 'session' ? prev.place?.title || 'the session' : null;
    const words = other ? `Back to “${other.length > 60 ? `${other.slice(0, 59)}…` : other}”` : (BACKS[prev?.view ?? sv?.back] ?? 'Back');

    return `<button class="back" data-action="sv-back"${other ? ` title="${esc(other)}"` : ''}>${icon('back', 'sm')}${esc(words)}</button>`;
}

/**
 * The sessions this one is linked to, one line under the head: "Continues <its title>", "Forked from <…>"; a link the
 * index cannot follow (that session is not in it) is said so, without a way.
 */
function linksHtml(sv) {
    const kids = sv.info?.children ?? [];
    if (!sv.links?.length && !kids.length) return '';
    const one = (l) => {
        const missing = l.kind === 'started_by' ? `<span class="faint">another session, not in this computer’s index</span>` : `<span class="faint">a session not in this computer’s index (<code>${esc(String(l.id).slice(0, 8))}</code>)</span>`;
        const at = l.cursor === null || l.cursor === undefined ? '' : ` data-turn="${Number(l.cursor)}"`;
        const what = l.loading ? '<span class="spinner"></span><span class="faint">Finding it…</span>' : l.missing ? missing
            : `<button class="link sv-link-to" data-action="sv-follow" data-id="${esc(l.id)}"${at} title="Open it${at ? ' at the turn that started this one' : ''}: ${esc(l.title ?? l.id)}">${l.agent ? mark(l.agent, 'xs') : ''}<span class="clip">${esc(l.title ?? 'Untitled session')}</span></button>`;
        const kind = l.kind === 'started_by' ? (STARTED[l.how] ?? LINKS.started_by) : (LINKS[l.kind] ?? l.kind);

        return `<li class="sv-link"><span class="sv-link-kind">${icon('link', 'sm')}${esc(kind)}</span>${what}</li>`;
    };
    const started = kids.length
        ? `<li class="sv-link sv-kids-line"><button class="link sv-link-kind sv-kids-toggle" data-action="sv-kids" aria-expanded="${Boolean(sv.kidsOpen)}" aria-controls="sv-kids">${icon('chevron', 'sm')}Started ${plural(kids.length, 'session')}</button></li>`
        : '';
    const list = kids.length && sv.kidsOpen
        ? `<ol class="sv-kids" id="sv-kids" aria-label="Sessions it started">${kids.map((k) => `<li><button class="link sv-link-to" data-action="sv-follow" data-id="${esc(k.id)}" title="Open it: ${esc(k.title ?? k.id)}">${mark(k.agent, 'xs')}<span class="clip">${esc(bestTitle(k).text)}</span></button>
            <span class="faint small">${esc(startedWords(k.started_by, { nested: true }) ?? '')} · ${esc(when(k.started_at ?? k.at))}${Number.isInteger(k.cursor) ? ` · <button class="link" data-action="sv-goto-turn" data-turn="${k.cursor}">turn ${(k.cursor + 1).toLocaleString('en-US')}</button>` : ''}</span></li>`).join('')}</ol>`
        : '';

    return `<ul class="sv-links" aria-label="Linked sessions">${(sv.links ?? []).map(one).join('')}${started}</ul>${list}`;
}

/**
 * Where this session started another: a line under the call that did it (its reply, the turn at the child's cursor, says
 * "Started session …"), or under the folded run of calls it is in, so it shows without unfolding. Added to the block as
 * the site drew it, as the copy buttons are; a turn not found as drawn gets its line at the block's end.
 */
function childLines(sv, el, item) {
    const kids = (sv.info.children ?? []).filter((k) => Number.isInteger(k.cursor) && k.cursor >= item.from && k.cursor < item.to);
    for (const k of kids) {
        const said = String(sv.store.turns[k.cursor]?.text ?? '').split('\n')[0].trim().slice(0, 80);
        const call = said ? [...el.querySelectorAll('.kt-tool')].find((t) => t.textContent.includes(said)) : null;
        const after = call?.closest('.kt-steps') ?? call;
        const line = document.createElement('div');
        line.className = 'sv-started-line';
        line.innerHTML = `${icon('link', 'sm')}<span>Started</span><button class="link sv-link-to" data-action="sv-follow" data-id="${esc(k.id)}" title="Open it: ${esc(k.title ?? k.id)}">${mark(k.agent, 'xs')}<span class="clip">${esc(bestTitle(k).text)}</span></button>`;
        if (after) after.after(line);
        else el.append(line);
    }
}


/** The session's name by the same rule as the list and Home (sessions-view.js bestTitle); its first prompt from here for a program from before. */
const titleOf = (sv) => bestTitle(sv.info.session, (sv.prompts ?? []).find((p) => p.kind !== 'message')?.text ?? null);

function headHtml(sv) {
    const { session: s, stats = {} } = sv.info;
    const name = titleOf(sv);
    const title = name.text;
    const project = s.project?.name ?? (s.cwd ? s.cwd.split(/[\/]/).filter(Boolean).at(-1) : null);
    const start = stats.started_at ?? s.started_at;
    const end = stats.ended_at ?? s.ended_at;
    const span = start && end ? Date.parse(end) - Date.parse(start) : 0;
    const sep = '<span class="sep"></span>';
    // The figures: a figure and its word each, in one even row; "files changed" opens the list of them, each with Blame.
    const figure = (f) => {
        const inner = `<strong>${esc(f.value)}</strong><span>${esc(f.word)}</span>${f.note ? `<span class="sv-fig-note">(${esc(f.note)})</span>` : ''}`;
        if (f.id !== 'files') return `<span class="sv-fig"${f.title ? ` title="${esc(f.title)}"` : ''}>${inner}</span>`;
        return `<span class="sv-files-at"><button class="sv-fig sv-files-btn" type="button" data-action="sv-files" aria-expanded="${Boolean(sv.filesOpen)}" title="${esc(f.title ?? 'The files it changed, each with Blame')}">${inner}${icon('chevron', 'sm')}</button>${filesHtml(sv)}</span>`;
    };
    const privacy = privacyWords(sv.info.redacted);
    const named = titleHint(name) ? ` (${titleHint(name)})` : '';

    return `<header class="sv-head">
        <div class="grow">
            <h1 class="clamp-2" title="${esc(title + named)}">${esc(title)}</h1>
            <div class="metas">${mark(s.agent, 'sm')}<span>${esc(s.agent_name ?? agentName(s.agent))}</span>
                ${project ? `${sep}<span class="sv-project" title="${esc(s.project?.root ?? s.cwd ?? '')}">${icon('folder', 'sm')}${esc(project)}</span>` : ''}
                ${start ? `${sep}<time datetime="${esc(start)}">${esc(when(start))}</time>` : ''}
                ${span >= 1000 ? `${sep}<span>for ${esc(duration(span))}</span>` : ''}
                ${s.task?.id ? `${sep}<button class="link clip sv-task" data-action="sv-task" title="Open its task: ${esc(s.task.title ?? '')}">${s.task.title && s.task.title !== title ? `Task: ${esc(s.task.title)}` : 'Its task'}</button>` : ''}
                ${s.task?.id && s.task_link === 'person' ? `<span class="faint small">(you said so)</span><button class="link small" data-action="sv-withdraw" title="Take back your answer that this session is part of that task: KeepPlain asks again">Take back</button>` : ''}</div>
            <div class="sv-figures" aria-label="In numbers">${headFigures(stats, sv.info.tokens, sv.store.total, tokens, sv.outside ? { files: sv.files ?? [], outside: sv.outside } : null).map(figure).join('')}</div>
            ${linksHtml(sv)}
            ${s.sent ? sentHtml(s.sent, { builds: state.builds, host: siteHost(), place: 'head' }) : ''}
            <div class="sv-privacy-at"><button class="sv-privacy small" type="button" data-action="sv-privacy" aria-expanded="${Boolean(sv.privacyOpen)}" aria-controls="sv-privacy-more" title="What the privacy check did, and where">${icon('shield', 'sm')}<span>${esc(privacy.line)}</span>${icon('chevron', 'sm')}</button>
                ${sv.privacyOpen ? `<div class="sv-privacy-more small" id="sv-privacy-more">${privacy.more.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : ''}</div>
        </div>
        <div class="head-actions">${resumeHtml(sv.resume, { busy: sv.resuming })}<button class="btn sm" data-action="sv-send" title="Check what goes and who can see it before anything leaves this computer">${icon('send', 'sm')}Send…</button></div>
    </header>`;
}

function barHtml(sv) {
    const total = sv.store.total;
    const mode = sv.mode ?? 'conversation';
    const loadingWhat = sv.target ? `Reading turn ${n(sv.target.cursor + 1)}…` : sv.loading ? 'Reading turns…' : '';
    const problem = sv.partError
        ? `<div class="alert bad sv-alert">${icon('alert', 'sm')}<div class="grow">Could not read these turns: ${esc(sv.partError.text)}</div><button class="btn sm" data-action="sv-retry">Try again</button></div>`
        : '';
    const changed = sv.changed ? `<div class="note-line">${icon('refresh', 'sm')}<span class="grow">${sv.changed === 'shorter' ? 'This session changed since you opened it: it holds fewer turns now.' : 'This session went on since you opened it.'}</span><button class="link" data-action="sv-reload">Open it again</button></div>` : '';
    const tabs = `<div class="pills sv-modes" role="tablist" aria-label="How to look at it">${modesFor(serves).map((m) => `<button type="button" role="tab" class="${m.id === mode ? 'on' : ''}" aria-selected="${m.id === mode}" data-action="sv-mode" data-mode="${m.id}">${esc(m.label)}</button>`).join('')}</div>`;
    const conversation = mode === 'conversation' && total > 0
        ? `<label class="sv-goto small muted">Turn <input id="sv-goto" class="text" type="text" inputmode="numeric" autocomplete="off" placeholder="#" aria-label="Go to turn number" data-action="sv-goto" value="${esc(sv.gotoText ?? '')}"> of ${n(total)}</label>
        <button class="btn sm ghost" type="button" data-action="sv-wrap" aria-pressed="${Boolean(sv.wrap)}" title="Long lines of commands, outputs and diffs: wrapped, or one line each to scroll along">Wrap long lines</button>
        ${(sv.info.stats?.calls ?? 0) > 5 ? `<button class="btn sm ghost" data-action="sv-expand" aria-pressed="${sv.expanded}">${sv.expanded ? 'Fold tool calls' : 'Show all tool calls'}</button>` : ''}`
        : '';

    return `${problem}${changed}<div class="sv-bar">
        ${tabs}
        <span class="sv-status small muted" aria-live="polite">${loadingWhat ? `<span class="spinner"></span>${esc(loadingWhat)}` : ''}</span>
        <span class="grow"></span>
        ${conversation}
    </div>${findBarHtml(sv)}`;
}

/* ---------- Find in this session (sessions.find) ---------- */

/** How long after the typing stops the words are looked for. */
const FIND_MS = 250;
/** How many matches one sessions.find asks for (its most: 500). */
const FIND_PAGE = 200;

const findOf = (sv) => (sv.fd ??= { query: '', items: [], total: null, next: null, i: -1, loading: false, error: null, run: 0, timer: null });

/** The line under the bar: the words, "3 of 47", the previous and the next match. Only with a program that finds. */
function findBarHtml(sv) {
    if (!serves('sessions.find') || !sv.store.total) return '';
    const fd = findOf(sv);
    const counter = fd.error ? fd.error : findCounter(fd);
    const off = !fd.total ? 'disabled' : '';

    return `<div class="sv-findbar" role="search">
        <div class="search">${icon('search', 'sm')}<input id="sv-find" class="text" type="search" placeholder="Find in this session" autocomplete="off" aria-label="Find in this session" aria-keyshortcuts="Control+F" data-action="sv-find" value="${esc(fd.query)}"></div>
        <span class="small ${fd.error ? 'bad-text' : 'muted'} sv-find-count" aria-live="polite">${fd.loading ? '<span class="spinner"></span>' : ''}${esc(counter)}</span>
        <button class="btn ghost icon sm" type="button" data-action="sv-find-prev" title="Previous match (Shift+Enter)" aria-label="Previous match" ${off}>${icon('chevron', 'sm up')}</button>
        <button class="btn ghost icon sm" type="button" data-action="sv-find-next" title="Next match (Enter)" aria-label="Next match" ${off}>${icon('chevron', 'sm')}</button>
    </div>`;
}

/** The words typed: looked for a moment after the typing stops; what was shown is forgotten. */
function findTyped(sv, value) {
    const fd = findOf(sv);
    fd.query = value;
    clearTimeout(fd.timer);
    Object.assign(fd, { items: [], total: null, next: null, i: -1, error: null, loading: Boolean(value.trim()) });
    fd.run++;
    render();
    if (value.trim()) fd.timer = setTimeout(() => findRun(sv), FIND_MS);
}

/** The matches of the words, a page at a time; more: the next page after those here. */
async function findRun(sv, { more = false } = {}) {
    const fd = findOf(sv);
    const run = fd.run;
    const query = fd.query.trim().slice(0, 200);
    if (!query) return;
    fd.loading = true;
    if (!more) render();
    const r = await serve('sessions.find', { id: sv.id, query, limit: FIND_PAGE, ...(more ? { cursor: fd.next } : {}) });
    if (state.session !== sv || fd.run !== run) return;
    fd.loading = false;
    if (!r.ok) {
        fd.error = r.error || 'KeepPlain did not answer.';
        return render();
    }
    fd.items = more ? [...fd.items, ...r.result.items] : r.result.items;
    fd.total = r.result.total;
    fd.next = r.result.next_cursor ?? null;
    render();
}

/** The next (step 1) or the previous (-1) match: read in if it is not here yet, then shown in the conversation. */
async function findGo(sv, step) {
    const fd = findOf(sv);
    if (!fd.total) return;
    const i = findStep(fd.i, step, fd.total);
    while (i >= fd.items.length && fd.next !== null) {
        const before = fd.items.length;
        await findRun(sv, { more: true });
        if (state.session !== sv || fd.items.length === before) return;
    }
    const item = fd.items[i];
    if (!item) return;
    fd.i = i;
    // The place in the turn: its excerpt (its ellipses off) and the words, marked there as a search hit is.
    sv.find = { cursor: item.cursor, text: String(item.excerpt ?? '').replace(/^…|…$/g, ''), query: fd.query.trim() };
    if ((sv.mode ?? 'conversation') !== 'conversation') setMode('conversation', item.cursor);
    else {
        render();
        jumpTo(sv, item.cursor);
    }
}

/* ---------- Tool calls (sessions.calls) ---------- */

const CALLS_PAGE = 200;

/** The agent's calls, a page at a time; failed: the failed ones alone. */
async function loadCalls(sv, { more = false } = {}) {
    const cl = (sv.cl ??= { failed: false, items: null, calls: 0, failedCount: 0, next: null, loading: false, error: null, run: 0 });
    const run = more ? cl.run : ++cl.run;
    cl.loading = true;
    if (!more) Object.assign(cl, { items: null, error: null });
    render();
    const r = await serve('sessions.calls', { id: sv.id, limit: CALLS_PAGE, ...(cl.failed ? { failed: true } : {}), ...(more ? { cursor: cl.next } : {}) });
    if (state.session !== sv || cl.run !== run) return;
    cl.loading = false;
    if (!r.ok) {
        cl.error = r.error || 'KeepPlain did not answer.';
        return render();
    }
    cl.items = more ? [...(cl.items ?? []), ...r.result.items] : r.result.items;
    Object.assign(cl, { calls: r.result.calls, failedCount: r.result.failed, next: r.result.next_cursor ?? null });
    render();
}

function callsModeHtml(sv) {
    const cl = sv.cl;
    const head = cl?.items ? `<div class="sv-mode-head"><p class="small muted">${esc(callsLine({ calls: cl.calls, failed: cl.failedCount }, sv.info?.stats))} Open one to read it with its result in the conversation.</p>
        <span class="sv-only-failed small"><span id="sv-only-failed">Only failed</span><label class="switch"><input type="checkbox" aria-labelledby="sv-only-failed" data-action="sv-calls-failed" ${cl.failed ? 'checked' : ''} ${cl.failedCount ? '' : 'disabled'}><span></span></label></span></div>` : '';
    let body;
    if (cl?.error) body = alertHtml('bad', cl.error);
    else if (!cl?.items) body = '<p class="muted"><span class="spinner"></span> Reading the calls…</p>';
    else if (!cl.items.length) body = `<p class="muted">${cl.failed ? 'No call of this session failed.' : 'This session made no tool call.'}</p>`;
    else {
        const row = (c) => {
            const sum = callSummary(c.summary);
            const head = String(c.output_head ?? '').trim();
            // The result said only what the summary says ("[content not shown…]"): not said twice.
            const out = c.no_output ? '<span class="faint">Nothing came back</span>' : head && head !== sum.text ? esc(String(c.output_head).split('\n').find((l) => l.trim()) ?? '') : '';
            return `<li><button class="sv-mode-row sv-call${c.failed ? ' failed' : ''}" type="button" data-action="sv-mode-at" data-turn="${Number(c.cursor)}" title="Read it in the conversation, at turn ${n(c.cursor + 1)}">
                <span class="sv-call-tool">${esc(c.tool)}</span>
                <span class="grow sv-call-main">${sum.quiet ? `<span class="faint">${esc(sum.text)}</span>` : `<code class="sv-call-sum">${esc(sum.text)}</code>`}${out ? `<span class="sv-call-out small muted">${out}</span>` : ''}</span>
                ${c.failed ? '<span class="badge bad">Failed</span>' : ''}${c.rewound ? '<span class="badge" title="A turn this session copied from the one it continues">Copied</span>' : ''}
                <span class="faint small">turn ${n(c.cursor + 1)}</span></button></li>`;
        };
        body = `<ol class="list sv-mode-list">${cl.items.map(row).join('')}</ol>${cl.next !== null ? `<button class="btn sm" type="button" data-action="sv-calls-more" ${cl.loading ? 'disabled' : ''}>${cl.loading ? '<span class="spinner"></span>' : ''}Show more</button>` : ''}`;
    }

    return `<div class="sv-mode-panel" role="tabpanel" aria-label="Tool calls">${head}${body}</div>`;
}

/* ---------- Prompts only, whole (sessions.turns kind: prompt) ---------- */

const PROMPTS_PAGE = 100;
/** A prompt longer than this shows folded, its whole text a click away. */
const PROMPT_LONG = { chars: 700, lines: 10 };

async function loadPrompts(sv, { more = false } = {}) {
    const pr = (sv.pr ??= { items: null, total: 0, next: null, loading: false, error: null, old: false, open: new Set() });
    pr.loading = true;
    render();
    const r = await serve('sessions.turns', { id: sv.id, kind: 'prompt', limit: PROMPTS_PAGE, ...(more ? { cursor: pr.next } : {}) });
    if (state.session !== sv) return;
    pr.loading = false;
    if (!r.ok) {
        pr.error = r.error || 'KeepPlain did not answer.';
        return render();
    }
    // A program from before gives the turns of every kind for this: the first lines sessions.get listed, as before.
    if (r.result.turns.length && !('prompt' in r.result.turns[0])) {
        pr.old = true;
        return render();
    }
    pr.items = more ? [...(pr.items ?? []), ...r.result.turns] : r.result.turns;
    Object.assign(pr, { total: r.result.total, next: r.result.next_cursor ?? null });
    render();
}

function promptsWholeHtml(sv) {
    const pr = sv.pr;
    if (pr?.error) return `<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only">${alertHtml('bad', pr.error)}</div>`;
    if (!pr?.items) return '<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only"><p class="muted"><span class="spinner"></span> Reading your prompts…</p></div>';
    if (!pr.items.length) return '<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only"><p class="muted">This session has no prompt of yours.</p></div>';
    const row = (t) => {
        const text = String(t.text ?? '');
        const long = text.length > PROMPT_LONG.chars || text.split('\n').length > PROMPT_LONG.lines;
        const open = pr.open.has(t.cursor);
        return `<li class="sv-prompt-whole"><span class="sv-pn">${n(t.prompt)}</span><div class="sv-prompt-body">
            <div class="sv-prompt-text${long && !open ? ' folded' : ''}">${esc(text) || '<span class="faint">(empty)</span>'}</div>
            ${long ? `<button class="link small" type="button" data-action="sv-prompt-fold" data-turn="${Number(t.cursor)}" aria-expanded="${open}">${open ? 'Show less' : 'Show all of it'}</button>` : ''}</div>
            <button class="link small" type="button" data-action="sv-mode-at" data-turn="${Number(t.cursor)}" title="Read it in the conversation, at turn ${n(t.cursor + 1)}">Turn ${n(t.cursor + 1)}</button></li>`;
    };

    return `<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only">
        <p class="small muted">Your ${plural(pr.total, 'prompt')}, each whole, in order. A long one is folded.</p>
        <ol class="list sv-mode-list sv-prompts-whole">${pr.items.map(row).join('')}</ol>
        ${pr.next !== null ? `<button class="btn sm" type="button" data-action="sv-prompts-more" ${pr.loading ? 'disabled' : ''}>${pr.loading ? '<span class="spinner"></span>' : ''}Show more</button>` : ''}</div>`;
}

/* ---------- Changes, each with its diff (sessions.changes) ---------- */

const CHANGES_PAGE = 100;
/** A diff longer than this many lines shows its start, the rest a click away. */
const DIFF_LINES = 200;

async function loadChanges(sv, { more = false } = {}) {
    const ch = (sv.ch ??= { items: null, total: 0, next: null, loading: false, error: null, open: new Set() });
    ch.loading = true;
    render();
    const r = await serve('sessions.changes', { id: sv.id, limit: CHANGES_PAGE, ...(more ? { offset: ch.next } : {}) });
    if (state.session !== sv) return;
    ch.loading = false;
    if (!r.ok) {
        ch.error = r.error || 'KeepPlain did not answer.';
        return render();
    }
    ch.items = more ? [...(ch.items ?? []), ...r.result.changes] : r.result.changes;
    Object.assign(ch, { total: r.result.total, next: r.result.next_offset ?? null });
    render();
}

/** A diff as lines: added, removed, a hunk's head, the rest. */
function diffHtml(diff, all) {
    const lines = String(diff).split('\n');
    const shown = all ? lines : lines.slice(0, DIFF_LINES);
    const cls = (l) => (l.startsWith('@@') ? 'h' : l.startsWith('+') ? 'a' : l.startsWith('-') ? 'd' : '');
    return `<pre class="sv-diff">${shown.map((l) => `<span class="${cls(l)}">${esc(l)}</span>`).join('\n')}</pre>${lines.length > shown.length ? `<span class="small muted">${n(lines.length - shown.length)} more lines</span>` : ''}`;
}

function changesWholeHtml(sv) {
    const ch = sv.ch;
    const panel = (inner) => `<div class="sv-mode-panel" role="tabpanel" aria-label="Changes">${inner}</div>`;
    if (ch?.error) return panel(alertHtml('bad', ch.error));
    if (!ch?.items) return panel('<p class="muted"><span class="spinner"></span> Reading the changes…</p>');
    if (!ch.items.length) return panel('<p class="muted">This session changed no file.</p>');
    const byPath = new Map((sv.files ?? []).map((f) => [f.path, f]));
    const row = (c, i) => {
        const f = !c.outside ? byPath.get(c.path) : null;
        const notes = changeNotes(c);
        const key = `${c.cursor}:${i}`;
        const all = ch.open.has(key);
        const long = c.diff && String(c.diff).split('\n').length > DIFF_LINES;
        return `<li class="sv-change-whole">
            <div class="sv-change-main">${icon('file', 'sm')}<span class="p" title="${esc(c.path)}">${esc(c.path)}</span><span class="badge">${esc(c.op ?? 'change')}</span>
                <span class="nums"><span class="a">+${n(c.additions)}</span> <span class="d">−${n(c.deletions)}</span></span><span class="grow"></span>
                <button class="btn xs ghost" type="button" data-action="sv-mode-at" data-turn="${Number(c.cursor)}" title="Read it in the conversation, at turn ${n(c.cursor + 1)}">In the conversation</button>
                ${f ? fileWayHtml(f) : ''}</div>
            ${notes.length ? `<p class="small muted sv-change-notes">${notes.map(esc).join(' · ')}</p>` : ''}
            ${c.diff ? diffHtml(c.diff, all) : ''}
            ${long ? `<button class="link small" type="button" data-action="sv-diff-all" data-key="${esc(key)}">${all ? 'Show less' : 'Show the whole diff'}</button>` : ''}</li>`;
    };

    return panel(`<p class="small muted">${plural(ch.total, 'change')} of files, in the order the session made them, each with its diff as the index keeps it.</p>
        <ol class="list sv-mode-list sv-changes-whole">${ch.items.map(row).join('')}</ol>
        ${ch.next !== null ? `<button class="btn sm" type="button" data-action="sv-changes-more" ${ch.loading ? 'disabled' : ''}>${ch.loading ? '<span class="spinner"></span>' : ''}Show more</button>` : ''}`);
}

/** Prompts only: the person's prompts and the messages other sessions sent, as sessions.get lists them (first lines). */
function promptsModeHtml(sv) {
    if (!sv.prompts.length) return '<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only"><p class="muted">This session has no prompt of yours.</p></div>';
    const row = (p) => `<li><button class="sv-mode-row${p.kind === 'message' ? ' sv-msg' : ''}" type="button" data-action="sv-mode-at" data-turn="${Number(p.cursor)}" title="Read it in the conversation, at turn ${n(p.cursor + 1)}">
        <span class="sv-pn">${p.kind === 'message' ? '↳' : p.n}</span><span class="grow">${p.kind === 'message' ? `<span class="sv-from">${esc(sessionName(p))}</span>` : ''}<span class="sv-line">${esc(p.text) || '<span class="faint">(empty)</span>'}</span></span><span class="faint small">turn ${n(p.cursor + 1)}</span></button></li>`;

    return `<div class="sv-mode-panel" role="tabpanel" aria-label="Prompts only">
        <p class="small muted">The first line of each, as the index lists them. Open one to read it whole where it stands.</p>
        <ol class="list sv-mode-list">${sv.prompts.map(row).join('')}</ol></div>`;
}

/** Changes: each file the session changed, once, in the order it first changed it (sessions.files), with Blame. */
function changesModeHtml(sv) {
    let body;
    if (sv.files === undefined || sv.files === null) body = sv.info.stats?.files ? '<p class="muted"><span class="spinner"></span> Listing the files…</p>' : '<p class="muted">This session changed no file.</p>';
    else if (!sv.files.length) body = `<p class="muted">${esc(sv.filesError ?? 'The index lists no file this session changed.')}</p>`;
    else {
        const row = (f) => {
            const subs = f.subagents?.length ? `<span title="${esc(f.subagents.map((a) => a.name || a.id).join(', '))}">${f.by_session ? 'also ' : ''}by ${plural(f.subagents.length, 'subagent')}</span>` : '';
            const facts = [(f.ops ?? []).join(', '), f.edits > 1 ? plural(f.edits, 'edit') : '', subs].filter(Boolean).join(' · ');
            return `<li class="sv-change"><span class="sv-change-main">${icon('file', 'sm')}<span class="p" title="${esc(f.path)}">${esc(f.path)}</span>${commandBadge(f)}</span>
                <span class="sv-change-facts small muted">${facts}</span>
                <span class="nums"><span class="a">+${n(f.additions)}</span> <span class="d">−${n(f.deletions)}</span></span>
                <button class="btn xs ghost" type="button" data-action="sv-mode-at" data-turn="${Number(f.first_cursor ?? f.cursor ?? 0)}" title="Its first change, with the diff, in the conversation">Show the diff</button>
                ${fileWayHtml(f)}</li>`;
        };
        body = `<ol class="list sv-mode-list">${changesInOrder(sv.files).map(row).join('')}</ol>`;
    }

    return `<div class="sv-mode-panel" role="tabpanel" aria-label="Changes"><p class="small muted">Each file once, in the order the session first changed it. Its diffs are in the conversation, at each change.</p>${body}</div>`;
}

function stateHtml(sv) {
    const back = backButton(sv);
    const empty = (ic, title, text, actions) => `<div class="page">${back}<div class="empty-state">${icon(ic)}<h2>${title}</h2><p class="muted">${text}</p>${actions}</div></div>`;
    const goingNote = indexState(state.local.status) === 'going';
    if (sv.phase === 'missing') {
        return empty(
            'search',
            'This session is not in the index',
            goingNote
                ? 'Indexing is still going: it may come in once its agent’s folder is read. Try again in a minute.'
                : 'KeepPlain has no session with this id on this computer. Its agent may have removed it (Claude Code removes sessions after 30 days unless told otherwise), or it ran on another computer.',
            `<div class="row">${goingNote ? '<button class="btn primary" data-action="sv-reload">Try again</button>' : ''}<button class="btn" data-action="sv-back">Back</button></div><p class="small faint">Session <code>${esc(sv.id)}</code></p>`,
        );
    }
    if (sv.phase === 'newer') return `<div class="page sv-page">${backButton(sv)}${newerHtml()}</div>`;
    if (sv.phase === 'noindex') {
        const going = indexState(state.local.status) === 'going';
        // A window started from an agent's terminal takes no decisions: turning the index on is refused there.
        const refused = !going && state.local.hello?.allowed === false;
        return empty(
            'disk',
            going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet',
            going
                ? 'This session opens once the first indexing is done. It goes on in the background.'
                : `KeepPlain reads your agents’ sessions into an index on this computer first. The sessions never leave it.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`,
            going ? '<button class="btn" data-action="ix-toggle">See how far it is</button>' : refused ? '' : '<button class="btn primary" data-action="sv-index">Index my sessions</button>',
        );
    }
    if (sv.phase === 'old') return empty('download', 'This needs a newer KeepPlain', 'The KeepPlain program on this computer does not read sessions for the app yet. An update brings it.', '<button class="btn primary" data-action="ix-update">Check for updates</button>');
    if (sv.phase === 'failed') return empty('alert', 'Could not open this session', esc(sv.error || 'KeepPlain did not answer.'), '<div class="row"><button class="btn primary" data-action="sv-reload">Try again</button><button class="btn" data-action="sv-back">Back</button></div>');

    // Loading: the head and a few turns, as they will stand.
    return `<div class="page sv-page">${back}<div class="sv-head sv-skel"><div class="grow"><div class="skel-line w60"></div><div class="skel-line w40"></div><div class="skel-line w30"></div></div></div>
        <div class="sv-body"><div class="sv-col"><div class="sv-scroll"><div class="sv-list">${'<div class="skeleton sv-skel-turn"></div>'.repeat(4)}</div></div></div></div></div>`;
}

function viewSession() {
    const sv = state.session;
    if (!sv) return `<div class="page">${backButton(null)}</div>`;
    if (sv.phase !== 'ready') return stateHtml(sv);

    const mode = sv.mode ?? 'conversation';

    return `<div class="page sv-page">${backButton(sv)}${headHtml(sv)}${barHtml(sv)}<div class="sv-conv"${mode === 'conversation' ? '' : ' hidden'}>${!sv.store.total && !hasUnplaced(sv.subs) ? '<p class="muted sv-none">This session has no turns KeepPlain could read: its file is empty, or it could not be read (a broken or cut-off file). Your agent’s own file is as it was.</p>' : ''}<div data-keep="sv-body"></div></div>${mode === 'prompts' ? (sv.pr && !sv.pr.old ? promptsWholeHtml(sv) : promptsModeHtml(sv)) : mode === 'calls' ? callsModeHtml(sv) : mode === 'changes' ? (serves('sessions.changes') ? changesWholeHtml(sv) : changesModeHtml(sv)) : ''}</div>`;
}

/* ---------- the screen ---------- */

/** A step back along the window's history; with nothing before it, the screen it was opened from. */
function back() {
    stepBack(state.session?.back ?? 'sessions');
}

function sendFromHere() {
    const s = state.session?.info?.session;
    if (!s) return;
    const root = s.project?.here ? s.project.root : null;
    openConfirm(s.id, s.agent, {
        session: { id: s.id, agent: s.agent, title: s.title, first_prompt: state.session.prompts[0]?.text ?? '', project: s.project?.name ?? null, folder: root && /^(?:[A-Za-z]:[\\/]|\/)/.test(root) ? root : null },
        back: 'session',
    });
}

/**
 * Another way to look at the session (session-view.js SESSION_MODES); at $cursor: the conversation at that turn. The
 * turns stay drawn and kept while another way shows; back on them, the list is laid out again for its width.
 */
function setMode(mode, cursor = null) {
    const sv = state.session;
    if (!sv || sv.phase !== 'ready' || !modesFor(serves).some((m) => m.id === mode)) return;
    sv.mode = mode;
    sv.filesOpen = false;
    render();
    if (mode === 'calls' && !sv.cl) loadCalls(sv);
    if (mode === 'prompts' && !sv.pr) loadPrompts(sv);
    if (mode === 'changes' && !sv.ch && serves('sessions.changes')) loadChanges(sv);
    if (mode !== 'conversation') return;
    requestAnimationFrame(() => {
        if (sv.dead) return;
        sv.layout = null;
        if (Number.isInteger(cursor)) jumpTo(sv, cursor);
        else drawSoon(sv);
    });
}

function nextPrompt(sv, step) {
    if (!sv.prompts.length) return;
    const at = sv.current < 0 ? (step > 0 ? 0 : -1) : sv.current + step;
    const i = Math.max(0, Math.min(sv.prompts.length - 1, at));
    jumpTo(sv, sv.prompts[i].cursor);
}

/** The keys of the screen: j and k to the next and the previous prompt, g to "go to turn", Escape back. */
function keydown(event) {
    const sv = state.session;
    // Alt+← is the window's step back (parts/shortcuts.js), the same as this screen's back button.
    if (sv?.phase === 'ready' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f' && serves('sessions.find') && sv.store.total) {
        event.preventDefault();
        const input = document.getElementById('sv-find');
        input?.focus();
        input?.select();
        return;
    }
    if (sv && event.target.id === 'sv-find' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === 'Enter') {
            event.preventDefault();
            return findGo(sv, event.shiftKey ? -1 : 1);
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            if (findOf(sv).query) return findTyped(sv, '');
            return event.target.blur();
        }
    }
    if (!sv || event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
    // Escape closes what is open over the session first (its files, what the privacy check did), the focus back on what
    // opened it; with nothing open, back.
    if (event.key === 'Escape' && !typing && sv.phase === 'ready' && (sv.filesOpen || sv.privacyOpen)) {
        const was = sv.filesOpen ? '.sv-files-btn' : '.sv-privacy';
        Object.assign(sv, { filesOpen: false, privacyOpen: false });
        render();
        document.querySelector(was)?.focus({ preventScroll: true });
        return;
    }
    if (event.key === 'Escape' && !typing) return back();
    if (sv.phase !== 'ready' || typing) return;
    if (event.key === 'j' || event.key === 'k') {
        event.preventDefault();
        nextPrompt(sv, event.key === 'j' ? 1 : -1);
    } else if (event.key === 'g') {
        event.preventDefault();
        document.getElementById('sv-goto')?.focus();
    } else if ((event.key === 'End' || event.key === 'Home') && (event.target === document.body || event.target === sv.dom.scroll)) {
        // To the start or the end of the session, read first if need be: Chromium's own End glides there through
        // every turn in between, which would read parts of all of them.
        event.preventDefault();
        if (event.target !== sv.dom.scroll) focusTurns(sv);
        jumpTo(sv, event.key === 'End' ? sv.store.total - 1 : 0, { flash: false, end: event.key === 'End' });
    } else if (event.target === document.body && ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '].includes(event.key)) {
        // Keys pressed with nothing focused scroll the turns.
        focusTurns(sv);
    }
}

registerScreen({
    id: 'session',
    keys: [["Ctrl F","find in this session"], ["Enter Shift Enter","the next, the previous match"], ["J K","the next, the previous prompt"], ["G","go to a turn by its number"], ["Home End","the start, the end of the session"], ["Alt ←","back to where it was opened from"], ["Esc","back"]],
    // Opened from Search, Search stays lit in the sidebar; from a task, Tasks; from anywhere else (Blame too), Sessions.
    get navAs() {
        const back = state.session?.back;
        // From Blame: a session is not Blame's screen (the trail at the top says where it came from): Sessions is lit.
        return back === 'search' ? 'search' : back === 'task' || back === 'tasks' ? 'tasks' : 'sessions';
    },
    view: viewSession,
    place: placeOfSession,
    // A step of the history back (or forward) to a session: opened again at the place it was left.
    restore(p) {
        if (!p?.id) return;
        if (state.session?.id === p.id && state.session.phase === 'ready') return;
        sessionAt(p.id, { back: p.back ?? 'sessions', cursor: p.cursor, delta: p.delta, returning: true, mode: p.mode ?? null });
    },
    enter() {
        const sv = state.session;
        if (!sv) return go('sessions');
        // Back from the confirmation: the session is where it was.
        if (sv.phase === 'ready') {
            if (sv.dom.toc) sv.dom.toc.scrollTop = sv.saved?.toc ?? 0;
            scrollToAnchor(sv, sv.saved?.anchor);
            sv.saved = null;
            return draw(sv);
        }
        loadSession();
    },
    leave(next) {
        const sv = state.session;
        // The confirmation takes the page and brings the session back as it was (its turns are kept, not its place).
        if (KEEPS.includes(next) && sv?.phase === 'ready') sv.saved = { anchor: anchorNow(sv), toc: sv.dom.toc?.scrollTop ?? 0 };
        // Another session opened from this one (its head's links, back to one left for it): openSession let this one go
        // already, and the one in state.session is the new one.
        else if (!KEEPS.includes(next) && next !== 'session') dropSession();
        return false;
    },
    focus() {
        const sv = state.session;
        if (sv?.phase !== 'ready') loadSession();
    },
    keydown,
    actions: {
        click: {
            'sv-back': () => back(),
            'sv-mode': (el) => setMode(el.dataset.mode),
            'sv-find-next': () => findGo(state.session, 1),
            'sv-find-prev': () => findGo(state.session, -1),
            'sv-calls-more': () => loadCalls(state.session, { more: true }),
            'sv-prompts-more': () => loadPrompts(state.session, { more: true }),
            'sv-changes-more': () => loadChanges(state.session, { more: true }),
            'sv-prompt-fold': (el) => {
                const pr = state.session?.pr;
                const c = Number(el.dataset.turn);
                if (!pr) return;
                if (pr.open.has(c)) pr.open.delete(c);
                else pr.open.add(c);
                render();
            },
            'sv-diff-all': (el) => {
                const ch = state.session?.ch;
                if (!ch) return;
                if (ch.open.has(el.dataset.key)) ch.open.delete(el.dataset.key);
                else ch.open.add(el.dataset.key);
                render();
            },
            'sv-mode-at': (el) => setMode('conversation', Number(el.dataset.turn)),
            'sv-privacy': () => {
                const sv = state.session;
                if (!sv) return;
                sv.privacyOpen = !sv.privacyOpen;
                render();
            },
            'sv-wrap': () => {
                const sv = state.session;
                if (!sv?.dom) return;
                sv.wrap = !sv.wrap;
                sv.dom.scroll.classList.toggle('sv-wrap', sv.wrap);
                render();
            },
            'sv-follow': (el) => followSession(el.dataset.id, el.dataset.turn === undefined ? null : Number(el.dataset.turn)),
            'sv-files': () => {
                const sv = state.session;
                if (!sv) return;
                sv.filesOpen = !sv.filesOpen;
                render();
                requestAnimationFrame(placeFilesPop);
            },
            'sv-blame': (el, event) => blameFromSession(el, event),
            'sv-kids': () => {
                const sv = state.session;
                if (!sv) return;
                sv.kidsOpen = !sv.kidsOpen;
                render();
            },
            // The turn of this session that started one of its children.
            'sv-goto-turn': (el) => state.session && jumpTo(state.session, Number(el.dataset.turn)),
            'sv-reload': () => {
                const sv = state.session;
                if (sv) openSession(sv.id, { back: sv.back, cursor: sv.cursor });
            },
            'sv-retry': () => retryPart(),
            'sv-index': () => turnOn(),
            'sv-send': () => sendFromHere(),
            'sv-resume': () => resumeHere('terminal'),
            'sv-resume-app': () => resumeHere('app'),
            'sv-resume-copy': () => {
                const line = state.session?.resume?.line;
                if (!line) return;
                navigator.clipboard?.writeText(line).then(
                    () => toast('Copied: paste it into a terminal.'),
                    () => toast('Could not copy: the clipboard did not take it.', 'bad'),
                );
            },
            // The person's answer that this session is part of its task (task_link person), taken back as Tasks' Undo
            // does (tasks.withdraw): the head shows the task it is in after that.
            'sv-withdraw': async (el) => {
                const sv = state.session;
                const s = sv?.info?.session;
                if (!s?.task?.id || el.disabled) return;
                el.disabled = true;
                const r = await serve(UNDO_METHOD, { session: s.id, task: s.task.id });
                if (state.session !== sv) return;
                const o = withdrawOutcome(r, { session: s, candidate: s.task, same: true }, { indexing: indexState(state.local.status) === 'going' });
                if (r.ok && r.result.session) Object.assign(s, r.result.session);
                if (state.tasks && r.ok) {
                    state.tasks.stale = true;
                    // The line Tasks left after that answer would offer to take it back again: it is gone.
                    if (state.tasks.notice?.undo?.session === s.id) state.tasks.notice = null;
                }
                toast(o.text, o.kind === 'ok' || o.kind === 'later' ? '' : 'bad');
                render();
            },
            'sv-task': () => {
                const sv = state.session;
                const task = sv?.info?.session?.task;
                if (!task?.id) return;
                // Opened from this task's page: back there, as it was. Else its page, whose Back comes back here.
                const prev = before(1);
                if (prev?.view === 'task' && prev.place?.id === task.id) return back();
                openTask(task.id, { view: 'session' });
            },
            // The next part of a subagent's conversation (or the first again, after it could not be read).
            'sv-sub-more': (el) => {
                const sv = state.session;
                const found = sv?.subs ? byAnchor(sv.subs, el.dataset.anchor) : null;
                if (found) readSub(sv, found.head, { more: found.head.turns.length > 0 });
            },
            'sv-expand': () => {
                const sv = state.session;
                if (sv?.phase === 'ready') setExpanded(sv, !sv.expanded);
            },
            'sv-prompt': (el, event) => {
                const sv = state.session;
                const p = sv?.prompts[Number(el.dataset.i)];
                if (!p) return;
                jumpTo(sv, p.cursor);
                // Clicked: the keys go on in the turns. Enter on it: the focus stays in the list, to go on along it.
                if (event.detail > 0) focusTurns(sv);
            },
        },
        change: {
            'sv-prompt-select': (el) => {
                const sv = state.session;
                const p = sv?.prompts[Number(el.value)];
                if (p) jumpTo(sv, p.cursor);
            },
            'sv-calls-failed': (el) => {
                const sv = state.session;
                if (!sv?.cl) return;
                sv.cl.failed = el.checked;
                loadCalls(sv);
            },
        },
        input: {
            'sv-find': (el) => state.session && findTyped(state.session, el.value),
            // What is typed in "Turn #" is kept: the bar is drawn again with every render of the window (an index run's
            // progress twice a second, a part being read), and the field would come back empty.
            'sv-goto': (el) => {
                // A turn's number only (finding 14: "jkg?" stayed in it): what is not a digit is not taken.
                const digits = el.value.replace(/\D/g, '');
                if (digits !== el.value) el.value = digits;
                if (state.session) state.session.gotoText = digits;
            },
        },
        keydown: {
            'sv-goto': (el, event) => {
                const sv = state.session;
                if (event.key === 'Escape') {
                    el.value = '';
                    if (sv) sv.gotoText = '';
                    return sv && focusTurns(sv);
                }
                if (event.key !== 'Enter' || !sv) return;
                const turn = Number(el.value.replace(/[\s,]/g, ''));
                if (!Number.isInteger(turn) || turn < 1 || turn > sv.store.total) return toast(`There are turns 1 to ${n(sv.store.total)} in this session.`, 'bad');
                el.value = '';
                sv.gotoText = '';
                focusTurns(sv);
                jumpTo(sv, turn - 1);
            },
            'sv-prompt': (el, event) => {
                // Up and down move along the list of prompts.
                if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return keydown(event);
                event.preventDefault();
                const next = el.closest('li')?.[event.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling']?.querySelector('button');
                if (!next) return;
                el.tabIndex = -1;
                next.tabIndex = 0;
                next.focus();
            },
        },
    },
});
