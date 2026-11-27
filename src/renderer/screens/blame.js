// Blame: git blame of a file the person picked or dropped here, with the agent session behind each line. The code and
// the panel are drawn by ../blame.js. Its state is state.blame.
import { alertHtml, esc, icon, plural } from '../lib/html.js';
import { codeHtml, panelHtml, sessionsHtml, summaryHtml } from '../blame.js';
import { call, friendly, render, state } from '../core.js';
import { registerScreen } from '../shell.js';

/** The file, `keepplain blame --json` of it, git's or KeepPlain's gutter, the commit opened. */
state.blame = { file: null, data: null, loading: false, error: null, mode: 'sessions', open: null, recent: [], cache: null };

/** git blame of $file with the session behind each line (keepplain blame); the last few files stay in the list. */
async function openBlame(file) {
    const b = state.blame;
    Object.assign(b, { file, loading: true, error: null, open: null, ...(b.file !== file ? { data: null, cache: null } : {}) });
    b.recent = [file, ...b.recent.filter((f) => f !== file)].slice(0, 6);
    state.view = 'blame';
    render();
    const r = await call('blame', { file });
    if (state.blame.file !== file) return;
    b.loading = false;
    b.data = r.ok ? r.result : b.data;
    b.cache = null;
    b.error = r.ok ? null : /Unknown command "blame"/.test(r.error ?? '') ? 'This needs a newer KeepPlain command line. Restart the app after it updates, or run keepplain update.' : friendly(r.error);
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
            <div class="bl-layout${b.open ? ' with-panel' : ''}">${d.lines.length ? blameCode() : '<div class="empty">An empty file.</div>'}${b.open ? panelHtml(b.open, d) : ''}</div>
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
            },
            'blame-close': () => {
                state.blame.open = null;
                render();
            },
        },
    },
});
