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
import { indexNote, turnOn } from '../parts/local-index.js';
import { indexState } from '../setup.js';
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
    const params = ix.project ? { project: ix.project } : {};
    const first = await serve('sessions.list', { ...params, limit: PAGE });
    if (run !== reading) return;
    if (!first.ok) return failed(first);
    Object.assign(ix, { problem: null, loading: false, list: first.result.sessions, total: first.result.total });
    render();
    // The rest in the background, a page at a time: the first is drawn meanwhile.
    while (ix.list.length < ix.total) {
        const r = await serve('sessions.list', { ...params, limit: PAGE, offset: ix.list.length });
        if (run !== reading) return;
        if (!r.ok || !r.result.sessions.length) {
            ix.moreError = r.ok ? null : r.error;
            break;
        }
        // A session indexed meanwhile moves the rest down by one: what came twice is kept once.
        const seen = new Set(ix.list.map((x) => x.id));
        ix.list.push(...r.result.sessions.filter((x) => !seen.has(x.id)));
        ix.total = r.result.total;
        render();
    }
    render();
}

function failed(r) {
    ix.loading = false;
    ix.problem = r.code === -32005 ? { kind: 'noindex' } : r.code === 'old_program' ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' };
    // Without the index: the agents' recent sessions, as the program reads them, can still be sent.
    if (ix.problem.kind !== 'failed' && !state.sessions.list && !state.sessions.loading) loadSessions({ quiet: true });
    render();
}

/* ---------- the list ---------- */

const projectName = (x) => x.project?.name ?? (x.cwd ? x.cwd.split(/[\\/]/).filter(Boolean).at(-1) : null);
const titleOf = (x) => x.title || 'Untitled session';

function filtered() {
    const q = ix.query.trim().toLowerCase();
    const words = q ? q.split(/\s+/) : [];

    return (ix.list ?? []).filter((x) => {
        if (ix.agent !== 'all' && x.agent !== ix.agent) return false;
        if (!words.length) return true;
        const hay = `${x.title ?? ''} ${projectName(x) ?? ''} ${x.task?.title ?? ''}`.toLowerCase();
        return words.every((w) => hay.includes(w));
    });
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
    if ((x.messages ?? 0) > x.prompts || x.title_from === 'message') return `<span class="badge ix-run">${icon('users', 'sm')}Run by a session</span><span>${plural(x.messages ?? 0, 'message')}${x.prompts ? `, ${plural(x.prompts, 'prompt')}` : ''}</span>`;

    return `<span>${plural(x.prompts, 'prompt')}${x.messages ? `, ${plural(x.messages, 'message')}` : ''}</span>`;
}

