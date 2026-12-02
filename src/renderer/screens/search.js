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
import { render, serve, state, toast } from '../core.js';
import { newerHtml } from '../parts/local-index.js';
import { countAction } from '../parts/usage.js';
import { distinctNames } from '../projects.js';
import { startedWords } from '../session-tree.js';
import { bestTitle } from '../sessions-view.js';
import { GOING_REFRESH_MS, indexState } from '../setup.js';
import { WHERE, addPage, changedGroups, createSearcher, markedHtml, openAt, outcome, pathParams, queryParams, subagentWhere, whoseTurn } from '../search-view.js';
import { currentScreen, go, keepElement, registerScreen } from '../shell.js';
import { openSession } from './session.js';
import { openBlame } from '../blame-link.js';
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
    /**
     * The answer shown: {params, status, words_matched, next_cursor, tasks, peek?, changed}, or null. changed: when the
     * query names a file (pathOf), the sessions that changed it ({path, tasks, error}), else null.
     */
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
// The sessions that changed a file the query names: asked beside the words, by a searcher of its own (one question out
// at a time each, the newest counting).
const changes = createSearcher((params) => serve('search.query', params));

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
    const labels = distinctNames(list, 'a project without a name');
    const options = ['<option value="">All projects</option>', ...list.map((p) => `<option value="${esc(p.key)}">${esc(labels.get(p.key))} (${esc(p.sessions)})</option>`)];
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
        // Words a subagent's conversation has: whose and where, as the program asks (serve.mjs: search.query).
        ...(ex?.subagent ? [`<span class="badge sr-sub">${esc(subagentWhere(ex.subagent))}</span>`] : []),
        // A change a subagent made: by its name (the program's subagent_description).
        ...(!ex && s.change?.subagent ? [`<span class="badge sr-sub">${esc(s.change.subagent_description ? `Subagent · ${s.change.subagent_description}` : 'Made by a subagent')}</span>`] : []),
        ...(whose?.other ? [`<span class="badge accent sr-from">${icon('users', 'sm')}${esc(whose.label)}</span>`] : []),
        // A hit in a session another one started: whose it is (the program's started_by).
        ...(s.started_by ? [`<span class="badge sr-started" title="${esc(startedWords(s.started_by))}">${icon('link', 'sm')}${esc(startedWords(s.started_by))}</span>`] : []),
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

const OPS = { add: 'Created', update: 'Edited', delete: 'Deleted', move: 'Moved' };

/**
 * A session that changed one of the files found (paths[].files): what it did to the file, by whom (a subagent by its
 * name), its task, the other files of this name it changed.
 */
function fileHitHtml(s, t, i, g) {
    const c = s.change;
    const flags = [
        ...(OPS[c.op] ? [`<span class="badge">${OPS[c.op]}</span>`] : []),
        ...(c.subagent ? [`<span class="badge sr-sub">${esc(c.subagent_description ? `Subagent · ${c.subagent_description}` : 'Made by a subagent')}</span>`] : []),
        ...(s.started_by ? [`<span class="badge sr-started" title="${esc(startedWords(s.started_by))}">${icon('link', 'sm')}${esc(startedWords(s.started_by))}</span>`] : []),
        ...(s.rejected ? [`<span class="badge warn" title="${esc(s.rejected.note ?? '')}">Later found wrong</span>`] : []),
        ...(s.superseded ? [`<span class="badge warn" title="${esc(s.superseded.reason ?? '')}">Changed again later</span>`] : []),
    ];
    const title = `<span class="what">${esc(bestTitle(s).text)}</span>`;
    const task = s.task?.title && s.task.title !== s.title && s.task.title !== bestTitle(s).text ? `<span class="small muted sr-hit-task">Task: ${esc(s.task.title)}</span>` : '';
    const seen = c.own === false ? '<span class="small faint">Seen, not made here</span>' : '';
    const also = c.also?.length ? `<span class="sr-change small">Also changed ${c.also.map((p) => `<span class="mono">${esc(p)}</span>`).join(', ')}</span>` : '';
    const at = openAt(s);

    // Blame of the file opened at this session's edit of it, beside the hit (a button is not put in a button).
    const blame = blameHere(g) ? `<button class="btn xs sr-blame" data-action="sr-blame" data-g="${g}" data-s="${i}" title="Blame the file, this session’s edit of it opened">${icon('blame', 'sm')}Blame</button>` : '';

    return `<div class="sr-hit-row${blame ? ' with-blame' : ''}"><button class="sr-hit" data-action="sr-open" data-t="${t}" data-s="${i}" title="Open this session${at.cursor !== null ? ` at turn ${at.cursor + 1}` : ''}">
        <span class="sr-hit-head">${s.agent ? mark(s.agent, 'xs') : ''}${title}${flags.join('')}<span class="grow"></span><span class="when">${esc(when(s.at))}</span></span>
        ${task}${also}${seen}
    </button>${blame}</div>`;
}

