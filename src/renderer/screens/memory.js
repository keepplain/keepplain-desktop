// Memory: what the agents proposed to remember, and what they already know about each project (the plan's main screen of
// L3: Cursor, Antigravity and the Codex app have no list at a session's start, so this is where their proposals are
// decided). The inbox of every project at once, the records by project and status, one record with its history, a record
// of the person's own, the counters and the chat setting, all through `keepplain serve`'s memory.* methods (serve() in
// core.js). Its words and HTML pieces are ../memory.js. Its state is state.memory; one record open is memory-record.
//
// What it holds to: a decision names the version of the record the screen showed, and a record that changed meanwhile
// is shown again as it is, never decided silently; what the person reads keeps its place while the data is read again
// (after each decision and when the window comes back); a record decided elsewhere stays where it was, marked so.
import { alertHtml, esc, icon, plural, LOCALE } from '../lib/html.js';
import { virtualList } from '../lib/vlist.js';
import {
    KINDS, QUOTE_STATES, addProblem, areaOf, areaWords, confirmedBadge, countsHtml, decisionOutcome, goneText, groupInbox, historyHtml, itemHtml,
    kindBadge, memoryEmpty, mergeInbox, originHtml, projectLabel, rowHtml, sessionLink, siteHtml, sourceTurn, statusBadge, waitingTotal,
} from '../memory.js';
import { onStatus, render, serve, state, toast } from '../core.js';
import { indexNote } from '../parts/local-index.js';
import { go, registerScreen } from '../shell.js';
import { openSession } from './session.js';
import './memory.css';

/** memory.list's statuses for each choice of "What agents know". */
const STATUSES = { active: ['active'], candidate: ['candidate'], archive: ['archived', 'superseded'] };
const LIST_LIMIT = 1000;

state.memory = {
    /** serve.hello's decisions: {allowed, why?}; null until it answered. */
    hello: null,
    /** Why the memory cannot be shown: {kind: old|failed, text}. */
    problem: null,
    loading: false,
    loaded: false,
    tab: 'inbox',
    /** The inbox as shown (mergeInbox): {order, items}; fresh: the next answer starts it again in the program's order. */
    inbox: null,
    fresh: true,
    site: null,
    counts: null,
    projects: null,
    settings: null,
    known: { project: '', status: 'active', records: null, total: 0, error: null },
    /** The record open in memory-record: {id, data, error}. */
    record: null,
    /** The decision out now: {key, action}. One at a time. */
    busy: null,
    /** A word at the top after a decision: {kind: ok|warn|bad, text, undo: id|null}. */
    notice: null,
    /** Site rules the person unticked (left waiting), and those refused as changed on the last accept. */
    siteLeft: new Set(),
    siteChanged: new Set(),
    /** The Add form: {kind, area, text, reason, problem: {field, message}|null, busy}. */
    add: null,
    /** Where the page was scrolled when a record was opened, to come back to. */
    scroll: 0,
};
const mem = state.memory;

const shellShown = () => !['boot', 'welcome'].includes(state.view);
const here = () => ['memory', 'memory-record'].includes(state.view);
const allowed = () => mem.hello?.allowed !== false;

/* ---------- reading ---------- */

const problemOf = (r) => (r.code === 'old_program' ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });

async function loadKnown() {
    const k = mem.known;
    const r = await serve('memory.list', { status: STATUSES[k.status], limit: LIST_LIMIT, ...(k.project ? { project: k.project } : {}) });
    if (r.ok) Object.assign(k, { records: r.result.records, total: r.result.total, error: null });
    else if (r.code === -32602 && k.project) {
        // The project is no longer known to the memory: all of them again.
        k.project = '';
        return loadKnown();
    } else k.error = r.error;
}

async function loadRecord() {
    const open = mem.record;
    if (!open) return;
    const r = await serve('memory.get', { id: open.id });
    if (mem.record !== open) return;
    if (r.ok) await askSessions(open, r.result);
    if (mem.record !== open) return;
    open.data = r.ok ? r.result : open.data;
    open.error = r.ok ? null : r.code === -32002 ? `There is no record #${open.id} any more.` : r.error;
}

/**
 * Whether the index holds the sessions a record names (its own, its evidence's, its history's), asked once for each
 * while the record is open: one it does not hold (-32002) gets no link, which would open a session that is not there.
 * Any other answer (no index yet, an old program, a failure) leaves the link: the Session screen says what it is.
 */
async function askSessions(open, record) {
    open.missing ??= new Set();
    open.asked ??= new Set();
    const ids = new Set([record.session_id, ...(record.evidence ?? []).map((e) => e.session_id), ...(record.history ?? []).map((s) => s.session_id)].filter(Boolean));
    for (const id of ids) {
        if (open.asked.has(id)) continue;
        open.asked.add(id);
        const r = await serve('sessions.get', { id });
        if (!r.ok && r.code === -32002) open.missing.add(id);
    }
}

