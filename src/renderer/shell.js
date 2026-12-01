// The frame of the window: the screens and how one is shown, the sidebar, render, and the page's events handed to the
// screen whose data-action they carry.
//
// A screen is one file in screens/ that calls registerScreen() and one line in screens/index.js (its place in the
// sidebar). What a screen gives (all but id and view optional):
//   id           its name in state.view
//   view()       its HTML (everything from the person or a session escaped with esc)
//   nav          {label, icon, badge?}: a button in the sidebar, in the order of screens/index.js; none: reached from
//                another screen. badge(): a number to show on the button (what waits there), or 0 / null for none
//   navAs        the sidebar button lit while it shows (the confirmation lights Sessions)
//   frame        false: drawn without the sidebar (the welcome)
//   enter()      it was opened (go, or a step of the history): load what it shows
//   place()      where the person is on it, as keys only (a session's id and turn, a file and its lines, the filters):
//                kept in the history's step when they go elsewhere
//   restore(p)   a step back (or forward) to it: its state set to place p, before its enter reads it as on any way in
//   passing      true: not a step of the history of its own (the confirmation): shown over the screen it came from
//   leave(next)  another screen is asked for while it shows: return true when it took care of going there
//   focus()      the window came back after a while: read again what may have changed
//   keydown(e)   a key while it shows
//   dragover(e), drop(e)  a file dragged over the window, dropped (the page's default is always prevented on a drop)
//   actions      {click: {name: (el, event) => …}, change: {…}, input: {…}, keydown: {…}}: the handlers of the
//                data-action names in its HTML. Names are the page's, shared by all screens: one already taken is refused.
//
// A part a screen builds itself and keeps (a session's turns: drawn a piece at a time, with what the person opened in
// them) is not drawn again on each render: keepElement(name, el) hands it over, the view puts <div data-keep="name">
// where it goes. A render that finds it in the page draws everything around it and leaves it where it is (drawAround):
// a scrollbar being dragged, a smooth scroll, the focus in it go on. Brought back from another screen, it is put in its
// place again with its scroll, its children's marked data-scroll, and the focus if it was inside.
import { brand, esc, icon } from './lib/html.js';
import { mountLists, refreshLists } from './lib/vlist.js';
import { openBlame } from './blame-link.js';
import { call, loadStatus, setRenderer, siteHost, state } from './core.js';
import { createHistory } from './history.js';
import { menuOf } from './menu.js';
import { room } from './room.js';

const REFRESH_ON_FOCUS_MS = 30_000;
/** The steps the history keeps: past them the oldest go (a person never steps back fifty screens). */
const HISTORY_STEPS = 50;

const screens = new Map();
const actions = { click: new Map(), change: new Map(), input: new Map(), keydown: new Map() };

export function registerScreen(screen) {
    if (!screen?.id || typeof screen.view !== 'function') throw new Error('A screen needs an id and a view.');
    if (screens.has(screen.id)) throw new Error(`The screen ${screen.id} is there already.`);
    registerActions(screen.actions ?? {});
    screens.set(screen.id, screen);
}

/** data-action handlers that belong to no screen (the frame's, or shared by several). */
export function registerActions(byEvent) {
    for (const [kind, handlers] of Object.entries(byEvent)) {
        if (!actions[kind]) throw new Error(`Unknown event ${kind}.`);
        for (const [name, fn] of Object.entries(handlers)) {
            if (actions[kind].has(name)) throw new Error(`The ${kind} action ${name} is there already.`);
            actions[kind].set(name, fn);
        }
    }
}

const current = () => screens.get(state.view);
/** The screen shown (its keys for "?", its field for "/"). */
export const currentScreen = () => current();
/** What is drawn over every screen: the app's own window (parts/modal.js). */
let overlay = () => '';
export const setOverlay = (fn) => (overlay = fn);

/** Elements screens keep across renders: name → element (null forgets it). */
const kept = new Map();
export function keepElement(name, el) {
    if (el) kept.set(name, el);
    else kept.delete(name);
}

