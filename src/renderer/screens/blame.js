// Blame: a file of a git repository with the agent's edit behind each line: the request that led to it in the gutter,
// the "why" panel of what is selected (the request, what the agent said, the edit itself, its commit); one scroller,
// no map beside it (the owner's word: two scrollbars were one too many). Asked of `keepplain serve` in two steps (blame.file: the code at once; blame.edits: the gutter after), so
// the code shows while the index is asked. What needs no window is ../blame.js; here are the state (state.blame), the
// DOM of the code (kept across renders: a long file draws only the lines in view), the keys and the file picker.
import './blame.css';
import { alertHtml, esc, icon, plural } from '../lib/html.js';
import { dayText } from '../lib/dates.js';
import { visibleRange } from '../lib/vlist.js';
import {
    UNCOMMITTED, fileDoc, groupOfEdit, groupsOf, highlight, indexOf, isOf, labelOf, ownersHtml, partAt, pickItemHtml, pickSections, summaryHtml, versionBodyHtml, versionsHtml, whyHtml, withEdits, editorNote, indexNote, partsOf, placeLabels, untrackedWords, diskNote, followLines, versionsOpen, gutterTitle,
} from '../blame.js';
import { setBlameOpener } from '../blame-link.js';
import { call, friendly, render, serve, siteHost, state, toast } from '../core.js';
import { turnOn } from '../parts/local-index.js';
import { indexState, indexStateWords, isNewer, newerIndexWords } from '../setup.js';
import { back as stepBackTo, before, go, keepElement, registerScreen, step as stepBack } from '../shell.js';
import { showKeys } from '../parts/shortcuts.js';
import { openSession } from './session.js';
import { WHY_W, room, whyWidth } from '../room.js';

/** The height of a line of code (blame.css, --row): every line is one, so the list knows where each is without drawing it. */
const ROW = 21;
/** Lines drawn above and below the view. */
const OVERSCAN = 30;
/** Files of words, not code: no extension (LICENSE), notes, logs, lock files. */
const PLAIN = /(?:^|\/)[^./]+$|\.(?:md|markdown|txt|rst|log|lock|csv)$/i;
/** The program's limit (lib/blame.mjs, MAX_LINES): a longer file is blamed a part at a time. */
const MAX_LINES = 10_000;
/** A part of a long file: as much as the program blames at a time, so the parts and the words about them agree. */
const PART = MAX_LINES;

/**
 * file: the whole path asked; doc: blame.file's answer, with blame.edits' once it came (../blame.js fileDoc, withEdits);
 * phase: empty (no file), loading (git blame asked), ready (the code shown; doc.lineEdits null while the second step is
 * asked), failed (error, why: the program's reason, lines: a long file's); editsError: the second step failed ({code,
 * text}); mode: sessions (KeepPlain's gutter) or git; sel: the lines selected {from, to}; anchor: where a Shift+click
 * range starts; focus: the run of lines the keys are on (an index of groups); on: what the bar or "who wrote" shows
 * (k:<kind> or whoOf's); at: the edit to open at once the second step answers ({session, cursor, subagent}); back: the
 * screen Blame was opened from (session, search); part: {from, to} of a long file; times: ms to the code and to the
 * gutter; opened: the files opened here, kept across runs (main's settings).
 */
state.blame = { file: null, doc: null, phase: 'empty', error: null, why: null, lines: null, editsError: null, mode: 'sessions', sel: null, anchor: null, focus: -1, on: null, at: null, back: null, part: null, goto: null, times: null, opened: [], seq: 0, tab: 'why', hist: null, histAll: new Set(), histFocus: null };

/** The DOM of the code and its panel, kept across renders (keepElement), and what it is built from. */
const view = { el: null, groups: [], byLine: [], labels: new Map(), code: [], drawn: null, now: Date.now(), cols: 0 };
/** The picker's sources: changes.recent's files, the projects, each project's files (git ls-files), loaded as asked. */
const picker = { recent: null, projects: null, files: new Map(), recentOf: new Map(), project: null, loading: false, active: 0, items: [], target: null, list: null, filesError: null };

const isWhole = (p) => /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/.test(p);
/** A path as one string to compare: forward slashes, no slash at the end, one case. */
const norm = (p) => String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const same = (a, b) => norm(a) === norm(b);
const join = (root, path) => `${String(root).replace(/[\\/]+$/, '')}/${path}`;

/* ---------- asking ---------- */

/**
 * Blame $file: the code as soon as git answers (blame.file), the gutter when the index does (blame.edits). at: an edit
 * to open once it is known (from a session or a search hit: {session, cursor, subagent}); back: where Blame was opened
 * from; part: {from, to} of a long file; goto: {from, to}, lines to pick and show with the panel open (an address from an
 * editor, keepplain://blame: app.js).
 */
export async function openBlame(file, { at = null, back = null, part = null, goto = null, editor = null, again = false, shown = true } = {}) {
    // shown false: a step of the history sets the file, and the history shows Blame (shell.js step).
    const show = () => (state.view !== 'blame' ? shown && go('blame') : render());
    const b = state.blame;
    // editor: opened from an editor's address ({line, to}), said above the code; one the app could not read ({refused}):
    // Blame shows what it showed, and says nothing was opened.
    b.editor = editor;
    // again: the file changed on the disk while it was shown, and it is shown again (blameAgain); the lines that were
    // picked ({from, to, texts}) are looked for by their text once it is read (followLines).
    b.again = again;
    if (!file) return show();
    const seq = ++b.seq;
    // A part of a long file keeps the file's length (said by the first answer that refused it whole).
    Object.assign(b, { file, doc: null, phase: 'loading', error: null, why: null, lines: part ? b.lines : null, editsError: null, sel: null, anchor: null, focus: -1, on: null, at, atFound: null, back, part, goto, times: null, scrollTop: 0, hist: null, histAll: new Set(), histFocus: null });
    view.groups = [];
    keepElement('bl-body', null);
    view.el = null;
    show();
    const t0 = performance.now();
    const r = await serve('blame.file', { file, ...(part ? { from: part.from, to: part.to } : {}) });
    if (b.seq !== seq) return;
    if (!r.ok) {
        b.phase = 'failed';
        // A part asked past the file's end (it got shorter since): the part that holds its last line, or the whole file.
        const has = r.details?.lines;
        if (part && r.code === -32602 && Number.isInteger(has) && has > 0) {
            return openBlame(file, { back, goto, editor, again, part: has > MAX_LINES ? partAt(Math.min(part.from, has), has, PART) : null });
        }
        b.why = r.details?.why ?? (r.code === -32602 ? 'not_whole' : null);
        b.lines = r.details?.lines ?? null;
        b.error = r.code === 'old_program' || r.code === -32601 ? 'old' : friendly(r.error, r.code);
        // Kept in Opened in Blame: a file there (a long one too), never one that is not.
        if (b.why === 'too_long') rememberOpened(file);
        // A long file opened at a line: the part that holds it, as the person would pick it.
        if (b.why === 'too_long' && goto && b.lines && !part) return openBlame(file, { back, goto, editor, part: partAt(goto.from, b.lines, PART) });
        return render();
    }
    rememberOpened(file);
    b.doc = fileDoc(r.result);
    // Shown again after a change on the disk: the lines picked where their text is now, or the same numbers, said so.
    if (again?.texts) {
        const found = followLines(again, b.doc.lines);
        b.goto = found.from ? { from: found.from, to: found.to } : goto;
        b.again = { found: found.found, moved: found.found && found.from !== again.from, from: found.from };
    }
    b.phase = 'ready';
    b.times = { file: Math.round(performance.now() - t0), edits: null };
    render();
    // The lines asked picked at once (their panel says the gutter is being found), again once it is.
    if (goto) setTimeout(() => b.seq === seq && pickGoto(), 0);
    askEdits(seq, t0);
}

/** The lines an address asked for (state.blame.goto), picked, in view, their panel open: those of them the file has. */
function pickGoto() {
    const b = state.blame;
    const d = b.doc;
    if (!b.goto || !d?.lines.length || !view.el?.isConnected) return;
    const first = d.lines[0].n;
    const last = d.lines.at(-1).n;
    if (b.goto.from > last || b.goto.to < first) return;
    select(Math.max(first, b.goto.from), Math.min(last, b.goto.to));
}

/** The second step, unless the person left the file meanwhile (another file, another screen: asked when they come back). */
async function askEdits(seq, t0 = performance.now()) {
    const b = state.blame;
    const doc = b.doc;
    // The ticket stays (ten minutes): Earlier versions asks with it too. One ask at a time.
    if (!doc?.ticket || doc.lineEdits || doc.asking || state.view !== 'blame') return;
    const ticket = doc.ticket;
    doc.asking = true;
    const r = await serve('blame.edits', { ticket });
    doc.asking = false;
    if (b.seq !== seq || b.doc !== doc) return;
    if (!r.ok) {
        // A ticket kept too long (the person was away more than ten minutes): git blame again, then this.
        if (r.code === -32002) return openBlame(b.file, { at: b.at, back: b.back, part: b.part, goto: b.goto, editor: b.editor });
        b.editsError = { code: r.code, text: r.code === -32005 || r.code === -32008 ? null : friendly(r.error, r.code) };
        b.mode = 'git';
        return render();
    }
    const with_ = withEdits(doc, r.result);
    // When it came: an index run that read every session after it makes it old (indexNote).
    with_.answeredAt = new Date().toISOString();
    b.doc = with_;
    // How long the index took after git blame (b.times.file): kept for the checks, which read the state; the console
    // stays quiet.
    if (b.times) b.times.edits = Math.round(performance.now() - t0);
    rebuild();
    // Opened at an edit (from a session, a search): its longest run of lines selected, its panel open.
    const g = b.at ? groupOfEdit(with_, view.groups, b.at) : null;
    if (b.at) {
        b.atFound = Boolean(g);
        // A session's file opened at its last edit, which left no line as it wrote it: another edit of it is shown.
        b.atOther = Boolean(g) && b.at.cursor !== null && b.at.cursor !== undefined && with_.edits[g.owner.edit].cursor !== b.at.cursor;
    }
    render();
    if (g) select(g.from, g.to, { focusGroup: true });
    // Opened at lines (an address): picked now if they were not yet; what the person picked meanwhile stays.
    else if (b.goto && !b.sel) pickGoto();
    else paintWhy();
}

/* ---------- Earlier versions ---------- */

/** Versions asked a page at a time: the program counts commits (the steps of one never apart). */
const HISTORY_PAGE = 10;

