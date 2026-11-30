// Sessions: every session of this computer from the local index (`keepplain serve`: sessions.projects, sessions.list),
// newest first, by day, a project or all of them, an agent or all, found by its name. A click opens it (the Session
// screen, screens/session.js); Back comes back to the same place. Send… (the confirmation, confirm.js) stays on each
// row, beside it.
//
// The index fills while it is first built: the list shows what is in it so far and says so. Without an index (none
// built yet, or a KeepPlain too old to have one) the list is the one the program reads from the agents' folders, the
// last 30 days (state.sessions, core.js loadSessions), which the confirmation and Blame read too: those rows can be
// sent but not opened. The index's list is state.indexed.
import { AGENTS, LOCALE, agentName, alertHtml, esc, icon, mark, plural, time } from '../lib/html.js';
import { refreshLists, virtualList } from '../lib/vlist.js';
import { loadSessions, render, serve, state } from '../core.js';
import { indexNote, turnOn, newerHtml } from '../parts/local-index.js';
import { onBuildsChanged, refreshBuilds } from '../parts/sent.js';
import { sentHtml } from '../sent-view.js';
import { distinctNames } from '../projects.js';
import { countAll, countStarted, countTaken, createFolds, isOpen, pruneTrees, startedWords, treeAt, visibleRows } from '../session-tree.js';
import { followRun, indexState } from '../setup.js';
import { registerScreen } from '../shell.js';
import { openConfirm } from './confirm.js';
import { openSession } from './session.js';
import './sessions.css';

/** How many sessions one sessions.list asks for (serve's most). */
const PAGE = 500;

state.indexed = {
    /** What stands instead of the index's list: null, or {kind: noindex|old|failed, text}. */
    problem: null,
    loading: false,
    projects: null,
    /** The project shown (its key), or null for all. */
    project: null,
    list: null,
    total: 0,
    /** A page that failed after the first: the list shows what came. */
    moreError: null,
    query: '',
    agent: 'all',
    /** Where the list was when a session was opened from it. */
    scroll: 0,
};
const ix = state.indexed;
let reading = 0;
/** When the list was last read again quietly, and whether such a read is on its way (one at a time: a long list's pages). */
let quietAt = 0;
let quietGoing = false;

async function loadIndexed({ quiet = false } = {}) {
    const run = ++reading;
    if (!quiet) ix.loading = true;
    ix.moreError = null;
    render();
    const p = await serve('sessions.projects');
    if (run !== reading) return;
    if (!p.ok) return failed(p);
    ix.projects = p.result.projects ?? [];
    if (ix.project && !ix.projects.some((x) => x.key === ix.project)) ix.project = null;
    // Each session under the one that started it (tree): a page is whole trees, total counts trees and found sessions.
    const params = { ...(ix.project ? { project: ix.project } : {}), tree: true };
    const first = await serve('sessions.list', { ...params, limit: PAGE });
    if (run !== reading) return;
    if (!first.ok) return failed(first);
    // Read again under a list the person sees (quiet, a list shown): every page first, then the list changes once,
    // not page by page under them (and the row they read is kept in place: holdPlace). The first time, the first page
    // is drawn at once and the rest come in after it.
    const again = quiet && ix.list !== null;
    const next = { problem: null, loading: false, list: first.result.sessions, total: first.result.total, found: first.result.found ?? null, moreError: null };
    if (!again) {
        Object.assign(ix, next);
        render();
    }
    const into = again ? next : ix;
    while (into.list.length < into.total) {
        const r = await serve('sessions.list', { ...params, limit: PAGE, offset: into.list.length });
        if (run !== reading) return;
        if (!r.ok || !r.result.sessions.length) {
            into.moreError = r.ok ? null : r.error;
            break;
        }
        // A tree that got a session meanwhile moves the rest down by one: what came twice is kept once.
        const seen = new Set(into.list.map((x) => x.id));
        into.list.push(...r.result.sessions.filter((x) => !seen.has(x.id)));
        into.total = r.result.total;
        into.found = r.result.found ?? into.found;
        if (!again) render();
    }
    if (again) Object.assign(ix, next);
    render();
    // A sent session on screen: the site asked what became of it (at most once a minute; builds.changed answers).
    const sent = (list) => list.some((x) => x.sent || sent(x.nested ?? []));
    if (state.view === 'sessions' && sent(ix.list ?? [])) refreshBuilds();
}

