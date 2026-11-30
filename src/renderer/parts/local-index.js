// The index of this computer's sessions, kept in the background: its state (index.status), turning it on (index.enable:
// the person's decision, refused in an agent's environment), the run (index.run, then index.progress … index.finished)
// and, while it is off or did not finish, the count of what a run would read (index.count, answered by index.counted),
// all through `keepplain serve`. A run is a process of its own: closing the app does not stop it, and the next start
// finds it in index.status, so the app shows where it is rather than starting again.
//
// Nothing waits on it: it starts by itself when the person connects their agents (screens/welcome.js) or, for a person
// set up before, when the app starts (app.js; setup.js, launchAction says when). Where it is shows in the sidebar
// (indexStatusHtml, with its details on a click), on Home (indexSection), and on the screens that read it (indexNote).
// Words and pieces: ../setup.js. Its state is state.local.
import { agentName, alertHtml, esc, icon, mark } from '../lib/html.js';
import { call, connectedAgents, render, serve, state } from '../core.js';
import { go, registerActions, setSideStatus } from '../shell.js';
import { LOCAL_CHECK_MS, PROGRESS_QUIET_MS, askAgain, countParts, idleIndexLine, indexState, indexStateWords, newerIndexWords, statusKey, launchAction, rebuilding, rebuildProgress, runEndText, runGoing, runProgress, runShort } from '../setup.js';
import { size } from '../storage-view.js';

/** How long the short word that a run finished stays in the sidebar. */
const FINISHED_SHOWN_MS = 9000;

state.local = {
    /** serve.hello's decisions: {allowed, why?}; null until it answered. */
    hello: null,
    /** Why the index cannot be shown: {kind: old|failed, text}. */
    problem: null,
    loading: false,
    /** index.status as last read, its run kept current by the notifications. */
    status: null,
    /** index.count's answer (Count), whether one is out, and why it failed. */
    count: null,
    counting: false,
    countError: null,
    /** The call out now: enable or run. */
    busy: null,
    /** A failed enable or run, in words. */
    error: null,
    /** index.refreshed: whether the agents' KeepPlain server followed the switch. */
    refreshed: null,
    /** The run that just finished, shown for a moment in the sidebar. */
    finished: null,
    /** The sidebar's details are open. */
    open: false,
};
const loc = state.local;

const problemOf = (r) => (r.code === 'old_program' ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });
/** Built, on and holding no session: read before and cleared since (nothing reads it back by itself). */
const emptied = (st) => indexState(st) === 'ready' && st.built && !Number(st.sessions ?? 0);

/** Asks for the count of what a run would read, unless one is out or was answered (the Storage page, after a clear). */
export async function countWaiting() {
    return count();
}

async function count() {
    if (loc.counting || loc.count) return;
    loc.counting = true;
    loc.countError = null;
    const r = await serve('index.count');
    if (!r.ok) {
        loc.counting = false;
        loc.countError = r.error;
    }
    // started false: one goes on already, its index.counted comes all the same.
    render();
}

/**
 * Reads the index's state again (and serve.hello once). While it is off or a run did not finish, the count of what a
 * run would read is asked for too. Returns index.status, or null when the program could not say (state.local.problem).
 */
export async function loadLocal() {
    loc.loading = true;
    render();
    if (!loc.hello) {
        // The app's version goes with it: the usage report's "app", kept by the program only while the reports are on.
        const h = await serve('serve.hello', state.init?.app ? { app: state.init.app } : {});
        if (!h.ok) {
            Object.assign(loc, { problem: problemOf(h), loading: false });
            render();
            return null;
        }
        loc.hello = h.result.decisions ?? { allowed: true };
    }
    const r = await serve('index.status');
    loc.loading = false;
    if (!r.ok) {
        loc.problem = problemOf(r);
        render();
        return null;
    }
    loc.problem = null;
    loc.status = r.result;
    heardAt = Date.now();
    if (r.result.waiting) loc.count = r.result.waiting;
    loc.counting = r.result.counting;
    // An index that is on and empty (cleared on the Storage page) says how many sessions wait to be read back too.
    if (['off', 'stopped', 'failed', 'busy'].includes(indexState(r.result)) || emptied(r.result)) count();
    render();

    return r.result;
}

