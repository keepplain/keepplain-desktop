// Sessions: every session of this computer from the local index (`keepplain serve`: sessions.projects, sessions.list),
// newest first, by day, a project or all of them, an agent or all, found by its name. A click opens it (the Session
// screen, screens/session.js); Back comes back to the same place. Send… (the confirmation, confirm.js) stays on each
// row, beside it.
//
// The index fills while it is first built: the list shows what is in it so far and says so. Without an index (none
// built yet, or a KeepPlain too old to have one) the list is the one the program reads from the agents' folders, the
// last 30 days (state.sessions, core.js loadSessions), which the confirmation and Blame read too: those rows can be
// sent but not opened. The index's list is state.indexed.
import { AGENTS, LOCALE, addIcons, agentName, alertHtml, esc, icon, mark, plural, time } from '../lib/html.js';
import { dayText, momentText } from '../lib/dates.js';
import { refreshLists, virtualList } from '../lib/vlist.js';
import { loadSessions, render, serve, state } from '../core.js';
import { indexNote, turnOn, newerHtml } from '../parts/local-index.js';
import { onBuildsChanged, refreshBuilds } from '../parts/sent.js';
import { sentHtml } from '../sent-view.js';
import { distinctNames } from '../projects.js';
import { countAll, countStarted, countTaken, createFolds, isOpen, pruneTrees, startedWords, treeAt, visibleRows } from '../session-tree.js';
import { followRun, indexState, indexStateWords } from '../setup.js';
import { NO_FILTERS, PERIODS, SORTS, bestTitle, filtersOn, listFresh, listParams, titleHint } from '../sessions-view.js';
import { tokens } from '../stats-view.js';
import { filesCount } from '../session-view.js';
import { go, registerScreen } from '../shell.js';
import { showKeys } from '../parts/shortcuts.js';
import { openConfirm } from './confirm.js';
import { openSession } from './session.js';
import './sessions.css';

