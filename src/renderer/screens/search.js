// Search: the person's own work on this computer, found in the local index as they type (`keepplain serve`:
// search.query, the search the agents' search_my_work runs), in the project chosen or in all of them. Tasks come best
// first, each with the sessions the words were found in and an excerpt of the turn; a click opens the Session screen on
// that turn, and its Back comes back here to the same results, query and place. More of the list comes as the person
// scrolls to its end (next_cursor). Reached from the sidebar, or with Ctrl+K (⌘K) or / from any screen.
//
// The field, the project and the results are one element kept out of the shell's render (keepElement): typing redraws
// only the results, a toast or the index's progress draws the page around them, and the field keeps its caret and its
// undo. Answers are taken by ../search-view.js createSearcher: one question out at a time, the newest waiting, an
// answer to an older question dropped. Its state is state.search.
import { agentName, ago, esc, icon, mark, plural } from '../lib/html.js';
import { render, serve, state } from '../core.js';
import { indexNote } from '../parts/local-index.js';
import { indexState } from '../setup.js';
import { WHERE, addPage, createSearcher, markedHtml, openAt, outcome, queryParams, whoseTurn } from '../search-view.js';
import { go, keepElement, registerScreen } from '../shell.js';
import { openSession } from './session.js';
import { openTask as openTaskPage } from '../task-link.js';
import './search.css';

/** How close to the end of the list (px) the next page is asked for. */
const MORE_AT = 700;
/** The wait before "Searching…" shows: a quick answer does not flash it. */
const SEARCHING_AFTER_MS = 150;

state.search = {
    query: '',
    /** The project searched (its key), or null: all projects. Taken from Sessions' choice the first time. */
    project: undefined,
    projects: null,
    /** The answer shown: {params, status, words_matched, next_cursor, tasks, peek?}, or null. */
    answer: null,
    /** What stands instead of results: null, or {kind: noindex|old|failed, text}. */
    problem: null,
    asking: false,
    /** Enter was pressed in the field before the answer to what it holds came: the first result opens when it does. */
    enter: false,
    more: false,
    moreError: null,
    /** Where the page was, and the result opened, when a session was opened from here. */
    scroll: 0,
    opened: null,
};
const sr = state.search;
const searcher = createSearcher((params) => serve('search.query', params));

/* ---------- the kept part: field, project, results ---------- */

let dom = null;

function build() {
    const root = document.createElement('div');
    root.className = 'sr-body';
    root.innerHTML = `<div class="toolbar sr-bar">
            <div class="search">${icon('search', 'sm')}<input class="text sr-input" type="text" placeholder="Search your sessions: a prompt’s words, an error, a file, a class…" autocomplete="off" spellcheck="false" aria-label="Search your sessions" aria-describedby="sr-status" data-action="sr-input"><span class="spinner sr-spin" hidden></span></div>
            <label class="ix-project sr-project"><span class="sr">Where</span><select class="select" data-action="sr-project" aria-label="Where to search"></select></label>
        </div>
        <div id="sr-status" class="sr-status small muted" aria-live="polite"></div>
        <div class="sr-results"></div>
        <div class="sr-more small muted" aria-live="polite"></div>`;
    dom = {
        root,
        input: root.querySelector('.sr-input'),
        spin: root.querySelector('.sr-spin'),
        select: root.querySelector('select'),
        status: root.querySelector('.sr-status'),
        results: root.querySelector('.sr-results'),
        more: root.querySelector('.sr-more'),
    };
    dom.input.value = sr.query;
    keepElement('search-body', root);
}

const projectOf = (key) => sr.projects?.find((p) => p.key === key) ?? null;
const projectName = (p) => p?.name ?? (p?.root ? p.root.split(/[\\/]/).filter(Boolean).at(-1) : null) ?? 'a project without a name';
const here = () => (sr.project ? projectName(projectOf(sr.project)) : null);

function paintProjects() {
    const list = sr.projects ?? [];
    const options = ['<option value="">All projects</option>', ...list.map((p) => `<option value="${esc(p.key)}">${esc(projectName(p))} (${esc(p.sessions)})</option>`)];
    dom.select.innerHTML = options.join('');
    dom.select.value = sr.project ?? '';
    dom.select.disabled = !list.length;
}

/* ---------- results as HTML ---------- */

const when = (iso) => (iso ? ago(iso) : '');

