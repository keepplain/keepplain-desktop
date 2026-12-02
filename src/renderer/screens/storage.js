// Storage: the space KeepPlain takes on this computer, by part (index, memory, snapshots, what they saw change, readers'
// copies, other) with
// the index's and the copies' agents and projects; clearing a part (storage.clear, the person's decision, confirmed in
// the window's own dialog); how long the index keeps sessions (storage.keep, applied in the background: storage.pruned);
// and reading every session again (index.run with rebuild). A page of Settings, not of the sidebar: opened from the
// Settings card and from Home's card of this computer, Back returns there. Words and truths: ../storage-view.js. Its
// state is state.storage.
import { agentName, alertHtml, esc, icon, mark, AGENTS } from '../lib/html.js';
import { clockText } from '../lib/dates.js';
import { call, render, serve, state, toast } from '../core.js';
import { projectLabel } from '../memory.js';
import { countWaiting, indexNote, loadLocal, runIndex } from '../parts/local-index.js';
import { indexState, indexStateWords, runProgress } from '../setup.js';
import { back as stepBack, go, registerActions, registerScreen } from '../shell.js';
import { AFTER_CLEAR, FREE_APART, FREE_PARTS, PARTS, clearOutcome, createClearing, freeUp, keepConfirm, keepFailed, keepLabel, keepOptions, kindOf, partCount, partOf, prunedText, rebuildConfirm, restoreOff, restoreOutcome, restoreState, shares, size, worktreeCleared } from '../storage-view.js';
import { openModal } from '../parts/modal.js';
import './storage.css';

/** Projects a part shows before "All N projects". */
const TOP_PROJECTS = 5;
/** While an index run goes and the page shows, its sizes are read again at most this often. */
const GOING_REFRESH_MS = 10_000;

state.storage = {
    /** storage.usage and storage.keep {} as last read. */
    usage: null,
    keep: null,
    loading: false,
    /** Why the page cannot show: {kind: old|failed, text}. */
    problem: null,
    /** The last clear's or decision's outcome: {kind, text, part}. */
    result: null,
    /** The keeping time picked on the page and not applied yet (undefined: none picked). */
    pick: undefined,
    /** A storage.keep {days} out now. */
    keepBusy: false,
    /** The time being applied in the background (storage.keep answered pruning), and storage.pruned's outcome. */
    pruning: null,
    pruned: null,
    /** After a longer time: the sessions it lets back in come at the next indexing. */
    longer: null,
    /** The parts whose every project is shown; the parts whose details are open. */
    open: {},
    details: {},
    /** Where Back goes: settings or home. */
    back: 'settings',
    /** When the sizes were read (ms), and whether a read while indexing is due. */
    at: 0,
};
const st = state.storage;
const loc = state.local;
const here = () => state.view === 'storage';

const clearing = createClearing({ serve, onChange: () => render() });

/* ---------- reading ---------- */

const problemOf = (r) => (r.code === 'old_program' || r.code === -32601 ? { kind: 'old' } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });

let reading = null;
/** Reads the sizes and the keeping time again (one read at a time: a second ask while one is out waits for it). */
export function loadStorage({ quiet = false } = {}) {
    if (reading) return reading;
    reading = (async () => {
        st.loading = !quiet || !st.usage;
        if (st.loading) render();
        const [u, k] = await Promise.all([serve('storage.usage'), serve('storage.keep')]);
        st.loading = false;
        st.at = Date.now();
        if (!u.ok) st.problem = problemOf(u);
        else {
            st.problem = null;
            st.usage = u.result;
        }
        if (k.ok) st.keep = k.result;
        if (k.ok && k.result.pruning && !st.pruning) st.pruning = { days: k.result.days };
        render();
    })().finally(() => (reading = null));

    return reading;
}

/** Opens the page from another screen; Back returns to it. */
export function openStorage(from = state.view) {
    st.back = from === 'home' ? 'home' : 'settings';
    go('storage');
}

/* ---------- what the program says unasked ---------- */