function rowHtml(x) {
    const what = titleOf(x);
    const project = ix.project ? null : projectName(x);
    const sendable = AGENTS[x.agent] && /^[A-Za-z0-9-]{8,100}$/.test(x.id);

    return `<div class="session ix-row">
        <button class="ix-open" data-action="ix-open-session" data-id="${esc(x.id)}" title="Open ${esc(what)}">
            ${mark(x.agent, 'sm')}
            <span class="grow">
                <span class="what">${esc(what)}</span>
                <span class="meta">${project ? `<span>${esc(project)}</span><span class="sep"></span>` : ''}<span class="when">${esc(time(x.at))}</span><span class="sep"></span>${sizeOf(x)}${x.task?.title && x.task.title !== x.title ? `<span class="sep"></span><span class="ix-task">${esc(x.task.title)}</span>` : ''}</span>
            </span>
        </button>
        ${sendable ? `<button class="btn sm ghost" data-action="ix-send" data-id="${esc(x.id)}" title="Check what goes and who can see it before anything leaves this computer">Send…</button>` : ''}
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
    const going = indexState(state.local.status) === 'going';
    if (p.kind === 'noindex') {
        // A window started from an agent's terminal takes no decisions: turning the index on is refused there.
        const refused = !going && state.local.hello?.allowed === false;
        return `<div class="card ix-problem">${icon('disk')}<div class="grow"><h2>${going ? 'Your sessions are being indexed' : 'Your sessions are not indexed yet'}</h2>
            <p class="muted">${going ? 'Every session shows here, to open and read, once the first indexing is done. It goes on in the background.' : `KeepPlain reads your agents’ sessions into an index on this computer, so you can open and read every one. Nothing leaves it.${refused ? ' This window was started from an agent’s terminal, so it cannot turn the index on: open KeepPlain on its own.' : ''}`}</p></div>
            ${going ? '<button class="btn" data-action="ix-toggle">See how far it is</button>' : refused ? '' : '<button class="btn primary" data-action="ix-index">Index my sessions</button>'}</div>${fallbackHtml()}`;
    }
    if (p.kind === 'old') {
        return `<div class="card ix-problem">${icon('download')}<div class="grow"><h2>Reading sessions needs a newer KeepPlain</h2><p class="muted">The KeepPlain program on this computer does not have the index yet. Your recent sessions can still be sent.</p></div><button class="btn" data-action="ix-update">Check for updates</button></div>${fallbackHtml()}`;
    }

    return `<div class="empty-state">${icon('alert')}<h2>Could not read your sessions</h2><p class="muted">${esc(p.text)}</p><button class="btn primary" data-action="refresh-sessions">Try again</button></div>`;
}

function viewSessions() {
    const list = filtered();
    const agentsHere = [...new Set((ix.list ?? []).map((x) => x.agent))];
    const going = indexState(state.local.status) === 'going';
    const projects = ix.projects ?? [];

    let body;
    if (ix.problem) body = problemHtml();
    else if (!ix.list) body = `<div class="list">${'<div class="skeleton"></div>'.repeat(6)}</div>`;
    else if (!list.length) {
        const searching = ix.query.trim() || ix.agent !== 'all';
        body = `<div class="empty-state">${icon(searching ? 'search' : 'inbox')}<h2>${searching ? 'No sessions match' : going ? 'Nothing indexed yet' : 'No sessions yet'}</h2>
            <p class="muted">${searching ? 'Try other words, another agent, or all projects.' : going ? 'Sessions show up here as indexing reads them.' : 'Sessions show up here once you work with a connected agent.'}</p>
            ${searching ? '<button class="btn" data-action="clear-search">Clear the search</button>' : going ? '' : '<button class="btn" data-action="go" data-view="home">See your agents</button>'}</div>`;
    } else {
        const groups = [];
        for (const x of list) {
            const day = dayHeader(x.at);
            if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
            groups.at(-1).items.push(x);
        }
        // A day at a time, its header and its card of sessions. Only the days in view are drawn.
        body = virtualList('sessions', {
            count: groups.length,
            key: (i) => `${groups[i].day}|${groups[i].items.map((x) => x.id).join(',')}|${ix.project ?? ''}`,
            estimate: (i) => 48 + 63 * groups[i].items.length,
            html: (i) => `<p class="eyebrow group">${esc(groups[i].day)}</p><div class="list">${groups[i].items.map(rowHtml).join('')}</div>`,
            className: 'session-days',
        });
    }
    const counted = ix.list ? (list.length === ix.list.length && ix.list.length >= ix.total ? plural(ix.total, 'session') : `${list.length.toLocaleString('en-US')} of ${plural(ix.total, 'session')}`) : '';

    return `<div class="page">
        <header class="page-head"><div class="grow"><h1>Sessions</h1><p class="sub">Every session of your agents on this computer. Open one to read it; Send… shows what would go, and who could see it, before anything leaves.</p></div></header>
        ${indexNote('The list fills in as indexing reads your sessions: refresh to see the newest.')}
        ${ix.problem ? '' : `<div class="toolbar">
            <div class="search">${icon('search', 'sm')}<input id="search" class="text" type="search" placeholder="Search by name or project" value="${esc(ix.query)}" data-action="search" autocomplete="off" aria-label="Search sessions by name"></div>
            ${projects.length > 1 ? `<label class="ix-project"><span class="sr">Project</span><select class="select" data-action="ix-project" aria-label="Project">${['<option value="">All projects</option>', ...projects.map((p) => `<option value="${esc(p.key)}" ${p.key === ix.project ? 'selected' : ''}>${esc(p.name ?? 'A project without a name')} (${p.sessions})</option>`)].join('')}</select></label>` : ''}
            ${agentsHere.length > 1 ? `<div class="pills">${['all', ...agentsHere].map((a) => `<button class="${ix.agent === a ? 'on' : ''}" data-action="filter-agent" data-agent="${esc(a)}">${a === 'all' ? 'All' : esc(agentName(a))}</button>`).join('')}</div>` : ''}
            <button class="btn ghost icon" title="Refresh" aria-label="Refresh" data-action="refresh-sessions" ${ix.loading ? 'disabled' : ''}>${ix.loading ? '<span class="spinner"></span>' : icon('refresh', 'sm')}</button>
        </div>
        <div class="folder-pill muted">${icon('disk', 'sm')}<span>${ix.list && ix.list.length < ix.total && !ix.moreError ? `Reading the list… ${ix.list.length.toLocaleString('en-US')} of ${ix.total.toLocaleString('en-US')}` : 'From the index on this computer'}</span><span class="grow"></span><span class="faint">${esc(counted)}</span></div>
        ${ix.moreError ? alertHtml('bad', `Only part of the list came: ${ix.moreError}`) : ''}`}
        ${body}
    </div>`;
}

function sendIndexed(id) {
    const x = ix.list?.find((s) => s.id === id);
    if (!x) return;
    const root = x.project?.here ? x.project.root : null;
    openConfirm(x.id, x.agent, { session: { id: x.id, agent: x.agent, title: x.title, first_prompt: '', project: projectName(x), folder: root && /^(?:[A-Za-z]:[\\/]|\/)/.test(root) ? root : null } });
}

// The list follows the index: a run that ended reads it again.
window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'index.finished' && params?.run?.status === 'done' && ix.list !== null) {
        if (state.view === 'sessions') loadIndexed({ quiet: true });
        else ix.stale = true;
    }
});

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
        if (!ix.list || ix.problem || ix.stale) {
            ix.stale = false;
            loadIndexed({ quiet: Boolean(ix.list) });
        }
    },
    leave(next) {
        if (next === 'session' || next === 'confirm') ix.scroll = document.querySelector('.main')?.scrollTop ?? 0;
        return false;
    },
    focus: () => loadIndexed({ quiet: true }),
    actions: {
        click: {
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