/** The kept elements now in the page, and the scroll of each and of its children marked data-scroll. */
function keptScrolls() {
    const scrolls = [];
    for (const el of kept.values()) {
        if (!el.isConnected) continue;
        for (const s of [el, ...el.querySelectorAll('[data-scroll]')]) scrolls.push([s, s.scrollTop, s.scrollLeft]);
    }

    return scrolls;
}

/**
 * The page drawn again around the kept element in it, which never leaves the page: its ancestors stay the same
 * elements (their attributes are the new ones), everything else is the new HTML. Taking it out and putting it back,
 * even in the same task, loses what the browser holds for it: a scrollbar being dragged lets go, a wheel's smooth
 * scroll stops half way, its scroll is reset (and had to be put back). False when this page has no kept element in the
 * place the new HTML has one, or has more than one: then the page is drawn whole (restoreKept).
 */
function drawAround(root, html) {
    const here = [...kept.entries()].filter(([, el]) => root.contains(el));
    if (here.length !== 1) return false;
    const [name, el] = here[0];
    const next = document.createElement('template');
    next.innerHTML = html;
    const slot = next.content.querySelector(`[data-keep="${CSS.escape(name)}"]`);
    if (!slot) return false;
    // The two paths down to it, from the root's child: the same tags, one for one.
    const pathOf = (node, top) => {
        const path = [];
        for (let n = node; n && n !== top; n = n.parentNode) path.unshift(n);
        return path;
    };
    const old = pathOf(el, root);
    const now = pathOf(slot, next.content);
    if (old.length !== now.length || old.slice(0, -1).some((n, i) => n.tagName !== now[i].tagName)) return false;
    let parent = root;
    let source = next.content;
    for (let depth = 0; depth < old.length; depth++) {
        const stay = old[depth];
        const kids = [...source.childNodes];
        const at = kids.indexOf(now[depth]);
        for (const child of [...parent.childNodes]) if (child !== stay) child.remove();
        stay.before(...kids.slice(0, at));
        parent.append(...kids.slice(at + 1));
        if (stay === el) break;
        for (const { name: attr } of [...stay.attributes]) if (!now[depth].hasAttribute(attr)) stay.removeAttribute(attr);
        for (const { name: attr, value } of [...now[depth].attributes]) if (stay.getAttribute(attr) !== value) stay.setAttribute(attr, value);
        parent = stay;
        source = now[depth];
    }

    return true;
}

/** Puts the kept elements back in their places of the page just drawn, as they were. */
function restoreKept(root, scrolls, focused) {
    for (const slot of root.querySelectorAll('[data-keep]')) {
        const el = kept.get(slot.dataset.keep);
        if (el) slot.replaceWith(el);
    }
    for (const [el, top, left] of scrolls) {
        if (!el.isConnected) continue;
        el.scrollTop = top;
        el.scrollLeft = left;
    }
    if (focused?.isConnected && focused !== document.activeElement && focused !== document.body) focused.focus({ preventScroll: true });
}

/* ---------- frame ---------- */

/** The sidebar's word about an update: while it downloads, and the button to restart once it is ready. */
function updateBadge() {
    const u = state.update;
    if (u.state === 'downloading') return `<div class="update" title="Downloading update ${esc(u.version ?? '')}">${icon('download', 'sm')}<span>Downloading update… ${u.percent ?? 0}%</span></div>`;
    if (u.state !== 'ready') return '';

    return `<button class="update ready" data-action="install-update" title="Restart to update to ${esc(u.version)}">${icon('refresh', 'sm')}<span><strong>Update ready</strong>Restart to get ${esc(u.version)}</span></button>`;
}

/** The sidebar's index line (parts/local-index.js puts it here: it imports this file, not the other way round). */
let sideStatus = () => '';
export const setSideStatus = (fn) => (sideStatus = fn);

