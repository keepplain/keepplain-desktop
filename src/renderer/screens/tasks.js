// Tasks: the person's work on this computer gathered into tasks, from the local index (`keepplain serve`: tasks.list,
// tasks.get, tasks.doubts, tasks.decide). The grouping is the program's, made without a model from what sessions share
// (the repository, the branch, files, a task number in the prompts, a session continued); where it was unsure, a
// session starts a task of its own and the program names the task it may belong to: a doubt, the person's to answer.
//
// Two views of one screen: every task, the latest first (a long list: drawn as it is seen, read a page at a time as it
// is scrolled to), and the doubts waiting for an answer, each with both sides to read before answering. A task opens
// in a page of its own (the screen `task`) with all its sessions; a session opens the Session screen, whose Back comes
// back to the same place. An answer ("the same task", "no, separate") is one click or one key and goes at once; the
// line it leaves at the top has Undo (U), which takes it back (tasks.withdraw: grouped as before, the doubt waiting
// again in its place), never by answering the other way.
//
// The lists are kept out of the shell's render (keepElement), as Search's results: the index's progress and a toast
// draw the page around them, so a scroll goes on and the keys stay where they are. Its words and the arithmetic of
// pages and answers are ../tasks-view.js. Its state is state.tasks; the task open is state.task.
import { LOCALE, addIcons, agentName, ago, alertHtml, esc, icon, mark, plural } from '../lib/html.js';
import { momentText } from '../lib/dates.js';
import { mountLists, redrawList, refreshLists, virtualList } from '../lib/vlist.js';
import { render, serve, state, toast } from '../core.js';
import { newerHtml } from '../parts/local-index.js';
import { countAction } from '../parts/usage.js';
import { distinctNames } from '../projects.js';
import { startedWords } from '../session-tree.js';
import { bestTitle } from '../sessions-view.js';
import { indexState } from '../setup.js';
import { back as stepBack, before, go, keepElement, registerScreen } from '../shell.js';
import { LINKS, THRESHOLDS, UNDO_METHOD, createDoubts, createPages, decideOutcome, lastActive, likeness, scoreText, sureness, withdrawOutcome, taskName } from '../tasks-view.js';
import { setTaskOpener } from '../task-link.js';
import { closeSession, openSession } from './session.js';
import './tasks.css';

addIcons({
    tasks: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h6M7 17h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
});

/** Tasks one tasks.list asks for; doubts one tasks.doubts asks for. */
const PAGE = 100;
const DOUBT_PAGE = 200;
/** A row of the list (px), its skeleton the same: measured heights then stay as estimated. */
const ROW = 65;
const DOUBT = 260;
/** No index yet and a run reading the sessions: asked again this often as it goes. */
const RETRY_WHILE_INDEXING_MS = 3000;

state.tasks = {
    /** serve.hello's decisions: {allowed, why?}; null until it answered. */
    hello: null,
    /** What stands instead of the lists: null, or {kind: noindex|old|failed, text}. */
    problem: null,
    tab: 'all',
    /** The project shown (its key), or null for all; the projects of the index. */
    project: null,
    projects: null,
    pages: createPages(PAGE),
    /** A page that could not be read: the list says so, with a way to try again. */
    listError: null,
    doubts: createDoubts(),
    doubtsError: null,
    /** How many doubts wait in every project: the sidebar's number. */
    doubtCount: null,
    /** The line at the top after an answer: {kind: busy|ok|later|warn|bad, text, undo?: {session, task, same, asked}}. */
    notice: null,
    /** The answer out now (its session's id): one at a time. */
    busy: null,
    /** The row or doubt the keys are on, and where each view was, by view. */
    sel: { all: 0, doubts: 0 },
    scroll: { all: 0, doubts: 0 },
    /** Read again when next shown: an index run ended, or an answer changed the grouping, while another screen showed. */
    stale: false,
};
const tk = state.tasks;
/** The task whose page is open: {id, back: {view, session?, back?}, data, error, code, sel, scroll}. */
state.task = null;

const allowed = () => tk.hello?.allowed !== false;
const here = () => state.view === 'tasks';
const shellShown = () => !['boot', 'welcome'].includes(state.view);
const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const problemOf = (r) => (r.code === -32008 ? { kind: 'newer' } : r.code === -32005 ? { kind: 'noindex' } : r.code === 'old_program' || r.code === -32601 ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });

/* ---------- words and pieces ---------- */

const projectName = (p) => p?.name ?? (p?.root ? p.root.split(/[\\/]/).filter(Boolean).at(-1) : null);
const projectOf = (key) => tk.projects?.find((p) => p.key === key) ?? null;
const titleOf = (x) => (x ? bestTitle(x).text : 'Untitled session');
const when = (iso) => (iso ? ago(iso) : '');
const dateTime = (iso) => momentText(iso, { short: 'auto' });
const marks = (agents = []) => `<span class="tk-marks">${agents.slice(0, 3).map((a) => mark(a, 'xs')).join('')}</span>`;
const sep = '<span class="sep"></span>';

/** "12 prompts", "3 messages from sessions": what a session holds. */
function sizeOf(s) {
    const parts = [];
    if (s.prompts) parts.push(plural(s.prompts, 'prompt'));
    if (s.messages) parts.push(plural(s.messages, 'message'));
    if (!parts.length) parts.push(plural(s.turns ?? 0, 'turn'));

    return parts.join(', ');
}

/**
 * The keys go through a list one row at a time: the row (or doubt) the arrows are on is the list's one stop for Tab,
 * with its buttons; the others are reached by the arrows (keydown, focusRow), so Tab leaves the list at once and
 * reaches the sidebar, instead of passing every row drawn (rowHtml and doubtHtml draw it so; focusin moves it).
 */

/** The row (or doubt) $el becomes the list's stop for Tab, the one before it no longer. */
function makeStop(el) {
    const i = Number(el.dataset.i);
    for (const old of dom.content.querySelectorAll('.tk-row[tabindex="0"], .tk-doubt[data-stop]')) if (old !== el) setStop(old, false);
    setStop(el, true);
    tk.sel[tk.tab] = i;
}

function setStop(el, on) {
    if (el.classList.contains('tk-row')) return el.setAttribute('tabindex', on ? '0' : '-1');
    el.toggleAttribute('data-stop', on);
    el.setAttribute('tabindex', on ? '0' : '-1');
    for (const b of el.querySelectorAll('button')) {
        if (on) b.removeAttribute('tabindex');
        else b.setAttribute('tabindex', '-1');
    }
}