async function loadOnce({ quiet }) {
    if (!quiet) {
        mem.loading = true;
        render();
    }
    if (!mem.hello) {
        const h = await serve('serve.hello');
        if (!h.ok) {
            Object.assign(mem, { problem: problemOf(h), loading: false, loaded: true });
            return render();
        }
        mem.hello = h.result.decisions ?? { allowed: true };
    }
    const inbox = await serve('memory.inbox');
    if (!inbox.ok) {
        Object.assign(mem, { problem: problemOf(inbox), loading: false, loaded: true });
        return render();
    }
    mem.problem = null;
    mem.inbox = mergeInbox(mem.fresh ? null : mem.inbox, inbox.result);
    mem.fresh = false;
    mem.site = inbox.result.site;
    mem.counts = inbox.result.counts;
    const ids = new Set(mem.site.records.map((r) => r.id));
    for (const id of mem.siteLeft) if (!ids.has(id)) mem.siteLeft.delete(id);
    const projects = await serve('memory.projects');
    if (projects.ok) mem.projects = projects.result.projects;
    const settings = await serve('memory.settings');
    if (settings.ok) mem.settings = settings.result;
    if (mem.tab === 'known') await loadKnown();
    if (state.view === 'memory-record') await loadRecord();
    Object.assign(mem, { loading: false, loaded: true });
    render();
}

/** Reads everything the screen shows again; a call while a read is out reads once more after it, never twice at once. */
let reading = null;
let again = false;
function load({ quiet = false } = {}) {
    if (reading) {
        again = true;
        return reading;
    }
    reading = (async () => {
        do {
            again = false;
            await loadOnce({ quiet });
        } while (again);
    })().finally(() => (reading = null));

    return reading;
}

/** The sidebar's number, read on its own while another screen shows. */
async function refreshCounts() {
    if (!shellShown() || reading) return;
    const r = await serve('memory.counts');
    if (!r.ok || JSON.stringify(r.result) === JSON.stringify(mem.counts)) return;
    mem.counts = r.result;
    render();
}

// After each status (the app's start, the window's return after a while): the number on the sidebar.
onStatus(() => setTimeout(() => (here() ? null : refreshCounts()), 0));
// Agents write to the memory while the window is away: what this screen shows is read again when it comes back.
window.addEventListener('focus', () => {
    if (!shellShown()) return;
    if (here() && mem.loaded && mem.problem?.kind !== 'old') load({ quiet: true });
    else refreshCounts();
});

/* ---------- deciding ---------- */

/** The inbox without $key: the person decided it here, so it leaves at once. */
function drop(key) {
    if (!mem.inbox || !key) return;
    mem.inbox.order = mem.inbox.order.filter((k) => k !== key);
    mem.inbox.items.delete(key);
}

/** A decision that did not go through: what it means for what the screen shows (decisionOutcome). */
function failed(key, r) {
    const o = decisionOutcome(r);
    const item = key ? mem.inbox?.items.get(key) : null;
    if (o.kind === 'stale') {
        if (item && o.record) {
            item.changed = { was: item.record.text };
            item.record = { ...item.record, ...o.record };
        } else mem.notice = { kind: 'warn', text: `${o.text.replace(/: show it again.*$/, '.')} It is shown as it is now: read it and decide again.` };
    } else if (o.kind === 'gone') mem.notice = { kind: 'warn', text: goneText(o) };
    else if (o.kind === 'refused') mem.hello = { allowed: false, why: o.text };
    else if (o.kind === 'old') mem.problem = { kind: 'old', text: o.text };
    else mem.notice = { kind: 'bad', text: o.text };
}

/** One decision: $method with $params; done(result) says what happened. Then everything is read again. */
async function decide(key, action, method, params, done) {
    if (mem.busy) return;
    mem.busy = { key, action };
    mem.notice = null;
    render();
    const r = await serve(method, params);
    mem.busy = null;
    if (r.ok) done(r.result);
    else failed(key, r);
    render();
    await load({ quiet: true });
}

const itemOf = (el) => mem.inbox?.items.get(el.dataset.key);

function accept(key, record) {
    decide(key, 'mm-accept', 'memory.accept', { id: record.id, version: record.version }, (res) => {
        drop(key);
        mem.notice = {
            kind: 'ok',
            text: res.superseded ? `Accepted #${record.id}: it replaces #${res.superseded}, which your agents no longer get.` : `Accepted #${record.id}: new sessions of ${areaWords(record)} get it.`,
            undo: record.id,
        };
    });
}