/**
 * Whether a file found by its path can be blamed from here: its project's folder is on this computer (the project
 * searched), or not known yet (all projects searched: the session's own list of files says where, at the click).
 */
function blameHere() {
    const key = sr.answer?.params?.project;
    const p = key ? projectOf(key) : null;

    return !key || Boolean(p?.here && p.root);
}

/** The file of group $g on this computer: under the project's folder, or as the session that changed it lists it. */
async function blameFile(g, s) {
    const key = sr.answer?.params?.project;
    const p = key ? projectOf(key) : null;
    if (p?.here && p.root) return `${String(p.root).replace(/[\\/]+$/, '')}/${g.path}`;
    if (!s) return null;
    const r = await serve('sessions.files', { id: s.session_id });

    // A file in no git repository has no way into Blame (sessions.files repository false).
    const f = r.ok ? r.result.files.find((x) => x.path === g.path) : null;

    return f && f.repository !== false ? (f.file ?? null) : null;
}

/** Blame of a file found (the group's Blame), or of it at one session's edit (a hit's Blame). */
async function blameFromHit(el) {
    const g = sr.answer?.changed?.groups[Number(el.dataset.g)];
    if (!g) return;
    const sessions = g.tasks[0]?.matched_sessions ?? [];
    const s = el.dataset.s === undefined ? sessions[0] : sessions[Number(el.dataset.s)];
    el.disabled = true;
    const file = await blameFile(g, s);
    el.disabled = false;
    if (!file) return toast('That file is not on this computer: its project’s folder is elsewhere.', 'bad');
    sr.scroll = document.querySelector('.main')?.scrollTop ?? 0;
    openBlame(file, { at: el.dataset.s === undefined ? null : { session: s.session_id, cursor: s.change?.cursor ?? null, subagent: s.change?.subagent ?? null, loose: true }, back: 'search' });
}

const tasksHtml = (tasks, from = 0) => tasks.map((task, i) => taskHtml(task, from + i)).join('');

/**
 * The sessions that changed the file the query names, above what the words found: by its path, each at the turn that
 * changed it (a subagent's change marked so, opened at its block). A name or the end of a path that names files in
 * different places shows each file apart, with the sessions that changed it. The keys of its results are c0, c1… in the
 * order drawn.
 */