function failed(r) {
    ix.loading = false;
    ix.problem = r.code === -32008 ? { kind: 'newer' } : r.code === -32005 ? { kind: 'noindex' } : r.code === 'old_program' ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' };
    // Without the index: the agents' recent sessions, as the program reads them, can still be sent.
    if (ix.problem.kind !== 'failed' && !state.sessions.list && !state.sessions.loading) loadSessions({ quiet: true });
    render();
}

/* ---------- the list ---------- */

const projectName = (x) => x.project?.name ?? (x.cwd ? x.cwd.split(/[\\/]/).filter(Boolean).at(-1) : null);
const titleOf = (x) => x.title || 'Untitled session';

/** Every session of the list, the nested ones too. */
function* everySession(trees = ix.list ?? []) {
    for (const t of trees) {
        yield t;
        yield* everySession(t.nested ?? []);
    }
}

/** Whether the screen's own filters (an agent, the words typed) are on: found sessions then show inside their trees. */
const filtering = () => Boolean(ix.query.trim()) || ix.agent !== 'all' || Boolean(ix.project);

/**
 * The trees the filters keep (session-tree.js pruneTree: a session not taken stays, dimmed, above one that is), the
 * latest active first, as the program orders them by what its filters take.
 */
function filtered() {
    const q = ix.query.trim().toLowerCase();
    const words = q ? q.split(/\s+/) : [];
    const test = (x) => {
        if (ix.agent !== 'all' && x.agent !== ix.agent) return false;
        if (!words.length) return true;
        const hay = `${x.title ?? ''} ${projectName(x) ?? ''} ${x.task?.title ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
    };
    const kept = pruneTrees(ix.list, test).map((t) => ({ t, at: treeAt(t) }));
    kept.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

    return kept.map((k) => k.t);
}

/**
 * What the person folded and unfolded: kept across visits and restarts for the whole list; while the filters are on,
 * the trees open down to what was found, and what the person changes there lasts until the filters change.
 */
const folds = createFolds(globalThis.localStorage);
let transient = { key: '', map: new Map() };
function folded() {
    if (!filtering()) return folds;
    const key = `${ix.query.trim().toLowerCase()}|${ix.agent}|${ix.project ?? ''}`;
    if (transient.key !== key) transient = { key, map: new Map() };

    return transient.map;
}
function setOpen(id, open) {
    const f = folded();
    if (f === folds) folds.set(id, open);
    else f.set(id, open);
    render();
}

/** A day's header: "Today", "Yesterday", a weekday this week, else the date (with its year when not this one). */
function dayHeader(iso) {
    const at = new Date(iso);
    const now = new Date();
    const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((start(now) - start(at)) / 86_400_000);
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days > 1 && days < 7) return at.toLocaleDateString(LOCALE, { weekday: 'long' });

    return at.toLocaleDateString(LOCALE, { month: 'long', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/**
 * How much a session holds: the person's prompts; a session another one ran says so, with the messages it was sent.
 * Run by a session: more messages from sessions than prompts of the person's (its name may still be the agent's own:
 * 30ddee3d is "Блок 9: протокол прокси" with 1 prompt and 182 messages), which takes in a name from a message too.
 * A program from before prompts were counted gives turns only.
 */
function sizeOf(x) {
    if (x.prompts === undefined) return `<span>${plural(x.turns ?? 0, 'turn')}</span>`;
    // A session the index knows was started by another says so already (its started_by line): its messages alone.
    const run = x.started_by ? '' : `<span class="badge ix-run">${icon('users', 'sm')}Run by a session</span>`;
    if ((x.messages ?? 0) > x.prompts || x.title_from === 'message') return `${run}<span>${plural(x.messages ?? 0, 'message')}${x.prompts ? `, ${plural(x.prompts, 'prompt')}` : ''}</span>`;

    return `<span>${plural(x.prompts, 'prompt')}${x.messages ? `, ${plural(x.messages, 'message')}` : ''}</span>`;
}

/**
 * One row of the tree (session-tree.js visibleRows), a row of a treegrid: the row itself takes the keys (one row of the
 * list at a time is a stop for Tab: ix.stop), its cells are the session to open and Send…, reached with the arrows.
 * A session with children folds them (the chevron, or the arrows); one not taken by the filters is dimmed.
 */
function rowHtml(row, size, day = null) {
    const { x, level } = row;
    const what = titleOf(x);
    const project = ix.project ? null : projectName(x);
    const sendable = AGENTS[x.agent] && /^[A-Za-z0-9-]{8,100}$/.test(x.id);
    const started = startedWords(x.started_by, { nested: level > 0 });
    const kids = row.shown
        ? `<span class="ix-kids">${plural(row.all, level ? 'session' : 'session')} it started${row.shown < row.all ? ` · ${row.shown} here` : ''}</span>`
        : '';
    const meta = [
        ...(started ? [`<span class="ix-started" title="${esc(started)}">${icon('link', 'sm')}${esc(started)}</span>`] : []),
        ...(project ? [`<span>${esc(project)}</span>`] : []),
        // A session last active on another day than its tree (a child, or the parent of a newer one): its day too.
        `<span class="when"${day && dayHeader(x.at) !== day ? ` title="${esc(new Date(x.at).toLocaleString(LOCALE))}"` : ''}>${day && dayHeader(x.at) !== day ? `${esc(dayHeader(x.at))}, ` : ''}${esc(time(x.at))}</span>`,
        sizeOf(x),
        ...(x.subagents ? [`<span title="Subagents it ran: their work is among its turns">${plural(x.subagents, 'subagent')}</span>`] : []),
        ...(x.task?.title && x.task.title !== x.title ? [`<span class="ix-task">${esc(x.task.title)}</span>`] : []),
    ].join('<span class="sep"></span>');
    const fold = row.shown
        ? `<span class="ix-fold" data-action="ix-fold" data-id="${esc(x.id)}" title="${row.open ? 'Fold' : 'Unfold'} the sessions it started" aria-hidden="true">${icon('chevron', 'sm')}</span>`
        : '<span class="ix-fold none" aria-hidden="true"></span>';
    const stop = x.id === ix.stop ? '0' : '-1';

    return `<div class="session ix-row lvl-${Math.min(level, 3)}${row.match ? '' : ' ix-dim'}${row.open ? ' open' : ''}" role="row" aria-level="${level + 1}" aria-posinset="${row.pos}" aria-setsize="${size ?? row.size}"${row.shown ? ` aria-expanded="${row.open}"` : ''} data-action="ix-row" data-id="${esc(x.id)}" tabindex="${stop}" aria-label="${esc(what)}${row.match ? '' : ' (around a session found)'}${row.shown && !row.open ? `, ${plural(row.all, 'session')} inside` : ''}">
        <span class="ix-cell" role="gridcell">${fold}<button class="ix-open" data-action="ix-open-session" data-id="${esc(x.id)}" title="Open ${esc(what)}" tabindex="-1">
            ${mark(x.agent, 'sm')}
            <span class="grow">
                <span class="what">${esc(what)}</span>
                <span class="meta">${meta}</span>
                ${kids && !row.open ? `<span class="meta ix-kids-line">${kids}</span>` : ''}
            </span>
        </button></span>
        <span class="ix-cell" role="gridcell">${x.sent ? sentHtml(x.sent, { place: 'row' }) : ''}${sendable ? `<button class="btn sm ghost" data-action="ix-send" data-id="${esc(x.id)}" title="Check what goes and who can see it before anything leaves this computer" tabindex="-1">Send…</button>` : ''}</span>
    </div>`;
}

/**
 * The program's own list of the last 30 days, while there is no index: rows to send, and to open (the Session screen
 * says why it cannot be read yet, and what to do: index, update).
 */
function fallbackHtml() {
    const s = state.sessions;
    if (s.error) return alertHtml('bad', s.error);
    if (!s.list) return `<div class="list">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
    if (!s.list.length) return '<p class="muted">No sessions in the last 30 days.</p>';

    return `<p class="eyebrow group">Last 30 days, from your agents’ folders</p><div class="list">${s.list.map((x) => {
        const what = x.title || x.first_prompt || 'Untitled session';
        return `<div class="session ix-row">
        <button class="ix-open" data-action="ix-open-session" data-id="${esc(x.id)}" title="Open ${esc(what)}">
            ${mark(x.agent, 'sm')}
            <span class="grow"><span class="what">${esc(what)}</span>
                <span class="meta">${x.project ? `<span>${esc(x.project)}</span><span class="sep"></span>` : ''}<span class="when">${esc(new Date(x.last_active).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span><span class="sep"></span><span>${plural(x.prompts, 'prompt')}</span></span></span>
        </button>
        <button class="btn sm ghost" data-action="send-session" data-id="${esc(x.id)}" data-agent="${esc(x.agent)}">${x.sent_at ? 'Send again' : 'Send…'}</button>
    </div>`;
    }).join('')}</div>`;
}

function problemHtml() {
    const p = ix.problem;
    if (p.kind === 'newer' || state.local.status?.newer) return newerHtml();
    const going = indexState(state.local.status) === 'going';
    if (p.kind === 'noindex') {
        // A window started from an agent's terminal takes no decisions: turning the index on is refused there.
        const refused = !going && state.local.hello?.allowed === false;
        return `<div class="card ix-problem">${icon('disk')}<div class="grow"><h2>${going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet'}</h2>
            <p class="muted">${going ? 'Every session shows here, to open and read, once the first indexing is done. It goes on in the background.' : `KeepPlain reads your agents’ sessions into an index on this computer, so you can open and read every one. The sessions never leave it.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`}</p></div>
            ${going ? '<button class="btn" data-action="ix-toggle">See how far it is</button>' : refused ? '' : '<button class="btn primary" data-action="ix-index">Index my sessions</button>'}</div>${fallbackHtml()}`;
    }
    if (p.kind === 'old') {
        return `<div class="card ix-problem">${icon('download')}<div class="grow"><h2>Reading sessions needs a newer KeepPlain</h2><p class="muted">The KeepPlain program on this computer does not have the index yet. Your recent sessions can still be sent.</p></div><button class="btn" data-action="ix-update">Check for updates</button></div>${fallbackHtml()}`;
    }

    return `<div class="empty-state">${icon('alert')}<h2>Could not read your sessions</h2><p class="muted">${esc(p.text)}</p><button class="btn primary" data-action="refresh-sessions">Try again</button></div>`;
}

function viewSessions() {
    const list = filtered();
    const agentsHere = [...new Set([...everySession()].map((x) => x.agent))];
    const going = indexState(state.local.status) === 'going';
    const projects = ix.projects ?? [];
    const labels = distinctNames(projects);

    let body;
    if (ix.problem) body = problemHtml();
    else if (!ix.list) body = `<div class="list">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
    else if (!list.length) {
        const searching = ix.query.trim() || ix.agent !== 'all';
        body = `<div class="empty-state">${icon(searching ? 'search' : 'inbox')}<h2>${searching ? 'No sessions match' : going ? 'Nothing indexed yet' : 'No sessions yet'}</h2>
            <p class="muted">${searching ? 'Try other words, another agent, or all projects.' : going ? 'Sessions show up here as indexing reads them.' : 'Sessions show up here once you work with a connected agent.'}</p>
            ${searching ? '<button class="btn" data-action="clear-search">Clear the search</button>' : going ? '' : '<button class="btn" data-action="go" data-view="home">See your agents</button>'}</div>`;
    } else {
        // A day at a time (the day its tree was last active), its header and its card of trees; the rows of the open ones.
        const groups = [];
        const f = folded();
        const on = filtering();
        for (const t of list) {
            const day = dayHeader(treeAt(t));
            if (groups.at(-1)?.day !== day) groups.push({ day, trees: [] });
            groups.at(-1).trees.push(t);
        }
        for (const g of groups) g.rows = visibleRows(g.trees, (t) => isOpen(t, f, on));
        ix.rows = groups.flatMap((g) => g.rows);
        if (!ix.rows.some((r) => r.x.id === ix.stop)) ix.stop = ix.rows[0]?.x.id ?? null;
        // Only the days in view are drawn.
        body = virtualList('sessions', {
            count: groups.length,
            // A sent session's state is in its row: a new answer of the site draws the day again.
            key: (i) => `${groups[i].day}|${groups[i].rows.map((r) => r.x.id + (r.x.sent ? `:${r.x.sent.deleted_on_site ? 'gone' : `${r.x.sent.build?.state ?? 'sent'}${r.x.sent.build?.share ? '+' : ''}`}` : '')).join(',')}|${ix.project ?? ''}`,
            estimate: (i) => 48 + 63 * groups[i].rows.length,
            html: (i) => `<p class="eyebrow group" id="ix-day-${i}">${esc(groups[i].day)}</p><div class="list" role="treegrid" aria-labelledby="ix-day-${i}">${groups[i].rows.map((r) => rowHtml(r, r.level ? r.size : groups[i].trees.length, groups[i].day)).join('')}</div>`,
            className: 'session-days',
            drawn: keepStop,
        });
    }
    // The counts are sessions, whatever the trees: found (the program's filters) and those the screen's filters take.
    // Sessions shown around those taken (matched false, dimmed) are not counted.
    const loaded = ix.list ? countAll(ix.list) : 0;
    const found = ix.found ?? loaded;
    const taken = ix.list ? countTaken(list) : 0;
    const complete = ix.list && ix.list.length >= ix.total;
    const startedBy = ix.list ? countStarted(list) : 0;
    const counted = !ix.list ? '' : complete && taken === found ? `${plural(found, 'session')}${startedBy ? `, ${startedBy.toLocaleString('en-US')} of them started by another` : ''}` : `${taken.toLocaleString('en-US')} of ${plural(found, 'session')}`;

    return `<div class="page">
        <header class="page-head"><div class="grow"><h1>Sessions</h1><p class="sub">Every session of your agents on this computer. Open one to read it; Send… shows what would go, and who could see it, before anything leaves.</p></div></header>
        ${indexNote('The list fills in as indexing reads your sessions.')}
        ${ix.problem ? '' : `<div class="toolbar">
            <div class="search">${icon('search', 'sm')}<input id="search" class="text" type="search" placeholder="Search by name or project" value="${esc(ix.query)}" data-action="search" autocomplete="off" aria-label="Search sessions by name"></div>
            ${projects.length > 1 ? `<label class="ix-project"><span class="sr">Project</span><select class="select" data-action="ix-project" aria-label="Project">${['<option value="">All projects</option>', ...projects.map((p) => `<option value="${esc(p.key)}" ${p.key === ix.project ? 'selected' : ''}>${esc(labels.get(p.key))} (${p.sessions})</option>`)].join('')}</select></label>` : ''}
            ${agentsHere.length > 1 ? `<div class="pills">${['all', ...agentsHere].map((a) => `<button class="${ix.agent === a ? 'on' : ''}" data-action="filter-agent" data-agent="${esc(a)}">${a === 'all' ? 'All' : esc(agentName(a))}</button>`).join('')}</div>` : ''}
            <button class="btn ghost icon" title="Refresh" aria-label="Refresh" data-action="refresh-sessions" ${ix.loading ? 'disabled' : ''}>${ix.loading ? '<span class="spinner"></span>' : icon('refresh', 'sm')}</button>
        </div>
        <div class="folder-pill muted">${icon('disk', 'sm')}<span>${ix.list && ix.list.length < ix.total && !ix.moreError ? `Reading the list… ${countTaken(pruneTrees(ix.list)).toLocaleString('en-US')} of ${found.toLocaleString('en-US')} sessions` : 'From the index on this computer'}</span><span class="grow"></span><span class="faint">${esc(counted)}</span></div>
        ${ix.moreError ? alertHtml('bad', `Only part of the list came: ${ix.moreError}`) : ''}`}
        ${body}
    </div>`;
}

function sendIndexed(id) {
    const x = [...everySession()].find((s) => s.id === id);
    if (!x) return;
    const root = x.project?.here ? x.project.root : null;
    openConfirm(x.id, x.agent, { session: { id: x.id, agent: x.agent, title: x.title, first_prompt: '', project: projectName(x), folder: root && /^(?:[A-Za-z]:[\\/]|\/)/.test(root) ? root : null } });
}

/* ---------- the tree by keys: a treegrid ---------- */

const rowEl = (id) => document.querySelector(`.session-days [role="row"][data-id="${CSS.escape(id)}"]`);

/**
 * The keys on row $id, drawn first if the list had not drawn it (the view moves a row's height at a time toward it,
 * dir: 1 down, -1 up), and kept in view; it becomes the list's stop for Tab.
 */
function focusRow(id, dir = 1) {
    const main = document.querySelector('.main');
    let el = rowEl(id);
    for (let i = 0; !el && main && i < 400; i++) {
        main.scrollTop += dir * 63;
        refreshLists(main);
        el = rowEl(id);
    }
    if (!el) return;
    el.scrollIntoView({ block: 'nearest' });
    el.focus({ preventScroll: true });
}

/**
 * The list keeps one stop for Tab among the rows drawn: the row the keys were last on, or, when the list has scrolled
 * it away (only the rows near the view are in the page), the first row in view.
 */
function keepStop(box) {
    keepPlace();
    const stops = [...box.querySelectorAll('[role="row"][tabindex="0"]')];
    // The row of ix.stop drawn again: it alone.
    const own = stops.find((r) => r.dataset.id === ix.stop);
    for (const r of stops) if (own ? r !== own : r !== stops[0]) r.setAttribute('tabindex', '-1');
    if (stops.length) return;
    const top = box.scroller?.getBoundingClientRect().top ?? 0;
    const first = [...box.querySelectorAll('[role="row"]')].find((r) => r.getBoundingClientRect().bottom > top);
    first?.setAttribute('tabindex', '0');
}

/** The row the keys are on now is the list's one stop for Tab (the others are reached with the arrows). */
document.addEventListener('focusin', (event) => {
    if (state.view !== 'sessions') return;
    const row = event.target.closest?.('.session-days [role="row"]');
    if (!row || row.dataset.id === ix.stop) return;
    document.querySelector(`.session-days [role="row"][tabindex="0"]`)?.setAttribute('tabindex', '-1');
    row.setAttribute('tabindex', '0');
    ix.stop = row.dataset.id;
});

/**
 * As a tree: Up and Down to the row above and below, Right unfolds (then goes to its first child; on a row with none,
 * into its cells), Left folds (then goes to its parent), Home and End to the first and the last row, Enter opens the
 * session. In a cell: Left and Right between the cells and back to the row.
 */
function keydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const row = event.target.closest?.('.session-days [role="row"]');
    if (!row || !ix.rows?.length) return;
    const rows = ix.rows;
    const i = rows.findIndex((r) => r.x.id === row.dataset.id);
    if (i < 0) return;
    const r = rows[i];
    const cells = [...row.querySelectorAll('[role="gridcell"] button')];
    const inCell = event.target !== row;
    const key = event.key;
    const take = () => event.preventDefault();
    if (inCell) {
        const at = cells.indexOf(event.target);
        if (key === 'ArrowRight' && at < cells.length - 1) return take(), cells[at + 1].focus();
        if (key === 'ArrowLeft') return take(), at > 0 ? cells[at - 1].focus() : row.focus();
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            take();
            const next = rows[i + (key === 'ArrowDown' ? 1 : -1)];
            return next && focusRow(next.x.id, key === 'ArrowDown' ? 1 : -1);
        }
        return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
        take();
        const next = rows[i + (key === 'ArrowDown' ? 1 : -1)];
        return next && focusRow(next.x.id, key === 'ArrowDown' ? 1 : -1);
    }
    if (key === 'Home' || key === 'End') {
        take();
        document.querySelector('.main')?.scrollTo(0, key === 'Home' ? 0 : document.querySelector('.main').scrollHeight);
        refreshLists(document.querySelector('.main'));
        return focusRow((key === 'Home' ? rows[0] : rows.at(-1)).x.id, key === 'Home' ? -1 : 1);
    }
    if (key === 'ArrowRight') {
        take();
        if (r.shown && !r.open) return setOpen(r.x.id, true);
        if (r.open) return focusRow(rows[i + 1].x.id);
        return cells[0]?.focus();
    }
    if (key === 'ArrowLeft') {
        take();
        if (r.open) return setOpen(r.x.id, false);
        if (r.parent) return focusRow(r.parent, -1);
        return;
    }
    if (key === 'Enter' || key === ' ') {
        take();
        return key === 'Enter' ? openSession(r.x.id, { back: 'sessions' }) : r.shown && setOpen(r.x.id, !r.open);
    }
}

// The list follows the index: a run that ended reads it again.
window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'index.finished' && params?.run?.status === 'done' && ix.list !== null) {
        if (state.view === 'sessions') {
            holdPlace();
            loadIndexed({ quiet: true });
        } else ix.stale = true;
    } else if (method === 'index.progress' && state.view === 'sessions' && followRun({ list: ix.list, loading: ix.loading, going: quietGoing, at: quietAt })) {
        // A run going: the list fills in as it reads, the row the person reads held in place; what they typed, the
        // agent and the project chosen stay (loadIndexed keeps them).
        quietAt = Date.now();
        quietGoing = true;
        holdPlace();
        loadIndexed({ quiet: true }).finally(() => (quietGoing = false));
    }
});

// What the site says of the sessions sent changed: the list read again, in its place (their states are in it).
onBuildsChanged((ids) => {
    if (!ids.length || ix.list === null) return;
    if (state.view === 'sessions') {
        holdPlace();
        loadIndexed({ quiet: true });
    } else ix.stale = true;
});

/* ---------- the place kept while the list is read again under it ---------- */

/**
 * The row at the top of the view and where it is, kept there while the list is read again under the person (the end of
 * a run: sessions read meanwhile come in above it, the line saying a run goes leaves the page) until they move the view
 * themselves, or for a few seconds. Without it the same scroll would show other sessions.
 */
let hold = null;
const HOLD_MS = 5000;

function topRow() {
    const main = document.querySelector('.main');
    if (!main) return null;
    const top = main.getBoundingClientRect().top;
    const row = [...document.querySelectorAll('.session-days [role="row"]')].find((r) => r.getBoundingClientRect().bottom > top + 1);

    return row ? { id: row.dataset.id, y: row.getBoundingClientRect().top - top } : null;
}

function holdPlace() {
    const main = document.querySelector('.main');
    // At the top the newest sessions coming in above is what the person expects to see.
    hold = main && main.scrollTop > 0 ? { ...topRow(), until: performance.now() + HOLD_MS } : null;
    if (!hold?.id) hold = null;
}

/**
 * After each draw of the list: the held row back where it was. A row the list does not draw now (only those near the
 * view are in the page: sessions that came in above moved it far down) is drawn first, the view taken toward it by the
 * rows between, then put in place.
 */
let placing = false;
function keepPlace() {
    if (!hold || placing) return;
    if (performance.now() > hold.until) {
        hold = null;
        return;
    }
    const main = document.querySelector('.main');
    const at = ix.rows?.findIndex((r) => r.x.id === hold.id) ?? -1;
    if (!main || at < 0) return;
    placing = true;
    try {
        let el = rowEl(hold.id);
        for (let i = 0; !el && i < 60; i++) {
            const drawn = [...document.querySelectorAll('.session-days [role="row"]')].map((r) => ix.rows.findIndex((x) => x.x.id === r.dataset.id)).filter((n) => n >= 0);
            if (!drawn.length) break;
            const first = Math.min(...drawn);
            const last = Math.max(...drawn);
            main.scrollTop += at < first ? -Math.max(300, (first - at) * 63) : Math.max(300, (at - last) * 63);
            refreshLists(main);
            el = rowEl(hold.id);
        }
        if (!el) return;
        const moved = el.getBoundingClientRect().top - main.getBoundingClientRect().top - hold.y;
        if (Math.abs(moved) >= 1) main.scrollTop += moved;
    } finally {
        placing = false;
    }
}

// The person's own move ends the hold: the view is theirs.
for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
    document.addEventListener(type, (event) => {
        if (hold && event.target.closest?.('.main')) hold = null;
    }, { capture: true, passive: true });
}

registerScreen({
    id: 'sessions',
    nav: { label: 'Sessions', icon: 'list' },
    view: viewSessions,
    enter() {
        // Back from a session: the list where it was.
        if (ix.scroll) {
            const main = document.querySelector('.main');
            if (main) {
                main.scrollTop = ix.scroll;
                refreshLists(main);
            }
            ix.scroll = 0;
        }
        if (ix.back) {
            rowEl(ix.back)?.focus({ preventScroll: true });
            ix.back = null;
        }
        if (!ix.list || ix.problem || ix.stale) {
            ix.stale = false;
            loadIndexed({ quiet: Boolean(ix.list) });
        }
    },
    leave(next) {
        if (next === 'session' || next === 'confirm') {
            ix.scroll = document.querySelector('.main')?.scrollTop ?? 0;
            // The row it was opened from takes the keys again on the way back.
            ix.back = document.activeElement?.closest?.('.session-days [role="row"]')?.dataset.id ?? ix.back ?? null;
        }
        return false;
    },
    // Back to the window after a while: read again, the row in view kept where it is.
    focus: () => {
        holdPlace();
        loadIndexed({ quiet: true });
    },
    keydown,
    actions: {
        click: {
            'ix-fold': (el) => {
                const r = ix.rows?.find((x) => x.x.id === el.dataset.id);
                if (r) setOpen(r.x.id, !r.open);
            },
            'refresh-sessions': () => {
                if (ix.problem) loadSessions({ quiet: true });
                loadIndexed({ quiet: Boolean(ix.list) });
            },
            'clear-search': () => {
                Object.assign(ix, { query: '', agent: 'all' });
                render();
            },
            'filter-agent': (el) => {
                ix.agent = el.dataset.agent;
                render();
            },
            'ix-open-session': (el) => openSession(el.dataset.id, { back: 'sessions' }),
            'ix-send': (el) => sendIndexed(el.dataset.id),
            'ix-index': () => turnOn(),
            // The program's own list, while there is no index.
            'send-session': (el) => openConfirm(el.dataset.id, el.dataset.agent),
        },
        change: {
            'ix-project': (el) => {
                ix.project = el.value || null;
                ix.list = null;
                document.querySelector('.main')?.scrollTo(0, 0);
                loadIndexed();
            },
        },
        input: {
            search: (el) => {
                ix.query = el.value;
                render();
            },
        },
    },
});