/**
 * The lines picked, their past (blame.history), a page at a time: the first page once the tab shows them, the next as
 * the list's end comes into view (more). A ticket kept too long is made again by blame.file, unseen; a file that has
 * changed meanwhile is blamed again at the same lines.
 */
async function loadHistory({ more = false } = {}) {
    const b = state.blame;
    const d = b.doc;
    if (!d?.ticket || !b.sel) return;
    const key = `${b.seq}:${b.sel.from}-${b.sel.to}`;
    if (!more && b.hist?.key === key) return;
    if (more && (b.hist?.key !== key || !b.hist.next || b.hist.loading)) return;
    if (!more) {
        b.hist = { key, versions: [], next: null, head: undefined, indexing: null, loading: true, error: null, t0: performance.now(), firstMs: null };
        bodyHeights.clear();
    }
    const h = b.hist;
    h.loading = true;
    if (more) paintWhy();
    const ask = () => serve('blame.history', { ticket: b.doc.ticket, from: b.sel.from, to: b.sel.to, limit: HISTORY_PAGE, ...(more ? { before: h.next } : {}) });
    let r = await ask();
    if (!r.ok && r.code === -32002 && b.hist === h && (await renewTicket())) r = await ask();
    if (b.hist !== h) return;
    // The file changed on the disk since it was blamed: its past would be of other lines. Blamed again at the same lines,
    // this tab still open, and said so once.
    if (!r.ok && r.code === -32007) return blameAgain();
    h.loading = false;
    if (!r.ok) {
        if (r.code === -32002) return;
        h.error = r.code === 'old_program' || r.code === -32601 ? 'Earlier versions need a newer KeepPlain: restart the app after it updates, or run keepplain update.' : `Could not read the lines’ past: ${friendly(r.error, r.code)}`;
        return paintWhy();
    }
    h.versions.push(...r.result.versions);
    h.next = r.result.next;
    h.head = r.result.head;
    h.indexing = r.result.indexing;
    h.index = r.result.index ?? null;
    paintWhy();
    // How long the first page took: kept in the state for the checks, not said in the console.
    if (h.firstMs === null) h.firstMs = Math.round(performance.now() - h.t0);
}

/**
 * A new ticket for the file as it is shown (blame.file again, the same part): kept when git gives the same lines;
 * when the file changed since, Blame shows it again, at the lines picked, with Earlier versions still open.
 */
async function renewTicket() {
    const b = state.blame;
    const d = b.doc;
    const r = await serve('blame.file', { file: b.file, ...(b.part ? { from: b.part.from, to: b.part.to } : {}) });
    if (!r.ok || b.doc !== d) return false;
    const lines = r.result.lines ?? [];
    if (lines.length === d.lines.length && lines.every((l, i) => l.text === d.lines[i].text)) {
        d.ticket = r.result.ticket;
        return true;
    }
    blameAgain();
    return false;
}

/** The file as it is on the disk now, blamed again at the lines picked (the tab open stays), and said so once. */
function blameAgain() {
    const b = state.blame;
    if (!b.file) return;
    const d = b.doc;
    const texts = b.sel && d ? d.lines.slice(indexOf(d, b.sel.from), indexOf(d, b.sel.to) + 1).map((l) => l.text) : null;
    openBlame(b.file, { back: b.back, part: b.part, editor: b.editor, goto: b.sel ? { ...b.sel } : null, again: texts?.length ? { ...b.sel, texts } : true });
}

/** The version the keys are on ([ and ]): the next or the one before, in view; past the last, the next page. */
function focusVersion(step) {
    const b = state.blame;
    const items = [...(view.el?.querySelectorAll('.why-body li.v') ?? [])];
    if (!items.length) return;
    const at = items.findIndex((li) => li.dataset.v === b.histFocus);
    const next = Math.max(0, Math.min(items.length - 1, at < 0 ? (step > 0 ? 0 : items.length - 1) : at + step));
    if (at === items.length - 1 && step > 0) loadHistory({ more: true });
    b.histFocus = items[next].dataset.v;
    for (const li of items) li.classList.toggle('focus', li === items[next]);
    items[next].scrollIntoView({ block: 'nearest' });
    items[next].focus({ preventScroll: true });
}

/**
 * A version of Earlier versions opened or folded: the ones opened are the list's (hist.open), kept as more pages come
 * and as the panel is drawn again; at first only the newest is.
 */
function toggleVersion(key) {
    const h = state.blame.hist;
    if (!h || !key) return;
    const open = new Set(versionsOpen(h));
    if (open.has(key)) open.delete(key);
    else open.add(key);
    h.open = open;
    paintWhy();
    view.el?.querySelector(`.why-body li.v[data-v="${CSS.escape(key)}"] .v-row`)?.focus({ preventScroll: true });
}

/** Why or Earlier versions, kept for the lines picked next. */
function setTab(tab) {
    const b = state.blame;
    if (tab !== 'why' && tab !== 'history') return;
    b.tab = tab;
    b.histFocus = null;
    paintWhy();
    view.el?.querySelector(`.why .tabs [data-tab="${tab}"]`)?.focus({ preventScroll: true });
}

let bodyWatch = null;
/** How tall a version's body was when it was taken out of the page, by its key: its place kept while it is out. */
const bodyHeights = new Map();
/**
 * Each version's body (its change, who wrote it) put in the page as it comes within a screen or so of the view, and
 * taken out again as it goes further (its height kept): a past of many versions stays a few hundred nodes.
 */
function watchBodies(why) {
    bodyWatch?.disconnect();
    const b = state.blame;
    const list = why.querySelector('.why-body');
    const fill = (el, v) => {
        el.innerHTML = versionBodyHtml(b.file, v, { keptSince: b.doc.keptSince, index: b.hist?.index ?? null, all: b.histAll });
        el.dataset.filled = '1';
        el.style.minHeight = '';
        fitAsks(el);
    };
    const empty = (el) => {
        bodyHeights.set(el.dataset.v, el.offsetHeight);
        el.style.minHeight = `${el.offsetHeight}px`;
        el.innerHTML = '';
        delete el.dataset.filled;
    };
    const bodies = [...why.querySelectorAll('.v-body[data-v]')];
    for (const el of bodies) if (bodyHeights.has(el.dataset.v)) el.style.minHeight = `${bodyHeights.get(el.dataset.v)}px`;
    if (typeof IntersectionObserver === 'undefined') {
        for (const el of bodies) fill(el, b.hist.versions.find((v) => v.key === el.dataset.v));
        return;
    }
    bodyWatch = new IntersectionObserver((seen) => {
        for (const s of seen) {
            const v = b.hist?.versions.find((x) => x.key === s.target.dataset.v);
            if (!v) continue;
            if (s.isIntersecting && !s.target.dataset.filled) fill(s.target, v);
            else if (!s.isIntersecting && s.target.dataset.filled) empty(s.target);
        }
    }, { root: list, rootMargin: '1200px 0px 1200px 0px' });
    for (const el of bodies) bodyWatch.observe(el);
}

/** Requests shown whole ("Show full prompt"), by their edit: kept while the panel is drawn again, for this visit. */
const askFull = new Set();

/** Each request in $root: whole if the person asked so; cut to its start with the button, only where it goes past it. */
function fitAsks(root) {
    for (const fig of root.querySelectorAll('.ask[data-ask]')) {
        const more = fig.querySelector('.ask-more');
        const quote = fig.querySelector('blockquote');
        if (!more || !quote) continue;
        const word = more.dataset.word ?? (more.dataset.word = more.textContent);
        const full = askFull.has(fig.dataset.ask);
        fig.classList.toggle('full', full);
        const cut = !full && quote.scrollHeight > quote.clientHeight + 1;
        fig.classList.toggle('cut', cut);
        more.hidden = !full && !cut;
        more.textContent = full ? 'Show less' : word;
    }
}

let histWatch = null;
/** The list's end in view: the next page asked (the list holds what was read, a page of commits at a time). */
function watchHistoryEnd(why) {
    histWatch?.disconnect();
    const more = why.querySelector('.v-more');
    if (!more || typeof IntersectionObserver === 'undefined') return;
    histWatch = new IntersectionObserver((seen) => {
        if (seen.some((s) => s.isIntersecting)) loadHistory({ more: true });
    }, { root: why.querySelector('.why-body'), rootMargin: '0px 0px 400px 0px' });
    histWatch.observe(more);
}

/** A file Blame opened, put first in "Opened in Blame" where the list is kept (main): the others stay. */
async function rememberOpened(file) {
    const b = state.blame;
    b.opened = [file, ...b.opened.filter((f) => !same(f, file))].slice(0, 20);
    const kept = await call('setBlameOpened', { add: file });
    if (Array.isArray(kept)) b.opened = kept;
}

/** "Opened in Blame" as kept, of those still on the disk (the main process looks): read as Blame and its picker open. */
async function loadOpened() {
    const kept = await call('blameOpened');
    if (Array.isArray(kept)) state.blame.opened = kept;
}

/* ---------- the code, kept across renders ---------- */

/** The groups, labels and lines' places for the doc and mode as they are now. */
function rebuild() {
    const b = state.blame;
    const doc = b.doc;
    if (!doc) return;
    view.groups = groupsOf(doc, b.mode);
    view.byLine = new Array(doc.lines.length);
    for (const g of view.groups) for (let k = g.first; k <= g.first + (g.to - g.from); k++) view.byLine[k] = g;
    view.labels = new Map();
    view.now = Date.now();
    if (view.code.length !== doc.lines.length || view.codeOf !== doc.lines) {
        view.code = new Array(doc.lines.length);
        view.codeOf = doc.lines;
        view.cols = doc.lines.reduce((m, l) => Math.max(m, String(l.text).replace(/\t/g, '    ').length), 0);
    }
    if (b.focus >= view.groups.length) b.focus = -1;
    if (view.el) {
        view.drawn = null;
        draw();
        paintRows();
        paintContext();
        paintSummary();
    }
}

const labelFor = (g) => {
    let lb = view.labels.get(g.i);
    if (!lb) view.labels.set(g.i, (lb = labelOf(state.blame.doc, g, { mode: state.blame.mode, now: view.now })));
    return lb;
};

/**
 * One line of the code with its gutter: on the run's first line only its mark and the time (the owner: the gutter as
 * narrow as that); the run's lines joined by its coloured line (blame.css). What the run is in words: the title
 * (gutterTitle), the bar's legend above the code and the panel.
 */