function reject(key, record) {
    decide(key, 'mm-reject', 'memory.reject', { id: record.id, version: record.version }, () => {
        drop(key);
        mem.notice = { kind: 'ok', text: `Rejected #${record.id}. It is in the archive; no agent gets it.` };
    });
}

function skip(key, record) {
    decide(key, 'mm-skip', 'memory.defer', { id: record.id, version: record.version }, () => {
        const item = mem.inbox?.items.get(key);
        if (item) item.skipped = true;
    });
}

function archive(key, record) {
    decide(key, 'mm-archive', 'memory.archive', { id: record.id, version: record.version }, () => {
        drop(key);
        drop(`f${record.id}`);
        drop(`a${record.id}`);
        mem.notice = { kind: 'ok', text: `Archived #${record.id}. Your agents no longer get it.` };
    });
}

function takeBack(id) {
    decide(`t${id}`, 'mm-undo', 'memory.takeBack', { id }, (res) => {
        mem.notice = { kind: 'ok', text: res.restored ? `Took back #${id}: it is archived, and #${res.restored} is in force again.` : `Took back #${id}: it is archived, and no agent gets it.` };
    });
}

function acceptSite() {
    const shown = (mem.site?.records ?? []).filter((r) => !mem.siteLeft.has(r.id));
    if (!shown.length) return;
    decide('site', 'mm-accept-site', 'memory.acceptSite', { records: shown.map((r) => ({ id: r.id, version: r.version })) }, (res) => {
        // What was left waiting is a group of its own now, ticked again.
        mem.siteLeft = new Set();
        mem.siteChanged = new Set(res.refused.filter((x) => x.code === -32003).map((x) => x.id));
        const elsewhere = res.refused.filter((x) => x.code !== -32003);
        const words = [res.accepted.length ? `Accepted ${plural(res.accepted.length, 'rule')} from keepplain.com.` : ''];
        if (mem.siteChanged.size) words.push(`${plural(mem.siteChanged.size, 'rule')} changed on the site since it was shown and ${mem.siteChanged.size === 1 ? 'was' : 'were'} not accepted: read ${mem.siteChanged.size === 1 ? 'it' : 'them'} again below.`);
        if (elsewhere.length) words.push(`${elsewhere.map((x) => x.message).join(' ')} Decided somewhere else meanwhile.`);
        mem.notice = { kind: res.refused.length ? 'warn' : 'ok', text: words.filter(Boolean).join(' ') };
    });
}

/* ---------- a record of the person's own ---------- */

function openAdd() {
    const project = mem.known.project || mem.projects?.find((p) => p.here)?.key || mem.projects?.[0]?.key || 'everywhere';
    mem.add = { kind: 'fact', area: project, text: '', reason: '', problem: null, busy: false };
    render();
    document.getElementById('mm-add-text')?.focus();
}

async function saveAdd() {
    const a = mem.add;
    if (!a || a.busy) return;
    a.busy = true;
    a.problem = null;
    render();
    const everywhere = a.area === 'everywhere';
    const r = await serve('memory.add', { kind: a.kind, text: a.text, ...(a.reason.trim() ? { reason: a.reason } : {}), scope: everywhere ? 'everywhere' : 'project', ...(everywhere ? {} : { project: a.area }) });
    a.busy = false;
    if (r.ok) {
        mem.add = null;
        mem.notice = { kind: 'ok', text: `Added #${r.result.record.id}: in force at once for ${areaWords(r.result.record)}.` };
    } else if (r.code === -32602) a.problem = addProblem(r.error);
    else failed(null, r);
    render();
    if (r.ok) await load({ quiet: true });
}

/* ---------- the screen ---------- */

const head = () => `<header class="page-head"><div class="grow"><h1>Memory</h1>
    <p class="sub">What your agents proposed to remember about your projects, and what they already know. Nothing goes to an agent until you accept it.</p></div>
    ${mem.problem?.kind === 'old' ? '' : `<button class="btn ghost icon" title="Read again" aria-label="Read again" data-action="mm-reload" ${mem.loading ? 'disabled' : ''}>${mem.loading ? '<span class="spinner"></span>' : icon('refresh', 'sm')}</button>`}</header>
    ${indexNote('Quotes are checked against your sessions as they are read.')}`;

function noticeHtml() {
    const n = mem.notice;
    if (!n) return '';
    const undo = n.undo && allowed() ? `<button class="btn" data-action="mm-undo" data-id="${n.undo}" ${mem.busy ? 'disabled' : ''}>${mem.busy?.action === 'mm-undo' ? '<span class="spinner"></span>' : icon('undo', 'sm')}Undo</button>` : '';

    return `<div class="mm-notice ${n.kind}">${icon(n.kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(n.text)}</div>${undo}
        <button class="btn ghost icon" title="Close" aria-label="Close" data-action="mm-notice-close">${icon('x', 'sm')}</button></div>`;
}