/**
 * Reads where the index is and starts what starts by itself (setup.js, launchAction): connecting is true right after the
 * person connected their agents on the welcome. Never waited on: what happens shows in the sidebar.
 */
export async function startLocal({ connecting = false } = {}) {
    const st = await loadLocal();
    const action = st ? launchAction(st, { connecting }) : null;
    if (action === 'enable') await turnOn();
    else if (action === 'run') await runIndex();
}

/** The person's yes: the agents keep the index (index.enable), then the first run reads every session. */
export async function turnOn() {
    if (loc.busy) return;
    loc.error = null;
    if (!loc.status?.enabled) {
        // A window started from an agent's environment takes no decisions: said in the sidebar, nothing asked.
        if (loc.hello?.allowed === false) return render();
        loc.busy = 'enable';
        render();
        const r = await serve('index.enable', { on: true });
        if (!r.ok) {
            loc.busy = null;
            if (r.code === -32001) loc.hello = { allowed: false, why: r.error, variables: r.details?.variables ?? [] };
            else if (r.code === 'old_program') loc.problem = problemOf(r);
            else loc.error = `Could not turn the index on: ${r.error}`;
            return render();
        }
        loc.status = { ...loc.status, enabled: r.result.enabled };
    }
    await runIndex();
}

/**
 * A run of every session: the first one, again after one that did not finish (it goes on where it stopped), or with
 * rebuild every session read again into an emptied index (the Storage page, after the person confirmed it).
 */
export async function runIndex({ rebuild = false } = {}) {
    // A newer version's index: no run of this program reads it (index.run answers -32008); the line says so already.
    if (loc.status?.newer) return;
    loc.busy = 'run';
    loc.error = null;
    loc.finished = null;
    render();
    const r = await serve('index.run', rebuild ? { rebuild: true } : {});
    loc.busy = null;
    if (!r.ok) loc.error = `Could not start indexing: ${r.error}`;
    else if (r.result.run) loc.status = { ...loc.status, run: r.result.run };
    render();
}

/** Asks the program again after it did not answer, or after an update. */
function retry() {
    Object.assign(loc, { hello: null, problem: null, error: null });
    startLocal();
}

/* ---------- what serve says unasked ---------- */

/**
 * index.status asked again quietly, whoever ran the index: a run an agent's hook or the terminal started (this window
 * hears nothing of it) is noticed going, ended and failed as soon as the window comes into focus, and every
 * LOCAL_CHECK_MS while it is in view; the page is drawn again only when what it says changed (statusKey).
 */
export async function checkLocal() {
    if (loc.loading || loc.problem || !loc.hello || document.visibilityState !== 'visible') return;
    const r = await serve('index.status');
    if (!r.ok || loc.loading) return;
    const before = statusKey(loc.status);
    loc.status = r.result;
    heardAt = Date.now();
    if (statusKey(r.result) !== before) render();
}
setInterval(checkLocal, LOCAL_CHECK_MS);
window.addEventListener('focus', () => checkLocal());

// A run going on that has not been heard of for a while is asked after (setup.js, askAgain): the serve that started it
// may have stopped, and the one started again does not tell of a run it did not start.
let heardAt = Date.now();
setInterval(() => {
    if (!askAgain(loc.status, heardAt) || loc.loading) return;
    heardAt = Date.now();
    loadLocal();
}, PROGRESS_QUIET_MS / 2);