function rowHtml(k) {
    const doc = state.blame.doc;
    const line = doc.lines[k];
    const g = view.byLine[k];
    const lb = labelFor(g);
    const first = line.n === g.from;
    const mode = state.blame.mode;
    let gut;
    if (first) {
        const title = gutterTitle(lb, g, mode);
        gut = `<button class="g" type="button" tabindex="-1" data-g="${g.i}" title="${esc(title)}" aria-label="${esc(`Lines ${g.from}–${g.to}: ${title}`)}">${lb.mark}<span class="when">${lb.ago ?? lb.when}</span></button>`;
    } else gut = `<span class="g" aria-hidden="true">${repeatedMark(k)}</span>`;
    // Prose (a LICENSE, notes, a lock file) is not code: its "and" and "is" stay plain.
    view.code[k] ??= (PLAIN.test(doc.file) ? esc(line.text) : highlight(line.text)) || ' ';

    return `<div class="r ${lb.cls}${first ? ' first' : ''}" data-n="${line.n}" data-k="${k}" data-g="${g.i}">${gut}<span class="n">${line.n}</span><code class="c">${view.code[k]}</code></div>`;
}

/** A line its edit wrote at several places alike: a small mark in the gutter (the panel says it whole). */
function repeatedMark(k) {
    const le = state.blame.doc.lineEdits?.[k];
    return state.blame.mode !== 'git' && le?.match === 'repeated' ? '<span class="rep" title="This edit wrote this text at several places alike: this line is one of them">≈</span>' : '';
}

/** The body: the bar and the switch, the keys, the code with its map, the panel. Built once a file is shown. */
function buildBody() {
    const el = document.createElement('div');
    el.className = 'bl-body';
    el.innerHTML = `<div class="bl-tools"><div class="bl-sum"></div><button class="btn ghost sm bl-show-why" type="button" data-action="bl-show-why" title="Show the panel (Enter on a line)" hidden>${icon('panel', 'sm')}Show the panel</button><span class="bl-keys-at"><button class="btn ghost icon sm bl-keys" type="button" data-action="bl-keys" title="Keys (?)" aria-label="Keys" aria-haspopup="dialog">?</button></span><div class="pills" role="group" aria-label="Gutter">${[['git', 'git blame'], ['sessions', 'KeepPlain']].map(([m, l]) => `<button type="button" data-action="bl-mode" data-mode="${m}">${l}</button>`).join('')}</div></div>
        <div class="bl-layout closed">
            <div class="codecard">
                <div class="bl-code" tabindex="-1" data-scroll aria-label="The file’s lines"><div class="rows"><div class="rows-in"></div></div></div>
                <div class="ctx" role="button" tabindex="-1"></div>
            </div>
            <div class="why-grip" role="separator" aria-orientation="vertical" aria-label="Width of the panel" tabindex="0" title="Drag to widen or narrow the panel (← →); double-click: its usual width"></div>
            <aside class="why" aria-label="Why these lines are here"></aside>
        </div>`;
    const code = el.querySelector('.bl-code');
    code.addEventListener('scroll', () => {
        state.blame.scrollTop = code.scrollTop;
        draw();
        paintContext();
    }, { passive: true });
    code.addEventListener('mousedown', onMouseDown);
    code.addEventListener('mouseover', onMouseOver);
    code.addEventListener('click', onCodeClick);
    el.querySelector('.ctx').addEventListener('click', (ev) => focusGroup(Number(ev.currentTarget.dataset.g), { open: true }));
    wireGrip(el);
    new ResizeObserver(() => {
        draw();
        paintContext();
    }).observe(code);
    view.el = el;
    view.drawn = null;
    keepElement('bl-body', el);

    return el;
}

/**
 * The panel's width the person chose (room.js, kept across restarts), as much of it as the layout leaves the code; none
 * chosen: the stylesheet's (400 px, 360 px at 1280 and below). Beside the code only: below 1100 px it comes over it.
 */
function fitWhy() {
    const lay = view.el?.querySelector('.bl-layout');
    if (!lay) return;
    const want = room.whyWidth;
    if (want === null || window.innerWidth <= 1100) lay.style.removeProperty('--why-w');
    else lay.style.setProperty('--why-w', `${whyWidth(want, lay.clientWidth)}px`);
}

/** The grip between the code and the panel: dragged, or ← → on it (Home or a double-click: the usual width). */
function wireGrip(el) {
    const grip = el.querySelector('.why-grip');
    const lay = el.querySelector('.bl-layout');
    const now = () => el.querySelector('.why')?.getBoundingClientRect().width || WHY_W.def;
    const keep = (w) => {
        room.whyWidth = w === null ? null : whyWidth(w, lay.clientWidth);
        fitWhy();
    };
    grip.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        grip.setPointerCapture(ev.pointerId);
        grip.classList.add('on');
        const right = lay.getBoundingClientRect().right;
        const move = (m) => lay.style.setProperty('--why-w', `${whyWidth(right - m.clientX, lay.clientWidth)}px`);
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
        const step = ev.key === 'ArrowLeft' ? WHY_W.step : ev.key === 'ArrowRight' ? -WHY_W.step : 0;
        if (ev.key === 'Home') keep(null);
        else if (step) keep(now() + step);
        else return;
        ev.preventDefault();
        ev.stopPropagation();
    });
    new ResizeObserver(() => fitWhy()).observe(lay);
}

/** The keys, under their "?" button (and the ? key): shown or hidden; Esc or a click elsewhere hides them. */

/**
 * Where the person is in Blame, as keys (the history's step): the file, its part of a long one, the lines picked, the
 * panel's tab and its scroll. A session's trail names its crumbs from it ({file, from, to}).
 */
function placeOfBlame() {
    const b = state.blame;
    if (!b.file) return { key: '', file: null };
    const whyAt = view.el?.querySelector('.why-body')?.scrollTop ?? b.whyAt ?? 0;
    return { key: b.file, file: b.file, part: b.part ?? null, from: b.sel?.from ?? null, to: b.sel?.to ?? null, tab: b.tab, whyAt };
}

/**
 * A step of the history back (or forward) to Blame at place $p: the file shown as it was left (its lines, tab and the
 * panel's scroll, kept in state.blame while it is the same file), or that file opened again at its lines, or the lists.
 */
function restoreBlame(p) {
    const b = state.blame;
    if (!p?.file) return emptyFile();
    if (b.file && same(b.file, p.file) && same(String(b.part?.from ?? ''), String(p.part?.from ?? ''))) {
        b.tab = p.tab ?? b.tab;
        b.whyAt = p.whyAt ?? 0;
        b.returning = true;
        if (p.from === null) b.sel = null;
        else if (b.sel?.from !== p.from || b.sel?.to !== p.to) b.goto = { from: p.from, to: p.to };
        return;
    }
    b.tab = p.tab ?? b.tab;
    openBlame(p.file, { part: p.part, goto: p.from ? { from: p.from, to: p.to } : null, shown: false });
}

/** The panel closed with its cross: the code gets its room; a line picked or Enter on a run opens it again. */
function shutWhy() {
    const b = state.blame;
    b.whyShut = true;
    paintWhy();
    const g = view.groups[b.focus]?.i ?? view.byLine[indexOf(b.doc, b.sel?.from ?? b.doc.lines[0]?.n ?? 1)]?.i;
    if (g !== undefined) view.el?.querySelector(`.rows-in .g[data-g="${g}"]`)?.focus({ preventScroll: true });
}

/** The lines in view drawn (and OVERSCAN more), the rest as space above and below: a 10,000-line file keeps ~100 rows. */
function draw() {
    const el = view.el;
    const doc = state.blame.doc;
    if (!el || !doc || !el.isConnected) return;
    const code = el.querySelector('.bl-code');
    const rows = el.querySelector('.rows');
    const inner = el.querySelector('.rows-in');
    const total = doc.lines.length;
    const offsets = { length: total + 1 };
    // Every row is ROW high: the offsets are k × ROW, given as a view visibleRange reads (offsets[k]).
    const at = new Proxy(offsets, { get: (t, p) => (p === 'length' ? total + 1 : Number(p) * ROW) });
    const top = code.scrollTop - 6;
    const { start, end } = total ? visibleRange(at, top, top + code.clientHeight, OVERSCAN * ROW) : { start: 0, end: 0 };
    rows.style.height = `${total * ROW}px`;
    rows.style.minWidth = `calc(var(--gw) + 56px + ${view.cols}ch + 34px)`;
    inner.style.transform = `translateY(${start * ROW}px)`;
    const was = view.drawn;
    if (was?.start === start && was?.end === end) return;
    // The focus on a run's words (the keys) goes with it when its row is drawn again.
    const focused = document.activeElement?.closest?.('.rows-in .g') ? Number(document.activeElement.dataset.g) : null;
    let html = '';
    for (let k = start; k < end; k++) html += rowHtml(k);
    inner.innerHTML = html;
    view.drawn = { start, end };
    paintRows();
    if (focused !== null) inner.querySelector(`.r .g[data-g="${focused}"]`)?.focus({ preventScroll: true });
}

/** The rows drawn, as the selection, the keys' focus and what the bar shows say. */
function paintRows() {
    const el = view.el;
    const b = state.blame;
    const doc = b.doc;
    if (!el || !doc) return;
    const sel = b.sel;
    const units = new Set();
    if (sel && doc.lineEdits) for (let k = indexOf(doc, sel.from); k <= indexOf(doc, sel.to); k++) units.add(view.byLine[k]?.owner.unit);
    const fg = view.groups[b.focus];
    let any = false;
    for (const r of el.querySelectorAll('.rows-in .r')) {
        const k = Number(r.dataset.k);
        const nn = Number(r.dataset.n);
        const g = view.byLine[k];
        const inSel = Boolean(sel) && nn >= sel.from && nn <= sel.to;
        r.classList.toggle('sel', inSel);
        r.classList.toggle('ed', Boolean(sel) && units.size === 1 && !inSel && units.has(g.owner.unit));
        const kf = Boolean(fg) && nn >= fg.from && nn <= fg.to;
        r.classList.toggle('kf', kf);
        r.classList.toggle('kf1', kf && nn === fg.from);
        r.classList.toggle('kf2', kf && nn === fg.to);
        const hl = Boolean(b.on) && doc.lineEdits && isOf(doc, k, b.on);
        r.classList.toggle('hl', hl);
        any ||= hl;
    }
    el.querySelector('.bl-code').classList.toggle('dim', Boolean(b.on));
    // One stop of Tab in the gutter (a roving tabindex): the run the keys are on, else the first drawn; J and K move
    // within it.
    const runs = [...el.querySelectorAll('.rows-in button.g')];
    const stop = runs.find((x) => Number(x.dataset.g) === fg?.i) ?? runs[0];
    for (const x of runs) x.tabIndex = x === stop ? 0 : -1;
}