function refusedHtml() {
    if (allowed()) return '';

    return `<div class="banner warn"><span class="dot">${icon('lock', 'sm')}</span><div class="grow"><strong>Decisions are off in this window</strong>
        <div class="small muted">This KeepPlain was started from an agent's environment, so it shows your memory but takes no decisions on it: otherwise an agent could accept records for you. Open KeepPlain on its own, not from an agent's terminal, to decide.</div>
        ${mem.hello?.why ? `<details><summary>Details</summary><pre>${esc(mem.hello.why)}</pre></details>` : ''}</div></div>`;
}

function settingsHtml() {
    const on = Boolean(mem.settings?.chat);

    return `<div class="card mm-settings"><div class="setting"><div class="grow"><strong>Confirm in the agent's chat</strong>
        <div class="small muted">On: an agent names each record it proposes, and <code>keep N</code> or <code>drop N</code> typed in its chat decides it. Off: agents propose quietly, and you decide here or from the list at a session's start.</div></div>
        <label class="switch"><input type="checkbox" aria-label="Confirm in the agent's chat" data-action="mm-chat" ${on ? 'checked' : ''} ${!mem.settings || !allowed() || mem.busy ? 'disabled' : ''}><span></span></label></div></div>`;
}

function addHtml() {
    const a = mem.add;
    if (!a) return '';
    const err = (field) => (a.problem?.field === field ? `<p class="mm-err">${icon('alert', 'sm')}${esc(a.problem.message)}</p>` : '');
    const projects = (mem.projects ?? []).map((p) => `<option value="${esc(p.key)}" ${a.area === p.key ? 'selected' : ''}>${esc(projectLabel(p))}</option>`).join('');

    return `<section class="card mm-add">
        <div class="row"><div class="grow"><h2>Add a record</h2><p class="small muted m0">In force at once. One or two lines in English, so every agent reads it; no links, commands or secrets.</p></div></div>
        <div class="mm-form">
            <label class="mm-field"><span class="mm-label">Kind</span><select id="mm-add-kind" class="mm-select" data-action="mm-add-change" data-field="kind">
                ${Object.entries(KINDS).map(([k, label]) => `<option value="${k}" ${a.kind === k ? 'selected' : ''}>${label}</option>`).join('')}</select>${err('kind')}</label>
            <label class="mm-field"><span class="mm-label">For</span><select id="mm-add-area" class="mm-select" data-action="mm-add-change" data-field="area">
                ${projects}<option value="everywhere" ${a.area === 'everywhere' ? 'selected' : ''}>Every project</option></select>${err('area')}</label>
            <label class="mm-field wide"><span class="mm-label">Text</span><textarea id="mm-add-text" class="mm-textarea${a.problem?.field === 'text' ? ' bad' : ''}" rows="2" data-action="mm-add-input" data-field="text" placeholder="The nightly import takes a Postgres advisory lock." spellcheck="true">${esc(a.text)}</textarea>${err('text')}</label>
            <label class="mm-field wide"><span class="mm-label">Why <span class="faint">${a.kind === 'decision' ? '(a decision needs it: why, and what was turned down)' : '(optional)'}</span></span><textarea id="mm-add-reason" class="mm-textarea${a.problem?.field === 'reason' ? ' bad' : ''}" rows="2" data-action="mm-add-input" data-field="reason" spellcheck="true">${esc(a.reason)}</textarea>${err('reason')}</label>
        </div>
        ${a.problem && !a.problem.field ? alertHtml('bad', a.problem.message) : ''}
        <div class="row mt-s"><button class="btn primary" data-action="mm-add-save" ${a.busy || !allowed() ? 'disabled' : ''}>${a.busy ? '<span class="spinner"></span>' : icon('check', 'sm')}Add</button>
            <button class="btn ghost" data-action="mm-add-cancel">Cancel</button><span class="small faint">Ctrl+Enter adds it.</span></div>
    </section>`;
}

function inboxHtml() {
    const groups = groupInbox(mem.inbox);
    const site = siteHtml(mem.site, { left: mem.siteLeft, changed: mem.siteChanged, allowed: allowed(), busy: mem.busy });
    if (!groups.length && !site) return `<p class="mm-clear">${icon('check', 'sm')}<span>Nothing waits for you. When an agent proposes something to remember, it shows up here.</span></p>`;
    const opts = { allowed: allowed(), busy: mem.busy };

    return groups.map((g) => `<p class="eyebrow group mm-group">${esc(g.label)}<span class="faint"> · ${g.items.length}</span></p>
        <div class="mm-list">${g.items.map((item) => itemHtml(item, opts)).join('')}</div>`).join('') + site;
}