let finishedTimer = null;
window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'index.progress' || method === 'index.finished') heardAt = Date.now();
    if (method === 'index.progress' && params?.run) {
        loc.status = { ...(loc.status ?? {}), run: params.run };
        render();
    } else if (method === 'index.finished' && params?.run) {
        // Its end and the index as it is (index: from the index itself, told also when the run's state file could not
        // be written on a full disk, run.state_unwritten): what the sidebar, Home, Storage and Blame say goes by it.
        loc.status = { ...(loc.status ?? {}), run: params.run, ...('index' in params ? { index: params.index } : {}) };
        // What waited before the run is not what waits after it; the sessions and tasks it read are in index.status.
        loc.count = null;
        // A hook's run of one session is no news; a run of every one that ended well is said for a moment.
        if (params.run.scope !== 'sessions' && params.run.status === 'done') {
            loc.finished = { run: params.run };
            clearTimeout(finishedTimer);
            finishedTimer = setTimeout(() => {
                loc.finished = null;
                render();
            }, FINISHED_SHOWN_MS);
        }
        render();
        loadLocal();
    } else if (method === 'index.counted') {
        loc.counting = false;
        loc.count = params?.count ?? null;
        loc.countError = params?.count ? null : (params?.error ?? 'KeepPlain could not count your sessions.');
        render();
    } else if (method === 'index.refreshed') {
        loc.refreshed = params ?? null;
        render();
    }
});

/* ---------- HTML ---------- */

/** After an update of the program that changed the index's schema (setup.js rebuilding): why, and what that means. */
const REBUILD_WHY = 'The update changed how the index is kept, so it is read again from your agents’ own files, the oldest first, in the background. Until it is done the lists hold only what is read so far; they fill in by themselves when it is. A session whose file its agent has removed since is not read back. None of them is sent.';
const REBUILD_LISTS = 'Until it is done, this shows only what is read so far: it fills in by itself when it is.';

const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const plural = (value, word) => `${n(value)} ${word}${Number(value) === 1 ? '' : 's'}`;

/**
 * What the sidebar says of the index, as {kind, text, action?}: kind going, done, warn, bad or quiet; null when there
 * is nothing to say (it is read and nothing happened lately, or the person turned it off).
 */
export function indexLine() {
    const st = loc.status;
    const s = indexState(st);
    if (loc.problem?.kind === 'old') return { kind: 'warn', text: 'Index needs a newer KeepPlain', action: ['ix-update', 'Check for updates'] };
    if (loc.problem) return { kind: 'bad', text: 'KeepPlain did not answer', action: ['ix-retry', 'Try again'] };
    if (!st) return null;
    // Read again after an update: said so, with no button (the program goes on by itself until all of it is read).
    if (rebuilding(st)) {
        const p = rebuildProgress(st);
        return { kind: 'going', text: p.short, value: p.value, max: p.max };
    }
    // A newer version's index: that, before any run's state (this program runs none on it).
    if (st.newer) return idleIndexLine(st);
    if (s === 'going' || loc.busy) return { kind: 'going', ...(runShort(st.run) ?? { text: 'Indexing…' }) };
    if (loc.error) return { kind: 'bad', text: 'Indexing did not start', action: ['ix-run', 'Try again'] };
    if (!st.enabled && loc.hello?.allowed === false && !st.built) return { kind: 'warn', text: 'Index is off in this window' };
    // The index not read through (the program's IndexState, or what an older one's status shows): said while no run goes.
    const idle = idleIndexLine(st);
    if (idle) return idle;
    if (s === 'stopped') return { kind: 'warn', text: 'Indexing stopped', action: ['ix-run', 'Continue'] };
    if (s === 'failed' || s === 'busy') return { kind: s === 'failed' ? 'bad' : 'warn', text: s === 'failed' ? 'Indexing failed' : 'Indexing did not start', action: ['ix-run', 'Try again'] };
    if (loc.finished) return { kind: 'done', text: `${plural(st.sessions, 'session')} indexed` };

    return null;
}