/** The label of the run the view's top is inside, kept at the top of the gutter. */
function paintContext() {
    const el = view.el;
    const doc = state.blame.doc;
    if (!el || !doc || !view.groups.length) return;
    const code = el.querySelector('.bl-code');
    const k = Math.min(doc.lines.length - 1, Math.floor(Math.max(0, code.scrollTop - 6) / ROW));
    const g = view.byLine[k];
    const nn = doc.lines[k].n;
    const ctx = el.querySelector('.ctx');
    if (g && g.from < nn && g.to > nn + 1) {
        const lb = labelFor(g);
        ctx.className = `ctx on ${lb.cls}`;
        // The run's mark and time, its first line out of view above (its words: the title).
        ctx.innerHTML = `${lb.mark}<span class="when">${lb.ago ?? lb.when}</span>`;
        ctx.dataset.g = g.i;
        ctx.title = `Lines ${g.from}–${g.to} (from line ${g.from.toLocaleString('en-US')}, above): ${gutterTitle(lb, g, state.blame.mode)}`;
    } else ctx.className = 'ctx';
}

/** The bar of who wrote what, and the switch between KeepPlain's gutter and git's. */
function paintSummary() {
    const el = view.el;
    const b = state.blame;
    if (!el || !b.doc) return;
    const sum = el.querySelector('.bl-sum');
    sum.innerHTML = summaryHtml(b.doc, { on: b.on?.startsWith('k:') ? b.on : null });
    for (const s of sum.querySelectorAll('[data-grow]')) s.style.flexGrow = s.dataset.grow;
    for (const p of el.querySelectorAll('.pills button')) {
        p.classList.toggle('on', p.dataset.mode === b.mode);
        p.disabled = p.dataset.mode === 'sessions' && Boolean(b.editsError);
    }
}

/** The panel: why the selected lines are there, or, nothing selected, who wrote the file. */
function paintWhy() {
    const el = view.el;
    const b = state.blame;
    if (!el || !b.doc) return;
    const why = el.querySelector('.why');
    const lay = el.querySelector('.bl-layout');
    lay.classList.toggle('shut', Boolean(b.whyShut));
    lay.classList.toggle('closed', !b.sel || Boolean(b.whyShut));
    el.querySelector('.bl-show-why').hidden = !b.whyShut;
    if (!b.sel) {
        delete why.dataset.sel;
        const body = b.doc.lineEdits ? ownersHtml(b.doc, { on: b.on && !b.on.startsWith('k:') ? b.on : null, now: view.now }) : stepsHtml();
        why.innerHTML = `<div class="why-head"><div class="tabs"><span class="tab on">This file</span></div><button class="btn ghost icon sm" type="button" data-action="bl-close" title="Close the panel (Enter on a line opens it)" aria-label="Close the panel">${icon('x', 'sm')}</button></div><div class="why-body">${body}</div>`;
        for (const i of why.querySelectorAll('[data-width]')) i.style.width = `${i.dataset.width}%`;
        return;
    }
    const scroll = why.querySelector('.why-body')?.scrollTop ?? 0;
    const history = b.tab === 'history';
    const shown = `${b.sel.from}-${b.sel.to}-${b.mode}-${Boolean(b.doc.lineEdits)}-${b.tab}`;
    const same_ = why.dataset.sel === shown;
    why.dataset.sel = shown;
    // Earlier versions of the lines picked (blame.history), beside Why; asked once the tab shows.
    const h = b.hist?.key === `${b.seq}:${b.sel.from}-${b.sel.to}` ? b.hist : null;
    const count = h && h.versions.length ? `<span class="count">${h.versions.length}${h.next ? '+' : ''}</span>` : '';
    const tab = (id, label) => `<button type="button" role="tab" class="tab${b.tab === id ? ' on' : ''}" data-action="bl-tab" data-tab="${id}" aria-selected="${b.tab === id}" title="${id === 'why' ? 'Why these lines are here' : 'Earlier versions of these lines'} (H)">${label}</button>`;
    const body = history
        ? versionsHtml(b.file, h ?? { versions: [], loading: true, next: null }, b.sel, { keptSince: b.doc.keptSince, all: b.histAll, focus: b.histFocus, lazy: true })
        : whyHtml(b.doc, b.sel, { now: view.now, all: b.histAll });
    why.innerHTML = `<div class="why-head"><div class="tabs" role="tablist">${tab('why', 'Why')}${tab('history', `Earlier versions${count}`)}</div><button class="btn ghost icon sm" type="button" data-action="bl-close" title="Close the panel (Enter on a line opens it)" aria-label="Close the panel">${icon('x', 'sm')}</button></div><div class="why-body">${body}</div>`;
    fitAsks(why);
    if (same_) why.querySelector('.why-body').scrollTop = scroll;
    if (history) {
        if (!h) loadHistory();
        watchBodies(why);
        watchHistoryEnd(why);
        return;
    }
    // The diff in view: its first marked line.
    const here = why.querySelector('.diff .here');
    if (here && !same_) {
        const pre = here.closest('pre');
        pre.scrollTop = Math.max(0, here.offsetTop - pre.offsetTop - 24);
    }
}

/** Before the second step answered: what is done and what is being asked. */
function stepsHtml() {
    const b = state.blame;
    const commits = Object.keys(b.doc.commits).length;
    const step = (state_, text, dim) => `<li class="${state_}"><span class="st">${state_ === 'done' ? icon('check', 'sm') : state_ === 'now' ? '<span class="spinner"></span>' : '<span class="ring"></span>'}</span><span>${text}${dim ? `<span class="dim">${dim}</span>` : ''}</span></li>`;
    if (b.editsError) {
        return `<ul class="steps">${step('done', 'git blame', `${plural(b.doc.lines.length, 'line')}, ${plural(commits, 'commit')}`)}${step('', 'The agent’s edit behind each line', 'not asked: see above')}</ul>`;
    }

    return `<ul class="steps">${step('done', 'git blame', `${plural(b.doc.lines.length, 'line')}, ${plural(commits, 'commit')}${b.times?.file ? ` · ${(b.times.file / 1000).toFixed(1)} s` : ''}`)}
        ${step('now', 'Commits and edits looked up in this computer’s index', 'the sessions behind each commit, and the edits of the file since')}
        ${step('', 'The request behind each edit')}</ul>
        <p class="small faint mt-s">The code is shown as soon as git answers; the gutter fills in as the index answers.</p>`;
}

/* ---------- selecting, the keys' focus, scrolling ---------- */

/** How often at most the file shown is asked after (checkChanged). */
const CHANGED_CHECK_MS = 3000;
let changedAsked = 0;

/**
 * Whether the file shown changed on the disk since Blame read it: blame.edits asked again with its ticket (the same
 * answer, and changed true once the file is not as read), when the window comes back into focus and when a line is
 * picked, at most every CHANGED_CHECK_MS. A changed file is said above the code (diskNote), with Blame again.
 */
async function checkChanged() {
    const b = state.blame;
    const d = b.doc;
    if (state.view !== 'blame' || !d?.lineEdits || d.changed || !d.ticket || Date.now() - changedAsked < CHANGED_CHECK_MS) return;
    changedAsked = Date.now();
    const r = await serve('blame.edits', { ticket: d.ticket });
    if (b.doc !== d || !r.ok || r.result?.changed !== true) return;
    d.changed = true;
    render();
}
window.addEventListener('focus', () => checkChanged());

function select(from, to, { scroll = true, focusGroup: withFocus = true, open = true } = {}) {
    const b = state.blame;
    if (!b.doc) return;
    checkChanged();
    // Lines picked open the panel again; J and K with it closed move the pick and leave it closed.
    if (open) b.whyShut = false;
    b.sel = { from: Math.min(from, to), to: Math.max(from, to) };
    if (withFocus) b.focus = view.byLine[indexOf(b.doc, b.sel.from)]?.i ?? -1;
    paintRows();
    paintWhy();
    if (scroll) reveal(b.sel.from, b.sel.to);
}

function clearSelection() {
    state.blame.sel = null;
    paintRows();
    paintWhy();
}

/** The lines in view: in the middle of the code, or, on a narrow window with the sheet up, in the part above it. */
function reveal(from, to = from) {
    const code = view.el?.querySelector('.bl-code');
    const doc = state.blame.doc;
    if (!code || !doc) return;
    const narrow = window.innerWidth <= 700 && state.blame.sel;
    const height = narrow ? code.clientHeight * 0.34 : code.clientHeight;
    const top = indexOf(doc, from) * ROW + 6;
    const h = (to - from + 1) * ROW;
    if (!narrow && top >= code.scrollTop + 34 && top + Math.min(h, height * 0.6) <= code.scrollTop + height - 20) return;
    const target = narrow ? top - 40 : top - Math.max(40, (height - Math.min(h, height * 0.7)) / 2.4);
    code.scrollTop = Math.max(0, target);
    draw();
    paintContext();
}

/** The keys on run $i (J, K): framed and in view; with the panel open, the panel follows it. */
function focusGroup(i, { open = false } = {}) {
    const b = state.blame;
    if (!view.groups.length) return;
    b.focus = Math.max(0, Math.min(view.groups.length - 1, i));
    const g = view.groups[b.focus];
    if (open || b.sel) select(g.from, g.to, { focusGroup: false, open });
    else {
        paintRows();
        reveal(g.from, g.to);
    }
    view.el?.querySelector(`.rows-in .g[data-g="${g.i}"]`)?.focus({ preventScroll: true });
}

/** The run whose lines are the first in view: where J and K start when no run has the keys. */
function groupInView() {
    const code = view.el?.querySelector('.bl-code');
    const k = Math.floor(Math.max(0, (code?.scrollTop ?? 0) - 6) / ROW);

    return view.byLine[Math.min(k, view.byLine.length - 1)]?.i ?? 0;
}

let drag = null;
window.addEventListener('mouseup', () => (drag = null));

/** A press on the lines' numbers: a range from there (Shift: from the last line picked), as far as the mouse goes. */
function onMouseDown(ev) {
    const row = ev.target.closest('.r');
    // Shift + a press on the code: the range the hint promises, not the browser's text selection to there.
    if (row && ev.shiftKey && ev.button === 0 && ev.target.closest('.c') && state.blame.anchor) {
        ev.preventDefault();
        return;
    }
    if (!row || !ev.target.closest('.n') || ev.button !== 0) return;
    ev.preventDefault();
    const nn = Number(row.dataset.n);
    drag = ev.shiftKey && state.blame.anchor ? state.blame.anchor : nn;
    state.blame.anchor = drag;
    select(drag, nn, { scroll: false });
}