function sidebar() {
    const tabs = [...screens.values()].filter((s) => s.nav);
    const active = current()?.navAs ?? state.view;
    const user = state.status?.account?.username;
    const expired = Boolean(state.account?.expired);
    const away = state.account?.ok === false && !expired;

    const byId = new Map(tabs.map((s) => [s.id, s]));
    const button = (id) => {
        const { nav } = byId.get(id);
        const badge = nav.badge?.();
        const on = active === id;
        return `<button class="${on ? 'on' : ''}" data-action="go" data-view="${id}" title="${nav.label}${badge ? `: ${esc(badge)} waiting` : ''}" ${on ? 'aria-current="page"' : ''}>${icon(nav.icon)}<span class="nav-label">${nav.label}</span>${badge ? `<span class="nav-badge">${esc(badge)}</span>` : ''}</button>`;
    };
    // The groups of menu.js: a quiet title over each but the first; Settings at the bottom, with the account.
    const { groups, bottom } = menuOf(tabs.map((s) => s.id));

    return `<aside class="side">
        <div class="side-brand">${brand(20)}</div>
        <nav class="nav" aria-label="Screens">${groups.map((g) => `<div class="nav-group" role="group"${g.title ? ` aria-label="${g.title}"` : ''}>${g.title ? `<p class="nav-title" aria-hidden="true">${g.title}</p>` : ''}${g.ids.map(button).join('')}</div>`).join('')}</nav>
        <div class="side-bottom">
            ${bottom.length ? `<nav class="nav" aria-label="Settings">${bottom.map(button).join('')}</nav>` : ''}
            <button class="side-fold" type="button" data-action="side-fold" aria-expanded="${!room.sideMini}" title="${room.sideMini ? 'Expand the menu (Ctrl+B)' : 'Collapse the menu to icons (Ctrl+B)'}">${icon('panel', 'sm')}<span class="nav-label">Collapse menu</span></button>
            ${sideStatus()}
            ${updateBadge()}
            <button class="side-foot" data-action="go" data-view="settings" title="${user ? `@${esc(user)}: account and settings` : 'Not signed in: settings'}"><span class="avatar">${esc((user ?? '?').charAt(0).toUpperCase())}</span><span class="who"><span class="who-name">${user ? `@${esc(user)}` : 'Not signed in'}</span>
                <span class="${expired ? 'warn-text' : 'who-host'}">${expired ? 'Sign-in expired' : away ? 'Site not answering' : esc(siteHost())}</span></span>
                ${state.loading ? '<span class="spinner"></span><span class="sr">Checking your account…</span>' : ''}</button>
        </div>
    </aside>`;
}

/** Who hears of each screen as it is shown (the usage report's counts: parts/usage.js). */
const viewListeners = [];
export const onViewShown = (fn) => viewListeners.push(fn);
let shownView = null;