/** The details under the sidebar's line: what goes on, how far, and what to do. */
function detailsHtml(line) {
    const st = loc.status;
    const s = indexState(st);
    let body;
    if (loc.problem?.kind === 'old') {
        body = `<p>The keepplain program on this computer is from before the local index. Everything else works as before; the index starts once KeepPlain is updated (restart the app after it updates, or run <code>keepplain update</code>).</p>`;
    } else if (loc.problem) {
        body = alertHtml('bad', loc.problem.text);
    } else if (line.kind === 'going' && rebuilding(st)) {
        body = `<p>${esc(rebuildProgress(st).text)}.</p>
            <p class="muted">${esc(REBUILD_WHY)}</p>`;
    } else if (line.kind === 'going') {
        const p = runProgress(st.run);
        body = `<p>${esc(p.text)}.</p>
            <p class="muted">It runs in the background, also when KeepPlain is closed. Your sessions are read and kept on this computer; none of them is sent.</p>`;
    } else if (line.kind === 'done') {
        const failed = Number(loc.finished?.run?.failed) ? ` ${plural(loc.finished.run.failed, 'session')} could not be read.` : '';
        body = `<p>${plural(st.sessions, 'session')} in ${plural(st.tasks, 'task')}, on this computer. ${connectedAgents().length ? 'Your agents keep it up to date as they work.' : 'No agent is connected: index again from Home to add new sessions.'}${esc(failed)}</p>`;
    } else if (line.body) {
        body = `<p>${esc(line.body)}</p>${line.detail ? `<details class="ix-error"><summary>What went wrong</summary><p class="mono small">${esc(line.detail)}</p></details>` : ''}`;
    } else if (line.text === 'Index is off in this window') {
        body = `<p>This KeepPlain was started from an agent's environment. Turning the index on changes what every agent's hooks do, so it is yours to decide, and an agent could otherwise do it for you.</p>
            <p class="muted">Open KeepPlain on its own, not from an agent's terminal: indexing then starts by itself.</p>`;
    } else {
        body = `<p>${esc(runEndText(st.run) || loc.error || '')}</p>${countLine()}`;
    }
    const refreshed = loc.refreshed && !loc.refreshed.ok && st?.enabled
        ? alertHtml('warn', 'Your agents’ KeepPlain tools could not be switched to the index yet: they use keepplain.com until it is switched (keepplain index refresh).')
        : '';
    const error = loc.error && line.kind !== 'bad' ? alertHtml('bad', loc.error) : '';
    const action = line.action ? `<button class="btn sm ${line.kind === 'going' ? '' : 'primary'}" data-action="${line.action[0]}" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}${line.action[1]}</button>` : '';

    return `<div class="ix-pop" data-enter="ix-pop" role="dialog" aria-label="Index on this computer">
        <div class="ix-pop-head">${icon('disk', 'sm')}<strong>Index on this computer</strong><button class="btn ghost icon sm" data-action="ix-toggle" aria-label="Close">${icon('x', 'sm')}</button></div>
        ${line.kind === 'going' && st?.run?.total ? `<progress class="progress" max="${Number(st.run.total)}" value="${Number(st.run.done ?? 0)}"></progress>` : ''}
        <div class="ix-pop-body small">${body}${refreshed}${error}</div>
        ${action ? `<div class="ix-pop-foot">${action}</div>` : ''}
    </div>`;
}

function countLine() {
    if (loc.countError) return '';
    const c = countParts(loc.count);
    if (!c) return loc.counting ? '<p class="muted"><span class="spinner"></span> Counting your sessions…</p>' : '';

    return `<p class="muted">${esc(c.text)}</p>`;
}

/** The sidebar's word on the index: one line with its bar while a run goes, and the details a click away. */
export function indexStatusHtml() {
    const line = indexLine();
    if (!line) return '';
    const going = line.kind === 'going';
    const lead = going ? '<span class="spinner"></span>' : icon(line.kind === 'done' ? 'check' : line.kind === 'bad' ? 'alert' : line.kind === 'warn' ? 'alert' : 'disk', 'sm');
    const bar = going && line.max ? `<progress class="progress" max="${line.max}" value="${line.value}"></progress>` : '';

    return `<div class="ix-wrap">
        <button class="ix-line ${line.kind}" data-action="ix-toggle" aria-expanded="${loc.open}" title="${esc(line.text)}">${lead}<span class="ix-text"><span>${esc(line.text)}</span>${bar}</span></button>
        ${loc.open ? detailsHtml(line) : ''}
    </div>`;
}

/**
 * Home's card of this computer: the index as it is (sessions, tasks, its agents) and what to do when it is off or did
 * not finish. Empty while the program cannot say (one without `serve`: the sidebar explains).
 */