window.ct.onServe?.(({ method, params } = {}) => {
    if (method === 'storage.pruned') {
        st.pruning = null;
        // The run took the older sessions out first (Run.removed, said at its index.finished): the prune that went beside
        // it does not take that back, whether it found none left or says, late (it waits up to a minute for the index),
        // that the run would apply the time.
        const after = st.pruned?.byRun && st.pruned.days === (params?.keep_days ?? null) && !params?.by_run && !params?.error && (params?.busy || !Number(params?.removed ?? 0));
        if (!after) st.pruned = { ...prunedText(params), byRun: Boolean(params?.by_run), days: params?.keep_days ?? null };
        // The index is smaller, what each time would take out is not what it was.
        if (here() || st.usage) loadStorage({ quiet: true });
        loadLocal();
    } else if (method === 'index.finished') {
        // A run of every session changes the sizes; a hook's run of one session is read with the page's next visit.
        if (params?.run?.scope === 'sessions' && !here()) return;
        // The sessions a longer keeping time let back in are read by a run of every session, not by a hook's.
        if (params?.run?.scope !== 'sessions') st.longer = null;
        // A run of every session applies the keeping time at its end (Run.removed): what it took out is said, also when
        // no storage.pruned of the run's own comes (a storage.pruned by_run says the same, after it).
        const removed = Number(params?.run?.removed ?? 0);
        if (params?.run?.scope === 'all' && removed > 0) {
            st.pruning = null;
            st.pruned = { ...prunedText({ by_run: true, removed, keep_days: st.keep?.days ?? null }), byRun: true, days: st.keep?.days ?? null };
            loadLocal();
        }
        if (here()) loadStorage({ quiet: true });
        else st.at = 0;
    } else if (method === 'index.progress' && here() && Date.now() - st.at > GOING_REFRESH_MS) {
        loadStorage({ quiet: true });
    }
});

/* ---------- the person's decisions ---------- */

const refused = () => loc.hello?.allowed === false;
const going = () => indexState(loc.status) === 'going' || loc.busy === 'run';

/**
 * "Free up space…": the parts that can be rebuilt or are temporary, ticked, each with its size and what clearing costs,
 * the sum at the foot; the recorded file changes, which cannot all come back, a step apart with their own yes. The
 * memory is never in it. One storage.clear with every part ticked; its outcome said under the overview.
 */
function freeUpWindow() {
    if (clearing.busy() || !st.usage || going() || refused()) return;
    const pick = { ticked: [], apart: false };
    const u = st.usage;
    const has = (name) => freeUp(u, [name], { apart: true }).parts.length > 0;
    const row = (name, extra = '') => {
        const part = u.parts[name] ?? {};
        const off = !has(name) || (name === 'index' && !Number(part.sessions ?? 0));
        const gone = name === 'index' && Number(part.gone ?? 0) ? `<span class="warn-text">${Number(part.gone).toLocaleString('en-US')} ${Number(part.gone) === 1 ? 'session its agent' : 'sessions their agents'} removed ${Number(part.gone) === 1 ? 'does' : 'do'} not come back.</span> ` : '';
        return `<label class="option st-pick${off ? ' off' : ''}"><input type="checkbox" data-action="modal-pick" data-part="${name}" ${pick.ticked.includes(name) ? 'checked' : ''} ${off ? 'disabled' : ''}>
            <span class="grow"><span class="choice-title">${esc(partOf(name).title)} <span class="muted">${esc(size(part.bytes))}</span></span>
            <span class="choice-text">${off ? 'Nothing here to clear.' : `${gone}${esc(AFTER_CLEAR[name])}`}${extra}</span></span></label>`;
    };
    openModal({
        id: 'free-up', title: 'Free up space',
        body: () => {
            const f = freeUp(u, pick.ticked, { apart: pick.apart });
            // What the parts picked lose for good together (storage-view.js freeLoss: one rule for any of them), said
            // whole and asked for its own yes.
            return `<p class="m0">Pick what to clear. Your agents’ own files and the memory are never cleared here.</p>
                <div class="st-picks">${FREE_PARTS.map((x) => row(x)).join('')}</div>
                <h3 class="field-label">Cannot all come back</h3>
                <div class="st-picks">${FREE_APART.map((x) => row(x)).join('')}</div>
                ${f.loss.length ? `<label class="st-apart"><input type="checkbox" data-action="modal-pick" data-apart="1" ${pick.apart ? 'checked' : ''}> I understand: ${esc(f.loss.join('; '))}.</label>` : ''}
                <p class="st-sum"><strong>${f.parts.length ? `${esc(size(f.bytes))} will be freed` : 'Nothing picked yet'}</strong>${f.parts.length ? ` · ${esc(f.parts.map((x) => partOf(x).title).join(', '))}` : ''}</p>`;
        },
        yes: () => { const f = freeUp(u, pick.ticked, { apart: pick.apart }); return f.parts.length ? `Free ${size(f.bytes)}` : 'Free up space'; },
        danger: true,
        yesOff: () => !freeUp(u, pick.ticked, { apart: pick.apart }).ready,
        onChange: (el) => {
            if (el.dataset.apart) pick.apart = el.checked;
            else if (el.checked) pick.ticked.push(el.dataset.part);
            else pick.ticked = pick.ticked.filter((x) => x !== el.dataset.part);
            // Another set loses something else: the yes was to what it said then, and is asked again.
            if (!el.dataset.apart) pick.apart = false;
        },
        onYes: () => {
            const f = freeUp(u, pick.ticked, { apart: pick.apart });
            return f.ready ? clearParts(f.parts) : false;
        },
    });
}