function rowHtml(task, i) {
    if (!task) return `<div class="skeleton tk-skel" data-i="${i}" tabindex="-1" aria-label="Reading…"></div>`;
    const project = !tk.project && task.project ? `<span class="tk-proj">${esc(projectName(task.project) ?? 'A project')}</span>${sep}` : '';
    const latest = task.recent?.[0];
    const latestLine = task.sessions > 1 && latest?.title && latest.title !== task.title ? `${sep}<span class="tk-latest" title="Its latest session">${esc(latest.title)}</span>` : '';
    const doubt = task.doubts ? `<span class="badge tk-unsure" title="The grouping was unsure about ${plural(task.doubts, 'session')} of it">${icon('alert', 'sm')}${task.doubts === 1 ? 'unsure' : `${task.doubts} unsure`}</span>` : '';

    return `<button class="tk-row" data-action="tk-open" data-i="${i}" data-id="${esc(task.id)}" title="${esc(taskName(task))}" tabindex="${i === tk.sel.all ? 0 : -1}">
        ${marks(task.agents)}
        <span class="grow"><span class="what">${esc(taskName(task))}</span>
            <span class="meta">${project}<span>${esc(plural(task.sessions, 'session'))}</span>${sep}<span>${esc(task.agents.map(agentName).join(', '))}</span>${latestLine}</span></span>
        ${doubt}<span class="when" title="Its latest session started ${esc(dateTime(task.updated_at))}; last active ${esc(dateTime(lastActive(task)))}">${esc(when(task.updated_at))}</span>
    </button>`;
}

/** A session as a line to open: in a doubt's sides and its candidate's latest sessions. */
function sessionButton(s, { cls = 'tk-item', size = true, tab = '' } = {}) {
    const project = s.project ? projectName(s.project) : null;

    return `<button class="${cls}" data-action="tk-open-session" data-id="${esc(s.id)}" title="Open ${esc(titleOf(s))}" ${tab}>
        ${mark(s.agent, 'xs')}<span class="grow"><span class="what">${esc(titleOf(s))}</span>
        <span class="meta"><span>${esc(s.agent_name ?? agentName(s.agent))}</span>${project && cls === 'tk-item' ? `${sep}<span class="tk-proj">${esc(project)}</span>` : ''}${sep}<span class="when" title="${esc(dateTime(s.at))}">${esc(when(s.at))}</span>${size ? `${sep}<span>${esc(sizeOf(s))}</span>` : ''}</span></span>
    </button>`;
}

/**
 * One doubt with what it takes to answer it: the session (its own task now), the task it may belong to with its
 * latest sessions, how sure the grouping was and what the two sides visibly share; both open without losing it.
 */
function doubtHtml(d, i, page = null) {
    const s = d.session;
    const c = d.candidate;
    const question = !c
        ? 'Is this session part of that task?'
        : c.id === page
          ? 'Is this session part of this task?'
          : d.task?.id === page
            ? `Is this session of this task part of <strong>${esc(c.title)}</strong> instead?`
            : `Is this session part of <strong>${esc(c.title)}</strong>?`;
    const sure = sureness(d.score);
    const facts = likeness(d).map((f) => `<span>${esc(f.text)}</span>`);
    const own = d.task && d.task.sessions > 1 ? `Now a task of its own with ${plural(d.task.sessions, 'session')}.` : 'Now a task of its own.';
    const out = tk.busy === s.id;
    const dis = tk.busy || !allowed() ? 'disabled' : '';
    // In the list of doubts, only the one the arrows are on is a stop for Tab (stop): a task's page lists a few, all of them.
    const here = page === null && i === tk.sel.doubts;
    const tab = page === null && !here ? 'tabindex="-1"' : '';
    const candidate = c
        ? `<button class="tk-item tk-cand" data-action="tk-open-task" data-id="${esc(c.id)}" title="Open the task ${esc(c.title)}" ${tab}>
                ${marks(c.agents)}<span class="grow"><span class="what">${esc(c.title)}</span>
                <span class="meta"><span>${esc(plural(c.sessions, 'session'))}</span>${sep}<span class="when">${esc(when(c.recent?.[0]?.at ?? c.updated_at))}</span></span></span>${icon('arrow', 'sm')}
            </button>
            ${c.recent?.length ? `<ul class="tk-recent" aria-label="Its latest sessions">${c.recent.map((r) => `<li>${sessionButton(r, { cls: 'tk-mini', size: false, tab })}</li>`).join('')}</ul>` : ''}`
        : '<p class="small muted">That task is gone from the index.</p>';

    return `<article class="card tk-doubt" data-sid="${esc(s.id)}" data-i="${i}" tabindex="${here ? 0 : -1}" ${here ? 'data-stop' : ''} aria-label="Is ${esc(titleOf(s))} part of ${esc(c?.title ?? 'another task')}?">
        <p class="tk-q">${question}</p>
        <div class="tk-pair">
            <section class="tk-side"><p class="eyebrow">The session</p>${sessionButton(s, { tab })}<p class="small faint tk-own">${esc(own)}</p></section>
            <section class="tk-side"><p class="eyebrow">May belong to</p>${candidate}</section>
        </div>
        <p class="small muted tk-why"><span class="tk-score" title="KeepPlain joins a session to a task by itself from ${scoreText(THRESHOLDS.join)}, and keeps it apart under ${scoreText(THRESHOLDS.apart)}">Score ${esc(scoreText(d.score))}: ${esc(sure.text)}</span>${facts.length ? `${sep}${facts.join(sep)}` : ''}</p>
        <div class="tk-acts">
            <button class="btn soft" data-action="tk-same" data-sid="${esc(s.id)}" ${dis} ${tab}>${out && tk.notice?.same === true ? '<span class="spinner"></span>' : icon('check', 'sm')}The same task <span class="kbd">Y</span></button>
            <button class="btn" data-action="tk-apart" data-sid="${esc(s.id)}" ${dis} ${tab}>${out && tk.notice?.same === false ? '<span class="spinner"></span>' : icon('x', 'sm')}No, separate <span class="kbd">N</span></button>
        </div>
    </article>`;
}

function noticeHtml() {
    const x = tk.notice;
    if (!x) return '';
    if (x.kind === 'busy') return `<div class="mm-notice tk-notice" role="status"><span class="spinner"></span><div class="grow">${esc(x.text)}</div></div>`;
    // Undo takes the answer back (UNDO_METHOD); a program without that call (an older one: serve.hello's methods) shows
    // it off with why, never replaced by the other answer.
    const ready = undoReady();
    const undo = x.undo && allowed()
        ? `<button class="btn" data-action="tk-undo" ${tk.busy || !ready ? 'disabled' : ''} title="${ready ? 'Take this answer back: the question waits again' : esc(UNDO_LATER)}">${icon('undo', 'sm')}Undo <span class="kbd">U</span></button>`
        : '';
    const ic = x.kind === 'ok' ? 'check' : x.kind === 'later' ? 'clock' : 'alert';

    return `<div class="mm-notice tk-notice ${x.kind === 'later' ? 'info' : x.kind}" role="status">${icon(ic, 'sm')}<div class="grow">${esc(x.text)}</div>${undo}
        <button class="btn ghost icon" title="Close" aria-label="Close" data-action="tk-notice-close">${icon('x', 'sm')}</button></div>`;
}