function onMouseOver(ev) {
    if (!drag) return;
    const row = ev.target.closest('.r');
    if (row) select(drag, Number(row.dataset.n), { scroll: false });
}

/** A click on a run's words opens the whole edit; on a line of code, that line (Shift: the range to it). */
function onCodeClick(ev) {
    const row = ev.target.closest('.r');
    if (!row) return;
    const b = state.blame;
    const g = view.groups[Number(row.dataset.g)];
    if (ev.target.closest('.g')) {
        b.anchor = g.from;
        focusGroup(g.i, { open: true });
        return;
    }
    if (ev.target.closest('.c')) {
        const nn = Number(row.dataset.n);
        if (ev.shiftKey && b.anchor) {
            // A range: whatever text the browser picked on the way is not what was meant.
            window.getSelection?.()?.removeAllRanges();
            select(b.anchor, nn, { scroll: false });
            return;
        }
        // Text picked with the mouse (to copy): left as it is.
        if (String(window.getSelection?.() ?? '').length) return;
        b.anchor = nn;
        select(nn, nn, { scroll: false });
    }
}

/* ---------- the file picker (Ctrl P), and the same on the empty page ---------- */

/** The picker's sources, asked once a visit (the recent files again each time it opens: an agent may have edited more). */
async function loadPicker({ fresh = false } = {}) {
    if (picker.loading) return;
    picker.loading = true;
    // Said at once: the lists and the projects come in a few seconds on a big index.
    drawPicker();
    const [recent, projects] = await Promise.all([
        fresh || !picker.recent ? serve('changes.recent', { limit: 30 }) : null,
        picker.projects ? null : serve('sessions.projects'),
    ]);
    if (recent) picker.recent = recent.ok ? recent.result.files : (picker.recent ?? []);
    if (projects) picker.projects = projects.ok ? projects.result.projects.filter((p) => p.here && p.root) : [];
    picker.recentError = recent && !recent.ok ? recent : null;
    // The index is a newer version's (-32008): said as every screen says it, not as no file and no project (minor 9).
    if (recent || projects) picker.newer = [recent, projects].some((r) => r && isNewer(r));
    picker.loading = false;
    picker.project ??= projectNow();
    // The chosen project's recent files asked each time the lists open (an index run reads more meanwhile).
    await Promise.all([loadFiles(picker.project), loadRecentOf(picker.project, { fresh: true })]);
    drawPicker();
}

/**
 * The places the picker lists files of: the open file's own folder first (git's root of the file: a project of the
 * index may be another checkout of the same repository, elsewhere on this computer: then this one is listed apart),
 * then the index's projects on this computer. [{key, name, root, title}]
 */
function places() {
    const ps = (picker.projects ?? []).map((p) => ({ key: p.key, name: p.name ?? p.root, root: p.root, title: p.root }));
    const doc = state.blame.doc;
    if (!doc?.root) return ps;
    const same_ = ps.find((p) => same(p.root, doc.root));
    if (same_) return [same_, ...ps.filter((p) => p !== same_)];
    const of = ps.find((p) => p.key === doc.project);
    const name = of?.name ?? String(doc.root).replace(/\\/g, '/').split('/').filter(Boolean).at(-1);

    return [{ key: `dir:${doc.root}`, name: of ? `${name} (this file’s folder)` : name, root: doc.root, title: doc.root }, ...ps];
}

/**
 * The place the picker opens on: the open file's folder; else the project of the file opened here last; else the one
 * agents changed a file of last; else the last active.
 */
function projectNow() {
    const ps = places();
    if (state.blame.doc?.root) return ps[0]?.key ?? null;
    const under = (file) => ps.filter((p) => norm(file).startsWith(`${norm(p.root)}/`)).sort((a, b) => b.root.length - a.root.length)[0];
    const last = state.blame.opened[0] ? under(state.blame.opened[0]) : null;
    if (last) return last.key;
    const latest = (picker.recent ?? []).map((r) => (r.file ? under(r.file) : null)).find(Boolean);

    return latest?.key ?? ps[0]?.key ?? null;
}

/**
 * What agents changed lately in a place the picker lists (changes.recent of its project), kept by its key: null while it
 * is asked. A file's own folder that is not an index project (dir:…) goes by the file's project, else by the files of
 * the general list under its folder. fresh: asked again (the palette opened: an agent may have edited more).
 */
async function loadRecentOf(key, { fresh = false } = {}) {
    if (!key || (picker.recentOf.has(key) && !fresh)) return;
    const place = places().find((x) => x.key === key);
    const project = key.startsWith('dir:') ? (state.blame.doc?.project ?? null) : key;
    if (!project) {
        picker.recentOf.set(key, (picker.recent ?? []).filter((r) => r.file && norm(r.file).startsWith(`${norm(place?.root ?? '')}/`)));
        return;
    }
    if (!picker.recentOf.has(key)) picker.recentOf.set(key, null);
    const r = await serve('changes.recent', { project, limit: 30 });
    picker.recentOf.set(key, r.ok ? r.result.files : []);
}

/** A place's files (git ls-files of its folder), kept by its folder. */
async function loadFiles(key) {
    const p = places().find((x) => x.key === key);
    if (!p || picker.files.has(norm(p.root))) return;
    picker.files.set(norm(p.root), { files: [], loading: true });
    const r = await call('projectFiles', { root: p.root });
    picker.files.set(norm(p.root), { files: r?.ok ? r.result.files : [], more: r?.ok ? r.result.more : 0, error: r?.ok ? null : (r?.error ?? 'git did not answer') });
}

/** The other places' files, for what is typed and not found in the place listed: asked once, a few at a time. */
async function loadOthers() {
    if (picker.othersAsked) return;
    picker.othersAsked = true;
    const rest = places().filter((p) => !picker.files.has(norm(p.root)));
    for (let k = 0; k < rest.length; k += 4) {
        await Promise.all(rest.slice(k, k + 4).map((p) => loadFiles(p.key)));
        drawPicker();
    }
}

/** The lists for what is typed now, drawn in the picker that has the keys (the palette, or the empty page's). */
function drawPicker() {
    const input = picker.target;
    const list = picker.list;
    if (!input || !list || !input.isConnected) return;
    const all = places();
    const p = all.find((x) => x.key === picker.project);
    const files = p ? picker.files.get(norm(p.root)) : null;
    const query = input.value;
    if (query.trim().length >= 2) loadOthers();
    const others = all.filter((x) => x !== p && !same(x.root, p?.root)).map((x) => ({ name: x.name, root: x.root, files: picker.files.get(norm(x.root))?.files ?? [] }));
    // The chosen place's own recent files first, said whose (its own changes.recent, not the general list's).
    const here = p ? { name: p.name, files: picker.recentOf.has(p.key) ? picker.recentOf.get(p.key) : null } : null;
    const sections = pickSections({ query, recent: picker.recent ?? [], opened: state.blame.opened, files: files?.files ?? [], root: p?.root ?? null, others, indexing: indexState(state.local?.status) === 'going', here });
    picker.items = sections.flatMap((s) => s.items);
    picker.active = Math.min(picker.active, Math.max(0, picker.items.length - 1));
    let i = 0;
    const loading = picker.loading || files?.loading;
    list.innerHTML = picker.items.length || sections.some((s) => s.empty)
        ? sections.map((s) => `<div class="pal-sec">${esc(s.title)}${s.hint ? `<span class="hint">· ${esc(s.hint)}</span>` : ''}</div>${s.items.length ? s.items.map((x) => pickItemHtml(x, i++, picker.active, Date.now())).join('') : s.empty ? `<div class="pal-empty pal-sec-empty">${esc(s.empty)}</div>` : ''}`).join('')
        : `<div class="pal-empty">${loading ? '<span class="spinner"></span> Listing the files…' : picker.newer && !query.trim() ? `${esc(newerIndexWords({ store: 'local.db' }).title)} ${esc(newerIndexWords({ store: 'local.db' }).text)} The files agents changed and your projects come from it.` : query.trim() ? `No file of ${esc(p?.name ?? 'this project')} or of the other projects on this computer matches “${esc(query)}”.` : 'No file was changed by an agent lately, and none was opened here.'}</div>`;
    // Some of it shown (opened here) while the rest is read: said under it.
    if (picker.items.length && picker.loading) list.insertAdjacentHTML('beforeend', '<p class="pal-note pal-loading"><span class="spinner"></span> Reading the files agents changed lately…</p>');
    if (files?.error) list.insertAdjacentHTML('beforeend', `<p class="pal-note">The project’s files could not be listed: ${esc(files.error)}</p>`);
    else if (files?.more) list.insertAdjacentHTML('beforeend', `<p class="pal-note">${files.more.toLocaleString('en-US')} more files are not listed: type more of the name.</p>`);
    input.setAttribute('aria-activedescendant', picker.items.length ? `bl-pal-${picker.active}` : '');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    // The project's choice, where the picker has one.
    const choose = input.closest('.pal, .pick')?.querySelector('select.pal-project');
    if (choose) {
        const ps = placeLabels(all);
        const html = ps.length ? ps.map((x) => `<option value="${esc(x.key)}" title="${esc(x.title)}"${x.key === picker.project ? ' selected' : ''}>${esc(x.label)}</option>`).join('') : picker.projects === null ? '<option>Reading the projects…</option>' : picker.newer ? '<option>No project: the index needs a newer app</option>' : '<option>No project here</option>';
        if (choose.dataset.html !== html) {
            choose.innerHTML = html;
            choose.dataset.html = html;
        }
        choose.disabled = !ps.length;
    }
}

function pickKey(ev) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const count = Math.max(1, picker.items.length);
        picker.active = (picker.active + (ev.key === 'ArrowDown' ? 1 : -1) + count) % count;
        drawPicker();
    } else if (ev.key === 'Enter') {
        ev.preventDefault();
        pickOpen(picker.items[picker.active]);
    } else if (ev.key === 'Escape' && palette.el && !palette.el.hidden) {
        ev.preventDefault();
        closePalette();
    }
}

function pickOpen(x) {
    if (!x) return;
    if (!x.file) return toast('That file is not on this computer: its project’s folder is elsewhere.', 'bad');
    closePalette();
    openBlame(x.file);
}