/** One storage.clear of these parts, its outcome said under the overview (each part's own words, one line each). */
async function clearParts(parts) {
    if (!parts.length || clearing.busy()) return false;
    st.result = null;
    const r = await clearing.clearMany(parts);
    if (r.kind === 'busy') {
        toast(r.text, 'bad');
        return false;
    }
    st.result = { kind: r.kind, text: r.text, part: 'all' };
    if (r.kind === 'refused') loc.hello = { ...(loc.hello ?? {}), allowed: false };
    if (r.usage) st.usage = r.usage;
    render();
    if (parts.includes('index') && r.ok) {
        // The index is empty: the sidebar, Home and this page say what waits to be read back.
        // The list of sessions held from before is read again when it shows.
        if (state.indexed) state.indexed.stale = true;
        await loadLocal();
        countWaiting();
    } else if (r.kind === 'later') await loadLocal();
    if (r.usage || r.kind === 'later') loadStorage({ quiet: true });

    return true;
}

/**
 * What the snapshots saw of the cleared sessions, brought back (storage.restore; no confirmation: it loses nothing). The
 * call reads their snapshots under the index's lock (a minute or more), then starts a run that reads them again: the
 * card says each, the run's count from the sidebar's own state.
 */
async function restorePart() {
    const part = st.usage?.parts?.worktree;
    if (st.restoring || restoreOff(part, { going: going(), busy: Boolean(clearing.busy()), refused: refused() }) !== '') return;
    st.restoring = true;
    st.result = { kind: 'going', text: 'Reading the snapshots of the cleared sessions… This takes a minute or more; then the index reads those sessions again.', part: 'worktree', spin: true };
    render();
    const r = await serve('storage.restore', { parts: ['worktree'] });
    st.restoring = false;
    st.result = { ...restoreOutcome(r), part: 'worktree', run: r.ok };
    if (r.code === -32001) loc.hello = { ...(loc.hello ?? {}), allowed: false };
    if (r.ok && r.result?.usage) st.usage = r.result.usage;
    render();
    // The run it started: the sidebar and this card count it from index.status.
    if (r.ok || r.code === -32004) await loadLocal();
    loadStorage({ quiet: true });
}

async function rebuild() {
    if (going() || clearing.busy() || !st.usage) return;
    if (!(await call('confirm', rebuildConfirm(st.usage, { run: loc.status?.run ?? null })))) return;
    st.result = null;
    await runIndex({ rebuild: true });
    // Started, or why not: said where it was asked for (the sidebar's line says it too).
    st.result = loc.error ? { kind: 'bad', text: loc.error, part: 'index' } : { kind: 'going', text: 'Every session is being read again: it goes on in the background, and the sidebar shows how far it is.', part: 'index' };
    render();
}

async function applyKeep() {
    const options = keepOptions(st.keep);
    const option = options.find((o) => o.days === (st.pick ?? null));
    if (!option || option.current || st.keepBusy) return;
    if (option.shorter && !(await call('confirm', keepConfirm(option)))) return;
    st.keepBusy = true;
    st.pruned = null;
    st.longer = null;
    render();
    const r = await serve('storage.keep', { days: option.days });
    st.keepBusy = false;
    st.pick = undefined;
    if (!r.ok) {
        st.pruned = keepFailed(r);
        if (r.code === -32001) loc.hello = { ...(loc.hello ?? {}), allowed: false };
        return render();
    }
    st.keep = r.result;
    if (r.result.pruning) st.pruning = { days: r.result.days };
    else if (!option.shorter) st.longer = { days: option.days };
    render();
}