export function indexSection() {
    const st = loc.status;
    const s = indexState(st);
    if (!st || loc.problem) return '';
    const going = s === 'going';
    const stat = (value, label) => `<div class="stat"><strong>${value}</strong><span>${label}</span></div>`;
    const agents = (st.agents ?? []).map((a) => ({ id: a.agent, n: Number(a.sessions ?? a.n ?? 0) })).filter((a) => a.id && a.n > 0);
    let status;
    let action = '';
    if (st.newer) {
        // Written by a newer version of KeepPlain: the same words as the sidebar, Storage, Blame and the lists' screens.
        const w = newerIndexWords(st.newer);
        status = `${esc(w.title)} ${esc(w.text)}`;
        action = `<button class="btn" data-action="${w.action[0]}">${esc(w.action[1])}</button>`;
    } else if (going && rebuilding(st)) {
        status = `<span class="spinner"></span> ${esc(rebuildProgress(st).text)}. ${esc(REBUILD_WHY)}`;
    } else if (going) {
        const p = runProgress(st.run);
        status = `<span class="spinner"></span> ${esc(p.text)}. It goes on in the background, also when KeepPlain is closed.`;
    } else if (s !== 'off' && st.index?.complete === false) {
        // Not read through (the program's IndexState): the same words as the sidebar, Storage and Blame.
        const w = indexStateWords(st.index, { error: st.run?.error ?? null });
        status = `${esc(w.title)} ${esc(w.text)}${w.detail ? `<details class="ix-error"><summary>What went wrong</summary><span class="mono small">${esc(w.detail)}</span></details>` : ''}`;
        action = w.action ? `<button class="btn" data-action="${w.action[0]}" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}${esc(w.action[1])}</button>` : '';
    } else if (s === 'ready' && emptied(st) && Number(loc.count?.waiting ?? 0)) {
        // Cleared on the Storage page: nothing reads it back by itself.
        status = `The index is empty: ${plural(loc.count.waiting, 'session')} your agents keep can be read back. Until then your agents add each session as it ends.`;
        action = `<button class="btn" data-action="ix-run" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}Read my sessions back</button>`;
    } else if (s === 'ready' && !connectedAgents().length) {
        // Read all the same, from the agents' own files; with no agent's hooks nothing adds a session as it ends.
        status = `${Number(st.sessions) ? `${icon('check', 'sm')} Read on this computer. ` : ''}No agent is connected, so new sessions are added only when you index again. None of them is sent.`;
        action = `<button class="btn" data-action="ix-run" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}Index again</button>`;
    } else if (s === 'ready') {
        // The index sends nothing; an agent that sends its sessions to the cloud is Home's lead to say.
        const quiet = connectedAgents().every((a) => a.auto === 'off') ? ' None of them is sent.' : '';
        status = Number(st.sessions) ? `${icon('check', 'sm')} Read and kept up to date by your agents as they work.${quiet}` : `Nothing to read yet: your agents add each session here as it ends.${quiet}`;
    }
    else if (s === 'off') {
        const refused = loc.hello?.allowed === false;
        status = refused ? 'The index is off. Open KeepPlain on its own, not from an agent’s terminal, to turn it on.' : 'The index is off: your agents’ sessions are not read on this computer.';
        action = refused ? '' : `<button class="btn" data-action="ix-on" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}Turn on and index</button>`;
    } else if (s === 'none') {
        status = 'On, and nothing read yet.';
        action = `<button class="btn" data-action="ix-run" ${loc.busy ? 'disabled' : ''}>Index now</button>`;
    } else {
        status = esc(runEndText(st.run));
        action = `<button class="btn" data-action="ix-run" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}${s === 'stopped' ? 'Continue indexing' : 'Try again'}</button>`;
    }

    return `<section class="card here-card">
        <div class="card-head"><div class="grow"><h2>${icon('disk', 'sm')}On this computer</h2><p class="small muted">${status}</p></div>${action}</div>
        ${st.newer ? '' : `<div class="stats">${stat(n(going ? Math.max(Number(st.sessions ?? 0), Number(st.run?.indexed ?? 0)) : st.sessions), going ? 'sessions so far' : 'sessions')}${stat(n(st.tasks), 'tasks')}${agents.length ? `<div class="stat agents-stat"><span class="marks">${agents.map((a) => `<span title="${esc(agentName(a.id))}: ${plural(a.n, 'session')}">${mark(a.id, 'xs')}</span>`).join('')}</span><span>${agents.length === 1 ? esc(agentName(agents[0].id)) : `${agents.length} agents`}</span></div>` : ''}</div>`}
        ${going && st.run?.total ? `<progress class="progress" max="${Number(st.run.total)}" value="${Number(st.run.done ?? 0)}"></progress>` : ''}
        ${st.built ? `<p class="small muted here-space">The index takes ${esc(size(st.bytes))} on this computer. <button class="link" data-action="st-open">Storage</button> · <button class="link" data-action="go" data-view="stats">Tokens and cost</button></p>` : ''}
    </section>`;
}