function hitHtml(task, s, t, i) {
    const ex = s.excerpt;
    const whose = whoseTurn(ex);
    const flags = [
        `<span class="badge">${esc(WHERE[s.in] ?? s.in)}</span>`,
        ...(whose?.other ? [`<span class="badge accent sr-from">${icon('users', 'sm')}${esc(whose.label)}</span>`] : []),
        ...(s.rejected ? [`<span class="badge warn" title="${esc(s.rejected.note ?? '')}">Later found wrong</span>`] : []),
        ...(s.superseded ? [`<span class="badge warn" title="${esc(s.superseded.reason ?? '')}">Changed again later</span>`] : []),
    ];
    const title = s.title && s.title !== task.title ? `<span class="what">${esc(s.title)}</span>` : '';
    const change = s.change ? `<span class="sr-change small"><span class="mono">${esc(s.change.path ?? s.change.commit ?? '')}</span>${s.change.own === false ? '<span class="faint"> (seen, not made here)</span>' : ''}</span>` : '';
    const text = ex?.text ? `<span class="sr-excerpt${ex.role === 'tool' ? ' tool' : ''}">${whose && !whose.other ? `<span class="sr-role">${esc(whose.label)}</span>` : ''}${markedHtml(ex.text, sr.answer?.params?.query)}</span>` : '';
    const note = s.note ? `<span class="small faint">${esc(s.note)}</span>` : '';
    const at = openAt(s);

    return `<button class="sr-hit" data-action="sr-open" data-t="${t}" data-s="${i}" title="Open this session${at.cursor !== null ? ` at turn ${at.cursor + 1}` : ''}">
        <span class="sr-hit-head">${s.agent && s.agent !== task.agent ? mark(s.agent, 'xs') : ''}${title}${flags.join('')}<span class="grow"></span><span class="when">${esc(when(s.at))}</span></span>
        ${change}${text}${note}
    </button>`;
}

function taskHtml(task, t) {
    const meta = [
        `${mark(task.agent, 'xs')}<span>${esc(task.agent_name ?? agentName(task.agent))}</span>`,
        ...(!sr.project && task.project ? [`<span class="sr-proj">${icon('folder', 'sm')}${esc(projectName(task.project))}</span>`] : []),
        `<span class="when">${esc(when(task.updated_at))}</span>`,
        `<button class="link sr-task-link" data-action="sr-task" data-t="${t}" title="Every session of this task">Open the task</button>`,
    ];
    const sessions = task.matched_sessions ?? [];
    const body = sessions.length
        ? sessions.map((s, i) => hitHtml(task, s, t, i)).join('')
        : `<button class="sr-hit sr-task-open" data-action="sr-open-task" data-t="${t}" title="Open its latest session"><span class="sr-hit-head"><span class="what">Open its latest session</span><span class="grow"></span>${icon('arrow', 'sm')}</span></button>`;

    return `<section class="sr-task" aria-label="${esc(task.title)}">
        <header class="sr-task-head"><h2 class="clamp-2">${esc(task.title || 'Untitled task')}</h2><div class="meta">${meta.join('<span class="sep"></span>')}</div></header>
        <div class="list">${body}</div>
    </section>`;
}

const tasksHtml = (tasks, from = 0) => tasks.map((task, i) => taskHtml(task, from + i)).join('');

function emptyHtml(ic, title, text, actions = '') {
    return `<div class="empty-state">${icon(ic)}<h2>${title}</h2><p class="muted">${text}</p>${actions}</div>`;
}

function introHtml() {
    return emptyHtml(
        'search',
        'Find your earlier work',
        'Type what you remember of it: words of a prompt or a reply, an error, a file or a class (“matcher” finds TaskMatcher). Russian or English, any form of a word. Everything is searched on this computer; nothing leaves it.',
        `<p class="small faint sr-keys"><span class="kbd">↑</span> <span class="kbd">↓</span> move · <span class="kbd">Enter</span> open · <span class="kbd">Esc</span> clear · <span class="kbd">Ctrl</span> <span class="kbd">K</span> search from any screen</p>`,
    );
}

