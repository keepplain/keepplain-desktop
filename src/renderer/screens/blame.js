// Blame: git blame of a file the person picked or dropped here, with the agent session behind each line. The code and
// the panel are drawn by ../blame.js. Its state is state.blame.
import { alertHtml, esc, icon, plural } from '../lib/html.js';
import { codeHtml, panelHtml, sessionsHtml, summaryHtml } from '../blame.js';
import { call, friendly, render, serve, state } from '../core.js';
import { openSession } from './session.js';
import { registerScreen } from '../shell.js';

/**
 * The file, `keepplain blame --json` of it, git's or KeepPlain's gutter, the commit opened. here: per commit, the
 * sessions of this computer's index behind it (lookHere); project: the index's key of the file's repository.
 */
state.blame = { file: null, data: null, loading: false, error: null, mode: 'sessions', open: null, recent: [], cache: null, here: {}, project: undefined };

const UNCOMMITTED = '0'.repeat(40);
/** A folder as one string to compare: forward slashes, no slash at the end, and on Windows one case. */
const folderKey = (path) => {
    const p = String(path ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
    return /^[A-Za-z]:\//.test(p) ? p.toLowerCase() : p;
};

/** The index's project of the blamed repository: the one whose folder is git's root of the file, else a named session's. */
async function projectOf(data, ids) {
    const b = state.blame;
    if (b.project !== undefined) return b.project;
    const r = await serve('sessions.projects');
    const root = folderKey(data.root);
    let key = r.ok ? (r.result.projects.find((p) => p.root && folderKey(p.root) === root)?.key ?? null) : null;
    for (const id of ids) {
        if (key) break;
        const s = await serve('sessions.get', { id });
        key = s.ok ? (s.result.session.project?.key ?? null) : null;
    }
    if (state.blame.data === data) b.project = key;

    return key;
}

/**
 * The sessions of this computer behind a commit, from the index: those that made it or changed the file in it, each
 * with the turn that changed it (search.query with the commit and the file's path, as the agents' "why did this change"
 * asks); and each session the commit's Agent-Session lines name that the search did not find, opened at its start when
 * the index has it and said missing when it does not. Asked once per commit.
 */
async function lookHere(sha) {
    const b = state.blame;
    const data = b.data;
    const c = data?.commits[sha];
    if (!c || sha === UNCOMMITTED || b.here[sha]) return;
    const here = (b.here[sha] = { loading: true, found: [], missing: [], error: null });
    render();
    const ids = [...new Set([c.local?.id, ...(c.agent_sessions ?? [])].filter(Boolean))];
    const project = await projectOf(data, ids);
    if (project) {
        const r = await serve('search.query', { commit: sha, ...(c.path ? { paths: [c.path] } : {}), project, scope: 'project' });
        if (!r.ok) here.error = r.code === 'old_program' ? null : `The index could not be asked: ${r.error}`;
        for (const m of r.ok ? r.result.tasks.flatMap((t) => t.matched_sessions) : []) {
            if (!m.change || here.found.some((s) => s.id === m.session_id)) continue;
            // A subagent's change: at its call's turn, its block opened at the change (subagent: its id).
            here.found.push({ id: m.session_id, title: m.title, agent: m.agent, cursor: m.change.cursor ?? null, own: m.change.own ?? null, subagent: m.change.subagent ?? null });
        }
    }
    for (const id of ids.filter((x) => !here.found.some((s) => s.id === x))) {
        const s = await serve('sessions.get', { id });
        if (s.ok) here.found.push({ id, title: s.result.session.title, agent: s.result.session.agent, cursor: null, own: null });
        else if (s.code === -32002) here.missing.push(id);
        else if (s.code !== 'old_program') here.error ??= `The index could not be asked: ${s.error}`;
    }
    // Those that made the change first.
    here.found.sort((x, y) => Number(y.own === true) - Number(x.own === true));
    here.loading = false;
    if (state.blame.data === data) render();
}

/** git blame of $file with the session behind each line (keepplain blame); the last few files stay in the list. */
async function openBlame(file) {
    const b = state.blame;
    Object.assign(b, { file, loading: true, error: null, open: null, here: {}, project: undefined, ...(b.file !== file ? { data: null, cache: null } : {}) });
    b.recent = [file, ...b.recent.filter((f) => f !== file)].slice(0, 6);
    state.view = 'blame';
    render();
    const r = await call('blame', { file });
    if (state.blame.file !== file) return;
    b.loading = false;
    b.data = r.ok ? r.result : b.data;
    b.cache = null;
    b.error = r.ok ? null : /Unknown command "blame"/.test(r.error ?? '') ? 'This needs a newer KeepPlain command line. Restart the app after it updates, or run keepplain update.' : friendly(r.error, r.code);
    render();
    if (r.ok) document.querySelector('.main')?.scrollTo(0, 0);
}

async function chooseBlameFile() {
    const folder = state.blame.file?.slice(0, Math.max(state.blame.file.lastIndexOf('/'), state.blame.file.lastIndexOf('\\'))) || state.sessions.folder;
    const r = await call('chooseFile', { folder });
    if (r?.file) openBlame(r.file);
}

/** The code with its gutter, built again only when the file, the mode or the opened commit changes. */
function blameCode() {
    const b = state.blame;
    const key = `${b.mode}|${b.open}`;
    if (b.cache?.key !== key) b.cache = { key, html: codeHtml(b.data, { mode: b.mode, open: b.open }) };

    return b.cache.html;
}

function viewBlame() {
    const b = state.blame;
    const d = b.data;
    const name = d ? d.file.split('/').at(-1) : null;
    const actions = b.file
        ? `<button class="btn ghost icon" title="Blame again" aria-label="Blame again" data-action="blame-reload" ${b.loading ? 'disabled' : ''}>${b.loading ? '<span class="spinner"></span>' : icon('refresh', 'sm')}</button>
            <button class="btn" data-action="blame-choose">${icon('file', 'sm')}Another file…</button>`
        : '';
    const head = `<header class="page-head"><div class="grow"><h1 class="breakable">${esc(name ?? 'Blame')}</h1>
        <p class="sub">${d ? `<span class="mono">${esc(d.file)}</span>${d.rev !== 'HEAD' ? ` at ${esc(d.rev)}` : ''} · ${plural(d.lines.length, 'line')}` : 'Pick a file of a git repository: each line shows the agent session that wrote it. The code stays on this computer; only its commits are looked up.'}</p></div>${actions ? `<div class="head-actions">${actions}</div>` : ''}</header>`;

    let body;
    if (!b.file) {
        body = `<div class="empty-state drop">${icon('blame')}<h2>Which file?</h2><p class="muted">Choose a file of a git repository, or drop it on this window.</p>
            <button class="btn primary" data-action="blame-choose">${icon('file', 'sm')}Choose a file…</button></div>`;
    } else if (b.loading && !d) body = `<div class="list">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
    else if (!d) body = alertHtml('bad', b.error);
    else {
        const note = d.status === 'signed_out' ? alertHtml('warn', 'Sign in from Home to see the sessions behind these lines. Sessions on this computer are shown already.')
            : d.status === 'unreachable' ? alertHtml('warn', `The sessions were not looked up: ${friendly(d.message)}`) : '';
        body = `${b.error ? alertHtml('bad', b.error) : ''}${note}
            <div class="toolbar">${summaryHtml(d)}
                <div class="pills">${[['git', 'git blame'], ['sessions', 'KeepPlain']].map(([m, label]) => `<button class="${b.mode === m ? 'on' : ''}" data-action="blame-mode" data-mode="${m}">${label}</button>`).join('')}</div></div>
            <div class="bl-layout${b.open ? ' with-panel' : ''}">${d.lines.length ? blameCode() : '<div class="empty">An empty file.</div>'}${b.open ? panelHtml(b.open, d, b.here[b.open] ?? null) : ''}</div>
            ${sessionsHtml(d)}`;
    }
    const recent = b.recent.filter((f) => f !== b.file);

    return `<div class="page wide">${head}${body}
        ${recent.length ? `<h2 class="list-title">Recent files</h2><div class="list">${recent.map((f) => `<button class="session bl-recent" data-action="blame-recent" data-file="${esc(f)}">${icon('file', 'sm')}<span class="grow mono">${esc(f)}</span></button>`).join('')}</div>` : ''}
    </div>`;
}

registerScreen({
    id: 'blame',
    nav: { label: 'Blame', icon: 'blame' },
    view: viewBlame,
    keydown(event) {
        if (event.key === 'Escape' && state.blame.open) {
            state.blame.open = null;
            render();
        }
    },
    dragover: (event) => event.preventDefault(),
    drop(event) {
        const file = event.dataTransfer?.files?.[0];
        const path = file ? window.ct.pathOf?.(file) : null;
        if (path) openBlame(path);
    },
    actions: {
        click: {
            'blame-choose': () => chooseBlameFile(),
            'blame-reload': () => state.blame.file && openBlame(state.blame.file),
            'blame-recent': (el) => openBlame(el.dataset.file),
            'blame-mode': (el) => {
                state.blame.mode = el.dataset.mode === 'git' ? 'git' : 'sessions';
                render();
            },
            'blame-open': (el) => {
                state.blame.open = state.blame.open === el.dataset.sha ? null : el.dataset.sha;
                render();
                if (state.blame.open) lookHere(state.blame.open);
            },
            // At the turn that changed the file, that change shown (its call opened in a folded run), as Search opens one.
            'blame-open-session': (el) => {
                const cursor = el.dataset.turn === undefined ? null : Number(el.dataset.turn);
                const sub = el.dataset.sub ? { id: el.dataset.sub, cursor: null } : null;
                openSession(el.dataset.id, { cursor, back: 'blame', find: el.dataset.path ? { text: '', query: '', path: el.dataset.path, sub } : null });
            },
            'blame-close': () => {
                state.blame.open = null;
                render();
            },
        },
    },
});