/**
 * A screen that reads the index while a run goes: one line saying so, under its title. what: what on that screen fills
 * in as the run goes.
 */
export function indexNote(what, { rebuild = REBUILD_LISTS } = {}) {
    const st = loc.status;
    if (indexState(st) !== 'going') return '';
    // After an update: the lists hold only what is read so far (rebuild: what that means on this screen).
    if (rebuilding(st)) {
        return `<div class="note-line">${'<span class="spinner"></span>'}<span class="grow"><strong>${esc(rebuildProgress(st).text)}.</strong> ${esc(rebuild)}</span><button class="link" data-action="ix-toggle">Details</button></div>`;
    }
    const p = runShort(st.run);

    return `<div class="note-line">${'<span class="spinner"></span>'}<span class="grow"><strong>${esc(p.text)}${p.text.endsWith('…') ? '' : '.'}</strong> ${esc(what)}</span><button class="link" data-action="ix-toggle">Details</button></div>`;
}

/**
 * In place of a screen's lists (Sessions, Search, Tasks, Statistics, a session): the index on this computer was written
 * by a newer version of KeepPlain (-32008), so this one reads nothing of it; the update is the way, nothing else offered.
 */
export function newerHtml() {
    const w = newerIndexWords(loc.status?.newer ?? { store: 'local.db' });

    return `<div class="card ix-problem newer">${icon('download')}<div class="grow"><h2>${esc(w.title)}</h2><p class="muted">${esc(w.text)} Your sessions, tasks and search come back as they were once it is updated: nothing in the index was changed.</p></div><button class="btn primary" data-action="${w.action[0]}">${esc(w.action[1])}</button></div>`;
}

/** One line of the run for the welcome's last step: it goes on while the person answers. */
export function indexBrief() {
    const st = loc.status;
    const s = indexState(st);
    if (loc.problem?.kind === 'old') return 'Your sessions will be indexed on this computer once KeepPlain is updated.';
    if (!st || loc.busy === 'enable') return 'Indexing your sessions on this computer…';
    if (s === 'going') return `${runShort(st.run).text}: it goes on in the background.`;
    if (s === 'ready') return `${plural(st.sessions, 'session')} indexed on this computer.`;
    if (!st.enabled && loc.hello?.allowed === false) return 'The index stays off in this window: open KeepPlain on its own to turn it on.';
    if (s === 'stopped' || s === 'failed' || s === 'busy') return 'Indexing did not finish: the sidebar says why.';

    return 'Indexing your sessions on this computer…';
}


setSideStatus(indexStatusHtml);

/* ---------- actions ---------- */

registerActions({
    click: {
        'ix-toggle': () => {
            loc.open = !loc.open;
            render();
        },
        'ix-on': () => turnOn(),
        'ix-run': () => runIndex(),
        'ix-storage': () => {
            loc.open = false;
            go('storage');
        },
        'ix-retry': () => retry(),
        'ix-update': async () => {
            state.updateAsked = true;
            state.update = await call('checkUpdates');
            render();
            retry();
        },
    },
});

// The details close on a click elsewhere or on Escape.
document.addEventListener('click', (event) => {
    if (loc.open && !event.target.closest?.('.ix-wrap, [data-action="ix-toggle"]')) {
        loc.open = false;
        render();
    }
});
document.addEventListener('keydown', (event) => {
    if (loc.open && event.key === 'Escape') {
        loc.open = false;
        render();
    }
});