/** The picker's events, on an input and its list (the palette's, or the empty page's). */
function wirePicker(input, list, choose) {
    input.addEventListener('input', () => {
        picker.target = input;
        picker.list = list;
        picker.active = 0;
        drawPicker();
    });
    input.addEventListener('keydown', pickKey);
    list.addEventListener('mousedown', (ev) => ev.preventDefault());
    list.addEventListener('click', (ev) => {
        const item = ev.target.closest('.pal-item');
        if (item) pickOpen(picker.items[Number(item.dataset.i)]);
        else if (ev.target.closest('[data-pick="system"]')) chooseFile();
    });
    choose?.addEventListener('change', async () => {
        picker.project = choose.value;
        picker.active = 0;
        drawPicker();
        // Its files and what agents changed in it lately: the lists are this project's from now on (the general list
        // asked again too: an index run reads more meanwhile).
        const asked = loadRecentOf(picker.project);
        drawPicker();
        await Promise.all([loadFiles(picker.project), asked, loadPicker({ fresh: true })]);
        drawPicker();
    });
}

/** The palette over the page (Ctrl P): outside the screen's HTML, so a render never draws over what is typed. */
const palette = { el: null };
function openPalette() {
    if (!palette.el) {
        const el = document.createElement('div');
        el.className = 'pal-scrim';
        el.hidden = true;
        el.innerHTML = `<div class="pal" role="dialog" aria-modal="true" aria-label="Go to a file">
            <div class="pal-top">${icon('search')}<input id="bl-pal-input" class="pal-input" type="text" autocomplete="off" spellcheck="false" placeholder="Go to a file…" aria-controls="bl-pal-list" aria-label="File name"><select class="pal-project" aria-label="The project its files are listed from"></select></div>
            <div class="pal-list" id="bl-pal-list" role="listbox" aria-label="Files"></div>
            <div class="pal-foot"><span><span class="kbd">↑</span> <span class="kbd">↓</span> move</span><span><span class="kbd">Enter</span> blame</span><span><span class="kbd">Esc</span> close</span><span class="grow"></span><button class="link small" type="button" data-pick="system">Choose with the system dialog…</button></div></div>`;
        el.addEventListener('mousedown', (ev) => ev.target === el && closePalette());
        el.querySelector('[data-pick="system"]').addEventListener('click', () => chooseFile());
        wirePicker(el.querySelector('input'), el.querySelector('.pal-list'), el.querySelector('select'));
        document.body.append(el);
        palette.el = el;
    }
    palette.returnTo = document.activeElement;
    palette.el.hidden = false;
    const input = palette.el.querySelector('input');
    input.value = '';
    picker.target = input;
    picker.list = palette.el.querySelector('.pal-list');
    picker.active = 0;
    picker.project = projectNow() ?? picker.project;
    drawPicker();
    input.focus();
    loadPicker({ fresh: true });
    // A file opened here and removed from the disk since leaves the list.
    loadOpened().then(drawPicker);
}

function closePalette() {
    if (!palette.el || palette.el.hidden) return;
    palette.el.hidden = true;
    const back = palette.returnTo;
    if (back?.isConnected) back.focus({ preventScroll: true });
    else view.el?.querySelector(`.rows-in .g[data-g="${view.groups[state.blame.focus]?.i ?? 0}"]`)?.focus({ preventScroll: true });
}

/** The empty page's picker, kept across renders (what is typed and its list stay while the index line ticks). */
function pickElement() {
    if (pickElement.el?.isConnected || pickElement.el) return pickElement.el;
    const el = document.createElement('div');
    el.className = 'pick';
    el.innerHTML = `<p class="eyebrow">Blame</p><h1>Which file?</h1>
        <p class="lead">Type a part of its name. Files agents changed lately come first; each line of the file then shows the request and the session behind it. The code stays on this computer.</p>
        <div class="pick-field">${icon('search')}<input id="bl-pick" type="text" autocomplete="off" spellcheck="false" placeholder="A file’s name…" aria-controls="bl-pick-list" aria-label="File name"><span class="kbd">Ctrl P</span></div>
        <div class="pick-where"><label class="faint pick-project">Project: <select class="pal-project" aria-label="The project its files are listed from"></select></label></div><div class="pick-list pal-list" id="bl-pick-list" role="listbox" aria-label="Files"></div>
        <div class="pick-other"><span class="drop-zone">${icon('file', 'sm')}or drop a file on this window</span><button class="link" type="button" data-pick="system">Choose with the system dialog…</button></div>`;
    const input = el.querySelector('input');
    const list = el.querySelector('.pick-list');
    wirePicker(input, list, el.querySelector('select'));
    el.querySelector('[data-pick="system"]').addEventListener('click', () => chooseFile());
    pickElement.el = el;

    return el;
}

async function chooseFile() {
    closePalette();
    const b = state.blame;
    const folder = b.file ? b.file.slice(0, Math.max(b.file.lastIndexOf('/'), b.file.lastIndexOf('\\'))) : state.sessions.folder;
    const r = await call('chooseFile', { folder });
    if (r?.file) openBlame(r.file);
}

/* ---------- the page ---------- */

const ERRORS = {
    not_found: ['This file is not there', 'It may have been moved or deleted since.'],
    folder: ['That is a folder', 'Blame takes one file.'],
    not_git: ['This file is not in a git repository', 'Blame needs git’s history of the file, and its folder is not inside a repository. Nothing was read or sent.'],
    not_in_repository: ['Git does not track this file', 'It is inside a repository, but git has no history of it: it is new and not committed yet, or the repository ignores it.'],
    not_whole: ['That is not a whole path', 'Blame takes a file by its whole path on this computer.'],
    binary: ['This is a binary file', 'Blame shows text files: git has no lines of this one to put to an agent’s edit.'],
};

function headHtml() {
    const b = state.blame;
    const d = b.doc;
    const path = d ? d.file : String(b.file ?? '').replace(/\\/g, '/');
    const parts = path.split('/');
    const name = parts.pop() || 'Blame';
    const project = d ? String(d.root).replace(/\\/g, '/').split('/').filter(Boolean).at(-1) : null;
    const unc = d ? d.lines.filter((l) => l.commit === UNCOMMITTED).length : 0;
    // Opened from a session or a search: the way back to it, a step of the window's history.
    const prev = before(1);
    const back = b.file && (prev?.view === 'session' || prev?.view === 'search') ? `<button class="back" type="button" data-action="bl-back">${icon('back', 'sm')}${prev.view === 'session' ? 'Session' : 'Search'}</button>` : '';
    // A file git does not know (new, or one it ignores): said so in place of "blamed at HEAD" and its lines' count.
    const untracked = untrackedWords(d);
    const sub = d
        ? `<span>${plural(d.lines.length, 'line').replace(/^\d+/, (x) => Number(x).toLocaleString('en-US'))}${b.part ? ` (${b.part.from.toLocaleString('en-US')}–${Math.min(b.part.to, b.part.from + d.lines.length - 1).toLocaleString('en-US')} of ${b.lines?.toLocaleString('en-US') ?? 'more'})` : ''}</span><span class="faint">·</span>${untracked ? `<span class="badge warn bl-untracked" title="${esc(untracked.text)}">${esc(untracked.badge)}</span>` : `<span title="git blame at ${esc(d.rev)}">as of the last commit${unc ? ', with your changes' : ''}</span>${unc ? `<span class="badge warn">${unc.toLocaleString('en-US')} ${unc === 1 ? 'line' : 'lines'} not committed</span>` : ''}`}`
        : b.phase === 'loading' ? '<span class="spinner"></span><span>Reading the file’s history…</span>' : '';
    const actions = b.file
        ? `<button class="btn ghost icon" type="button" title="Blame again" aria-label="Blame again" data-action="bl-reload" ${b.phase === 'loading' ? 'disabled' : ''}>${icon('refresh', 'sm')}</button>
           <button class="btn go-file" type="button" data-action="bl-palette">${icon('search', 'sm')}<span class="lbl">Go to file</span><span class="kbd">Ctrl P</span></button>`
        : '';

    return `${back}<header class="page-head"><div class="grow">
            <p class="crumbs"><button class="link bl-home" type="button" data-action="bl-home" title="Back to the file lists (Esc)">Blame</button><span class="cs">/</span>${project ? `<span class="proj">${esc(project)}</span>` : ''}${parts.map((p, k) => `${k || project ? '<span class="cs">/</span>' : ''}<span>${esc(p)}</span>`).join('')}${parts.length || project ? '<span class="cs">/</span>' : ''}</p>
            <h1 class="breakable">${esc(name)}</h1><div class="bl-sub">${sub}</div></div>
        <div class="head-actions">${actions}</div></header>`;
}


/** The bar of an address from an editor (blame.js, editorNote): where it opened, or that it could not. */
function editorBarHtml() {
    const b = state.blame;
    const note = editorNote(b.editor, b.doc ? (b.lines ?? b.doc.lines.at(-1)?.n ?? 0) : null);
    if (!note) return '';

    return `<div class="from-bar editor-bar${note.kind === 'warn' ? ' warn' : ''}" role="status">${icon(note.kind === 'warn' ? 'alert' : 'blame', 'sm')}<span class="grow">${esc(note.text)}</span></div>`;
}

/** What is said of the site's part of the blame ({kind: bar | info | warn, text}), or null where nothing need be. */
export function teamNote(team) {
    if (!team) return null;
    const host = siteHost();
    if (team.status === 'ok') return team.asked ? { kind: 'bar', text: `Teammates’ sessions: asked ${host} about ${plural(team.asked, 'commit')} that no session here made (their sha, path, title and dates; no code).` } : null;
    const why = {
        signed_out: `your sign-in to ${host} was not accepted: sign in again in Settings.`,
        rate_limited: `${host} asks to wait a minute. Blame again then.`,
        unreachable: `${host} did not answer. The lines of this computer’s sessions are all here.`,
        unsafe_site: `the site’s address is not https, so the sign-in is not sent to it.`,
    }[team.status];

    return why ? { kind: team.status === 'signed_out' ? 'warn' : 'info', text: `Teammates’ sessions were not looked up: ${why}` } : null;
}

