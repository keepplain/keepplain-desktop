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
import './session.css';
import { renderTurns } from '../lib/site/transcript-html.js';
import { LOCALE, agentName, esc, icon, mark } from '../lib/html.js';
import { visibleRange } from '../lib/vlist.js';
import { render, serve, state, toast } from '../core.js';
import { indexNote, turnOn } from '../parts/local-index.js';
import { indexState } from '../setup.js';
import { go, keepElement, registerScreen } from '../shell.js';
import { addPart, anchorAt, anchorTop, emptyTurns, findNeedles, hasTurn, gapPart, itemOf, itemsOf, layoutOf, messagesIn, partFor, promptAt, promptsBefore, promptsIn, topOf, viewTopKeeping } from '../session-view.js';
import { markTerms } from '../search-view.js';
import { UNDO_METHOD, withdrawOutcome } from '../tasks-view.js';
import { openConfirm } from './confirm.js';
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
const BACKS = { sessions: 'Sessions', search: 'Search', 'memory-record': 'Memory record', memory: 'Memory', home: 'Home', task: 'Task', tasks: 'Tasks' };

/** The screens that take the page for a while and bring the session back as it was: its turns kept, and its place. */
const KEEPS = ['confirm', 'task'];

/**
 * Opens a session: at its start, or at turn $cursor (a prompt, a search hit, a Memory record's source). back: the
 * screen the back button returns to.
 */
export function openSession(id, { cursor = null, back = 'sessions', find = null } = {}) {
    dropSession();
    // find: what was found at that turn (Search: {text, query, path}): shown once the turn is there (reveal).
    state.session = { id, back, cursor, find: find && cursor !== null ? { ...find, cursor } : null, phase: 'loading', info: null, error: null, code: null, startedAt: performance.now(), firstShownMs: null };
    go('session');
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
        sv.phase = r.code === -32002 ? 'missing' : r.code === -32005 ? 'noindex' : r.code === 'old_program' ? 'old' : 'failed';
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
        opened: new Map(),
        expanded: false,
        loading: null,
        partError: null,
        target: null,
        changed: false,
        current: -1,
    });
    buildBody(sv);
    render();
    if (!sv.store.total) return;
    jumpTo(sv, sv.cursor ?? 0, { flash: sv.cursor !== null, first: true });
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
    const withToc = sv.prompts.length >= TOC_FROM;
    body.className = `sv-body${withToc ? ' with-toc' : ''}`;
    const agent = sv.info.session.agent;
    const heading = [`Prompts <span class="faint">${n(sv.promptList.length)}</span>`, ...(sv.messageList.length ? [`Messages <span class="faint">${n(sv.messageList.length)}</span>`] : [])].join(' · ');
    const toc = withToc
        ? `<nav class="sv-toc" aria-label="Prompts and messages" data-scroll><p class="eyebrow">${heading}</p><ol>${sv.prompts.map((p, i) => `<li>${tocItem(p, i)}</li>`).join('')}</ol></nav>`
        : '';
    const select = withToc
        ? `<label class="sv-jump"><span class="sr">Jump to a prompt or a message</span><select class="select" data-action="sv-prompt-select">${sv.prompts.map((p, i) => `<option value="${i}">${p.kind === 'message' ? `↳ ${esc(sessionName(p))}: ` : `${p.n}. `}${esc(p.text)}</option>`).join('')}</select></label>`
        : '';
    body.innerHTML = `${toc}<div class="sv-col">${select}<div class="sv-scroll kt-doc ag-${esc(AGENT_COLOURS.includes(agent) ? agent : 'other')}" id="sv-turns" tabindex="0" role="region" aria-label="The session's turns" data-scroll><div class="sv-list"><div class="sv-pad"></div><div class="sv-pad"></div></div></div></div>`;
    const scroll = body.querySelector('.sv-scroll');
    const [padTop, padBottom] = body.querySelectorAll('.sv-pad');
    sv.dom = { body, scroll, list: body.querySelector('.sv-list'), padTop, padBottom, toc: body.querySelector('.sv-toc'), select: body.querySelector('select') };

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
    // A block that changes height (a call opened, a long prompt shown whole, the window narrower) is measured again,
    // and the turn in view stays where it is.
    sv.ro = new ResizeObserver(() => {
        sv.resized = true;
        drawSoon(sv);
    });
    keepElement('sv-body', body);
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
    sv.items = itemsOf(sv.store);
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