/* ---------- HTML ---------- */

const num = (value) => Number(value ?? 0).toLocaleString('en-US');
const nameOf = (p) => (p ? projectLabel(p) : 'No project');

/** One line of a part's split: a name, how many sessions, the bytes and its share of the part as a thin bar. */
function rowHtml(label, lead, count, bytes, of, title = '') {
    const share = of ? Math.max(0, Math.min(1, bytes / of)) : 0;

    return `<div class="st-row"${title ? ` title="${esc(title)}"` : ''}>
        <span class="st-name">${lead}<span class="st-label">${esc(label)}</span></span>
        <span class="st-count small muted">${esc(count)}</span>
        <span class="st-num">${esc(size(bytes))}</span>
        <span class="st-mini" aria-hidden="true"><span data-grow="${share.toFixed(4)}"></span><span data-grow="${(1 - share).toFixed(4)}"></span></span>
    </div>`;
}

const sessionsText = (n) => `${num(n)} session${Number(n) === 1 ? '' : 's'}`;

/** A part's agents and projects: every agent, the biggest projects, and every project a click away (in its own scroll). */
function splitHtml(name, part) {
    const of = Number(part.bytes ?? 0);
    const agents = (part.agents ?? []).map((a) => rowHtml(a.agent_name || agentName(a.agent), AGENTS[a.agent] ? mark(a.agent, 'xs') : '', sessionsText(a.sessions), Number(a.bytes ?? 0), of));
    const projects = part.projects ?? [];
    const open = Boolean(st.open[name]);
    const shown = open ? projects : projects.slice(0, TOP_PROJECTS);
    const rows = shown.map((p) => rowHtml(nameOf(p.project), '', sessionsText(p.sessions), Number(p.bytes ?? 0), of, p.project?.root ?? ''));
    const more = projects.length > TOP_PROJECTS
        ? `<button class="link st-more" id="st-projects-${name}" data-action="st-projects" data-part="${name}" aria-expanded="${open}">${open ? `Show the ${TOP_PROJECTS} biggest` : `All ${num(projects.length)} projects`}</button>`
        : '';
    // The index's file is more than its sessions' turns: the words for search, the grouping, free pages.
    if (name === 'index' && agents.length && Number(part.shared)) agents.push(`<p class="small faint m0 st-shared">Shared by all sessions (the words for search, the grouping, free space): ${esc(size(part.shared))}</p>`);
    const loose = part.not_indexed && Number(part.not_indexed.files)
        ? `<p class="small faint m0 mt-s">${num(part.not_indexed.files)} file${Number(part.not_indexed.files) === 1 ? '' : 's'} (${esc(size(part.not_indexed.bytes))}) of sessions the index does not have: no project to put them in.</p>`
        : '';
    if (!agents.length && !rows.length) return loose;

    return `<div class="st-split">
        ${agents.length ? `<div><h3 class="field-label">By agent</h3><div class="st-rows">${agents.join('')}</div></div>` : ''}
        ${rows.length ? `<div><h3 class="field-label">By project</h3><div class="st-rows${open ? ' st-scroll' : ''}" ${open ? 'data-scroll tabindex="0" aria-label="Every project"' : ''}>${rows.join('')}</div>${more}</div>` : ''}
    </div>${loose}`;
}

/** Why "Free up space…" is closed, in one line (nothing when it opens). */
function whyFreeOff() {
    if (refused()) return 'Clearing is off in this window (opened from an agent’s environment).';
    if (going()) return 'Indexing is running: space can be freed once it is done.';
    if (clearing.busy()) return 'Clearing…';
    if (newer()) return 'The index was written by a newer version of KeepPlain: update the app to clear it here.';
    if (!freeUp(st.usage, [...FREE_PARTS, ...FREE_APART], { apart: true }).parts.length) return 'Nothing here to clear.';

    return '';
}

/** The index was written by a newer version of KeepPlain: nothing here reads, clears or brings it back (-32008). */
const newer = () => Boolean(loc.status?.newer);