function knownHtml() {
    const k = mem.known;
    const project = mem.projects?.find((p) => p.key === k.project) ?? null;
    const options = (mem.projects ?? []).map((p) => `<option value="${esc(p.key)}" ${k.project === p.key ? 'selected' : ''}>${esc(projectLabel(p))}${p.here ? '' : ' (not on this computer)'}</option>`).join('');
    const pills = [['active', 'In force'], ['candidate', 'Waiting'], ['archive', 'Archive']]
        .map(([s, label]) => `<button class="${k.status === s ? 'on' : ''}" data-action="mm-status" data-status="${s}">${label}</button>`).join('');
    let line = '';
    if (project) {
        const c = project.counts;
        line = `<p class="small muted mm-project-line">Its sessions get ${plural(c.active, 'record')} in force: its own, its stacks' and those for every project.${c.skipped ? ` <span class="warn-text">${c.skipped} didn't fit a session's budget lately: a sign to archive what's no longer needed.</span>` : ''}</p>`;
    }
    let body;
    if (k.error) body = alertHtml('bad', k.error);
    else if (!k.records) body = '<div class="list">' + '<div class="skeleton"></div>'.repeat(3) + '</div>';
    else if (!k.records.length) {
        const none = { active: 'No record in force yet. What you accept in the inbox shows up here.', candidate: 'Nothing waits.', archive: 'The archive is empty.' }[k.status];
        body = `<p class="mm-clear">${icon('memory', 'sm')}<span>${none}</span></p>`;
    } else {
        const rows = k.records;
        body = virtualList('memory-known', {
            count: rows.length,
            key: (i) => `${rows[i].id}:${rows[i].version}:${rows[i].status}:${rows[i].pinned}:${Boolean(rows[i].check)}`,
            estimate: () => 76,
            html: (i) => rowHtml(rows[i]),
        });
        if (k.total > rows.length) body += `<p class="small faint">The first ${rows.length} of ${k.total}.</p>`;
    }

    return `<div class="toolbar"><select id="mm-project" class="mm-select" data-action="mm-project" aria-label="Project"><option value="">All projects</option>${options}</select>
        <div class="pills">${pills}</div></div>${line}${body}`;
}

function stateCard(title, text, extra = '') {
    return `<div class="empty-state mm-state">${icon('memory')}<h2>${title}</h2>${text}${extra}</div>`;
}

function viewMemory() {
    if (mem.problem?.kind === 'old') {
        return `<div class="page">${head()}${stateCard('Memory needs a newer KeepPlain',
            '<p class="small muted">The keepplain program on this computer is from before the memory had a place in this app. Update KeepPlain (restart the app after it updates, or run <code>keepplain update</code>), then come back here. Everything else works as before.</p>',
            '<button class="btn" data-action="mm-retry">Try again</button>')}</div>`;
    }
    if (mem.problem && !mem.inbox) return `<div class="page">${head()}${alertHtml('bad', mem.problem.text)}<button class="btn" data-action="mm-retry">Try again</button></div>`;
    if (!mem.loaded || !mem.inbox) return `<div class="page">${head()}<div class="mm-list">${'<div class="skeleton"></div>'.repeat(3)}</div></div>`;
    const tools = `<div class="row mm-tools"><div class="pills">
            <button class="${mem.tab === 'inbox' ? 'on' : ''}" data-action="mm-tab" data-tab="inbox">Inbox${waitingTotal(mem.counts) ? ` <span class="mm-pill-n">${waitingTotal(mem.counts)}</span>` : ''}</button>
            <button class="${mem.tab === 'known' ? 'on' : ''}" data-action="mm-tab" data-tab="known">What agents know</button></div>
        <span class="grow"></span><button class="btn" data-action="mm-add-open" ${mem.add ? 'disabled' : ''}>${icon('plus', 'sm')}Add a record</button></div>`;
    const problem = mem.problem ? alertHtml('bad', mem.problem.text) : '';
    if (memoryEmpty(mem.counts, mem.projects) && !mem.add) {
        return `<div class="page">${head()}${problem}${refusedHtml()}${noticeHtml()}${stateCard('No memory yet',
            `<p class="muted">Your agents propose a record when you correct them, tell them to remember something, or make a decision with its reason. Each proposal waits here until you accept it; only then do new sessions of that project get it.</p>
            <p class="small muted">The memory is kept on this computer. If nothing shows up after a few sessions with a connected agent, check that the index is on: Home shows it.</p>`,
            `<button class="btn" data-action="mm-add-open">${icon('plus', 'sm')}Add a record yourself</button>`)}${settingsHtml()}</div>`;
    }

    return `<div class="page">${head()}${problem}${refusedHtml()}${countsHtml(mem.counts)}${tools}${noticeHtml()}${addHtml()}
        ${mem.tab === 'known' ? knownHtml() : inboxHtml()}
        ${settingsHtml()}</div>`;
}