/** What is above the code: why the gutter cannot say more (no index), that the edit opened at is not in the file now. */
function notesHtml() {
    const b = state.blame;
    const e = b.editsError;
    let out = editorBarHtml();
    // The file changed on the disk since it was read, or was shown again for it.
    const disk = diskNote(b.doc, b.again);
    if (disk) out += `<div class="from-bar disk-bar${disk.kind === 'warn' ? ' warn' : ''}" role="status">${icon(disk.kind === 'warn' ? 'alert' : 'refresh', 'sm')}<span class="grow">${esc(disk.text)}</span>${disk.action ? `<button class="btn xs" data-action="${disk.action.name}">${esc(disk.action.label)}</button>` : ''}</div>`;
    if (e) {
        if (e.code === -32008) {
            // A newer version's index: the code by git, the lines unanswered, the same words as everywhere.
            const w = indexStateWords(null, { newer: state.local?.status?.newer ?? { store: 'local.db' } });
            out += `<div class="alert warn bl-index-note">${icon('download', 'sm')}<div class="grow"><strong>${esc(w.title)}</strong> <span class="muted">${esc(w.text)} The gutter shows git’s commits until then.</span></div><button class="btn sm" data-action="${w.action[0]}">${esc(w.action[1])}</button></div>`;
        } else if (e.code === -32005) {
            const going = indexState(state.local?.status) === 'going';
            out += `<div class="alert ${going ? 'info' : 'warn'}">${icon('alert', 'sm')}<div class="grow"><strong>${going ? 'Your sessions are being indexed.' : 'Your sessions are not indexed on this computer.'}</strong> <span class="muted">${going ? 'The gutter shows git’s commits until the first indexing is done; then Blame again for the request behind each line.' : 'The gutter shows git’s commits only. The index of your agents’ sessions stays on this computer; with it, each line shows the request and the session behind it.'}</span></div>${going ? '<button class="btn sm" data-action="ix-toggle">See how far it is</button>' : '<button class="btn sm primary" data-action="bl-index">Index my sessions</button>'}</div>`;
        } else out += alertHtml('bad', `The sessions behind these lines could not be looked up: ${e.text}`);
    }
    const d = b.doc;
    // The index turned off (by the person, after it was built): it answers as it was then, not with what came since.
    if (d?.lineEdits && state.local?.status?.enabled === false) {
        out += `<div class="alert info">${icon('alert', 'sm')}<div class="grow"><strong>Your sessions’ index is turned off.</strong> <span class="muted">The gutter shows what it held when it was turned off: edits made since are not in it.</span></div><button class="btn sm" data-action="bl-index">Turn it on</button></div>`;
    }
    if (d?.lineEdits && b.mode === 'sessions') {
        const edits = d.lineEdits.filter((l) => l.edit || l.hand).length;
        const gone = d.lineEdits.filter((l) => l.none === 'session_gone').length;
        const unread = d.lineEdits.filter((l) => l.none === 'not_indexed_yet').length;
        const before = d.lineEdits.filter((l) => l.none === 'before_index').length;
        // The index has not read the sessions through (new, cleared, rebuilt, updated), or a run went on during this
        // answer: what is missing from it, and what to do.
        const ix = indexNote(d, indexState(state.local?.status) === 'going', state.local?.status?.run ?? null);
        if (ix) out += `<div class="alert ${ix.kind} bl-index-note">${icon('alert', 'sm')}<div class="grow"><strong>${esc(ix.title)}</strong> <span class="muted">${esc(ix.text)}</span>${ix.detail ? `<details class="ix-error"><summary class="small">What went wrong</summary><span class="mono small">${esc(ix.detail)}</span></details>` : ''}</div>${ix.action ? `<button class="btn sm${ix.action.name === 'ix-run' ? ' primary' : ''}" data-action="${ix.action.name}" ${ix.action.name === 'ix-run' && state.local?.busy ? 'disabled' : ''}>${esc(ix.action.label)}</button>` : ''}</div>`;
        else if (unread) out += `<div class="alert info">${icon('alert', 'sm')}<div class="grow"><strong>${plural(unread, 'line')}: ${unread === 1 ? 'its commit names a session' : 'their commits name sessions'} on this computer the index has not read yet.</strong> <span class="muted">The next index run reads ${unread === 1 ? 'it' : 'them'}.</span></div><button class="btn sm" data-action="ix-run">Index now</button></div>`;
        // Not while the index has not read the sessions through: that note says what is missing instead.
        if (!edits && d.lines.length && d.index?.complete !== false) {
            out += `<div class="alert info">${icon('alert', 'sm')}<div class="grow"><strong>No agent edit wrote any line of this file</strong> <span class="muted">that this computer’s index holds.${before ? ` ${plural(before, 'line')} ${before === 1 ? 'is' : 'are'} older than the index (it holds this project’s sessions since ${dayText(d.keptSince)}).` : ''} The gutter shows who committed each line.</span></div></div>`;
        }
        if (gone) out += `<div class="alert warn">${icon('alert', 'sm')}<div class="grow"><strong>${plural(gone, 'line')}: ${gone === 1 ? 'its commit names' : 'their commits name'} sessions not on this computer.</strong> <span class="muted">They ran elsewhere, or are past the time sessions are kept here. Sessions sent to keepplain.com are still there.</span></div><button class="btn sm" data-action="go" data-view="storage">Keeping time in Storage</button></div>`;
    }
    // Team blame (the program's blame.edits team): what the site was asked, or why teammates' sessions are missing.
    const team = teamNote(d?.team);
    if (team && b.mode === 'sessions') out += `<div class="${team.kind === 'bar' ? 'from-bar' : `alert ${team.kind}`} bl-team-note" role="status">${icon(team.kind === 'bar' ? 'link' : 'alert', 'sm')}<span class="grow">${esc(team.text)}</span>${team.kind === 'bar' ? '' : '<button class="btn xs" data-action="go" data-view="settings">Settings</button>'}</div>`;
    if (b.at && b.atFound === false) out += `<div class="alert info">${icon('alert', 'sm')}<div class="grow">${b.at.loose ? 'No edit of this session wrote a line the file has now' : 'That edit wrote no line the file has now'}: later edits changed or removed what it wrote. The gutter shows what wrote each line as it is.</div></div>`;
    else if (b.at && b.atOther) out += `<div class="alert info">${icon('alert', 'sm')}<div class="grow">The session’s last edit of this file left no line as it wrote it: shown is its latest edit that did.</div></div>`;
    if (b.part && b.lines) {
        const next = b.part.to < b.lines ? { from: b.part.to + 1, to: Math.min(b.lines, b.part.to + PART) } : null;
        const prev = b.part.from > 1 ? { from: Math.max(1, b.part.from - PART), to: b.part.from - 1 } : null;
        out += `<div class="from-bar">${icon('blame', 'sm')}<span class="grow">A long file: ${b.lines.toLocaleString('en-US')} lines. Blame takes up to ${MAX_LINES.toLocaleString('en-US')} at a time; these are lines ${b.part.from.toLocaleString('en-US')}–${b.part.to.toLocaleString('en-US')}.</span>${prev ? `<button class="btn xs" data-action="bl-part" data-from="${prev.from}" data-to="${prev.to}">Lines ${prev.from.toLocaleString('en-US')}–${prev.to.toLocaleString('en-US')}</button>` : ''}${next ? `<button class="btn xs" data-action="bl-part" data-from="${next.from}" data-to="${next.to}">Lines ${next.from.toLocaleString('en-US')}–${next.to.toLocaleString('en-US')}</button>` : ''}</div>`;
    }

    return out;
}

function failedHtml() {
    const b = state.blame;
    if (b.error === 'old') return `<div class="state"><div class="card state-card"><div class="ic">${icon('download')}</div><h2>This needs a newer KeepPlain</h2><p>The KeepPlain program on this computer does not blame files for the app yet. An update brings it.</p><div class="acts"><button class="btn primary" data-action="ix-update">Check for updates</button></div></div></div>`;
    if (b.why === 'too_long') {
        const lines = b.lines ?? 0;
        return `<div class="state"><div class="card state-card"><div class="ic">${icon('file')}</div><h2>A long file: ${lines.toLocaleString('en-US')} lines</h2><p>Blame takes up to ${MAX_LINES.toLocaleString('en-US')} lines at a time, so a file this long is blamed a part at a time: the map, the gutter and the panel are of that part.</p>
            <div class="acts">${partsOf(lines, PART).map((p, k) => `<button class="btn${k ? '' : ' primary'}" data-action="bl-part" data-from="${p.from}" data-to="${p.to}">Lines ${p.from.toLocaleString('en-US')}–${p.to.toLocaleString('en-US')}</button>`).join('')}<button class="btn ghost" data-action="bl-palette">Another file</button></div></div></div>`;
    }
    const [title, text] = ERRORS[b.why] ?? ['Could not blame this file', b.error || 'KeepPlain did not answer.'];

    return `<div class="state"><div class="card state-card"><div class="ic">${icon(b.why === 'not_git' ? 'folder' : 'alert')}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>${b.why && b.error && !ERRORS[b.why] ? '' : ''}
        <div class="acts"><button class="btn primary" data-action="bl-palette">${icon('search', 'sm')}Pick a file of a repository</button>${b.why === 'not_git' || b.why === 'not_in_repository' || b.why === 'not_found' ? `<button class="btn" data-action="bl-search-name">Search sessions for “${esc(String(b.file).split(/[\\/]/).pop())}”</button>` : ''}<button class="btn ghost" data-action="bl-reload">Try again</button></div></div></div>`;
}

function loadingHtml() {
    const rows = Array.from({ length: 22 }, (_, i) => `<div class="r sk"><span class="g"><b class="w${i % 5}"></b></span><span class="n"></span><span class="c"><b class="w${(i * 3 + 2) % 5}"></b></span></div>`).join('');

    return `<div class="bl-layout"><div class="codecard"><div class="bl-code sk-code">${rows}</div></div><aside class="why"><div class="why-head"><div class="tabs"><span class="tab on">This file</span></div></div><div class="why-body"><ul class="steps"><li class="now"><span class="st"><span class="spinner"></span></span><span>git blame</span></li><li><span class="st"><span class="ring"></span></span><span>The agent’s edit behind each line</span></li></ul></div></aside></div>`;
}

function viewBlame() {
    const b = state.blame;
    if (b.phase === 'empty' || !b.file) {
        const el = pickElement();
        keepElement('bl-pick', el);
        return `<div class="page">${editorBarHtml()}<div data-keep="bl-pick"></div></div>`;
    }
    keepElement('bl-pick', null);
    if (b.phase === 'failed') return `<div class="page wide bl-page">${headHtml()}${editorBarHtml()}${failedHtml()}</div>`;
    if (b.phase === 'loading' || !b.doc) return `<div class="page wide bl-page">${headHtml()}${loadingHtml()}</div>`;
    if (!view.el) {
        buildBody();
        rebuild();
    }
    // Put in the page by this render (the first time, or back from another screen): drawn once it is there. A render
    // that finds it in the page leaves it as it is (the shell draws around it).
    if (!view.el.isConnected) queueMicrotask(afterRender);

    return `<div class="page wide bl-page">${headHtml()}${notesHtml()}<div class="bl-keep" data-keep="bl-body"></div></div>`;
}