function refusedHtml() {
    if (allowed()) return '';

    return `<div class="banner warn"><span class="dot">${icon('lock', 'sm')}</span><div class="grow"><strong>Answers are off in this window</strong>
        <div class="small muted">This KeepPlain was started from an agent’s environment, so it shows your tasks but takes no answers on them: otherwise an agent could regroup your work for you. Open KeepPlain on its own, not from an agent’s terminal, to answer.</div>
        ${tk.hello?.why ? `<details><summary>Details</summary><pre>${esc(tk.hello.why)}</pre></details>` : ''}</div></div>`;
}

/* ---------- the kept part: the bar, the line after an answer, the list ---------- */

let dom = null;

function build() {
    const root = document.createElement('div');
    root.className = 'tk-body';
    root.innerHTML = `<div class="toolbar tk-bar">
            <div class="pills" role="tablist" aria-label="Which tasks"></div>
            <span class="grow"></span>
            <label class="ix-project tk-project"><span class="sr">Project</span><select class="select" data-action="tk-project" aria-label="Project"></select></label>
            <button class="btn ghost icon" title="Read again" aria-label="Read again" data-action="tk-reload">${icon('refresh', 'sm')}</button>
        </div>
        <div class="tk-refused"></div><div class="tk-notice-slot" aria-live="polite"></div>
        <div class="tk-content"></div>`;
    dom = {
        root,
        pills: root.querySelector('.pills'),
        select: root.querySelector('select'),
        reload: root.querySelector('[data-action="tk-reload"]'),
        refused: root.querySelector('.tk-refused'),
        notice: root.querySelector('.tk-notice-slot'),
        content: root.querySelector('.tk-content'),
    };
    keepElement('tasks-body', root);
}

function paintBar() {
    if (!dom) return;
    const total = tk.pages.total;
    const waiting = tk.doubts.loaded ? tk.doubts.total : null;
    dom.pills.innerHTML = `<button role="tab" class="${tk.tab === 'all' ? 'on' : ''}" aria-selected="${tk.tab === 'all'}" data-action="tk-tab" data-tab="all">All tasks${total !== null ? ` <span class="tk-n">${n(total)}</span>` : ''}</button>
        <button role="tab" class="${tk.tab === 'doubts' ? 'on' : ''}" aria-selected="${tk.tab === 'doubts'}" data-action="tk-tab" data-tab="doubts">Waiting for you${waiting ? ` <span class="mm-pill-n">${n(waiting)}</span>` : ''}</button>`;
    const list = tk.projects ?? [];
    const shown = list.filter((p) => p.tasks);
    const labels = distinctNames(shown);
    dom.select.innerHTML = ['<option value="">All projects</option>', ...shown.map((p) => `<option value="${esc(p.key)}">${esc(labels.get(p.key))} (${n(p.tasks)})</option>`)].join('');
    dom.select.value = tk.project ?? '';
    dom.select.disabled = !list.length;
}

function paintNotice() {
    if (!dom) return;
    dom.notice.innerHTML = noticeHtml();
    dom.refused.innerHTML = refusedHtml();
    taskDom?.notice && (taskDom.notice.innerHTML = noticeHtml());
}

const emptyHtml = (ic, title, text, actions = '') => `<div class="empty-state">${icon(ic)}<h2>${title}</h2><p class="muted">${text}</p>${actions}</div>`;

function listSpec() {
    const p = tk.pages;

    return {
        count: p.total ?? 0,
        key: (i) => p.at(i)?.id ?? `#${i}`,
        estimate: () => ROW,
        html: (i) => rowHtml(p.at(i), i),
        className: 'list tk-list',
    };
}

function doubtSpec() {
    const items = tk.doubts.items;

    return {
        count: items.length,
        key: (i) => items[i].session.id,
        estimate: () => DOUBT,
        html: (i) => doubtHtml(items[i], i),
        className: 'tk-doubts',
        overscan: 1200,
    };
}

const going = () => indexState(state.local.status) === 'going';