/* ---------- one record ---------- */

const EVIDENCE = { source: 'Where it came from', confirms: 'Confirmed by', contradicts: 'Contradicted by', replaces: 'Replacement' };
const ROLES = { depends_on: 'depends on', relates_to: 'about' };

function recordActions(r) {
    if (!allowed()) return `<p class="mm-noact">${icon('lock', 'sm')}<span>Decisions are off in this window (see Memory).</span></p>`;
    const dis = mem.busy ? 'disabled' : '';
    const spin = (action, ico) => (mem.busy?.action === action ? '<span class="spinner"></span>' : icon(ico, 'sm'));
    const b = (action, label, ico, cls = '') => `<button class="btn ${cls}" data-action="${action}" data-id="${r.id}" ${dis}>${spin(action, ico)}${label}</button>`;
    if (r.status === 'candidate') return `<div class="mm-acts">${b('mm-rec-accept', r.replaces ? 'Accept the change' : 'Accept', 'check', 'primary')}${b('mm-rec-reject', 'Reject', 'x')}</div>`;
    if (r.status !== 'active') return '<p class="small muted">Not in force: no agent gets it.</p>';
    const acts = [];
    if (r.check) acts.push(b('mm-rec-clear', 'Clear the “check” mark', 'check', 'primary'));
    acts.push(b('mm-rec-pin', r.pinned ? 'Unpin' : 'Pin', 'pin'));
    if (r.confirmed_by && r.source !== 'person') acts.push(b('mm-rec-undo', 'Take back the confirmation', 'undo'));
    acts.push(b('mm-rec-archive', 'Archive', 'archive', 'danger'));

    return `<div class="mm-acts">${acts.join('')}</div>
        <p class="small faint mm-hint">Pinned records are never offered for the archive.${r.confirmed_by && r.source !== 'person' ? ' Taking back the confirmation archives it' + (r.replaces ? `, and #${r.replaces}, which it replaced, is in force again.` : '.') : ''}</p>`;
}