/** The body just put in the page: drawn as the state is, at the place in the code it was left at. */
function afterRender() {
    if (!view.el?.isConnected) return;
    const code = view.el.querySelector('.bl-code');
    view.drawn = null;
    draw();
    code.scrollTop = state.blame.scrollTop ?? 0;
    draw();
    paintRows();
    paintContext();
    paintSummary();
    paintWhy();
    fitWhy();
    // Back from a session opened here: the panel where it was read, the keys on the lines' group.
    const b = state.blame;
    if (b.returning) {
        b.returning = false;
        // A step back to other lines of the file shown: picked as they were.
        if (b.goto && b.doc?.lines.length) {
            pickGoto();
            b.goto = null;
        }
        const body = view.el.querySelector('.why-body');
        if (body && b.whyAt) body.scrollTop = b.whyAt;
        const g = view.groups[b.focus]?.i;
        if (g !== undefined) view.el.querySelector(`.rows-in .g[data-g="${g}"]`)?.focus({ preventScroll: true });
    }
}

/* ---------- the keys ---------- */

function keydown(ev) {
    const b = state.blame;
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'p') {
        ev.preventDefault();
        if (!b.file) {
            document.getElementById('bl-pick')?.focus();
            return;
        }
        openPalette();
        return;
    }
    if (ev.defaultPrevented || (palette.el && !palette.el.hidden) || ev.target.closest?.('input, select, textarea, [contenteditable]')) return;
    if (!b.doc || !view.el || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = ev.key;
    if (k === '?') {
        ev.preventDefault();
        showKeys();
        return;
    }
    const down = k === 'j' || k === 'J' || k === 'ArrowDown';
    const up = k === 'k' || k === 'K' || k === 'ArrowUp';
    if (down || up) {
        if (k.startsWith('Arrow') && ev.target.closest?.('.why, .nav, .side')) return;
        ev.preventDefault();
        const start = b.focus < 0 ? groupInView() - (down ? 1 : 0) : b.focus;
        if (ev.shiftKey && b.sel) {
            const g = view.groups[Math.max(0, Math.min(view.groups.length - 1, start + (down ? 1 : -1)))];
            b.focus = g.i;
            select(Math.min(b.sel.from, g.from), Math.max(b.sel.to, g.to), { focusGroup: false, open: false });
            view.el.querySelector(`.rows-in .g[data-g="${g.i}"]`)?.focus({ preventScroll: true });
            return;
        }
        focusGroup(start + (down ? 1 : -1));
    } else if ((k === 'h' || k === 'H') && b.sel && !ev.shiftKey) {
        // Why and Earlier versions of the lines picked.
        ev.preventDefault();
        setTab(b.tab === 'history' ? 'why' : 'history');
    } else if ((k === '[' || k === ']') && b.sel && b.tab === 'history') {
        ev.preventDefault();
        focusVersion(k === ']' ? 1 : -1);
    } else if (k === 'Enter' && b.tab === 'history' && ev.target.matches?.('.why-body li.v')) {
        ev.preventDefault();
        toggleVersion(ev.target.dataset.v);
    } else if (k === 'Enter' && b.focus >= 0 && !ev.target.closest?.('.why, .head-actions, .bl-tools, .back, .nav, .side, .alert, .from-bar')) {
        ev.preventDefault();
        focusGroup(b.focus, { open: true });
    } else if (k === 'Escape') {
        if (b.sel) {
            clearSelection();
            view.el.querySelector(`.rows-in .g[data-g="${view.groups[b.focus]?.i ?? 0}"]`)?.focus({ preventScroll: true });
        } else if (b.on) {
            b.on = null;
            paintRows();
            paintSummary();
            paintWhy();
        } else if (b.focus >= 0) {
            b.focus = -1;
            paintRows();
            document.activeElement?.blur?.();
        } else closeFile();
    }
}

/**
 * Out of the file shown, back to Blame's empty page ("Which file?") and its lists (Changed by agents lately, Opened in
 * Blame): the crumb "Blame", Blame in the sidebar clicked again, Esc with nothing picked or in focus. The file stays in
 * Opened in Blame (it was put there as it opened).
 */
function closeFile() {
    if (!state.blame.file) return;
    emptyFile();
    go('blame');
}

/** No file shown: answers on their way for the one shown are dropped (seq), its body and its past left. */
function emptyFile() {
    const b = state.blame;
    if (!b.file) return;
    b.seq++;
    Object.assign(b, { file: null, doc: null, phase: 'empty', error: null, why: null, lines: null, editsError: null, sel: null, anchor: null, focus: -1, on: null, at: null, back: null, part: null, goto: null, editor: null, again: false, hist: null, histAll: new Set(), histFocus: null });
    view.groups = [];
    keepElement('bl-body', null);
    view.el = null;
}

/* ---------- the screen ---------- */

function setOn(on) {
    const b = state.blame;
    b.on = b.on === on ? null : on;
    paintRows();
    paintSummary();
    if (!b.sel) paintWhy();
    if (b.on) {
        const k = b.doc.lines.findIndex((_, i) => isOf(b.doc, i, b.on));
        if (k >= 0) reveal(b.doc.lines[k].n, view.byLine[k].to);
    }
}

setBlameOpener(openBlame);

registerScreen({
    id: 'blame',
    keys: [["J K","or ↑ ↓ between groups of lines"], ["Enter","why (opens the panel)"], ["H","why or earlier versions"], ["[ ]","between earlier versions"], ["Shift","+ click: a range of lines"], ["Ctrl P","another file"], ["Esc","close the panel, then back to the files"]],
    nav: { label: 'Blame', icon: 'blame' },
    view: viewBlame,
    place: placeOfBlame,
    restore: restoreBlame,
    enter() {
        loadOpened();
        // The empty page's picker is the one drawn in at once (said reading while its lists come), and again once they have.
        const aim = () => {
            const input = document.getElementById('bl-pick');
            if (!input || state.view !== 'blame') return null;
            picker.target = input;
            picker.list = document.getElementById('bl-pick-list');
            drawPicker();
            return input;
        };
        if (!state.blame.file) {
            requestAnimationFrame(aim);
            loadPicker().then(() => aim()?.focus());
        }
        // Back after leaving it before the gutter was asked: asked now.
        if (state.blame.doc && !state.blame.doc.lineEdits && !state.blame.editsError) askEdits(state.blame.seq);
    },
    keydown,
    // Blame in the sidebar clicked while a file is shown: back to its lists (shell.js, again).
    again: () => closeFile(),
    dragover: (event) => event.preventDefault(),
    drop(event) {
        const file = event.dataTransfer?.files?.[0];
        const path = file ? window.ct.pathOf?.(file) : null;
        if (path) openBlame(path);
    },
    actions: {
        click: {
            'bl-palette': () => openPalette(),
            'bl-reload': () => state.blame.file && openBlame(state.blame.file, { part: state.blame.part }),
            'bl-again': () => blameAgain(),
            'bl-home': () => closeFile(),
            'bl-part': (el) => openBlame(state.blame.file, { part: { from: Number(el.dataset.from), to: Number(el.dataset.to) }, back: state.blame.back }),
            'bl-mode': (el) => {
                const b = state.blame;
                b.mode = el.dataset.mode === 'git' ? 'git' : 'sessions';
                b.focus = -1;
                const scroll = view.el?.querySelector('.bl-code')?.scrollTop ?? 0;
                rebuild();
                view.el.querySelector('.bl-code').scrollTop = scroll;
                draw();
                paintWhy();
            },
            'bl-close': () => shutWhy(),
            'bl-ask-full': (el) => {
                const key = el.dataset.ask;
                if (askFull.has(key)) askFull.delete(key);
                else askFull.add(key);
                fitAsks(el.closest('.ask').parentNode);
            },
            'bl-keys': () => showKeys(),
            'bl-show-why': () => {
                state.blame.whyShut = false;
                paintWhy();
            },
            // Why, or Earlier versions of the lines picked.
            'bl-tab': (el) => setTab(el.dataset.tab),
            'bl-hist-more': () => loadHistory({ more: true }),
            'bl-v-open': (el) => toggleVersion(el.dataset.v),
            'bl-commit-diff': (el) => {
                const all = state.blame.histAll;
                if (all.has(el.dataset.id)) all.delete(el.dataset.id);
                else all.add(el.dataset.id);
                paintWhy();
            },
            'bl-hunk-all': (el) => {
                state.blame.histAll.add(el.dataset.id);
                paintWhy();
            },
            'bl-legend': (el) => setOn(`k:${el.dataset.kind}`),
            'bl-owner': (el) => setOn(el.dataset.who),
            'bl-pick': (el) => {
                const nn = Number(el.dataset.from);
                const g = view.byLine[indexOf(state.blame.doc, nn)];
                if (g) focusGroup(g.i, { open: true });
            },
            // The edit's turn, the change shown (its call opened in a folded run; a subagent's in its block).
            // The session that sent a request (another session's message): its own page.
            'bl-open-by': (el) => openSession(el.dataset.id, { back: 'blame' }),
            'bl-open-session': (el) => {
                // An edit of the lines now, or of a version of Earlier versions (its own edits).
                const b = state.blame;
                const e = el.dataset.v ? b.hist?.versions.find((v) => v.key === el.dataset.v)?.edits?.[el.dataset.key] : b.doc?.edits?.[el.dataset.key];
                if (!e) return;
                const sub = e.subagent ? { id: e.subagent.id, cursor: null } : null;
                // A turn of its own (a command's run, the turn that wrote its script), else the edit's.
                const cursor = el.dataset.turn !== undefined && el.dataset.turn !== '' ? Number(el.dataset.turn) : e.cursor;
                openSession(e.session, { cursor, back: 'blame', find: { text: '', query: '', path: e.path, sub } });
            },
            // The trail of a session opened from here (screens/session.js): Blame's lists, the file, the lines as left.
            // A crumb of the trail above a session opened from Blame ("Blame › file › lines › session"): a step back to
            // Blame's step, as it was left (lines), without the lines picked (file), or at its file lists (Blame).
            'bl-trail': (el) => {
                const to = el.dataset.to;
                const adjust = to === 'home' ? () => ({ key: '', file: null }) : to === 'file' ? (p) => ({ ...p, from: null, to: null, whyAt: 0 }) : null;
                stepBack(1, adjust);
            },
            'bl-back': () => stepBackTo(),
            'bl-index': () => turnOn(),
            'bl-search-name': () => {
                const name = String(state.blame.file).split(/[\\/]/).pop();
                if (state.search) state.search.query = name;
                go('search');
            },
        },
    },
});