function render() {
    const root = document.getElementById('app');
    if (state.view === 'boot') return;
    if (state.view !== shownView) {
        shownView = state.view;
        for (const fn of viewListeners) {
            try {
                fn(shownView);
            } catch {
                // a listener never stops the page from being drawn
            }
        }
    }
    const screen = current();
    // Keep the focus and the caret where the person was typing.
    const active = document.activeElement?.id;
    const caret = active ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    const scroll = root.querySelector('.main')?.scrollTop ?? 0;
    const listScroll = root.querySelector('.share-list')?.scrollTop ?? 0;
    const focused = document.activeElement;
    const control = controlOf(focused);
    const keptScroll = keptScrolls();
    // What rises into view as it is shown (data-enter: a toast, the index line's details) rises once: drawn again with the
    // page (a run's progress, an index.status asked), it stays where it is instead of rising again (it blinked).
    const shown = new Set([...root.querySelectorAll('[data-enter]')].map((el) => el.dataset.enter));
    const toasts = `<div class="toasts" role="status">${state.toasts.map((t) => `<div class="toast ${t.kind}" data-enter="toast:${esc(t.text)}">${icon(t.kind === 'bad' ? 'alert' : 'check', 'sm')}${esc(t.text)}</div>`).join('')}</div>`;
    const html = screen.frame === false ? screen.view() + overlay() + toasts : `<div class="shell${room.sideMini ? ' mini' : ''}">${sidebar()}<main class="main">${screen.view()}</main></div>${overlay()}${toasts}`;
    if (!drawAround(root, html)) {
        root.innerHTML = html;
        restoreKept(root, keptScroll, focused);
    }
    for (const el of root.querySelectorAll('[data-enter]')) if (shown.has(el.dataset.enter)) el.classList.add('entered');
    // A part's share of a bar: the page may set no style of its own (the CSP), the script may.
    for (const el of root.querySelectorAll('[data-grow]')) el.style.flexGrow = el.dataset.grow;
    // A switch is said as one (on, off), not as a box to tick.
    for (const el of root.querySelectorAll('.switch input[type="checkbox"]:not([role])')) el.setAttribute('role', 'switch');
    // Long lists get their items before the scroll goes back, so the page is as tall as before.
    mountLists(root);
    const main = root.querySelector('.main');
    if (main) {
        main.scrollTop = scroll;
        refreshLists(main);
    }
    const list = root.querySelector('.share-list');
    if (list) list.scrollTop = listScroll;
    if (active) {
        const el = document.getElementById(active);
        if (el && !el.disabled) {
            // The scroll is put back above: the focus going back must not move it (a page drawn again with each step of
            // an index run would otherwise jump to the focused control while the person scrolls away from it).
            el.focus({ preventScroll: true });
            if (caret && el.setSelectionRange && caret[0] !== null) el.setSelectionRange(...caret);
        }
    } else if (control && !focused.isConnected) {
        // A control without an id (a sidebar button, a link of a line): the same one in the page drawn now.
        const el = root.querySelectorAll(control.selector)[control.at];
        if (el && !el.disabled) el.focus({ preventScroll: true });
    }
}
setRenderer(render);

/**
 * The focused control that has no id, as what finds it again in a page drawn anew: its tag with every data- attribute
 * it has (its action, and the id, view or part that tell it from its likes: a row of a long list is found by its own
 * data-id, never by its place), and which of the same it is. Without it, Tab through the sidebar or a page lost its
 * place at every render (twice a second while the index is read). Not found again (a row no longer drawn): no focus.
 */
function controlOf(el) {
    if (!el || el === document.body || el.id || !el.dataset?.action) return null;
    const selector = el.tagName.toLowerCase() + Object.keys(el.dataset).map((k) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(el.dataset[k])}"]`).join('');
    const at = [...document.querySelectorAll(selector)].indexOf(el);

    return at < 0 ? null : { selector, at };
}

/* ---------- going between screens ---------- */

/**
 * The window's one history (history.js; Дополнение 23, finding 6): a step is a screen and its place there (a screen's
 * place(): only the keys of where the person is, never what it shows). Every way into a screen is go(), and every way
 * back is back(): its button, Escape, Alt+← and the mouse's back button, a crumb of a trail.
 */
const history = createHistory(HISTORY_STEPS);
const placeOf = (view) => screens.get(view)?.place?.() ?? null;

/** Shows $view: drawn, at its top, then its enter reads what it shows (the one path in, also for a step back). */
function show(view) {
    state.view = view;
    render();
    document.querySelector('.main')?.scrollTo(0, 0);
    screens.get(view)?.enter?.();
}

/**
 * A screen that is not a step of its own (passing: the confirmation before a send, whose preview is let go as it is
 * left): shown over the step it was opened from, which back returns to; never gone back or forward to.
 */
const passing = (view) => Boolean(screens.get(view)?.passing);

/** To $view, a new step of the history; where the person is on the screen left is kept in its step. */
export function go(view) {
    // Where the person is, read before the screen lets go of it (a session leaving drops its turns).
    const here = placeOf(state.view);
    if (current()?.leave?.(view)) return;
    if (screens.has(state.view) && !passing(state.view)) history.keep(here);
    show(view);
    if (!passing(view)) history.visit(view, placeOf(view));
}