function problemHtml(p) {
    const going = indexState(state.local.status) === 'going';
    if (p.kind === 'noindex') {
        const refused = !going && state.local.hello?.allowed === false;
        return emptyHtml(
            'disk',
            going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet',
            going
                ? 'Search starts as soon as the first sessions are read, and finds more as indexing goes on: in the background, also when KeepPlain is closed.'
                : `Search reads the index of your agents’ sessions on this computer. It is built here, from your agents’ folders, and nothing leaves this computer.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`,
            going
                ? '<button class="btn" data-action="ix-toggle">See how far it is</button>'
                : `<div class="row">${refused ? '' : '<button class="btn primary" data-action="ix-index">Index my sessions</button>'}<button class="btn ghost" data-action="go" data-view="home">The index on Home</button></div>`,
        );
    }
    if (p.kind === 'old') return emptyHtml('download', 'Search needs a newer KeepPlain', 'The KeepPlain program on this computer cannot search your sessions yet. An update brings it.', '<button class="btn primary" data-action="ix-update">Check for updates</button>');

    return emptyHtml('alert', 'Could not search', esc(p.text || 'KeepPlain did not answer.'), '<button class="btn primary" data-action="sr-retry">Try again</button>');
}

/**
 * What stands instead of the field and the results (no index, a program too old, a failure), or null. Drawn by the
 * screen's view, not in the kept part: the shell draws it again as the index's run goes on.
 */
function setProblem(problem) {
    sr.problem = problem;
    render();
}

/** The results area, the line above it and the one below, from the state. */
function paint() {
    if (!dom || sr.problem) return;
    const a = sr.answer;
    let status = '';
    let html;
    if (!a) html = sr.asking || queryParams({ query: sr.query, project: sr.project }) ? '' : introHtml();
    else {
        const o = outcome(a, a.params);
        const where = a.params.project ? esc(here()) : 'all projects';
        if (o.kind === 'none_here') {
            const peek = a.peek;
            html = emptyHtml(
                'search',
                `Nothing in ${esc(here())}`,
                peek === undefined ? 'No session of this project has these words. Other projects may.' : peek ? 'No session of this project has these words, but sessions of other projects do.' : 'No session of this project has these words, nor of any other.',
                peek === false ? '' : `<button class="btn primary" data-action="sr-everywhere">Search all projects</button>`,
            );
        } else if (o.kind === 'none') {
            html = emptyHtml('search', 'Nothing found', `No session in ${where} has these words. Try fewer words, or another one for the same thing.`);
        } else {
            const what = o.kind === 'recent' ? `Latest tasks in ${where}` : o.kind === 'common' ? `These words are too common to search by: the latest tasks in ${where}` : `Best matches in ${where}`;
            status = `<span class="sr-what">${what}</span>`;
            const partial = o.partial ? `<div class="alert warn sr-partial">${icon('alert', 'sm')}<div class="grow">No task has all of your words: the best results miss one of them.</div></div>` : '';
            html = partial + tasksHtml(a.tasks);
        }
    }
    dom.status.innerHTML = status;
    dom.results.innerHTML = html;
    paintMore();
}

function paintMore() {
    const a = sr.answer;
    let html = '';
    if (a?.tasks?.length) {
        if (sr.moreError) html = `<div class="alert bad">${icon('alert', 'sm')}<div class="grow">Could not read more: ${esc(sr.moreError)}</div><button class="btn sm" data-action="sr-more">Try again</button></div>`;
        else if (a.next_cursor !== null && a.next_cursor !== undefined) html = sr.more ? '<span class="spinner"></span> Reading more…' : '';
        else if (a.tasks.length > 3) html = `<span class="faint">${plural(a.tasks.length, 'task')}, that is all.</span>`;
    }
    dom.more.innerHTML = html;
}

function spinner(on) {
    if (dom) dom.spin.hidden = !on;
}

/* ---------- asking ---------- */

let searchingTimer = 0;

/** Asks for what the field and the project say now; draws the answer unless a newer question came meanwhile. */
async function ask() {
    const params = queryParams({ query: sr.query, project: sr.project });
    clearTimeout(searchingTimer);
    if (!params) {
        searcher.drop();
        Object.assign(sr, { answer: null, asking: false, moreError: null });
        spinner(false);
        return paint();
    }
    sr.asking = true;
    searchingTimer = setTimeout(() => spinner(true), SEARCHING_AFTER_MS);
    const r = await searcher.ask(params);
    if (!r) return;
    clearTimeout(searchingTimer);
    spinner(false);
    sr.asking = false;
    sr.moreError = null;
    if (!r.ok) return failed(r);
    sr.answer = { ...r.result, params };
    if (sr.problem) setProblem(null);
    paint();
    if (dom) document.querySelector('.main')?.scrollTo({ top: 0 });
    const first = sr.enter ? items()[0] : null;
    sr.enter = false;
    if (first) return first.click();
    if (r.result.status === 'not_found_in_project') peekEverywhere(params);
    else moreIfShort();
}