/** The view's content, drawn whole: after the view, the project, or what it lists changed. */
function paintContent() {
    if (!dom || tk.problem) return;
    paintBar();
    paintNotice();
    const where = tk.project ? esc(projectName(projectOf(tk.project)) ?? 'this project') : null;
    let html;
    if (tk.tab === 'all') {
        const total = tk.pages.total;
        if (tk.listError && total === null) html = `${alertHtml('bad', `Could not read your tasks: ${tk.listError}`)}<button class="btn" data-action="tk-reload">Try again</button>`;
        else if (total === null) html = `<div class="list">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
        else if (!total) {
            const st = state.local.status;
            const halted = ['stopped', 'failed', 'busy'].includes(indexState(st));
            html = !where && halted && st?.sessions
                ? emptyHtml('clock', 'Your sessions are not grouped yet', `${n(st.sessions)} sessions are in the index, but the last indexing stopped before its end, where sessions are grouped into tasks. Run it again: it goes on where it stopped, and the tasks show up here when it is done.`, '<button class="btn primary" data-action="ix-run">Continue indexing</button>')
                : going()
                ? emptyHtml('clock', 'Nothing grouped yet', 'Indexing is reading your sessions. They are grouped into tasks when the run is done, and show up here then.')
                : emptyHtml('list', where ? `No tasks in ${where}` : 'No tasks yet', where ? 'Its sessions are in no task yet, or it has none in the index.' : 'Tasks show up here once you work with a connected agent: each session goes into one.', where ? '<button class="btn" data-action="tk-all-projects">All projects</button>' : '');
        } else {
            html = `<p class="small faint tk-hint"><span class="kbd">↑</span> <span class="kbd">↓</span> move · <span class="kbd">Enter</span> open · the latest first</p>
                ${tk.listError ? `<div class="alert bad">${icon('alert', 'sm')}<div class="grow">Part of the list could not be read: ${esc(tk.listError)}</div><button class="btn sm" data-action="tk-more">Try again</button></div>` : ''}
                ${virtualList('tasks', listSpec())}`;
        }
    } else {
        const d = tk.doubts;
        if (tk.doubtsError && !d.loaded) html = `${alertHtml('bad', `Could not read what waits for you: ${tk.doubtsError}`)}<button class="btn" data-action="tk-reload">Try again</button>`;
        else if (!d.loaded) html = `<div class="tk-doubts">${'<div class="card skeleton tk-doubt-skel"></div>'.repeat(2)}</div>`;
        else if (!d.items.length) {
            // While a run reads the sessions (a rebuild empties the index first), the grouping and its questions come
            // at its end: nothing waiting then is not "all sorted".
            html = going()
                ? emptyHtml('clock', 'Nothing to answer yet', 'Indexing is reading your sessions. They are grouped into tasks when the run is done, and KeepPlain asks here where it was unsure.')
                : emptyHtml('check', 'Everything is sorted', `${where ? `No session of ${where}` : 'No session'} waits for your answer. When KeepPlain is unsure whether a session belongs to an earlier task, it asks here.`);
        } else {
            html = `<p class="small muted tk-intro">KeepPlain was unsure whether these sessions continue an earlier task: each started a task of its own for now. Your answer regroups them at once, and stays when the index is built again.</p>
                <p class="small faint tk-hint"><span class="kbd">↑</span> <span class="kbd">↓</span> move · <span class="kbd">Y</span> the same task · <span class="kbd">N</span> separate · <span class="kbd">U</span> undo · <span class="kbd">Enter</span> open the session · <span class="kbd">T</span> open the task</p>
                ${d.items.length < d.total ? `<p class="small faint">${n(d.items.length)} of ${n(d.total)} read…</p>` : ''}
                ${virtualList('tasks-doubts', doubtSpec())}`;
        }
    }
    dom.content.innerHTML = html;
    mountLists(dom.root);
    afterDraw();
}

/** The list's items again, its range kept (a page came, an answer changed one): no render, the scroll goes on. */
function repaintList() {
    if (!dom || tk.problem) return;
    paintBar();
    if (tk.tab === 'all' && dom.content.querySelector('[data-vlist="tasks"]')) {
        const had = focusedIndex();
        const ring = ringShown();
        virtualList('tasks', listSpec());
        redrawList('tasks', dom.content);
        if (had !== null) focusRow(had, { scroll: false, visible: ring });
        afterDraw();
    } else paintContent();
}

/** After the list drew what is in view: the pages of the rows in view that are not read yet. */
function afterDraw() {
    if (tk.tab !== 'all') return;
    const box = dom?.content.querySelector('[data-vlist="tasks"]');
    if (!box?.drawn) return;
    readPages(box.drawn.start, box.drawn.end);
}

/* ---------- reading ---------- */

let generation = 0;

async function hello() {
    if (tk.hello) return true;
    const h = await serve('serve.hello');
    if (!h.ok) {
        setProblem(problemOf(h));
        return false;
    }
    tk.hello = h.result.decisions ?? { allowed: true };
    tk.methods = Array.isArray(h.result.methods) ? h.result.methods : null;

    return true;
}

/** Whether this program can take an answer back (an older one has no tasks.withdraw). */
const undoReady = () => !tk.methods || tk.methods.includes(UNDO_METHOD);

async function loadProjects() {
    const r = await serve('sessions.projects');
    if (!r.ok) {
        setProblem(problemOf(r));
        return false;
    }
    tk.projects = r.result.projects ?? [];
    if (tk.project && !projectOf(tk.project)) tk.project = null;

    return true;
}

const scope = () => (tk.project ? { project: tk.project } : {});

/** The pages $start..$end fall in that are not read: asked for one after another. */
let readingPages = false;
async function readPages(start, end) {
    if (readingPages || tk.problem) return;
    const gen = generation;
    const pages = tk.pages.missing(start, end);
    if (!pages.length) return;
    readingPages = true;
    try {
        for (const page of pages) {
            if (gen !== generation) return;
            tk.pages.asking.add(page);
            const r = await serve('tasks.list', { ...scope(), limit: PAGE, offset: page * PAGE });
            if (gen !== generation) return;
            tk.pages.asking.delete(page);
            if (!r.ok) {
                tk.listError = r.error || 'KeepPlain did not answer.';
                return repaintList();
            }
            tk.listError = null;
            const before = tk.pages.total;
            tk.pages.set(page, r.result.tasks, r.result.total);
            if (before !== r.result.total) paintBar();
            repaintList();
        }
    } finally {
        readingPages = false;
    }
    // What came moved the view's rows (a smaller total), or more came into view meanwhile.
    if (gen === generation) afterDraw();
}

/** The first page of the list, its total with it: the list starts again (the project changed, the index did). */
async function loadList({ keep = false } = {}) {
    generation++;
    const gen = generation;
    const r = await serve('tasks.list', { ...scope(), limit: PAGE, offset: 0 });
    if (gen !== generation) return;
    if (!r.ok) {
        if (r.code === -32008 || r.code === -32005 || r.code === 'old_program' || r.code === -32601) return setProblem(problemOf(r));
        tk.listError = r.error || 'KeepPlain did not answer.';
        return paintContent();
    }
    tk.listError = null;
    if (keep) tk.pages.refresh();
    else tk.pages.clear();
    tk.pages.set(0, r.result.tasks, r.result.total);
    // The doubts in view: only the count on the tab changes (the keys stay on the doubt they are on).
    if (tk.tab !== 'all') paintBar();
    else if (keep && dom?.content.querySelector('[data-vlist="tasks"]')) repaintList();
    else paintContent();
}

/** Every doubt of the project shown (they are few: tens), a page at a time. */
async function loadDoubts() {
    const gen = generation;
    const items = [];
    let total = 0;
    for (let offset = 0; ; offset += DOUBT_PAGE) {
        const r = await serve('tasks.doubts', { ...scope(), limit: DOUBT_PAGE, offset });
        if (gen !== generation) return;
        if (!r.ok) {
            tk.doubtsError = r.error || 'KeepPlain did not answer.';
            return paintContent();
        }
        items.push(...r.result.doubts);
        total = r.result.total;
        if (!r.result.doubts.length || items.length >= total) break;
    }
    tk.doubtsError = null;
    tk.doubts.set(items, total);
    if (!tk.project) tk.doubtCount = tk.doubts.total;
    if (tk.tab === 'doubts') {
        const had = focusedIndex();
        const ring = ringShown();
        paintContent();
        if (had !== null) focusRow(Math.min(had, tk.doubts.items.length - 1), { scroll: false, visible: ring });
    } else paintBar();
    render();
}

/** How many doubts wait in every project: the sidebar's number, read on its own. */
async function countDoubts() {
    const r = await serve('tasks.doubts', { limit: 1 });
    // Answers out or kept for later are still questions in the index: not counted as waiting.
    const total = r.ok ? Math.max(0, r.result.total - tk.doubts.out.size) : null;
    if (total === null || total === tk.doubtCount) return;
    tk.doubtCount = total;
    render();
}

/** Everything the screen shows, read again; quiet: what is shown stays until the answers come. */
async function load({ quiet = false } = {}) {
    if (!quiet) {
        tk.doubts = createDoubts();
        tk.pages.clear();
        paintContent();
    }
    if (!(await hello()) || !(await loadProjects())) return;
    if (tk.problem) setProblem(null);
    paintBar();
    await loadList({ keep: quiet });
    if (tk.problem) return;
    await loadDoubts();
    if (tk.project) countDoubts();
}

function setProblem(problem) {
    tk.problem = problem;
    render();
    if (!problem) paintContent();
}

/* ---------- answering ---------- */

/** The doubt of session $sid in what shows now: the task page's, or the list of those waiting. */
function doubtOf(sid) {
    if (state.view === 'task') return state.task?.data?.doubts?.find((d) => d.session.id === sid) ?? null;

    return tk.doubts.items.find((d) => d.session.id === sid) ?? null;
}

/**
 * The person's answer about a doubt: it leaves the list at once, the program regroups, and the line at the top says
 * what changed, with Undo. A failed answer puts it back where it was.
 */
async function answer(d, same) {
    if (!d?.candidate || tk.busy || !allowed()) return;
    const sid = d.session.id;
    const asked = { session: d.session, candidate: d.candidate, same };
    const at = tk.doubts.items.findIndex((x) => x.session.id === sid);
    const taken = tk.doubts.take(sid);
    const onPage = state.task?.data?.doubts;
    const pageAt = onPage ? onPage.findIndex((x) => x.session.id === sid) : -1;
    if (pageAt >= 0) onPage.splice(pageAt, 1);
    if (tk.doubtCount) tk.doubtCount -= 1;
    tk.busy = sid;
    tk.notice = { kind: 'busy', text: same ? `Joining “${titleOf(d.session)}” to “${d.candidate.title}”…` : `Keeping “${titleOf(d.session)}” apart…`, same };
    afterAnswerShown(at);
    const r = await serve('tasks.decide', { session: sid, task: d.candidate.id, same });
    tk.busy = null;
    const o = decideOutcome(r, asked, { indexing: going() });
    if (r.ok) countAction('task_answer');
    // Kept for later (an index run held the index): the index still has the question until that run groups again, so
    // it stays out of the list until then (index.finished), not shown as waiting while the answer is given.
    if (o.kind === 'ok' || o.kind === 'gone') tk.doubts.settle(sid);
    else if (o.kind !== 'later') {
        tk.doubts.putBack(taken);
        if (pageAt >= 0) onPage.splice(pageAt, 0, d);
        if (tk.doubtCount !== null) tk.doubtCount += 1;
    }
    if (o.kind === 'refused') tk.hello = { allowed: false, why: o.text };
    tk.notice = {
        kind: o.kind === 'ok' ? 'ok' : o.kind === 'later' ? 'later' : o.kind === 'gone' ? 'warn' : 'bad',
        text: o.kind === 'refused' ? 'Answers are off in this window: nothing changed.' : o.text,
        ...(o.kind === 'ok' || o.kind === 'later' ? { undo: o.undo && { ...o.undo, asked, doubt: d, at } } : {}),
    };
    afterAnswerShown(at);
    if (o.reload) regrouped();
}

/** Why Undo is off: the program of this computer cannot take an answer back yet. */
const UNDO_LATER = 'Taking an answer back needs a newer KeepPlain: this program cannot forget an answer. Answering the other way would be another decision, not an undo.';

/**
 * Undo: the answer just given taken back (tasks.withdraw), the grouping as before it, and the doubt waiting again in
 * its place, the keys on it.
 */
async function undo() {
    const u = tk.notice?.undo;
    if (!u || tk.busy || !allowed()) return;
    if (!undoReady()) return toast(UNDO_LATER);
    await withdraw(u);
}

/** Takes back the person's answer about $u ({session, task, asked, doubt?, at?}) and says what came of it. */
async function withdraw(u) {
    tk.busy = u.session;
    tk.notice = { kind: 'busy', text: 'Taking your answer back…' };
    if (state.view === 'task') paintTask();
    paintNotice();
    const r = await serve(UNDO_METHOD, { session: u.session, task: u.task });
    tk.busy = null;
    const o = withdrawOutcome(r, u.asked, { indexing: going() });
    if (o.kind === 'refused') tk.hello = { allowed: false, why: o.text };
    tk.doubts.settle(u.session);
    // The question waits again: in its place in the list (read again right after, from the program).
    if (o.back) {
        if (u.doubt && u.at >= 0) tk.doubts.putBack({ item: { ...u.doubt, session: { ...u.doubt.session, ...r.result.session } }, at: u.at });
        if (tk.doubtCount !== null) tk.doubtCount += 1;
    }
    tk.notice = {
        kind: o.kind === 'ok' ? 'ok' : o.kind === 'later' ? 'later' : o.kind === 'gone' ? 'warn' : 'bad',
        text: o.kind === 'refused' ? 'Answers are off in this window: nothing changed.' : o.text,
        ...(o.keep ? { undo: u } : {}),
    };
    afterAnswerShown(o.back && u.at >= 0 ? u.at : -1);
    if (o.kind !== 'refused' && o.kind !== 'old') regrouped();
}

/** The list and the page drawn after an answer left or came back; the keys on the doubt now at its place. */
function afterAnswerShown(at) {
    if (state.view === 'task') {
        paintTask();
        return render();
    }
    if (!here() || tk.tab !== 'doubts') {
        paintNotice();
        return render();
    }
    paintContent();
    render();
    if (at >= 0 && tk.doubts.items.length) focusRow(Math.min(at, tk.doubts.items.length - 1));
}

/** The grouping changed: what shows is read again, the rest when it is next shown. */
function regrouped() {
    countDoubts();
    if (state.view === 'task') {
        tk.stale = true;
        return loadTask({ quiet: true });
    }
    if (here()) {
        loadList({ keep: true });
        loadDoubtsQuiet();
    } else tk.stale = true;
}

const loadDoubtsQuiet = () => loadDoubts();

/* ---------- keys ---------- */

const rows = () => [...(dom?.content.querySelectorAll(tk.tab === 'all' ? '.tk-row, .tk-skel' : '.tk-doubt') ?? [])];

function focusedIndex() {
    const el = document.activeElement?.closest?.(tk.tab === 'all' ? '.tk-row, .tk-skel' : '.tk-doubt');
    if (!el || !dom?.content.contains(el)) return null;

    return Number(el.dataset.i);
}

/** The keys on row (or doubt) $i of the view, scrolled into view: drawn first if the list had not drawn it. */
function focusRow(i, { scroll = true, visible = true } = {}) {
    const count = tk.tab === 'all' ? (tk.pages.total ?? 0) : tk.doubts.items.length;
    if (!count) return;
    const at = Math.max(0, Math.min(count - 1, i));
    tk.sel[tk.tab] = at;
    let el = dom.content.querySelector(`[data-i="${at}"]`);
    if (!el && scroll) {
        // Far from what is drawn (End, a long jump): to its estimated place, then drawn.
        const box = dom.content.querySelector('[data-vlist]');
        const main = document.querySelector('.main');
        if (box && main) {
            main.scrollTop = box.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop + at * (tk.tab === 'all' ? ROW : DOUBT);
            refreshLists(main);
            el = dom.content.querySelector(`[data-i="${at}"]`);
        }
    }
    if (!el) return;
    if (scroll) el.scrollIntoView({ block: 'nearest' });
    // The ring only where the keys brought it: a click on a tab or Back puts the keys there without one.
    el.focus({ preventScroll: true, focusVisible: visible });
}

/** Whether the focus shows its ring now: kept so when the list is drawn again under it. */
const ringShown = () => Boolean(document.activeElement?.matches?.(':focus-visible'));

function keydown(event) {
    if (event.ctrlKey && event.key.toLowerCase() === 'z' && !event.shiftKey && !event.altKey) {
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
        event.preventDefault();
        return undo();
    }
    if (event.ctrlKey || event.metaKey || event.altKey || tk.problem) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    const key = event.key;
    const inList = dom?.content.contains(event.target) || event.target === document.body;
    if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'PageDown' || key === 'PageUp' || ((key === 'Home' || key === 'End') && inList)) {
        if (!inList && !dom?.root.contains(event.target)) return;
        const now = focusedIndex() ?? (key === 'ArrowDown' && document.activeElement === document.body ? -1 : tk.sel[tk.tab]);
        const page = Math.max(1, Math.floor((document.querySelector('.main')?.clientHeight ?? 600) / (tk.tab === 'all' ? ROW : DOUBT)));
        const step = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page }[key];
        event.preventDefault();
        if (key === 'Home') return focusRow(0);
        if (key === 'End') return focusRow(Number.MAX_SAFE_INTEGER);

        return focusRow(now + step);
    }
    if (key === 'Escape') {
        if (tk.tab === 'doubts') {
            event.preventDefault();
            return setTab('all');
        }
        return;
    }
    if (tk.tab !== 'doubts') return;
    const card = event.target.closest?.('.tk-doubt') ?? dom?.content.querySelector(`.tk-doubt[data-i="${tk.sel.doubts}"]`);
    const d = card ? doubtOf(card.dataset.sid) : null;
    const k = key.toLowerCase();
    if (k === 'u') {
        event.preventDefault();
        return undo();
    }
    if (!d) return;
    if (k === 'y' || k === 'n') {
        event.preventDefault();
        return answer(d, k === 'y');
    }
    if (key === 'Enter' && event.target === card) {
        event.preventDefault();
        return openFromList(card, () => openSession(d.session.id, { back: 'tasks' }));
    }
    if (k === 't' && d.candidate) {
        event.preventDefault();
        return openFromList(card, () => openTask(d.candidate.id, { view: 'tasks' }));
    }
}

// The row or doubt the keys (or a click) land on is the list's stop for Tab from then on.
document.addEventListener('focusin', (event) => {
    if (state.view !== 'tasks' || !dom?.content.contains(event.target)) return;
    const el = event.target.closest?.(tk.tab === 'all' ? '.tk-row' : '.tk-doubt');
    if (el) makeStop(el);
});

/* ---------- going to a task, a session, and back ---------- */

/** Leaves the list for $open(), remembering where it was and what the keys were on. */
function openFromList(el, open) {
    const item = el.closest('[data-i]');
    if (item) tk.sel[tk.tab] = Number(item.dataset.i);
    tk.scroll[tk.tab] = document.querySelector('.main')?.scrollTop ?? 0;
    tk.returning = true;
    open();
}

function setTab(tab) {
    if (tk.tab === tab) return;
    tk.scroll[tk.tab] = document.querySelector('.main')?.scrollTop ?? 0;
    tk.tab = tab;
    paintContent();
    const main = document.querySelector('.main');
    if (main) {
        main.scrollTop = tk.scroll[tab];
        refreshLists(main);
    }
    afterDraw();
    focusRow(tk.sel[tab], { scroll: false, visible: false });
}

/* ---------- the screen ---------- */

function problemHtml(p) {
    if (p.kind === 'newer' || state.local.status?.newer) return newerHtml();
    if (p.kind === 'noindex') {
        const refused = !going() && state.local.hello?.allowed === false;
        return emptyHtml(
            'disk',
            going() ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet',
            going()
                ? 'Tasks show up when the first indexing is done: the sessions it reads are grouped at its end. It goes on in the background, also when KeepPlain is closed.'
                : `Tasks are made from the index of your agents’ sessions on this computer: it is built here, from your agents’ folders, and none of it leaves this computer.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`,
            going()
                ? '<button class="btn" data-action="ix-toggle">See how far it is</button>'
                : `<div class="row">${refused ? '' : '<button class="btn primary" data-action="ix-index">Index my sessions</button>'}<button class="btn ghost" data-action="go" data-view="home">The index on Home</button></div>`,
        );
    }
    if (p.kind === 'old') return emptyHtml('download', 'Tasks need a newer KeepPlain', 'The KeepPlain program on this computer cannot group your sessions into tasks yet. An update brings it.', '<button class="btn primary" data-action="ix-update">Check for updates</button>');

    return emptyHtml('alert', 'Could not read your tasks', esc(p.text || 'KeepPlain did not answer.'), '<button class="btn primary" data-action="tk-retry">Try again</button>');
}

function viewTasks() {
    return `<div class="page tk-page">
        <header class="page-head"><div class="grow"><h1>Tasks</h1><p class="sub">Your sessions gathered into tasks by what they share: the repository and branch, the files, a task number, a session continued. Where KeepPlain was unsure, it asks you.</p></div></header>
        ${tk.problem ? problemHtml(tk.problem) : `<div data-keep="tasks-body"></div>`}
    </div>`;
}

// The index changes the tasks: a run that ended reads them again (and the sidebar's number); with no index yet, a run
// going on is asked now and then, as the first sessions come in.
let retriedAt = 0;
let wasGoing = null;
window.ct.onServe?.(({ method, params } = {}) => {
    // A run began or ended: the words of an empty list or of no doubts depend on it.
    if (wasGoing !== going()) {
        wasGoing = going();
        if (here() && !tk.problem && (!tk.pages.total || (tk.tab === 'doubts' && !tk.doubts.items.length))) paintContent();
    }
    if (method === 'index.finished' && params?.run?.status === 'done') {
        // The run grouped again with every answer kept meanwhile: what the index asks now is what waits.
        tk.doubts.out.clear();
        if (shellShown()) countDoubts();
        if (here() && tk.problem?.kind !== 'old') return load({ quiet: !tk.problem });
        if (state.view === 'task') loadTask({ quiet: true });
        tk.stale = true;
        return;
    }
    if (method !== 'index.progress' || tk.problem?.kind !== 'noindex' || !here() || Date.now() - retriedAt < RETRY_WHILE_INDEXING_MS) return;
    retriedAt = Date.now();
    load({ quiet: false });
});

// Scrolled: the pages of the rows that came into view.
let scrollQueued = false;
document.addEventListener('scroll', (event) => {
    if (!here() || tk.tab !== 'all' || scrollQueued || !event.target.classList?.contains('main')) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
        scrollQueued = false;
        afterDraw();
    });
}, true);

/** Tasks at the sessions that ask whether they belong to a task, from another screen (Home's "Waiting for you"). */
export function openDoubts() {
    if (state.view === 'tasks') return setTab('doubts');
    tk.tab = 'doubts';
    go('tasks');
}

registerScreen({
    id: 'tasks',
    keys: [["↑ ↓","between tasks"], ["Home End","the first, the last"], ["Enter","open"], ["Ctrl Z","undo the last answer"]],
    nav: { label: 'Tasks', icon: 'tasks', badge: () => tk.doubtCount ?? state.local.status?.doubts ?? 0 },
    view: viewTasks,
    // The tab shown (the history's step); a step back to the list finds it as it was left.
    place: () => ({ key: 'tasks', tab: tk.tab }),
    restore(p) {
        if (p?.tab) tk.tab = p.tab;
        tk.returning = true;
    },
    enter() {
        const first = !dom;
        if (first) {
            build();
            render();
        }
        const back = tk.returning;
        tk.returning = false;
        if (first || tk.problem) return load();
        // Back from a task or a session: the same view, at the same place, the keys on the row that was opened.
        paintContent();
        restore(back);
        // Opened from elsewhere: everything read again (and whether this program takes answers), what shows staying
        // meanwhile; back from a task or a session, only if the grouping changed since.
        if (!back) tk.hello = null;
        if (!back || tk.stale) {
            tk.stale = false;
            load({ quiet: true });
        }
    },
    leave(next) {
        if (next !== 'task' && next !== 'session') {
            tk.scroll = { all: 0, doubts: 0 };
            tk.sel = { all: 0, doubts: 0 };
            tk.notice = tk.notice?.kind === 'busy' ? tk.notice : null;
        }
        return false;
    },
    focus: () => (here() && !tk.problem ? load({ quiet: true }) : null),
    keydown,
    actions: {
        click: {
            'tk-tab': (el) => setTab(el.dataset.tab),
            'tk-open': (el) => openFromList(el, () => openTask(el.dataset.id, { view: 'tasks' })),
            'tk-open-session': (el) => {
                if (state.view === 'task') return openSession(el.dataset.id, { back: 'task' });
                openFromList(el, () => openSession(el.dataset.id, { back: 'tasks' }));
            },
            'tk-open-task': (el) => {
                if (state.view === 'task') return el.dataset.id === state.task?.id ? null : openTask(el.dataset.id, state.task.back);
                openFromList(el, () => openTask(el.dataset.id, { view: 'tasks' }));
            },
            'tk-same': (el) => answer(doubtOf(el.dataset.sid), true),
            'tk-apart': (el) => answer(doubtOf(el.dataset.sid), false),
            'tk-undo': () => undo(),
            'tk-notice-close': () => {
                tk.notice = null;
                paintNotice();
            },
            'tk-reload': () => load({ quiet: true }),
            'tk-more': () => {
                tk.listError = null;
                afterDraw();
            },
            'tk-retry': () => {
                Object.assign(tk, { hello: null, problem: null });
                render();
                load();
            },
            'tk-all-projects': () => setProject(null),
        },
        change: {
            'tk-project': (el) => setProject(el.value || null),
        },
    },
});

function setProject(key) {
    tk.project = key;
    tk.sel = { all: 0, doubts: 0 };
    tk.scroll = { all: 0, doubts: 0 };
    document.querySelector('.main')?.scrollTo(0, 0);
    tk.doubts = createDoubts();
    tk.pages.clear();
    paintContent();
    generation++;
    loadList().then(() => loadDoubts());
}

/** The view where it was when a task or a session was opened from it. */
function restore(back) {
    const main = document.querySelector('.main');
    if (!main) return;
    main.scrollTop = back ? tk.scroll[tk.tab] : 0;
    refreshLists(main);
    afterDraw();
    if (back) focusRow(tk.sel[tk.tab], { scroll: false, visible: false });
}

/* ---------- one task ---------- */

let taskDom = null;

function buildTask() {
    const root = document.createElement('div');
    root.className = 'tk-task-body';
    root.innerHTML = '<div class="tk-notice-slot" aria-live="polite"></div><div class="tk-task-content"></div>';
    taskDom = { root, notice: root.querySelector('.tk-notice-slot'), content: root.querySelector('.tk-task-content') };
    keepElement('task-body', root);
}

/** Opens task $id's page; back: {view: tasks|search|session, session?, back?}: where its Back goes. */
export function openTask(id, back = { view: 'tasks' }) {
    state.task = { id, back, data: null, error: null, code: null, sel: 0, scroll: 0, returning: false };
    go('task');
}
setTaskOpener(openTask);

async function loadTask({ quiet = false } = {}) {
    const open = state.task;
    if (!open) return;
    if (!quiet) {
        open.data = null;
        paintTask();
    }
    if (!tk.hello) await hello();
    const r = await serve('tasks.get', { id: open.id });
    if (state.task !== open) return;
    if (r.ok) Object.assign(open, { data: r.result, error: null, code: null });
    else Object.assign(open, { error: r.error || 'KeepPlain did not answer.', code: r.code, data: r.code === -32002 ? null : open.data });
    paintTask();
    render();
}

const BACKS = { tasks: () => (tk.tab === 'doubts' ? 'Waiting for you' : 'Tasks'), search: () => 'Search', session: () => 'Session' };

/** A step back along the window's history (the list, a search, a session as it was left); nothing before it, Tasks. */
function taskBack() {
    stepBack(state.task?.back?.view === 'search' ? 'search' : 'tasks');
}

/** Where the person is on a task's page, as keys (the history's step): the task, its session row, the scroll. */
function placeOfTask() {
    const open = state.task;
    if (!open) return null;
    const el = document.activeElement?.closest?.('.tk-sopen');
    return { key: open.id, id: open.id, from: open.back?.view ?? 'tasks', sel: el ? Number(el.dataset.i) : open.sel, scroll: document.querySelector('.main')?.scrollTop ?? open.scroll ?? 0 };
}

/** A step of the history back (or forward) to a task's page: as it was left, or that task opened again. */
function restoreTask(p) {
    if (!p?.id) return;
    if (state.task?.id === p.id && state.task.data) return Object.assign(state.task, { returning: true, sel: p.sel ?? 0, scroll: p.scroll ?? 0 });
    state.task = { id: p.id, back: { view: p.from ?? 'tasks' }, data: null, error: null, code: null, sel: p.sel ?? 0, scroll: p.scroll ?? 0, returning: false };
}

function sessionRow(s, i, task) {
    const joined = LINKS[s.task_link] ?? '';
    const notHere = s.task_link === 'person' && allowed()
        ? `<button class="btn sm ghost" data-action="tk-withdraw" data-sid="${esc(s.id)}" ${tk.busy ? 'disabled' : ''} title="You said this session is part of this task: take that answer back, and KeepPlain asks again">${icon('undo', 'sm')}Take back my answer</button>`
        : '';
    const unsure = s.doubt ? `${sep}<span class="badge tk-unsure" title="May belong to ${esc(s.doubt.title ?? 'another task')}">${icon('alert', 'sm')}unsure</span>` : '';
    // A session another one started: whose it is.
    const by = startedWords(s.started_by);
    const started = by ? `${sep}<span class="ix-started" title="${esc(by)}">${icon('link', 'sm')}${esc(by)}</span>` : '';

    return `<div class="session ix-row tk-srow">
        <button class="ix-open tk-sopen" data-action="tk-open-session" data-id="${esc(s.id)}" data-i="${i}" title="Open ${esc(titleOf(s))}">
            ${mark(s.agent, 'sm')}
            <span class="grow"><span class="what">${esc(titleOf(s))}</span>
                <span class="meta"><span class="when" title="${esc(dateTime(s.at))}">${esc(dateTime(s.started_at ?? s.at))}</span>${sep}<span>${esc(sizeOf(s))}</span>${joined && task.sessions > 1 ? `${sep}<span class="tk-joined">${esc(joined)}</span>` : ''}${started}${unsure}</span></span>
        </button>${notHere}
    </div>`;
}

function paintTask() {
    if (!taskDom) return;
    taskDom.notice.innerHTML = noticeHtml();
    const open = state.task;
    let html;
    if (!open) html = '';
    else if (!open.data) {
        if (open.code === -32002) html = emptyHtml('search', 'This task is not there any more', going() ? 'Indexing is going on: the grouping is made again as sessions are read, and this task may have joined another.' : 'Its sessions were grouped again since (an answer, an indexing): they are in another task now.', '<button class="btn" data-action="tk-back">Back</button>');
        else if (open.code === -32008 || open.code === -32005) html = problemHtml({ kind: open.code === -32008 ? 'newer' : 'noindex' });
        else if (open.code === 'old_program' || open.code === -32601) html = problemHtml({ kind: 'old' });
        else if (open.error) html = emptyHtml('alert', 'Could not open this task', esc(open.error), '<button class="btn primary" data-action="tk-task-retry">Try again</button>');
        else html = `<div class="sv-head sv-skel"><div class="grow"><div class="skel-line w60"></div><div class="skel-line w40"></div></div></div><div class="list">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
    } else {
        const { task, sessions, doubts } = open.data;
        const project = task.project ? projectName(task.project) : null;
        const first = sessions.at(-1);
        const facts = [
            ...(project ? [`<span class="sv-project" title="${esc(task.project?.root ?? '')}">${icon('folder', 'sm')}${esc(project)}</span>`] : []),
            `<span>${task.agents.map((a) => `${mark(a, 'xs')} ${esc(agentName(a))}`).join(', ')}</span>`,
            `<span>${esc(plural(task.sessions, 'session'))}</span>`,
            ...(first?.started_at ? [`<span>started ${esc(dateTime(first.started_at))}</span>`] : []),
            ...(sessions[0]?.at ? [`<span>last active ${esc(when(sessions[0].at))}</span>`] : []),
        ];
        const waiting = (doubts ?? []).filter((d) => d.candidate);
        html = `<header class="sv-head tk-head"><div class="grow"><p class="eyebrow">Task</p><h1 class="clamp-2" title="${esc(taskName(task))}">${esc(taskName(task))}</h1>
                <div class="metas">${facts.join(sep)}</div></div></header>
            ${error(open)}
            ${waiting.length ? `<h2 class="list-title">Waiting for your answer <span class="faint">${n(waiting.length)}</span></h2><div class="tk-doubts">${waiting.map((d, i) => doubtHtml(d, i, task.id)).join('')}</div>` : ''}
            <h2 class="list-title">Sessions <span class="faint">${n(sessions.length)}</span></h2>
            <p class="small faint tk-hint"><span class="kbd">↑</span> <span class="kbd">↓</span> move · <span class="kbd">Enter</span> open · <span class="kbd">Esc</span> back · newest first</p>
            <div class="list tk-sessions">${sessions.map((s, i) => sessionRow(s, i, task)).join('')}</div>`;
    }
    const had = document.activeElement && taskDom.content.contains(document.activeElement) ? document.activeElement.dataset.i : null;
    taskDom.content.innerHTML = html;
    if (had !== null && had !== undefined) taskDom.content.querySelector(`.tk-sopen[data-i="${had}"]`)?.focus({ preventScroll: true });
}