function viewRecord() {
    const open = mem.record;
    const back = `<button class="back" data-action="mm-back">${icon('back', 'sm')}Memory</button>`;
    if (!open) return `<div class="page">${back}</div>`;
    const r = open.data;
    if (!r) return `<div class="page">${back}${open.error ? alertHtml('bad', open.error) : '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const t = r.triggers;
    const facts = [
        ['For', esc(r.scope === 'project' ? projectLabel(r.project) ?? 'A project' : areaOf(r).label)],
        ['From', originHtml(r)],
        r.session_id ? ['Source', sourceHtml(r, open.missing)] : null,
        r.confirmed_by ? ['Decided', `${confirmedBadge(r)}${r.confirmed_at ? ` <span class="faint small">${esc(new Date(r.confirmed_at).toLocaleString(LOCALE))}</span>` : ''}`] : null,
        t?.keywords?.length ? ['Keywords', t.keywords.map((w) => `<code>${esc(w)}</code>`).join(' ')] : null,
        t?.paths?.length ? ['Paths', t.paths.map((p) => `<code>${esc(p)}</code>`).join(' ')] : null,
        r.anchors?.length ? ['Files', r.anchors.map((a) => `<span class="mm-anchor"><code>${esc(a.value)}</code> <span class="faint">${esc(ROLES[a.role] ?? a.role)}</span></span>`).join('')] : null,
        ['Version', `${r.version}${r.confirmed_version && r.confirmed_version !== r.version ? ` (confirmed: ${r.confirmed_version})` : ''}`],
        r.branch || r.commit ? ['Code then', `${r.branch ? `<code>${esc(r.branch)}</code> ` : ''}${r.commit ? `<code>${esc(String(r.commit).slice(0, 10))}</code>` : ''}`] : null,
        r.site_id ? ['On the site', `<code>${esc(r.site_id)}</code>${r.site_version ? ` <span class="faint">${esc(r.site_version)}</span>` : ''}`] : null,
    ].filter(Boolean);
    const evidence = (r.evidence ?? []).filter((e) => e.quote || e.kind !== 'source').map((e) => {
        const st = QUOTE_STATES[e.quote_state];
        return `<li><div class="mm-step"><strong>${esc(EVIDENCE[e.kind] ?? e.kind)}</strong>${e.session_id ? `<span class="faint">session <code>${esc(e.session_id)}</code></span>${sessionLink(e.session_id, e.turn, open.missing?.has(e.session_id))}` : ''}${e.dependent ? '<span class="badge">came from a session that had it</span>' : ''}</div>
            ${e.quote ? `<blockquote>“${esc(e.quote)}”</blockquote>` : ''}${st ? `<span class="badge ${st.cls}">${esc(st.label)}</span>` : ''}</li>`;
    });

    return `<div class="page">${back}${noticeHtml()}
        <div class="mm-rec-head">${kindBadge(r.kind)}${statusBadge(r)}${r.pinned ? `<span class="badge">${icon('pin', 'sm')}Pinned</span>` : ''}<span class="grow"></span><span class="mm-id faint">#${r.id}</span></div>
        <p class="mm-rec-text">${esc(r.text)}</p>
        ${r.reason ? `<p class="mm-why"><span class="mm-label">Why</span>${esc(r.reason)}</p>` : ''}
        ${r.check ? `<div class="alert warn">${icon('alert', 'sm')}<div class="grow"><strong>Marked “check”:</strong> ${esc(r.check.reason)}. Not given to your agents until you clear the mark or archive it.</div></div>` : ''}
        ${recordActions(r)}
        <div class="card mt"><dl class="facts mm-facts">${facts.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl></div>
        ${evidence.length ? `<div class="card"><h2>Evidence</h2><ul class="mm-evidence">${evidence.join('')}</ul></div>` : ''}
        <div class="card"><h2>History</h2><p class="small muted">Every step, who took it and how. A decision not taken in this app is marked.</p>${historyHtml(r, open.missing)}</div>
    </div>`;
}

/**
 * Where the record came from: its session, and the turn the person's words are in, to open on the Session screen.
 * Without a turn, the session from its start and why there is no turn; a session the index does not hold, no link.
 */
function sourceHtml(r, missing = new Set()) {
    const src = sourceTurn(r);
    const gone = missing.has(src.session_id);

    return `<span class="mm-source"><code title="${esc(src.session_id)}">${esc(src.session_id.slice(0, 8))}</code>${sessionLink(src.session_id, src.turn, gone)}${src.turn === null && !gone ? '<span class="faint small">the words were not found in a turn</span>' : ''}</span>`;
}

function openRecord(id) {
    mem.record = { id: Number(id), data: null, error: null };
    mem.notice = null;
    go('memory-record');
}

function back() {
    mem.notice = null;
    go('memory');
}

/** A decision on the open record; it is read again after it, with the inbox and the counters. */
function decideRecord(action, method, params, done) {
    decide(null, action, method, params, done);
}

const openData = () => mem.record?.data;

registerScreen({
    id: 'memory',
    nav: { label: 'Memory', icon: 'memory', badge: () => waitingTotal(mem.counts) },
    view: viewMemory,
    enter() {
        const returning = mem.scroll;
        // The program is asked again each time the screen is opened from elsewhere: whether it takes decisions now (it
        // may have been started again since), and whether it is there at all (an old one, a failed start).
        if (!returning) mem.hello = null;
        if (returning) {
            const main = document.querySelector('.main');
            if (main) main.scrollTop = returning;
            mem.scroll = 0;
        }
        load({ quiet: mem.loaded });
    },
    leave(next) {
        if (next === 'memory-record') mem.scroll = document.querySelector('.main')?.scrollTop ?? 0;
        else {
            // Opened again later: the inbox in the program's order, the notes of this visit gone.
            mem.fresh = true;
            mem.notice = null;
            mem.siteChanged = new Set();
        }
    },
    actions: {
        click: {
            'mm-reload': () => load(),
            'mm-retry': () => {
                Object.assign(mem, { hello: null, problem: null, loaded: false });
                load();
            },
            'mm-tab': (el) => {
                mem.tab = el.dataset.tab;
                if (mem.tab === 'known' && !mem.known.records) loadKnown().then(render);
                render();
            },
            'mm-status': (el) => {
                Object.assign(mem.known, { status: el.dataset.status, records: null, error: null });
                render();
                loadKnown().then(render);
            },
            'mm-open': (el) => openRecord(el.dataset.id),
            'mm-accept': (el) => itemOf(el) && accept(el.dataset.key, itemOf(el).record),
            'mm-reject': (el) => itemOf(el) && reject(el.dataset.key, itemOf(el).record),
            'mm-skip': (el) => itemOf(el) && skip(el.dataset.key, itemOf(el).record),
            'mm-archive': (el) => itemOf(el) && archive(el.dataset.key, itemOf(el).record),
            'mm-keep': (el) => {
                const item = itemOf(el);
                if (!item) return;
                decide(el.dataset.key, 'mm-keep', 'memory.declineArchive', { id: item.record.id }, () => {
                    drop(el.dataset.key);
                    mem.notice = { kind: 'ok', text: `Kept #${item.record.id}: the request is gone, and your agents keep getting it.` };
                });
            },
            'mm-clear-check': (el) => {
                const item = itemOf(el);
                if (!item) return;
                decide(el.dataset.key, 'mm-clear-check', 'memory.clearCheck', { id: item.record.id }, () => {
                    drop(el.dataset.key);
                    mem.notice = { kind: 'ok', text: `Cleared the mark: your agents get #${item.record.id} again.` };
                });
            },
            'mm-dismiss': (el) => {
                drop(el.dataset.key);
                render();
            },
            'mm-undo': (el) => takeBack(Number(el.dataset.id)),
            'mm-notice-close': () => {
                mem.notice = null;
                render();
            },
            'mm-accept-site': () => acceptSite(),
            'mm-add-open': () => openAdd(),
            'mm-add-cancel': () => {
                mem.add = null;
                render();
            },
            'mm-add-save': () => saveAdd(),
        },
        change: {
            'mm-site-pick': (el) => {
                const id = Number(el.dataset.id);
                if (el.checked) mem.siteLeft.delete(id);
                else mem.siteLeft.add(id);
                render();
            },
            'mm-project': (el) => {
                Object.assign(mem.known, { project: el.value, records: null, error: null });
                render();
                loadKnown().then(render);
            },
            'mm-chat': (el) => {
                const chat = el.checked;
                decide(null, 'mm-chat', 'memory.settings', { chat }, (res) => {
                    mem.settings = res;
                    toast(res.chat ? "On: agents name what they propose, and keep N in their chat decides it." : 'Off: agents propose quietly; decide here.');
                });
            },
            'mm-add-change': (el) => {
                if (!mem.add) return;
                mem.add[el.dataset.field] = el.value;
                if (mem.add.problem && ['kind', 'area', 'reason'].includes(mem.add.problem.field)) mem.add.problem = null;
                render();
            },
        },
        input: {
            'mm-add-input': (el) => {
                if (!mem.add) return;
                mem.add[el.dataset.field] = el.value;
                if (mem.add.problem?.field === el.dataset.field) {
                    mem.add.problem = null;
                    render();
                }
            },
        },
        keydown: {
            'mm-add-input': (_el, event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    saveAdd();
                } else if (event.key === 'Escape') {
                    mem.add = null;
                    render();
                }
            },
        },
    },
});