/** One block's HTML, as the site draws it, with the copy button the site's page adds to each block of code. */
function blockElement(sv, item) {
    const el = document.createElement('div');
    el.className = 'sv-item';
    el.dataset.key = item.key;
    const turns = sv.store.turns.slice(item.from, item.to);
    el.innerHTML = renderTurns(turns, { agent: sv.info.session.agent_name ?? agentName(sv.info.session.agent), prompts: sv.info.stats?.prompts ?? sv.promptList.length, before: promptsBefore(sv.promptList, item.from), beforeMessages: promptsBefore(sv.messageList, item.from) });
    for (const code of el.querySelectorAll('.kt-code')) {
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'kt-copy';
        copy.textContent = 'Copy';
        code.append(copy);
    }
    const opened = sv.opened.get(item.key);
    el.querySelectorAll('details').forEach((d, i) => {
        if (opened?.has(i)) d.open = opened.get(i);
        else if (sv.expanded && d.classList.contains('kt-steps')) d.open = true;
    });

    return el;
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
    if (sv.dead || sv.phase !== 'ready' || !sv.dom.scroll.isConnected) return;
    const { scroll, padTop, padBottom } = sv.dom;
    // A view at the end stays at the end, whatever the turns above it turn out to measure; not when a turn in it was
    // opened (it opens downwards, as anywhere else), nor while the scrollbar is dragged.
    const stick = sv.stickEnd && !sv.target && !sv.resized && !sv.dragging && atEnd(sv);
    sv.resized = false;
    for (let pass = 0; pass < 6; pass++) {
        const { offsets } = layout(sv);
        const height = offsets[sv.items.length];
        const viewTop = stick ? Math.max(0, height - scroll.clientHeight) : viewTopFor(sv, offsets);
        const usedTop = viewTop + listTop(sv);
        const { start, end } = visibleRange(offsets, viewTop, viewTop + scroll.clientHeight, OVERSCAN);
        place(sv, start, end, offsets);
        padTop.style.height = `${offsets[start] ?? 0}px`;
        padBottom.style.height = `${height - (offsets[end] ?? height)}px`;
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
    if (part.total !== sv.store.total) {
        // The session went on since it was opened (an agent is still in it): the turns that came are read as the
        // others; its prompts and numbers are as they were when it was opened.
        sv.changed = true;
        if (part.total > sv.store.total) {
            sv.store.total = part.total;
            sv.store.turns.length = part.total;
        }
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
    render();
    if (sv.target && hasTurn(sv.store, sv.target.cursor)) return settle(sv);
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

/**
 * Goes to turn $cursor: at once when it is here, after its part otherwise. end: to the end of the session (the view's
 * bottom at its last turn) instead of to the turn's top.
 */
function jumpTo(sv, cursor, { flash = true, end = false } = {}) {
    if (sv.phase !== 'ready') return;
    const c = Math.max(0, Math.min(sv.store.total - 1, cursor));
    sv.target = { cursor: c, flash, end };
    sv.landing = null;
    const part = partFor(sv.store, c);
    if (!part) return settle(sv);
    if (sv.loading) {
        // The part being read lands first; the jump follows (its part, if that one was not it).
        sv.after = () => sv.target?.cursor === c && jumpTo(sv, c, { flash, end });
        return;
    }
    sv.partError = null;
    loadPart(sv, part);
}

/** The turn jumped to is here: the view goes to it, and stays there while the blocks around it are measured. */
function settle(sv) {
    const { cursor, flash, end } = sv.target;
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
    for (let pass = 0; pass < 3; pass++) {
        const { offsets } = layout(sv);
        scroll.scrollTop = Math.max(0, topOf(sv.items, offsets, cursor) + listTop(sv) - JUMP_MARGIN);
        draw(sv);
    }
    sv.target = null;
    // Turns not read yet in view above it (a gap guessed shorter than they are, a long first message): the jump is done
    // once they came (readPart), unless the person moves first. The browser would not keep the turn in place for them
    // at a scroll of 0, where such a jump often stands.
    const { offsets } = layout(sv);
    const at = itemOf(sv.items, cursor);
    const viewTop = scroll.scrollTop - listTop(sv);
    sv.landing = sv.items.slice(0, Math.max(0, at)).some((item, i) => item.kind === 'gap' && offsets[i + 1] > viewTop) ? { cursor, flash, end: false } : null;
    render();
    const el = sv.rendered.get(sv.items[itemOf(sv.items, cursor)]?.key);
    if (flash && el) {
        el.classList.add('sv-flash');
        setTimeout(() => el.classList.remove('sv-flash'), FLASH_MS);
    }
    draw(sv);
    if (!sv.landing && sv.find?.cursor === cursor) reveal(sv, cursor);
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
    const key = sv.items[itemOf(sv.items, cursor)]?.key;
    const needles = findNeedles(text, query, { path });
    // The place in the block as drawn now: a draw may put the block in the page anew (its opened parts kept, below).
    const here = () => {
        const block = sv.rendered.get(key);
        const range = block?.isConnected ? locate(block, needles) : null;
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
    const code = copy?.parentElement?.querySelector('pre');
    if (!copy || !code) return;
    navigator.clipboard?.writeText(code.textContent ?? '').then(
        () => {
            copy.textContent = 'Copied';
            setTimeout(() => (copy.textContent = 'Copy'), 1500);
        },
        () => toast('Could not copy: the clipboard did not take it.', 'bad'),
    );
}

function rememberToggle(sv, details) {
    if (details?.tagName !== 'DETAILS') return;
    const item = details.closest('.sv-item');
    if (!item) return;
    const index = [...item.querySelectorAll('details')].indexOf(details);
    if (!sv.opened.has(item.dataset.key)) sv.opened.set(item.dataset.key, new Map());
    sv.opened.get(item.dataset.key).set(index, details.open);
}

/** "Show all tool calls": every folded run of calls opens, here and in blocks drawn later; again, they fold back. */
function setExpanded(sv, open) {
    sv.expanded = open;
    for (const [key, el] of sv.rendered) {
        const all = [...el.querySelectorAll('details')];
        all.forEach((d, i) => {
            if (!d.classList.contains('kt-steps')) return;
            d.open = open;
            sv.opened.get(key)?.delete(i);
        });
    }
    for (const opened of sv.opened.values()) for (const [i, open2] of opened) if (open2 === !open) opened.delete(i);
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

const when = (iso) => new Date(iso).toLocaleString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const n = (value) => Number(value ?? 0).toLocaleString('en-US');

function backButton(sv) {
    return `<button class="back" data-action="sv-back">${icon('back', 'sm')}${esc(BACKS[sv?.back] ?? 'Back')}</button>`;
}

/** "4,019 tool calls". */
const count = (value, one, many = `${one}s`) => `${n(value)} ${Number(value) === 1 ? one : many}`;

function headHtml(sv) {
    const { session: s, stats = {} } = sv.info;
    const title = s.title || sv.prompts[0]?.text || 'Untitled session';
    const project = s.project?.name ?? (s.cwd ? s.cwd.split(/[\/]/).filter(Boolean).at(-1) : null);
    const start = stats.started_at ?? s.started_at;
    const end = stats.ended_at ?? s.ended_at;
    const span = start && end ? Date.parse(end) - Date.parse(start) : 0;
    const facts = [
        count(stats.prompts ?? 0, 'prompt'),
        ...(stats.messages ? [count(stats.messages, 'message from sessions', 'messages from sessions')] : []),
        count(stats.calls ?? 0, 'tool call'),
        ...(stats.files ? [count(stats.files, 'file changed', 'files changed')] : []),
        count(sv.store.total, 'turn'),
    ];
    const sep = '<span class="sep"></span>';

    return `<header class="sv-head">
        <div class="grow">
            <h1 class="clamp-2" title="${esc(title)}">${esc(title)}</h1>
            <div class="metas">${mark(s.agent, 'sm')}<span>${esc(s.agent_name ?? agentName(s.agent))}</span>
                ${project ? `${sep}<span class="sv-project" title="${esc(s.project?.root ?? s.cwd ?? '')}">${icon('folder', 'sm')}${esc(project)}</span>` : ''}
                ${start ? `${sep}<time datetime="${esc(start)}">${esc(when(start))}</time>` : ''}
                ${span >= 1000 ? `${sep}<span>over ${esc(duration(span))}</span>` : ''}
                ${facts.map((f) => `${sep}<span>${esc(f)}</span>`).join('')}
                ${s.task?.id ? `${sep}<button class="link clip sv-task" data-action="sv-task" title="Open its task: ${esc(s.task.title ?? '')}">${s.task.title && s.task.title !== title ? `Task: ${esc(s.task.title)}` : 'Its task'}</button>` : ''}
                ${s.task?.id && s.task_link === 'person' ? `<span class="faint small">(you said so)</span><button class="link small" data-action="sv-withdraw" title="Take back your answer that this session is part of that task: KeepPlain asks again">Take back</button>` : ''}</div>
        </div>
        <div class="head-actions"><button class="btn sm" data-action="sv-send" title="Check what goes and who can see it before anything leaves this computer">${icon('send', 'sm')}Send…</button></div>
    </header>`;
}

function barHtml(sv) {
    const total = sv.store.total;
    const { redacted = {} } = sv.info;
    const hidden = [
        ...(redacted.values ? [`${count(redacted.values, 'value')} replaced with [REDACTED]`] : []),
        ...(redacted.home_paths ? [`${count(redacted.home_paths, 'home folder')} shortened to ~`] : []),
    ];
    const loadingWhat = sv.target ? `Reading turn ${n(sv.target.cursor + 1)}…` : sv.loading ? 'Reading turns…' : '';
    const problem = sv.partError
        ? `<div class="alert bad sv-alert">${icon('alert', 'sm')}<div class="grow">Could not read these turns: ${esc(sv.partError.text)}</div><button class="btn sm" data-action="sv-retry">Try again</button></div>`
        : '';
    const changed = sv.changed ? `<div class="note-line">${icon('refresh', 'sm')}<span class="grow">This session went on since you opened it.</span><button class="link" data-action="sv-reload">Open it again</button></div>` : '';

    return `${problem}${changed}<div class="sv-bar">
        <span class="sv-privacy small faint" title="What the privacy check did when the session was indexed">${icon('shield', 'sm')}${esc(hidden.length ? hidden.join(', ') : 'No keys, tokens or addresses found')}</span>
        <span class="sv-status small muted" aria-live="polite">${loadingWhat ? `<span class="spinner"></span>${esc(loadingWhat)}` : ''}</span>
        <span class="grow"></span>
        <label class="sv-goto small muted">Turn <input id="sv-goto" class="text" type="text" inputmode="numeric" autocomplete="off" placeholder="#" aria-label="Go to turn number" data-action="sv-goto" value="${esc(sv.gotoText ?? '')}"> of ${n(total)}</label>
        ${(sv.info.stats?.calls ?? 0) > 5 ? `<button class="btn sm ghost" data-action="sv-expand" aria-pressed="${sv.expanded}">${sv.expanded ? 'Fold tool calls' : 'Show all tool calls'}</button>` : ''}
    </div>`;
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
    if (sv.phase === 'noindex') {
        const going = indexState(state.local.status) === 'going';
        // A window started from an agent's terminal takes no decisions: turning the index on is refused there.
        const refused = !going && state.local.hello?.allowed === false;
        return empty(
            'disk',
            going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet',
            going
                ? 'This session opens once the first indexing is done. It goes on in the background.'
                : `KeepPlain reads your agents’ sessions into an index on this computer first. Nothing leaves it.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`,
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

    return `<div class="page sv-page">${backButton(sv)}${headHtml(sv)}${indexNote('Sessions indexed later show up in the list as the run goes.')}${barHtml(sv)}<div data-keep="sv-body"></div></div>`;
}

/* ---------- the screen ---------- */

function back() {
    const to = state.session?.back ?? 'sessions';
    go(to);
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

function nextPrompt(sv, step) {
    if (!sv.prompts.length) return;
    const at = sv.current < 0 ? (step > 0 ? 0 : -1) : sv.current + step;
    const i = Math.max(0, Math.min(sv.prompts.length - 1, at));
    jumpTo(sv, sv.prompts[i].cursor);
}

/** The keys of the screen: j and k to the next and the previous prompt, g to "go to turn", Escape back. */
function keydown(event) {
    const sv = state.session;
    if (!sv || event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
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
    // Opened from Search, Search stays lit in the sidebar; from a task, Tasks; from anywhere else, Sessions.
    get navAs() {
        const back = state.session?.back;
        return back === 'search' ? 'search' : back === 'task' || back === 'tasks' ? 'tasks' : 'sessions';
    },
    view: viewSession,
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
        else if (!KEEPS.includes(next)) dropSession();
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
            'sv-reload': () => {
                const sv = state.session;
                if (sv) openSession(sv.id, { back: sv.back, cursor: sv.cursor });
            },
            'sv-retry': () => retryPart(),
            'sv-index': () => turnOn(),
            'sv-send': () => sendFromHere(),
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
                if (sv.back === 'task' && state.task?.id === task.id) return back();
                openTask(task.id, { view: 'session', session: sv.id, back: sv.back });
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
        },
        input: {
            // What is typed in "Turn #" is kept: the bar is drawn again with every render of the window (an index run's
            // progress twice a second, a part being read), and the field would come back empty.
            'sv-goto': (el) => {
                if (state.session) state.session.gotoText = el.value;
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