// A row's menu (⋯).
addIcons({ dots: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>' });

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
    /** The period (sessions-view.js PERIODS), and its dates when it is "Dates…" (date inputs' values). */
    period: 'any',
    from: '',
    to: '',
    /** The row whose ⋯ menu is open (its id), or null. */
    menu: null,
    /** The keys' hint is open. */
    keys: false,
    /** Where the list was when a session was opened from it. */
    scroll: 0,
    /** What the list is ordered by (sessions-view.js SORTS): kept while the app runs and across restarts. */
    sort: SORTS.some((x) => x.id === globalThis.localStorage?.getItem('kp.sessions.sort')) ? globalThis.localStorage.getItem('kp.sessions.sort') : 'active',
    /** The program takes sessions.list's sort and query (sessions-view.js listFresh): known from its first answer. */
    fresh: false,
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
    // The program's own filters (project, agent, period), each session under the one that started it (tree): a page is
    // whole trees, total counts trees and found sessions.
    const params = listParams(ix, new Date(), { fresh: ix.fresh });
    const first = await serve('sessions.list', { ...params, limit: PAGE });
    if (run !== reading) return;
    if (!first.ok) return failed(first);
    // A program that takes the order and the words, learnt from this answer: asked again with them when they are set.
    const fresh = first.result.sessions.length ? listFresh(first.result.sessions) : ix.fresh;
    if (fresh !== ix.fresh) {
        ix.fresh = fresh;
        if (fresh && (ix.query.trim() || ix.sort !== 'active')) return loadIndexed({ quiet });
    }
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
        const added = r.result.sessions.filter((x) => !seen.has(x.id));
        // A page with none but sessions already here would be asked for again at the same offset, for ever: the
        // reading stops there, with what came.
        if (!added.length) break;
        into.list.push(...added);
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

/** How long after the typing stops the words go to the program (sessions.list query). */
const TYPED_MS = 250;
/** By prompts, the list is drawn in parts of this many trees (a part is what the list draws when it is in view). */
const CHUNK = 40;
let typed = null;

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
const filtering = () => filtersOn(ix);

/**
 * The trees the filters keep (session-tree.js pruneTree: a session not taken stays, dimmed, above one that is), the
 * latest active first, as the program orders them by what its filters take.
 */
function filtered() {
    const q = ix.query.trim().toLowerCase();
    const words = q ? q.split(/\s+/) : [];
    // The agent and the period are the program's filters (listParams); the words, the names the list holds.
    const test = (x) => {
        if (!words.length) return true;
        const hay = `${x.title ?? ''} ${bestTitle(x).text} ${projectName(x) ?? ''} ${x.task?.title ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
    };
    if (ix.fresh) return pruneTrees(ix.list);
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
    const key = `${ix.query.trim().toLowerCase()}|${ix.agent}|${ix.project ?? ''}|${ix.period}|${ix.from}|${ix.to}`;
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

    return dayText(at, { short: 'auto' });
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
    const name = bestTitle(x);
    const what = name.text;
    const project = ix.project ? null : projectName(x);
    const sendable = AGENTS[x.agent] && /^[A-Za-z0-9-]{8,100}$/.test(x.id);
    const started = startedWords(x.started_by, { nested: level > 0 });
    const kids = row.shown
        ? `<span class="ix-kids">${plural(row.all, 'session')} it started${row.shown < row.all ? ` · ${row.shown} here` : ''}</span>`
        : '';
    // The second line: whose and where, when, how much.
    const meta = [
        `<span class="ix-agent">${mark(x.agent, 'xs')}${esc(agentName(x.agent))}</span>`,
        ...(started ? [`<span class="ix-started" title="${esc(started)}">${icon('link', 'sm')}${esc(started)}</span>`] : []),
        ...(project ? [`<span>${esc(project)}</span>`] : []),
        // A session last active on another day than its tree (a child, or the parent of a newer one): its day too.
        `<span class="when"${day && dayHeader(x.at) !== day ? ` title="${esc(momentText(x.at))}"` : ''}>${day && dayHeader(x.at) !== day ? `${esc(dayHeader(x.at))}, ` : ''}${esc(time(x.at))}</span>`,
        sizeOf(x),
        // The same count as its head: in its folders and outside them (files_outside, schema 24), the two in the title.
        ...((f) => (f ? [`<span title="${esc(`${f.title}; its subagents’ with them`)}">${esc(`${f.all.toLocaleString('en-US')} ${f.word}`)}</span>`] : []))(filesCount(x.files_changed, x.files_outside)),
        ...(Number(x.tokens) ? [`<span title="${esc(`${Number(x.tokens).toLocaleString('en-US')} tokens, its subagents’ with them`)}">${esc(tokens(x.tokens))} tokens</span>`] : []),
        ...(x.subagents ? [`<span title="Subagents it ran: their work is among its turns">${plural(x.subagents, 'subagent')}</span>`] : []),
        ...(x.task?.title && x.task.title !== what && x.task.title !== x.title ? [`<span class="ix-task">${esc(x.task.title)}</span>`] : []),
    ].join('<span class="sep"></span>');
    const fold = row.shown
        ? `<span class="ix-fold" data-action="ix-fold" data-id="${esc(x.id)}" title="${row.open ? 'Fold' : 'Unfold'} the sessions it started" aria-hidden="true">${icon('chevron', 'sm')}</span>`
        : '<span class="ix-fold none" aria-hidden="true"></span>';
    const stop = x.id === ix.stop ? '0' : '-1';
    // Where the name shown comes from, when it is not the session's own.
    const named = titleHint(name) ? ` title="${esc(titleHint(name))}"` : '';
    const open = ix.menu === x.id;
    const menu = sendable
        ? `<span class="ix-menu-at"><button class="btn ghost icon sm ix-more" data-action="ix-menu" data-id="${esc(x.id)}" aria-haspopup="menu" aria-expanded="${open}" title="More" aria-label="More for ${esc(what)}" tabindex="-1">${icon('dots', 'sm')}</button>${open ? `<div class="ix-menu" role="menu"><button role="menuitem" data-action="ix-open-session" data-id="${esc(x.id)}">Open</button><button role="menuitem" data-action="ix-send" data-id="${esc(x.id)}" title="Check what goes and who can see it before anything leaves this computer">Send…</button></div>` : ''}</span>`
        : '';

    return `<div class="session ix-row lvl-${Math.min(level, 3)}${row.match ? '' : ' ix-dim'}${row.open ? ' open' : ''}" role="row" aria-level="${level + 1}" aria-posinset="${row.pos}" aria-setsize="${size ?? row.size}"${row.shown ? ` aria-expanded="${row.open}"` : ''} data-action="ix-row" data-id="${esc(x.id)}" tabindex="${stop}" aria-label="${esc(what)}${row.match ? '' : ' (around a session found)'}${row.shown && !row.open ? `, ${plural(row.all, 'session')} inside` : ''}">
        <span class="ix-cell" role="gridcell">${fold}<button class="ix-open" data-action="ix-open-session" data-id="${esc(x.id)}" title="Open ${esc(what)}" tabindex="-1">
            <span class="grow">
                <span class="what${name.from === null && !x.title ? ' untitled' : ''}"${named}>${esc(what)}</span>
                <span class="meta">${meta}</span>
                ${kids && !row.open ? `<span class="meta ix-kids-line">${kids}</span>` : ''}
            </span>
        </button></span>
        <span class="ix-cell" role="gridcell">${x.sent ? sentHtml(x.sent, { place: 'row' }) : ''}${menu}</span>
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
        const what = bestTitle(x, x.first_prompt ?? null).text;
        return `<div class="session ix-row">
        <button class="ix-open" data-action="ix-open-session" data-id="${esc(x.id)}" title="Open ${esc(what)}">
            ${mark(x.agent, 'sm')}
            <span class="grow"><span class="what">${esc(what)}</span>
                <span class="meta">${x.project ? `<span>${esc(x.project)}</span><span class="sep"></span>` : ''}<span class="when">${esc(momentText(x.last_active, { short: 'auto' }))}</span><span class="sep"></span><span>${plural(x.prompts, 'prompt')}</span></span></span>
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
    const going = indexState(state.local.status) === 'going';
    const projects = ix.projects ?? [];
    const labels = distinctNames(projects);

    let body;
    if (ix.problem) body = problemHtml();
    else if (!ix.list) body = `<div class="list">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
    else if (!list.length) {
        const searching = filtersOn(ix);
        // The index not read through (cleared, stopped, a full disk): its own words, the same as the sidebar's, and its step.
        const held = !searching && !going && state.local.status?.enabled ? indexStateWords(state.local.status.index, { error: state.local.status.run?.error ?? null }) : null;
        body = held ? `<div class="empty-state">${icon('disk')}<h2>${esc(held.title)}</h2><p class="muted">${esc(held.text)}</p>${held.action ? `<button class="btn primary" data-action="${held.action[0]}" ${state.local.busy ? 'disabled' : ''}>${esc(held.action[1])}</button>` : ''}</div>` : `<div class="empty-state">${icon(searching ? 'search' : 'inbox')}<h2>${searching ? 'No sessions match' : going ? 'Nothing indexed yet' : 'No sessions yet'}</h2>
            <p class="muted">${searching ? 'Try other words, another agent or project, or a longer time.' : going ? 'Sessions show up here as indexing reads them.' : 'Sessions show up here once you work with a connected agent.'}</p>
            ${searching ? '<button class="btn" data-action="clear-search">Clear the filters</button>' : going ? '' : '<button class="btn" data-action="go" data-view="home">See your agents</button>'}</div>`;
    } else {
        // A day at a time (the day its tree was last active), its header and its card of trees; the rows of the open ones.
        const groups = [];
        const f = folded();
        const on = filtering();
        const by = ix.fresh ? ix.sort : 'active';
        for (const t of list) {
            const day = by === 'prompts' ? 'Most prompts first' : dayHeader(by === 'started' ? t.x.started_at ?? treeAt(t) : treeAt(t));
            // By prompts there are no days: the list in parts of CHUNK trees (only those in view are drawn), one header.
            if (groups.at(-1)?.day !== day || (by === 'prompts' && groups.at(-1).trees.length >= CHUNK)) groups.push({ day, head: groups.at(-1)?.day !== day, trees: [] });
            groups.at(-1).trees.push(t);
        }
        for (const g of groups) g.rows = visibleRows(g.trees, (t) => isOpen(t, f, on));
        ix.rows = groups.flatMap((g) => g.rows);
        if (!ix.rows.some((r) => r.x.id === ix.stop)) ix.stop = ix.rows[0]?.x.id ?? null;
        // Only the days in view are drawn.
        body = virtualList('sessions', {
            count: groups.length,
            // A sent session's state is in its row: a new answer of the site draws the day again.
            key: (i) => `${groups[i].day}|${groups[i].rows.map((r) => r.x.id + (r.x.id === ix.menu ? '*' : '') + (r.x.sent ? `:${r.x.sent.deleted_on_site ? 'gone' : `${r.x.sent.build?.state ?? 'sent'}${r.x.sent.build?.share ? '+' : ''}`}` : '')).join(',')}|${ix.project ?? ''}`,
            estimate: (i) => (groups[i].head ? 48 : 0) + 66 * groups[i].rows.length,
            html: (i) => `<p class="eyebrow group${groups[i].head ? '' : ' sr'}" id="ix-day-${i}">${esc(groups[i].day)}</p><div class="list" role="treegrid" aria-labelledby="ix-day-${i}">${groups[i].rows.map((r) => rowHtml(r, r.level ? r.size : groups[i].trees.length, groups[i].day)).join('')}</div>`,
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
    // With filters on, of every session in the index (index.status); else every one the list holds.
    const all = Number(state.local.status?.sessions ?? 0) || found;
    const counted = !ix.list ? '' : filtering() ? `${taken.toLocaleString('en-US')} of ${plural(Math.max(all, taken), 'session')}` : complete && taken === found ? `${plural(found, 'session')}${startedBy ? `, ${startedBy.toLocaleString('en-US')} of them started by another` : ''}` : `${taken.toLocaleString('en-US')} of ${plural(found, 'session')}`;

    return `<div class="page wide">
        <header class="page-head"><div class="grow"><h1>Sessions</h1><p class="sub">Every session of your agents on this computer. Open one to read it.</p></div>${keysButton()}</header>
        ${indexNote('The list fills in as indexing reads your sessions.')}
        ${ix.problem ? '' : `${toolbarHtml(projects, labels)}
        <div class="folder-pill muted">${icon('disk', 'sm')}<span>${ix.list && ix.list.length < ix.total && !ix.moreError ? `Reading the list… ${countTaken(pruneTrees(ix.list)).toLocaleString('en-US')} of ${found.toLocaleString('en-US')} sessions` : 'From the index on this computer'}</span><span class="grow"></span><span class="faint" aria-live="polite">${esc(counted)}</span></div>
        ${ix.moreError ? alertHtml('bad', `Only part of the list came: ${ix.moreError}`) : ''}`}
        ${body}
    </div>`;
}

/** The filters in one line: the words, the project, the agent, the period (its dates), and one button that clears them. */
function toolbarHtml(projects, labels) {
    const agents = (state.local.status?.agents ?? []).filter((a) => a.agent);
    const range = ix.period === 'range';
    const option = (value, label, on) => `<option value="${esc(value)}" ${on ? 'selected' : ''}>${esc(label)}</option>`;

    return `<div class="toolbar ix-filters">
            <div class="search">${icon('search', 'sm')}<input id="search" class="text" type="search" placeholder="Find by name or project" value="${esc(ix.query)}" data-action="search" autocomplete="off" aria-label="Find sessions by name or project" aria-keyshortcuts="/"></div>
            ${projects.length > 1 ? `<label class="ix-project"><span class="sr">Project</span><select class="select" data-action="ix-project" aria-label="Project">${[option('', 'All projects', !ix.project), ...projects.map((p) => option(p.key, `${labels.get(p.key)} (${p.sessions})`, p.key === ix.project))].join('')}</select></label>` : ''}
            ${agents.length > 1 || ix.agent !== 'all' ? `<label class="ix-pick"><span class="sr">Agent</span><select class="select" data-action="ix-agent" aria-label="Agent">${[option('all', 'All agents', ix.agent === 'all'), ...agents.map((a) => option(a.agent, `${a.agent_name ?? agentName(a.agent)} (${Number(a.sessions ?? 0).toLocaleString('en-US')})`, a.agent === ix.agent))].join('')}</select></label>` : ''}
            ${ix.fresh ? `<label class="ix-pick"><span class="sr">Order</span><select class="select" data-action="ix-sort" aria-label="Order" title="What the list is ordered by">${SORTS.map((x) => option(x.id, x.label, x.id === ix.sort)).join('')}</select></label>` : ''}
            <label class="ix-pick"><span class="sr">When</span><select class="select" data-action="ix-period" aria-label="When">${PERIODS.map((p) => option(p.id, p.label, p.id === ix.period)).join('')}</select></label>
            ${range ? `<span class="ix-dates"><input class="text" type="date" data-action="ix-from" value="${esc(ix.from)}" ${ix.to ? `max="${esc(ix.to)}"` : ''} aria-label="From"><span class="faint">–</span><input class="text" type="date" data-action="ix-to" value="${esc(ix.to)}" ${ix.from ? `min="${esc(ix.from)}"` : ''} aria-label="To"></span>` : ''}
            ${filtering() ? '<button class="btn ghost sm" data-action="clear-search">Clear filters</button>' : ''}
            <button class="btn ghost icon" title="Refresh" aria-label="Refresh" data-action="refresh-sessions" ${ix.loading ? 'disabled' : ''}>${ix.loading ? '<span class="spinner"></span><span class="sr">Reading…</span>' : icon('refresh', 'sm')}</button>
        </div>`;
}

/** The keys of the list, a click (or ?) away, as Blame has them. */
function keysButton() {
    return '<span class="keys-at"><button class="btn ghost icon sm" type="button" data-action="ix-keys" title="Keys (?)" aria-label="Keys" aria-haspopup="dialog">?</button></span>';
}

/**
 * Sessions from another screen (Statistics: a day, an agent, a project) with these filters, every other one off, from
 * the list's top; what the person chose before is not kept.
 */
export function openSessionsWith(filters = {}) {
    Object.assign(ix, NO_FILTERS, filters, { list: null, menu: null, keys: false, scroll: 0, back: null });
    go('sessions');
}

/** The list read again for other filters of the program's own, from its top. */
function refilter() {
    ix.list = null;
    ix.menu = null;
    document.querySelector('.main')?.scrollTo(0, 0);
    loadIndexed();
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
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName);
    if (event.key === 'Escape' && (ix.menu || ix.keys)) {
        const back = ix.menu;
        Object.assign(ix, { menu: null, keys: false });
        render();
        if (back) focusRow(back);
        return;
    }
    if (!typing && event.key === '/') {
        event.preventDefault();
        return document.getElementById('search')?.focus();
    }
    if (!typing && event.key === '?') {
        event.preventDefault();
        return showKeys();
    }
    // J and K as Down and Up; from the field (Down) or from nowhere, to the row the keys were last on.
    const move = { j: 'ArrowDown', k: 'ArrowUp' }[typing ? '' : event.key] ?? event.key;
    const onRow = event.target.closest?.('.session-days [role="row"]');
    if (!onRow && (move === 'ArrowDown' || move === 'ArrowUp') && (!typing || (event.target.id === 'search' && move === 'ArrowDown')) && ix.rows?.length) {
        event.preventDefault();
        // The row the keys were last on while it is drawn (near the view); scrolled away from it, the first row in view:
        // the keys start where the person looks (minor 14 of the recheck: a stop far above was looked for downwards,
        // and the first J did nothing).
        if (ix.stop && rowEl(ix.stop)) return focusRow(ix.stop);
        const top = document.querySelector('.main')?.getBoundingClientRect().top ?? 0;
        const seen = [...document.querySelectorAll('.session-days [role="row"]')].find((r) => r.getBoundingClientRect().bottom > top);
        return seen ? seen.focus({ preventScroll: true }) : focusRow(ix.rows[0].x.id);
    }
    const row = event.target.closest?.('.session-days [role="row"]');
    if (!row || !ix.rows?.length) return;
    const rows = ix.rows;
    const i = rows.findIndex((r) => r.x.id === row.dataset.id);
    if (i < 0) return;
    const r = rows[i];
    const cells = [...row.querySelectorAll('[role="gridcell"] button')];
    const inCell = event.target !== row;
    const key = move;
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

// A click elsewhere closes the row's menu and the keys.
document.addEventListener('click', (event) => {
    if (state.view !== 'sessions' || (!ix.menu && !ix.keys)) return;
    if (event.target.closest?.('.ix-menu-at, .keys-at')) return;
    Object.assign(ix, { menu: null, keys: false });
    render();
}, true);

registerScreen({
    id: 'sessions',
    find: '#search',
    keys: [["J K","or ↑ ↓ between sessions"], ["→ ←","unfold, fold the sessions it started"], ["Enter","open the session"], ["/","find by name or project"]],
    nav: { label: 'Sessions', icon: 'list' },
    view: viewSessions,
    // The filters and the order (the history's step): a step back to the list finds it as it was asked for.
    place() {
        const f = { project: ix.project, agent: ix.agent, period: ix.period, from: ix.from, to: ix.to, query: ix.query, sort: ix.sort };
        return { key: JSON.stringify(f), ...f };
    },
    restore(p) {
        if (!p) return;
        const { key, ...f } = p;
        const now = { project: ix.project, agent: ix.agent, period: ix.period, from: ix.from, to: ix.to, query: ix.query, sort: ix.sort };
        if (JSON.stringify(now) !== key) Object.assign(ix, f, { list: null, menu: null, scroll: 0, back: null });
    },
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
                const server = ix.project || ix.agent !== 'all' || ix.period !== 'any' || (ix.fresh && ix.query.trim());
                Object.assign(ix, NO_FILTERS);
                if (server) refilter();
                else render();
            },
            'ix-row': (el) => openSession(el.dataset.id, { back: 'sessions' }),
            'ix-menu': (el) => {
                ix.menu = ix.menu === el.dataset.id ? null : el.dataset.id;
                render();
                if (ix.menu) document.querySelector('.ix-menu [role="menuitem"]')?.focus();
            },
            'ix-keys': () => showKeys(),
            'ix-open-session': (el) => {
                ix.menu = null;
                openSession(el.dataset.id, { back: 'sessions' });
            },
            'ix-send': (el) => {
                ix.menu = null;
                sendIndexed(el.dataset.id);
            },
            'ix-index': () => turnOn(),
            // The program's own list, while there is no index.
            'send-session': (el) => openConfirm(el.dataset.id, el.dataset.agent),
        },
        change: {
            'ix-project': (el) => {
                ix.project = el.value || null;
                refilter();
            },
            'ix-agent': (el) => {
                ix.agent = el.value || 'all';
                refilter();
            },
            'ix-sort': (el) => {
                ix.sort = SORTS.some((x) => x.id === el.value) ? el.value : 'active';
                globalThis.localStorage?.setItem('kp.sessions.sort', ix.sort);
                refilter();
            },
            'ix-period': (el) => {
                ix.period = el.value;
                // Dates chosen: asked once they are there (both open, the list is every session).
                if (ix.period !== 'range' || ix.from || ix.to) refilter();
                else render();
            },
            'ix-from': (el) => {
                ix.from = el.value;
                refilter();
            },
            'ix-to': (el) => {
                ix.to = el.value;
                refilter();
            },
        },
        input: {
            search: (el) => {
                ix.query = el.value;
                if (!ix.fresh) return render();
                clearTimeout(typed);
                typed = setTimeout(() => loadIndexed({ quiet: true }), TYPED_MS);
                render();
            },
        },
    },
});