/**
 * A part in the overview: its name, its kind of data, its size and count; what clearing it costs; the ways back where
 * they are (bringing the recorded changes back, reading every session again); its details (what it is, where from,
 * its agents and projects) a click away.
 */
function partRow(p) {
    const part = st.usage.parts[p.part] ?? {};
    const kind = kindOf(p.part, part, st.usage);
    const open = Boolean(st.details[p.part]);
    let ways = '';
    if (p.part === 'index') {
        const off = going() || Boolean(clearing.busy()) || !Number(part.sessions ?? 0) || newer();
        ways = `<button class="btn sm ghost" id="st-rebuild" data-action="st-rebuild" ${off ? 'disabled' : ''}>${icon('refresh', 'sm')}Read every session again…</button>`;
    } else if (p.part === 'memory') {
        ways = `<button class="btn sm ghost" id="st-memory" data-action="go" data-view="memory">Open Memory${icon('arrow', 'sm')}</button>`;
    } else if (p.part === 'worktree') {
        // A way back only when something can come back: none left in the snapshots, the words above say so, with no
        // button that brings back nothing (finding 17).
        const back = restoreState(part);
        if (back?.can && !newer()) {
            const off = st.restoring || restoreOff(part, { going: going(), busy: Boolean(clearing.busy()), refused: refused() }) !== '';
            ways = `<button class="btn sm" id="st-restore" data-action="st-restore" ${off ? 'disabled' : ''}>${st.restoring ? '<span class="spinner"></span> Bringing back…' : `${icon('refresh', 'sm')}Bring back (${back.count.toLocaleString('en-US')} ${back.count === 1 ? 'session' : 'sessions'})`}</button>`;
            const why = st.restoring ? '' : restoreOff(part, { going: going(), busy: Boolean(clearing.busy()), refused: refused() });
            if (why) ways += `<span class="small faint">${esc(why)}</span>`;
        }
    }
    let details = `<p class="small muted m0">${esc(p.what)} ${esc(p.from)}</p>`;
    if (p.part === 'other') {
        const items = (part.items ?? []).slice(0, 6);
        if (items.length) details += `<p class="small faint m0">${items.map((i) => `<span class="mono">${esc(i.name)}</span> ${esc(size(i.bytes))}`).join(' · ')}${(part.items ?? []).length > 6 ? ' · …' : ''}</p>`;
    } else if (p.part !== 'memory') details += splitHtml(p.part, part);
    const cleared = p.part === 'worktree' ? worktreeCleared(part) : null;
    const gone = p.part === 'index' ? Number(part.gone ?? 0) : 0;
    const run = st.result?.part === p.part && st.result.run && going() ? runProgress(loc.status?.run) : null;
    const result = st.result?.part === p.part ? resultHtml(run ? { ...st.result, text: `${st.result.text} ${/[.…]$/.test(run.text) ? run.text : `${run.text}.`}`, spin: true } : st.result) : '';

    return `<div class="st-part-row st-${p.part}" id="st-row-${p.part}">
        <div class="st-part-head"><span class="st-dot st-${p.part}" aria-hidden="true"></span>
            <span class="grow"><strong>${esc(p.title)}</strong>${p.note ? ` <span class="small faint">${esc(p.note)}</span>` : ''}</span>
            <span class="st-num">${esc(size(part.bytes))}</span></div>
        <div class="st-part-body">
            <p class="small m0"><span class="st-kind ${kind.kind}">${esc(kind.text)}</span> <span class="faint">· ${esc(partCount(p.part, part))}</span></p>
            ${p.clear || p.part === 'memory' ? `<p class="small muted m0">${p.clear ? 'If cleared: ' : ''}${esc(AFTER_CLEAR[p.part])}</p>` : ''}
            ${gone ? `<p class="small warn-text m0">${icon('alert', 'sm')} ${gone.toLocaleString('en-US')} session${gone === 1 ? ' is' : 's are'} only here: ${gone === 1 ? 'its agent' : 'their agents'} removed the files. Clearing the index or reading it again loses ${gone === 1 ? 'it' : 'them'}.</p>` : ''}
            ${cleared ? `<p class="small muted m0">${esc(cleared)}</p>` : ''}
            ${result}
            <div class="st-ways">${ways}<button class="link small" data-action="st-details" data-part="${p.part}" aria-expanded="${open}">Details</button></div>
            ${open ? `<div class="st-details">${details}</div>` : ''}
        </div>
    </div>`;
}