/** Nothing in the project: whether the other projects have it, so the suggestion to search them says so. */
async function peekEverywhere(params) {
    const r = await searcher.ask({ ...queryParams({ query: params.query }), limit: 1 });
    if (!r || sr.answer?.params !== params) return;
    if (r.ok) sr.answer.peek = r.result.tasks.length > 0;
    paint();
}

function failed(r) {
    const code = r.code;
    sr.answer = null;
    setProblem(code === -32005 ? { kind: 'noindex' } : code === 'old_program' || code === -32601 ? { kind: 'old' } : { kind: 'failed', text: r.error });
}

/** The next page of the list, added under it. */
async function more() {
    const a = sr.answer;
    if (!a || sr.more || sr.problem || a.next_cursor === null || a.next_cursor === undefined || searcher.busy()) return;
    sr.more = true;
    sr.moreError = null;
    paintMore();
    const params = { ...a.params, cursor: a.next_cursor };
    const r = await searcher.ask(params);
    sr.more = false;
    if (!r || sr.answer !== a) return paintMore();
    if (!r.ok) {
        sr.moreError = r.error || 'KeepPlain did not answer.';
        return paintMore();
    }
    const shown = a.tasks.length;
    a.tasks = addPage(a.tasks, r.result.tasks);
    a.next_cursor = r.result.next_cursor;
    dom?.results.insertAdjacentHTML('beforeend', tasksHtml(a.tasks.slice(shown), shown));
    paintMore();
    moreIfShort();
}

/** Near the end of the list (or the list ends above the window's bottom): the next page. */
function moreIfShort() {
    const main = document.querySelector('.main');
    if (!main || state.view !== 'search') return;
    if (main.scrollHeight - main.scrollTop - main.clientHeight < MORE_AT) more();
}

async function loadProjects() {
    const r = await serve('sessions.projects');
    if (!r.ok) {
        failed(r);
        return false;
    }
    sr.projects = r.result.projects ?? [];
    if (sr.project && !projectOf(sr.project)) sr.project = null;
    paintProjects();
    // The index answers now: the field and the results come back.
    if (sr.problem) setProblem(null);

    return true;
}

/* ---------- opening a result ---------- */

function opened(el) {
    const t = Number(el.dataset.t);
    sr.opened = { t, s: el.dataset.s === undefined ? null : Number(el.dataset.s) };
    sr.scroll = document.querySelector('.main')?.scrollTop ?? 0;

    return sr.answer?.tasks[t];
}

function openHit(el) {
    const task = opened(el);
    const s = task?.matched_sessions?.[Number(el.dataset.s)];
    if (!s) return;
    const at = openAt(s);
    // The turn opens showing what was found in it: its excerpt's place, the words searched (screens/session.js reveal).
    const find = { text: s.excerpt?.text ?? '', query: sr.answer?.params?.query ?? '', path: s.excerpt ? null : (s.change?.path ?? null) };
    openSession(at.id, { cursor: at.cursor, back: 'search', find });
}

async function openTask(el) {
    const task = opened(el);
    if (!task) return;
    el.disabled = true;
    const r = await serve('tasks.get', { id: task.id });
    el.disabled = false;
    const latest = r.ok ? r.result.sessions?.[0] : null;
    if (latest) return openSession(latest.id, { back: 'search' });
    dom.status.innerHTML = `<span class="warn-text">${esc(r.ok ? 'This task has no session left in the index.' : r.error || 'KeepPlain did not answer.')}</span>`;
}

/* ---------- keys ---------- */

const items = () => [...(dom?.results.querySelectorAll('.sr-hit') ?? [])];

function focusField({ select = false } = {}) {
    if (!dom) return;
    dom.input.focus({ preventScroll: true });
    if (select) dom.input.select();
}

/** Up and down along the results; from the first one up, to the field. */
function step(el, by) {
    const list = items();
    const i = list.indexOf(el);
    const next = i === -1 ? (by > 0 ? list[0] : null) : list[i + by];
    if (next) {
        next.focus({ focusVisible: true });
        next.scrollIntoView({ block: 'nearest' });
        if (list.indexOf(next) >= list.length - 2) more();
    } else if (by < 0) focusField();
}

