// Sessions: the recent sessions of every project or of one folder, by day, each with Send (the confirmation screen,
// confirm.js). Its state is state.sessions (core.js): the confirmation and Blame read it too.
import { agentName, ago, alertHtml, dayOf, esc, icon, mark, plural, time } from '../lib/html.js';
import { virtualList } from '../lib/vlist.js';
import { call, loadSessions, render, state } from '../core.js';
import { indexNote } from '../parts/local-index.js';
import { registerScreen } from '../shell.js';
import { openConfirm } from './confirm.js';

function filteredSessions() {
    const s = state.sessions;
    const q = s.query.trim().toLowerCase();

    return (s.list ?? []).filter((x) => (s.agent === 'all' || x.agent === s.agent) && (!q || `${x.title ?? ''} ${x.first_prompt} ${x.project ?? ''}`.toLowerCase().includes(q)));
}

function viewSessions() {
    const s = state.sessions;
    const list = filteredSessions();
    const agentsHere = [...new Set((s.list ?? []).map((x) => x.agent))];
    const groups = [];
    for (const x of list) {
        const day = dayOf(x.last_active);
        if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
        groups.at(-1).items.push(x);
    }
    const folderName = s.folder?.split(/[\\/]/).filter(Boolean).at(-1);

    let body;
    if (s.error) body = alertHtml('bad', s.error);
    else if (s.loading && !s.list) body = `<div class="list">${'<div class="skeleton"></div>'.repeat(5)}</div>`;
    else if (!list.length) {
        body = `<div class="empty-state">${icon(s.query ? 'search' : 'inbox')}<h2>${s.query ? 'No sessions match' : 'No sessions yet'}</h2>
            <p class="muted">${s.query ? 'Try other words, or another agent.' : s.folder ? 'No Claude Code, Codex, Cursor, Pi or Antigravity sessions in this folder.' : 'Sessions from the last 30 days show up here once you work with a connected agent.'}</p>
            ${s.query ? '<button class="btn" data-action="clear-search">Clear the search</button>' : s.folder ? '<button class="btn" data-action="all-folders">Show all projects</button>' : '<button class="btn" data-action="go" data-view="home">See your agents</button>'}</div>`;
    } else {
        // A day at a time, each as it always was: its header and its card of sessions. Only the days in view are drawn.
        body = virtualList('sessions', {
            count: groups.length,
            key: (i) => `${groups[i].day}|${groups[i].items.map((x) => x.id).join(',')}`,
            estimate: (i) => 48 + 63 * groups[i].items.length,
            html: (i) => `<p class="eyebrow group">${esc(groups[i].day)}</p><div class="list">${groups[i].items.map(sessionRow).join('')}</div>`,
            className: 'session-days',
        });
    }

    return `<div class="page">
        <header class="page-head"><div class="grow"><h1>Sessions</h1><p class="sub">Your agents’ recent sessions on this computer. Pick one to send: you see what goes, and who can see it, before anything leaves.</p></div></header>
        ${indexNote('This list reads your agents’ folders directly, so it is complete; search and tasks fill in as indexing goes.')}
        <div class="toolbar">
            <div class="search">${icon('search', 'sm')}<input id="search" class="text" type="search" placeholder="Search sessions" value="${esc(s.query)}" data-action="search" autocomplete="off"></div>
            ${agentsHere.length > 1 ? `<div class="pills">${['all', ...agentsHere].map((a) => `<button class="${s.agent === a ? 'on' : ''}" data-action="filter-agent" data-agent="${esc(a)}">${a === 'all' ? 'All' : esc(agentName(a))}</button>`).join('')}</div>` : ''}
            <button class="btn ghost icon" title="Refresh" aria-label="Refresh" data-action="refresh-sessions" ${s.loading ? 'disabled' : ''}>${s.loading ? '<span class="spinner"></span>' : icon('refresh', 'sm')}</button>
        </div>
        <div class="folder-pill muted">${icon('folder', 'sm')}${s.folder ? `<span>Only <strong>${esc(folderName)}</strong></span><button class="link" data-action="all-folders">Show all projects</button>` : `<span>All projects, last 30 days</span><button class="link" data-action="choose-folder">Pick a folder</button>`}${s.list ? `<span class="grow"></span><span class="faint">${plural(list.length, 'session')}</span>` : ''}</div>
        ${body}
    </div>`;
}

function sessionRow(x) {
    const what = x.title || x.first_prompt || 'Untitled session';
    const project = x.project ?? state.sessions.folder?.split(/[\\/]/).filter(Boolean).at(-1);

    return `<div class="session">
        ${mark(x.agent, 'sm')}
        <div class="grow">
            <div class="what" title="${esc(what)}">${esc(what)}</div>
            <div class="meta">${project ? `<span>${esc(project)}</span><span class="sep"></span>` : ''}<span class="when">${esc(time(x.last_active))}</span><span class="sep"></span><span>${plural(x.prompts, 'prompt')}</span>
                ${x.sent_at ? `<span class="sep"></span>${x.draft_url ? `<button class="link" data-action="open" data-url="${esc(x.draft_url)}">Sent ${esc(ago(x.sent_at))}</button>` : `<span class="badge ok">Sent</span>`}` : ''}</div>
        </div>
        <button class="btn sm" data-action="send-session" data-id="${esc(x.id)}" data-agent="${esc(x.agent)}">${x.sent_at ? 'Send again' : 'Send…'}</button>
    </div>`;
}

async function chooseFolder() {
    const r = await call('chooseFolder');
    if (!r) return;
    Object.assign(state.sessions, { folder: r.folder, list: null });
    loadSessions();
}

registerScreen({
    id: 'sessions',
    nav: { label: 'Sessions', icon: 'list' },
    view: viewSessions,
    enter() {
        if (!state.sessions.list) loadSessions();
    },
    focus: () => loadSessions({ quiet: true }),
    actions: {
        click: {
            'choose-folder': chooseFolder,
            'all-folders': () => {
                Object.assign(state.sessions, { folder: null, list: null });
                loadSessions();
            },
            'refresh-sessions': () => loadSessions(),
            'clear-search': () => {
                Object.assign(state.sessions, { query: '', agent: 'all' });
                render();
            },
            'filter-agent': (el) => {
                state.sessions.agent = el.dataset.agent;
                render();
            },
            'send-session': (el) => openConfirm(el.dataset.id, el.dataset.agent),
        },
        input: {
            search: (el) => {
                state.sessions.query = el.value;
                render();
            },
        },
    },
});