/**
 * Along the history: $n steps back (a crumb further back is more than one), or one forward (n -1). The step's screen
 * is given its place again (its restore) and entered the one way (show); $adjust changes the place on the way (a crumb
 * that goes to the file rather than its lines). False when there is no such step: the caller goes to the screen's
 * parent instead. From a passing screen, one back is the step it was shown over.
 */
export function step(n = 1, adjust = null) {
    const over = passing(state.view);
    const k = n > 0 && over ? n - 1 : n;
    const target = k >= 0 ? history.peek(k) : history.peek(-1);
    if (!target) return false;
    const here = placeOf(state.view);
    if (current()?.leave?.(target.view)) return true;
    if (screens.has(state.view) && !over) history.keep(here);
    if (k > 0) history.back(k);
    else if (k < 0) history.forward();
    const place = adjust ? adjust(target.place) : target.place;
    if (adjust) history.keep(place);
    screens.get(target.view)?.restore?.(place);
    show(target.view);
    return true;
}

/** Back one step, else to $parent (a screen opened with nothing before it: a start from an editor's address). */
export function back(parent = null) {
    if (step(1)) return;
    if (parent) go(parent);
}

/** The step $n back, as it is (a back button's words, a trail's crumbs): {view, place} or null. */
export const before = (n = 1) => history.peek(n);

/** The sidebar folded to its icons, or opened again: kept across restarts (room.js). */
export function toggleSide() {
    room.sideMini = !room.sideMini;
    render();
}

registerActions({
    click: {
        // A screen's button clicked while it is shown: the screen's own "again" (Blame: back to its lists), else go.
        go: (el) => (el.dataset.view === state.view && current()?.again ? current().again() : go(el.dataset.view)),
        open: (el) => call('open', { url: el.dataset.url }),
        'install-update': () => call('installUpdate'),
        'cancel-login': () => call('cancelLogin'),
        'side-fold': () => toggleSide(),
    },
});

/* ---------- events ---------- */

document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-action]');
    if (!el || el.tagName === 'INPUT') return;
    actions.click.get(el.dataset.action)?.(el, event);
});

document.addEventListener('change', (event) => {
    const el = event.target;
    actions.change.get(el.dataset?.action)?.(el, event);
});

document.addEventListener('input', (event) => {
    const el = event.target;
    actions.input.get(el.dataset?.action)?.(el, event);
});

document.addEventListener('keydown', (event) => {
    const el = event.target;
    // Ctrl+B: the sidebar folded or opened, on every screen that has it (by the key's place: any keyboard layout).
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.code === 'KeyB' && current()?.frame !== false) {
        event.preventDefault();
        return toggleSide();
    }
    const own = actions.keydown.get(el.dataset?.action);
    if (own) return own(el, event);
    current()?.keydown?.(event);
});

// A file dropped on the window: the screen that takes one (Blame) takes it; on any other, it is opened in Blame (as
// the empty Blame invites). The window itself never navigates.
const isFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');
document.addEventListener('dragover', (event) => {
    const screen = current();
    if (screen?.dragover) screen.dragover(event);
    else if (isFiles(event)) event.preventDefault();
});
document.addEventListener('drop', (event) => {
    event.preventDefault();
    const screen = current();
    if (screen?.drop) return screen.drop(event);
    const file = event.dataTransfer?.files?.[0];
    const path = file ? window.ct.pathOf?.(file) : null;
    if (path) openBlame(path);
});

// Back to the window after a while: what changed meanwhile (an agent's session, a send by auto mode) shows up.
window.addEventListener('focus', () => {
    const screen = current();
    if (!screen || screen.frame === false || Date.now() - state.loadedAt < REFRESH_ON_FOCUS_MS) return;
    loadStatus({ quiet: true });
    screen.focus?.();
});