function resultKey(el, event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        step(el, event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        focusField({ select: true });
    }
}

/** Opens Search from any screen, or brings the field back to the keys on it. */
export function openSearch() {
    if (state.view === 'search') return focusField({ select: true });
    go('search');
}

// Ctrl+K (⌘K) from anywhere in the app; / where nothing is typed in. Not on the welcome, which has no sidebar.
document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || !document.querySelector('.shell')) return;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable;
    const ctrlK = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
    const slash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!ctrlK && !slash) return;
    event.preventDefault();
    event.stopPropagation();
    openSearch();
}, true);

// Scrolled near the end of the list: the next page.
let scrollQueued = false;
document.addEventListener('scroll', (event) => {
    if (state.view !== 'search' || scrollQueued || !event.target.classList?.contains('main')) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
        scrollQueued = false;
        moreIfShort();
    });
}, true);

// No index yet, and a run reads the sessions: asked again now and then as it goes (the index answers before the run
// ends, with what it has read so far) and once it is done.
const RETRY_WHILE_INDEXING_MS = 3000;
let retriedAt = 0;
window.ct.onServe?.(({ method, params } = {}) => {
    if (!['index.progress', 'index.finished'].includes(method) || sr.problem?.kind !== 'noindex' || state.view !== 'search') return;
    if (method === 'index.finished' ? params?.run?.status !== 'done' : Date.now() - retriedAt < RETRY_WHILE_INDEXING_MS) return;
    retriedAt = Date.now();
    loadProjects().then((ok) => ok && ask());
});

/* ---------- the screen ---------- */

function viewSearch() {
    return `<div class="page sr-page">
        <header class="page-head"><div class="grow"><h1>Search</h1><p class="sub">Your work in every session on this computer: what you asked, what the agents said, ran and changed. Open a result to read the session at that turn.</p></div></header>
        ${sr.problem ? problemHtml(sr.problem) : `${indexNote('Results may be incomplete until it is done.')}<div data-keep="search-body"></div>`}
    </div>`;
}

registerScreen({
    id: 'search',
    nav: { label: 'Search', icon: 'search' },
    view: viewSearch,
    enter() {
        const first = !dom;
        if (first) {
            build();
            render();
        }
        if (sr.project === undefined) sr.project = state.indexed?.project ?? null;
        const back = sr.opened;
        const main = document.querySelector('.main');
        if (back && main) {
            // Back from a session: the same results, at the same place, the keys on the result that was opened.
            main.scrollTop = sr.scroll;
            const list = items();
            const el = dom.results.querySelector(`.sr-hit[data-t="${back.t}"]${back.s === null ? '' : `[data-s="${back.s}"]`}`) ?? list[0];
            el?.focus({ preventScroll: true });
            sr.opened = null;
        } else focusField({ select: !first });
        if (first) paint();
        if (!sr.projects || sr.problem) loadProjects().then((ok) => ok && ask());
        else paintProjects();
    },
    leave(next) {
        if (next !== 'session' && next !== 'task') sr.opened = null;
        return false;
    },
    actions: {
        click: {
            'sr-open': (el) => openHit(el),
            'sr-task': (el) => {
                const task = opened(el);
                if (task) openTaskPage(task.id, { view: 'search' });
            },
            'sr-open-task': (el) => openTask(el),
            'sr-more': () => more(),
            'sr-retry': () => {
                setProblem(null);
                loadProjects().then((ok) => ok && ask());
            },
            'sr-everywhere': () => {
                sr.project = null;
                paintProjects();
                ask();
                focusField();
            },
        },
        change: {
            'sr-project': (el) => {
                sr.project = el.value || null;
                ask();
            },
        },
        input: {
            'sr-input': (el) => {
                sr.query = el.value;
                sr.enter = false;
                ask();
            },
        },
        keydown: {
            'sr-input': (el, event) => {
                if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    step(null, 1);
                } else if (event.key === 'Enter') {
                    // Enter in the field opens the first result: of what the field holds, once its answer is here.
                    event.preventDefault();
                    if (searcher.busy()) sr.enter = true;
                    else items()[0]?.click();
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    if (el.value) {
                        el.value = '';
                        sr.query = '';
                        ask();
                    }
                }
            },
            'sr-open': resultKey,
            'sr-open-task': resultKey,
        },
    },
});