function resultHtml(r) {
    if (!r) return '';
    const kind = { ok: 'ok', partly: 'warn', later: 'warn', refused: 'warn', old: 'warn', going: 'ok', failed: 'bad' }[r.kind] ?? 'warn';

    return `<div class="notice ${kind}" role="status">${r.spin ? '<span class="spinner"></span>' : icon(kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(r.text)}</div><button class="btn ghost icon sm" id="st-dismiss" data-action="st-dismiss" aria-label="Close">${icon('x', 'sm')}</button></div>`;
}

/** The index emptied (cleared here, or before): what waits to be read back, and the button that reads it. */
function readBackHtml() {
    const ix = loc.status;
    // Not read through (the program's IndexState, plugin-blame-10): the same words as the sidebar, Home and Blame; an
    // emptied index adds what waits to be read back.
    const w = ix?.newer ? indexStateWords(null, { newer: ix.newer }) : ix?.enabled && !going() ? indexStateWords(ix.index, { error: ix.run?.error ?? null }) : null;
    if (w && !(w.why === 'cleared' && !Number(ix.sessions ?? 0))) {
        const button = w.action ? `<button class="btn primary" id="st-readback" data-action="${w.action[0]}" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}${esc(w.action[1])}</button>` : '';
        return `<div class="banner st-readback"><span class="dot">${icon('alert', 'sm')}</span><div class="grow"><strong>${esc(w.title)}</strong>
            <p class="small muted m0">${esc(w.text)}</p>${w.detail ? `<details class="ix-error"><summary class="small">What went wrong</summary><p class="mono small m0">${esc(w.detail)}</p></details>` : ''}</div>${button}</div>`;
    }
    if (!ix?.enabled || going() || Number(ix.sessions ?? 0) || !ix.built) return '';
    const waiting = Number(loc.count?.waiting ?? 0);
    const what = loc.count
        ? waiting ? `${sessionsText(waiting)} your agents keep can be read back now.` : 'Your agents keep no session that is not read already.'
        : `${loc.counting ? '<span class="spinner"></span> ' : ''}Counting what your agents keep…`;
    if (loc.count && !waiting) return '';

    return `<div class="banner st-readback"><span class="dot">${icon('disk', 'sm')}</span><div class="grow"><strong>The index is empty</strong>
        <p class="small muted m0">${what} Nothing is read back by itself: until you do, Sessions, Search and Tasks show only the sessions your agents add as they end.</p></div>
        <button class="btn primary" id="st-readback" data-action="ix-run" ${loc.busy ? 'disabled' : ''}>${loc.busy ? '<span class="spinner"></span>' : ''}Read my sessions back</button></div>`;
}