function changedHtml(c) {
    if (!c) return '';
    const mono = (p) => `<span class="mono">${esc(p)}</span>`;
    // One file: named in the heading. Files in different places (or found more than the sessions shown): each apart.
    const one = c.groups.length === 1 && !(c.found?.length > 1) ? c.groups[0].path : null;
    const blameOf = (g) => (blameHere() && c.groups[g] ? `<button class="btn soft xs blame-btn" data-action="sr-blame" data-g="${g}" title="Blame this file: the request behind each line">${icon('blame', 'sm')}Blame this file</button>` : '');
    const head = `<div class="sr-changed-top"><p class="eyebrow sr-changed-head">${one ? `Sessions that changed ${mono(one)}` : `Sessions that changed a file named ${mono(c.path)}`}</p>${one ? blameOf(0) : ''}</div>`;
    if (c.error) return `<section class="sr-changed">${head}<div class="alert bad">${icon('alert', 'sm')}<div class="grow">Could not ask which sessions changed it: ${esc(c.error)}</div></div></section>`;
    if (!c.tasks.length) return `<section class="sr-changed">${head}<p class="small muted">No session ${sr.answer?.params?.project ? 'of this project ' : ''}in the index changed a file with this name or path. A name is matched whole (${mono('app.py')} does not find ${mono('my_app.py')}), a path by its last parts (${mono('src/app.py')}).</p></section>`;

    let k = 0;
    // A file's sessions as one list, and how many more the program did not list.
    const tasks = (g) => {
        const t = `c${k++}`;
        const rows = (g.tasks[0]?.matched_sessions ?? []).map((s, i) => fileHitHtml(s, t, i, c.groups.indexOf(g))).join('');
        const more = g.more ? `<p class="small faint sr-changed-more">And ${plural(g.more, 'older session')} that changed it, not listed here.</p>` : '';
        return `${rows ? `<div class="list">${rows}</div>` : ''}${more}`;
    };
    const files = c.found && c.found.length > 1 ? `<p class="small muted sr-changed-count">${plural(c.found.length, 'file')} with this name, in different places: each with the sessions that changed it.</p>` : '';
    const body = one ? tasks(c.groups[0]) : c.groups.map((g, i) => `<div class="sr-changed-file"><div class="sr-changed-top"><h3 class="sr-changed-path">${mono(g.path)}</h3>${blameOf(i)}</div>${tasks(g)}</div>`).join('');
    const rest = c.rest.length ? `<p class="small faint sr-changed-rest">Found, but no session ${sr.answer?.params?.project ? 'of this project ' : ''}changed it: ${c.rest.map(mono).join(', ')}.</p>` : '';

    return `<section class="sr-changed">${head}${files}${body}${rest}</section>`;
}

function emptyHtml(ic, title, text, actions = '') {
    return `<div class="empty-state">${icon(ic)}<h2>${title}</h2><p class="muted">${text}</p>${actions}</div>`;
}

function introHtml() {
    return emptyHtml(
        'search',
        'Find your earlier work',
        'Type what you remember of it: words of a prompt or a reply, an error, a file or a class (“matcher” finds TaskMatcher). Russian or English, any form of a word. Everything is searched on this computer; what you search for never leaves it.',
        `<p class="small faint sr-keys"><span class="kbd">↑</span> <span class="kbd">↓</span> move · <span class="kbd">Enter</span> open · <span class="kbd">Esc</span> clear · <span class="kbd">Ctrl</span> <span class="kbd">K</span> search from any screen</p>`,
    );
}