const error = (open) => (open.error && open.data ? alertHtml('bad', `Could not read it again: ${open.error}`) : '');

function viewTask() {
    // The words of the way back: the step before in the window's history (the list, a search, a session).
    const label = BACKS[before(1)?.view ?? state.task?.back?.view]?.() ?? 'Back';

    return `<div class="page tk-page"><button class="back" data-action="tk-back">${icon('back', 'sm')}${esc(label)}</button>
        <div data-keep="task-body"></div></div>`;
}

function taskKeydown(event) {
    if (event.ctrlKey && event.key.toLowerCase() === 'z' && !event.shiftKey && !event.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) {
        event.preventDefault();
        return undo();
    }
    if (event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    const key = event.key;
    if (key === 'Escape') {
        event.preventDefault();
        return taskBack();
    }
    const list = [...(taskDom?.content.querySelectorAll('.tk-sopen') ?? [])];
    if (key === 'ArrowDown' || key === 'ArrowUp') {
        const i = list.indexOf(document.activeElement);
        const next = list[i === -1 ? (key === 'ArrowDown' ? 0 : list.length - 1) : i + (key === 'ArrowDown' ? 1 : -1)];
        if (!next) return;
        event.preventDefault();
        next.scrollIntoView({ block: 'nearest' });
        next.focus({ preventScroll: true, focusVisible: true });
        return;
    }
    const card = event.target.closest?.('.tk-doubt');
    const d = card ? doubtOf(card.dataset.sid) : null;
    const k = key.toLowerCase();
    if (k === 'u') {
        event.preventDefault();
        return undo();
    }
    if (d && (k === 'y' || k === 'n')) {
        event.preventDefault();
        answer(d, k === 'y');
    }
}

registerScreen({
    id: 'task',
    // Opened from Search, Search stays lit in the sidebar (as for a session opened there); from anywhere else, Tasks.
    get navAs() {
        return state.task?.back?.view === 'search' ? 'search' : 'tasks';
    },
    view: viewTask,
    place: placeOfTask,
    restore: restoreTask,
    enter() {
        const open = state.task;
        if (!open) return go('tasks');
        if (!taskDom) {
            buildTask();
            render();
        }
        // Back from one of its sessions: the page as it was, at the same place, the keys on that session.
        if (open.returning && open.data) {
            open.returning = false;
            paintTask();
            const main = document.querySelector('.main');
            if (main) main.scrollTop = open.scroll;
            taskDom.content.querySelector(`.tk-sopen[data-i="${open.sel}"]`)?.focus({ preventScroll: true });
            if (tk.stale) loadTask({ quiet: true });
            return;
        }
        loadTask();
    },
    leave(next) {
        const open = state.task;
        if (next === 'session' && open) {
            open.scroll = document.querySelector('.main')?.scrollTop ?? 0;
            const el = document.activeElement?.closest?.('.tk-sopen');
            open.sel = el ? Number(el.dataset.i) : open.sel;
            open.returning = true;
        } else if (open?.back?.view === 'session' && next !== 'session') closeSession();
        // The line an answer left (with its Undo) stays while the person goes between the list, its tasks and sessions.
        if (next !== 'session' && open?.back?.view !== 'tasks') tk.notice = tk.notice?.kind === 'busy' ? tk.notice : null;
        return false;
    },
    keydown: taskKeydown,
    actions: {
        click: {
            'tk-back': () => taskBack(),
            'tk-task-retry': () => loadTask(),
            // A session the person said is part of this task (task_link person): that answer taken back, the same call
            // as Undo; the grouping as before it, and its question waits again.
            'tk-withdraw': (el) => {
                const open = state.task;
                const s = open?.data?.sessions.find((x) => x.id === el.dataset.sid);
                if (!s || tk.busy || !allowed()) return;
                if (!undoReady()) return toast(UNDO_LATER);
                withdraw({ session: s.id, task: open.id, asked: { session: s, candidate: open.data.task, same: true }, at: -1 });
            },
        },
    },
});