function keepHtml() {
    const k = st.keep;
    if (!k) return '';
    const options = keepOptions(k);
    const pick = st.pick === undefined ? k.days ?? null : st.pick;
    const off = refused() || st.keepBusy || Boolean(st.pruning);
    const chosen = options.find((o) => o.days === pick);
    const apply = chosen && !chosen.current
        ? `<button class="btn ${chosen.shorter ? 'danger' : 'primary'}" id="st-keep-apply" data-action="st-keep-apply" ${off ? 'disabled' : ''}>${st.keepBusy ? '<span class="spinner"></span> ' : ''}${chosen.days === null ? 'Keep forever' : `Keep ${esc(chosen.label)}`}${chosen.shorter ? '…' : ''}</button>
            <button class="btn ghost" id="st-keep-cancel" data-action="st-keep-cancel" ${st.keepBusy ? 'disabled' : ''}>Cancel</button>`
        : '';
    let status = '';
    if (st.pruning) status = `<div class="notice" role="status"><span class="spinner"></span><div class="grow">Taking sessions older than ${esc(keepLabel(st.pruning.days))} out of the index. It runs in the background: the sizes above change when it is done.</div></div>`;
    else if (st.pruned) status = `<div class="notice ${st.pruned.kind === 'bad' ? 'bad' : st.pruned.kind === 'ok' ? 'ok' : 'warn'}" role="status">${icon(st.pruned.kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(st.pruned.text)}</div><button class="btn ghost icon sm" id="st-pruned-dismiss" data-action="st-pruned-dismiss" aria-label="Close">${icon('x', 'sm')}</button></div>`;
    if (st.longer && !st.pruning) {
        status += `<div class="notice ok" role="status">${icon('check', 'sm')}<div class="grow">The index keeps ${st.longer.days === null ? 'every session' : `the last ${esc(keepLabel(st.longer.days))}`} now. Sessions it took out before come back at the next indexing.</div>
            <button class="btn sm" id="st-index-now" data-action="ix-run" ${going() || loc.busy ? 'disabled' : ''}>Index now</button></div>`;
    }

    return `<section class="card st-keep" aria-labelledby="st-h-keep">
        <h2 id="st-h-keep">${icon('clock', 'sm')}How long the index keeps sessions</h2>
        <p class="small muted">Only KeepPlain’s index: your agents’ own session files and the memory stay whatever you choose. A session leaves when its file has not changed for that long, and comes back when its agent writes to it again.</p>
        <div class="st-options" role="radiogroup" aria-label="Keep sessions in the index">
            ${options.map((o) => `<label class="option"><input type="radio" id="st-keep-${o.days ?? 'all'}" name="st-keep" value="${o.days ?? ''}" data-action="st-keep" ${o.days === pick ? 'checked' : ''} ${off ? 'disabled' : ''}>
                <span class="grow"><span class="choice-title">${esc(o.label)}${o.current ? '<span class="badge accent">Now</span>' : ''}</span><span class="choice-text">${esc(o.text)}</span></span></label>`).join('')}
        </div>
        ${apply ? `<div class="card-foot">${apply}</div>` : ''}
        ${status}
    </section>`;
}

function headHtml() {
    // Every control here has an id: the page is drawn again with each step of an index run, and the focus goes back by id.
    const back = `<button class="back" id="st-back" data-action="st-back">${icon('back', 'sm')}${st.back === 'home' ? 'Home' : 'Settings'}</button>`;

    return `${back}<header class="page-head"><div class="grow"><h1>Storage</h1><p class="sub">What KeepPlain keeps on this computer, and what of it can go. Your agents’ own session files are only read here: never changed or removed.</p></div></header>`;
}

function viewStorage() {
    const head = headHtml();
    if (st.problem?.kind === 'old' || loc.problem?.kind === 'old') {
        return `<div class="page st-page">${head}<div class="empty-state">${icon('disk')}<p><strong>Storage needs a newer KeepPlain</strong></p>
            <p class="muted small">The keepplain program on this computer cannot say yet what it keeps. Restart the app after it updates, or run <code>keepplain update</code>.</p></div></div>`;
    }
    if (st.problem && !st.usage) {
        return `<div class="page st-page">${head}${alertHtml('bad', `Could not read what KeepPlain keeps: ${st.problem.text}`)}<button class="btn" id="st-retry" data-action="st-retry">Try again</button></div>`;
    }
    if (!st.usage) return `<div class="page st-page">${head}<p class="muted"><span class="spinner"></span> Reading what KeepPlain keeps…</p></div>`;
    const u = st.usage;
    const parts = shares(u);
    const bar = parts.filter((x) => x.bytes > 0).map((x) => `<span class="st-seg st-${x.part}" data-grow="${x.share.toFixed(4)}" title="${esc(x.title)}: ${esc(size(x.bytes))}"></span>`).join('');
    const refusedBanner = refused()
        ? `<div class="banner warn"><span class="dot">${icon('lock', 'sm')}</span><div class="grow"><strong>Changes are off in this window</strong><p class="small muted m0">KeepPlain was started from an agent’s environment. Clearing and the keeping time are yours to decide, so this window only shows them: open KeepPlain on its own to change them.</p></div></div>`
        : '';
    const clearingNote = clearing.busy()
        ? `<div class="note-line" role="status"><span class="spinner"></span><span class="grow"><strong>Clearing…</strong> A big index takes a few seconds.</span></div>`
        : '';
    const failedRead = st.problem ? alertHtml('warn', `Could not read the sizes again: ${st.problem.text} They are as they were at ${clockText(st.at)}.`) : '';
    const why = whyFreeOff();
    const all = st.result?.part === 'all' ? resultHtml(st.result) : '';

    return `<div class="page st-page">${head}
        ${indexNote('Sizes change while indexing; clearing opens once it is done.')}
        ${refusedBanner}${clearingNote}${failedRead}
        ${readBackHtml()}
        <section class="card st-overview" aria-label="Space taken">
            <div class="st-total-head"><div class="grow"><p class="eyebrow">On this computer</p><strong class="st-big">${esc(size(u.total))}</strong>
                <p class="small muted m0">In <span class="mono st-path" title="${esc(u.home)}">${esc(u.home)}</span></p></div>
                <div class="st-free"><button class="btn" id="st-free" data-action="st-free" ${why ? 'disabled' : ''}>Free up space…</button>${why ? `<span class="small faint">${esc(why)}</span>` : ''}</div></div>
            <div class="st-bar" role="img" aria-label="${esc(parts.map((x) => `${x.title} ${size(x.bytes)}`).join(', '))}">${bar}</div>
            <p class="small m0 st-never">${icon('shield', 'sm')}Your agents’ own files are never changed.</p>
            ${all}
            <div class="st-parts">${PARTS.map(partRow).join('')}</div>
        </section>
        <div class="set-list">${keepHtml()}</div>
    </div>`;
}