function problemHtml(p) {
    if (p.kind === 'newer' || state.local.status?.newer) return newerHtml();
    const going = indexState(state.local.status) === 'going';
    if (p.kind === 'noindex') {
        const refused = !going && state.local.hello?.allowed === false;
        return emptyHtml(
            'disk',
            going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet',
            going
                ? 'Search starts as soon as the first sessions are read, and finds more as indexing goes on: in the background, also when KeepPlain is closed.'
                : `Search reads the index of your agents’ sessions on this computer. It is built here, from your agents’ folders, and none of it leaves this computer.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`,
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
    paint();
}

/** A failure of the search itself (serve stopped, say) stands under the field, which keeps what was typed. */
const failedHere = () => sr.problem?.kind === 'failed';

/** The results area, the line above it and the one below, from the state. */
function paint() {
    if (!dom || (sr.problem && !failedHere())) return;
    const a = sr.answer;
    let status = '';
    let html;
    if (failedHere()) html = problemHtml(sr.problem);
    else if (!a) html = sr.asking || queryParams({ query: sr.query, project: sr.project }) ? '' : introHtml();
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
            html = emptyHtml('search', a.changed?.tasks.length ? 'No other words found' : 'Nothing found', `No session in ${a.params.project ? esc(here()) : 'any project'} has these words. Try fewer words, or another one for the same thing.`);
        } else {
            const what = o.kind === 'recent' ? `Latest tasks in ${where}` : o.kind === 'common' ? `These words are too common to search by: the latest tasks in ${where}` : `Best matches in ${where}`;
            status = `<span class="sr-what">${what}</span>`;
            const partial = o.partial ? `<div class="alert warn sr-partial">${icon('alert', 'sm')}<div class="grow">No task has all of your words: the best results miss one of them.</div></div>` : '';
            html = partial + tasksHtml(a.tasks);
        }
    }
    dom.status.innerHTML = status;
    dom.results.innerHTML = (failedHere() || !a ? '' : changedHtml(a.changed)) + html;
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

/**
 * One search for the usage report (search, or search_empty when nothing was found): the answer the person stays on, not
 * each one drawn while they type. Never what was searched for.
 */
let countTimer = 0;
const COUNT_AFTER_MS = 2000;
function countSearch(result) {
    clearTimeout(countTimer);
    countTimer = setTimeout(() => countAction(result.tasks?.length ? 'search' : 'search_empty'), COUNT_AFTER_MS);
}

/** Asks for what the field and the project say now; draws the answer unless a newer question came meanwhile. */
async function ask() {
    const params = queryParams({ query: sr.query, project: sr.project });
    clearTimeout(searchingTimer);
    if (!params) {
        searcher.drop();
        changes.drop();
        Object.assign(sr, { answer: null, asking: false, moreError: null });
        spinner(false);
        return paint();
    }
    sr.asking = true;
    searchingTimer = setTimeout(() => spinner(true), SEARCHING_AFTER_MS);
    // A query that names a file: the sessions that changed it too, asked beside the words; drawn together.
    const byPath = pathParams({ query: sr.query, project: sr.project });
    if (!byPath) changes.drop();
    const [r, c] = await Promise.all([searcher.ask(params), byPath ? changes.ask(byPath) : null]);
    if (!r || (byPath && !c)) return;
    clearTimeout(searchingTimer);
    spinner(false);
    sr.asking = false;
    sr.moreError = null;
    if (!r.ok) return failed(r);
    let changed = null;
    if (byPath) {
        const by = changedGroups(c.ok ? c.result : null, byPath.paths[0]);
        changed = { path: byPath.paths[0], ...by, tasks: by.groups.flatMap((g) => g.tasks), error: c.ok ? null : c.error || 'KeepPlain did not answer.' };
    }
    sr.answer = { ...r.result, params, changed };
    if (sr.problem) setProblem(null);
    countSearch({ tasks: [...(r.result.tasks ?? []), ...(changed?.tasks ?? [])] });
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
    setProblem(code === -32008 ? { kind: 'newer' } : code === -32005 ? { kind: 'noindex' } : code === 'old_program' || code === -32601 ? { kind: 'old' } : { kind: 'failed', text: r.error });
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
    sr.projectsStale = false;
    if (sr.project && !projectOf(sr.project)) sr.project = null;
    paintProjects();
    // The index answers now: the field and the results come back.
    if (sr.problem) setProblem(null);

    return true;
}

/* ---------- opening a result ---------- */

function opened(el) {
    const t = el.dataset.t;
    sr.opened = { t, s: el.dataset.s === undefined ? null : Number(el.dataset.s) };
    sr.scroll = document.querySelector('.main')?.scrollTop ?? 0;

    // c<n>: a session that changed the file the query names; <n>: one the words found.
    return t.startsWith('c') ? sr.answer?.changed?.tasks[Number(t.slice(1))] : sr.answer?.tasks[Number(t)];
}

function openHit(el) {
    const task = opened(el);
    const s = task?.matched_sessions?.[Number(el.dataset.s)];
    if (!s) return;
    const at = openAt(s);
    // The turn opens showing what was found in it: its excerpt's place, the words searched (screens/session.js reveal).
    // In a subagent's conversation: its block opened at the turn of it the words are in.
    // A change a subagent made (change.subagent): its block opened at that file's line.
    const sub = s.excerpt?.subagent ? { id: s.excerpt.subagent.id, cursor: s.excerpt.subagent.cursor } : !s.excerpt && s.change?.subagent ? { id: s.change.subagent, cursor: null } : null;
    const find = { text: s.excerpt?.text ?? '', query: sr.answer?.params?.query ?? '', path: s.excerpt ? null : (s.change?.path ?? null), sub };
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

/** Search with $text in its field, asked at once (Home's field: Enter). */
export function searchFor(text) {
    sr.query = text;
    sr.opened = null;
    if (dom) dom.input.value = text;
    go('search');
    if (sr.projects && !sr.problem) ask();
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
    // "/" goes to the field of the screen shown, where it has one (Sessions' name filter); Ctrl+K always to Search.
    const field = slash ? currentScreen()?.find : null;
    const el = field ? document.querySelector(field) : null;
    if (el) return el.focus();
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
let projectsAt = 0;
window.ct.onServe?.(({ method, params } = {}) => {
    // While a run reads (a first one, or every session again after an update: finding 7 of the recheck), the list of
    // projects "Where" offers grows with it: read again every GOING_REFRESH_MS on screen, and on the way in when not.
    if (method === 'index.progress' && !sr.problem && sr.projects) {
        if (state.view !== 'search') sr.projectsStale = true;
        else if (Date.now() - projectsAt >= GOING_REFRESH_MS) {
            projectsAt = Date.now();
            loadProjects();
        }
        return;
    }
    // The index read again after an update, all of it now: what is shown was found in part of it, and is asked again.
    if (method === 'index.finished' && params?.run?.upgrade && params.run.status === 'done' && !sr.problem) {
        if (state.view === 'search') loadProjects().then((ok) => ok && ask());
        else sr.projects = null;
        return;
    }
    if (!['index.progress', 'index.finished'].includes(method) || sr.problem?.kind !== 'noindex' || state.view !== 'search') return;
    if (method === 'index.finished' ? params?.run?.status !== 'done' : Date.now() - retriedAt < RETRY_WHILE_INDEXING_MS) return;
    retriedAt = Date.now();
    loadProjects().then((ok) => ok && ask());
});

/* ---------- the screen ---------- */

function viewSearch() {
    return `<div class="page sr-page">
        <header class="page-head"><div class="grow"><h1>Search</h1><p class="sub">Your work in every session on this computer: what you asked, what the agents said, ran and changed. Open a result to read the session at that turn.</p></div></header>
        ${sr.problem && !failedHere() ? problemHtml(sr.problem) : `<div data-keep="search-body"></div>`}
    </div>`;
}

registerScreen({
    id: 'search',
    find: '.sr-input',
    keys: [["↓","from the field to the results"], ["↑ ↓","between results"], ["Enter","open the first result, or the one the keys are on"], ["Esc","clear the field"]],
    nav: { label: 'Search', icon: 'search' },
    view: viewSearch,
    // The words and the project (the history's step): a step back to Search finds its results as they were.
    place: () => ({ key: `${sr.project ?? ''}|${sr.query ?? ''}`, query: sr.query ?? '', project: sr.project ?? null }),
    restore(p) {
        if (!p || (p.query === sr.query && p.project === sr.project)) return;
        Object.assign(sr, { query: p.query, project: p.project, opened: null, stale: true });
        if (dom) dom.input.value = p.query;
    },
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
        else {
            paintProjects();
            // Grown while away (a run read more): the list only, the results and their place stay as they were.
            if (sr.projectsStale) loadProjects();
            // A step of the history to other words: asked as typed.
            if (sr.stale) ask();
        }
        sr.stale = false;
    },
    leave(next) {
        if (next !== 'session' && next !== 'task') sr.opened = null;
        return false;
    },
    actions: {
        click: {
            'sr-open': (el) => openHit(el),
            'sr-blame': (el) => blameFromHit(el),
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