registerScreen({
    id: 'memory-record',
    navAs: 'memory',
    view: viewRecord,
    enter() {
        if (!mem.hello || !mem.loaded) load({ quiet: true });
        else loadRecord().then(render);
    },
    keydown(event) {
        if (event.key === 'Escape') back();
    },
    actions: {
        click: {
            'mm-back': () => back(),
            'mm-open-session': (el) => openSession(el.dataset.session, { cursor: el.dataset.turn === undefined ? null : Number(el.dataset.turn), back: 'memory-record' }),
            'mm-rec-accept': () => {
                const r = openData();
                if (r) {
                    decideRecord('mm-rec-accept', 'memory.accept', { id: r.id, version: r.version }, (res) => {
                        drop(`c${r.id}`);
                        mem.notice = { kind: 'ok', text: res.superseded ? `Accepted #${r.id}: it replaces #${res.superseded}.` : `Accepted #${r.id}.`, undo: r.id };
                    });
                }
            },
            'mm-rec-reject': () => {
                const r = openData();
                if (r) {
                    decideRecord('mm-rec-reject', 'memory.reject', { id: r.id, version: r.version }, () => {
                        drop(`c${r.id}`);
                        mem.notice = { kind: 'ok', text: `Rejected #${r.id}.` };
                    });
                }
            },
            'mm-rec-pin': () => {
                const r = openData();
                if (r) decideRecord('mm-rec-pin', 'memory.pin', { id: r.id, pinned: !r.pinned }, () => (mem.notice = { kind: 'ok', text: r.pinned ? `Unpinned #${r.id}.` : `Pinned #${r.id}: it is never offered for the archive.` }));
            },
            'mm-rec-archive': () => {
                const r = openData();
                if (r) {
                    decideRecord('mm-rec-archive', 'memory.archive', { id: r.id, version: r.version }, () => {
                        for (const k of ['c', 'f', 'a']) drop(`${k}${r.id}`);
                        mem.notice = { kind: 'ok', text: `Archived #${r.id}. Your agents no longer get it.` };
                    });
                }
            },
            'mm-rec-clear': () => {
                const r = openData();
                if (r) {
                    decideRecord('mm-rec-clear', 'memory.clearCheck', { id: r.id }, () => {
                        drop(`f${r.id}`);
                        mem.notice = { kind: 'ok', text: `Cleared the mark: your agents get #${r.id} again.` };
                    });
                }
            },
            'mm-rec-undo': () => {
                const r = openData();
                if (r) takeBack(r.id);
            },
        },
    },
});