/** Settings' card: the total and its parts in a line, and the way to the page. */
export function storageCard() {
    const u = st.usage;
    let line;
    if (st.problem?.kind === 'old') line = 'Needs a newer KeepPlain to say what it keeps here.';
    else if (!u) line = st.problem ? `Could not read what KeepPlain keeps: ${esc(st.problem.text)}` : '<span class="spinner"></span> Reading…';
    else line = `KeepPlain takes <strong>${esc(size(u.total))}</strong> here: ${shares(u).filter((p) => p.bytes > 0).map((p) => `${esc(p.title.toLowerCase())} ${esc(size(p.bytes))}`).join(', ')}.`;
    const bar = u ? `<div class="st-bar sm" aria-hidden="true">${shares(u).filter((p) => p.bytes > 0).map((p) => `<span class="st-seg st-${p.part}" data-grow="${p.share.toFixed(4)}"></span>`).join('')}</div>` : '';

    return `<div class="card">
        <div class="setting"><div class="grow"><h2>${icon('disk', 'sm')}Storage on this computer</h2>
            <div class="small muted">${line}${u ? ' Clear KeepPlain’s copies, or choose how long the index keeps sessions.' : ''}</div>${bar}</div>
            <button class="btn" id="st-open" data-action="st-open">Manage storage${icon('arrow', 'sm')}</button></div>
    </div>`;
}

/* ---------- the screen ---------- */

function back() {
    stepBack(st.back);
}

registerScreen({
    id: 'storage',
    get navAs() {
        return st.back === 'home' ? 'home' : 'settings';
    },
    view: viewStorage,
    enter() {
        st.result = null;
        st.pick = undefined;
        loadStorage({ quiet: Boolean(st.usage) });
        // What the read-back banner counts, when the index is empty.
        if (loc.status?.built && !Number(loc.status.sessions ?? 0)) countWaiting();
    },
    focus: () => loadStorage({ quiet: true }),
    keydown(event) {
        // Escape closes the index's details first (parts/local-index.js), then goes back.
        if (event.key === 'Escape' && !loc.open) back();
    },
    actions: {
        click: {
            'st-back': () => back(),
            'st-retry': () => {
                st.problem = null;
                loadStorage();
            },
            'st-free': () => freeUpWindow(),
            'st-details': (el) => {
                st.details[el.dataset.part] = !st.details[el.dataset.part];
                render();
            },
            'st-restore': () => restorePart(),
            'st-rebuild': () => rebuild(),
            'st-projects': (el) => {
                st.open[el.dataset.part] = !st.open[el.dataset.part];
                render();
            },
            'st-dismiss': () => {
                st.result = null;
                render();
            },
            'st-pruned-dismiss': () => {
                st.pruned = null;
                render();
            },
            'st-keep-apply': () => applyKeep(),
            'st-keep-cancel': () => {
                st.pick = undefined;
                render();
            },
        },
        change: {
            'st-keep': (el) => {
                st.pick = el.value === '' ? null : Number(el.value);
                render();
            },
        },
    },
});

registerActions({
    click: {
        'st-open': () => openStorage(state.view),
    },
});
