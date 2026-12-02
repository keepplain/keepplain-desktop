// The daily usage report: the question on Home (asked once, after sign-in; a no is as full an answer as a yes), the card
// in Settings (the switch, what is sent exactly as it goes, turning it off and deleting what went), and the counts of the
// screens shown and the actions taken here. Only with the person's yes: without it nothing is counted, and the program,
// not the app, sends the reports (`keepplain serve`'s usage.* methods; the contract is the header of the plugin's
// scripts/local/serve.mjs). Words and HTML pieces: ../usage-view.js. Its state is state.usage.
//
// Counting never waits and never fails anything: a count is a request nobody awaits, nothing goes while the reports are
// off, and a value the program does not take (a screen or an action newer than its list) is refused once, with the list
// it takes (-32602, data.allowed), and not sent again. The app keeps no list of its own.
import { alertHtml, esc, icon } from '../lib/html.js';
import { call, friendly, loadStatus, onServeOutdated, render, serve, siteHost, state, toast } from '../core.js';
import { onViewShown, registerActions } from '../shell.js';
import { USAGE_GOES, countable, dayStatus, dayTitle, forgetText, questionHtml, reportHtml, statusLine } from '../usage-view.js';
import './usage.css';
import { exactHtml, goesShort, goesWith } from '../settings-view.js';
import { afterAnySignIn, signedIn } from './signin.js';

state.usage = {
    /** usage.status as last read: UsageStatus; null: this program has no reports (an older one); undefined: not read yet. */
    status: undefined,
    /** The answer this app kept for the account signed in: {answer: on|off, at}, null for none, undefined until read. */
    saved: undefined,
    /** Home: the example open; Settings: "Show what is sent" open. */
    example: false,
    open: false,
    /** usage.preview as last read, while it is read, and why it could not be. */
    preview: null,
    previewing: false,
    previewError: null,
    /** The decision out now (consent, forget), the inline confirmation of forget, and what the last decision did. */
    busy: null,
    confirming: false,
    outcome: null,
    /** What the program takes, by kind, once it said so; values it refused; counts made before the status was read. */
    allowed: { screen: null, action: null, fault: null },
    refused: { screen: new Set(), action: new Set(), fault: new Set() },
    pending: [],
};
const u = state.usage;

const who = () => ({ site: state.status?.site ?? 'https://keepplain.com', username: state.status?.account?.username ?? null });
// Signed in now: the reports' state (it names the account) and the answer kept for it, read again.
afterAnySignIn(() => {
    u.saved = undefined;
    loadUsage().then(() => loadUsageAnswer());
});

/**
 * Reads whether the reports are on (and sends the counts made before it was known, when they are). One read at a time:
 * the start of the window and the screen it opens on both ask, and get the same answer.
 */
let reading = null;
export function loadUsage() {
    reading ??= readUsage().finally(() => (reading = null));
    return reading;
}

async function readUsage() {
    const r = await serve('usage.status');
    if (r.ok) {
        u.status = r.result;
        // What the program takes, when it says so (usage.status allowed: {screens, actions, faults}): nothing else is sent.
        const a = r.result?.allowed;
        if (a && typeof a === 'object') u.allowed = { screen: Array.isArray(a.screens) ? a.screens : u.allowed.screen, action: Array.isArray(a.actions) ? a.actions : u.allowed.action, fault: Array.isArray(a.faults) ? a.faults : u.allowed.fault };
    } else if (r.code === -32601 || r.code === 'old_program') u.status = null;
    else if (u.status === undefined) u.status = null;
    const pending = u.pending;
    u.pending = [];
    for (const [kind, value] of pending) count(kind, value);
    render();

    return u.status;
}

/** Reads the answer kept for the account signed in now. */
export async function loadUsageAnswer() {
    const { site, username } = who();
    u.saved = username ? await call('usageAnswer', { site, username }) : null;
    render();

    return u.saved;
}

async function keepAnswer(answer) {
    const { site, username } = who();
    u.saved = username ? ((await call('setUsageAnswer', { site, username, answer })) ?? { answer }) : { answer };
}

/* ---------- counting ---------- */

function count(kind, value) {
    if (u.status === undefined) {
        if (u.pending.length < 100) u.pending.push([kind, value]);
        return;
    }
    if (!countable(value, { on: u.status?.on, allowed: u.allowed[kind], refused: u.refused[kind] })) return;
    serve('usage.count', { [kind]: value }).then((r) => {
        if (r.ok) {
            // Off meanwhile (another window, the terminal): nothing more is sent until it is read again.
            if (r.result?.counted === false && u.status) u.status = { ...u.status, on: false };
            return;
        }
        if (r.code === -32602) {
            if (Array.isArray(r.details?.allowed)) u.allowed[kind] = r.details.allowed;
            u.refused[kind].add(value);
        } else if (r.code === -32601 || r.code === 'old_program') u.status = null;
    });
}

/** A screen shown (its id is the contract's: welcome, home, memory, memory-record, sessions, session, task, …). */
export const countScreen = (id) => count('screen', id);
/**
 * An action taken here, by the contract's names: app_start, search, search_empty, session_open, memory_accept,
 * memory_reject, task_answer, session_send, link_copy, site_open. The others the program counts itself, in its own
 * methods (memory_add/edit/archive/restore/unaccept, task_withdraw, storage_*, index_*, blame): the app sends none of
 * them, or they would count twice. What the program does not take it says (usage.status allowed, or a refusal with
 * its list once), and that is not sent again.
 */
export const countAction = (id) => count('action', id);
let outdated = false;
/** The program answered that it has no such method: older than this app needs. Once a start. */
export function countOutdated() {
    if (outdated) return;
    outdated = true;
    count('fault', 'program_outdated');
}

onViewShown((view) => countScreen(view));
onServeOutdated(() => countOutdated());

/* ---------- the person's decisions ---------- */

const refusedHere = 'This window was started from an agent’s terminal, so it cannot change this: open KeepPlain on its own.';

/** Yes or no. A no needs nothing of the program (the reports are off until a yes): it is only kept as answered. */
export async function answerUsage(on) {
    // Never a yes without an account: the report would go with nobody's (the program takes it all the same, step 25).
    if (u.busy || (on && !signedIn())) return false;
    u.outcome = null;
    if (!on && !u.status?.on) {
        await keepAnswer('off');
        render();
        return true;
    }
    u.busy = 'consent';
    render();
    const r = await serve('usage.consent', { on });
    u.busy = null;
    if (!r.ok) {
        // Not signed in after all (signed out in a terminal meanwhile): the program refuses a yes with no account (step
        // 27: -32009, data.why not_connected). Said as every place that needs the account says it, and read again, so
        // the switch is the one for a person not signed in.
        const unsigned = r.code === -32009 || r.details?.why === 'not_connected';
        u.outcome = { kind: 'bad', text: r.code === -32001 ? refusedHere : unsigned ? friendly(r.error, 'not_connected') : r.error || 'KeepPlain could not change this.' };
        render();
        if (unsigned) loadStatus({ quiet: true }).then(() => loadUsage());
        return false;
    }
    u.status = r.result;
    // The app's version goes in the report's "app": the program keeps it only while the reports are on.
    if (on) serve('serve.hello', { app: state.init?.app ?? undefined });
    await keepAnswer(on ? 'on' : 'off');
    if (u.open) loadPreview();
    render();

    return true;
}

/** Off, and the site asked to delete what this computer sent (usage.forget), said as it went. */
async function forget() {
    if (u.busy) return;
    Object.assign(u, { busy: 'forget', confirming: false, outcome: null });
    render();
    const r = await serve('usage.forget');
    u.busy = null;
    if (!r.ok) {
        u.outcome = { kind: 'bad', text: r.code === -32001 ? refusedHere : r.error || 'KeepPlain could not do that.' };
        render();
        return;
    }
    u.status = r.result.status ?? u.status;
    u.outcome = forgetText(r.result, siteHost());
    await keepAnswer('off');
    if (u.open) await loadPreview();
    render();
}

/** What goes next, today's so far and the last week's (usage.preview: a few seconds the first time). */
export async function loadPreview() {
    u.previewing = true;
    render();
    const r = await serve('usage.preview');
    u.previewing = false;
    if (r.ok) Object.assign(u, { preview: r.result, previewError: null });
    else u.previewError = r.error || 'KeepPlain could not show the report.';
    render();
}

window.ct.onServe?.(({ method, params } = {}) => {
    if (method !== 'usage.sent') return;
    if (params?.status) u.status = params.status;
    if (u.open) loadPreview();
    else render();
});

/* ---------- HTML ---------- */

const buttonsDisabled = () => (u.busy ? 'disabled' : '');

/** The report as it would go now: the next one due, or today's so far (with the reports off: what one would hold). */
function exampleHtml() {
    if (u.previewing && !u.preview) return '<p class="small muted"><span class="spinner"></span> Putting the report together…</p>';
    if (u.previewError) return alertHtml('bad', u.previewError);
    const p = u.preview;
    if (!p) return '';
    const report = p.next?.[0]?.report ?? p.today?.report;

    return `<div class="usage-example"><p class="small muted">This is today’s report so far, exactly as it would be sent${p.on ? '' : ' (no id yet: one is made when you say yes)'}. Each part is explained on the right.</p>${reportHtml(report, p.notes)}</div>`;
}

/** Home's card: the question, both answers of equal weight, nothing picked before; the example on request. */
export const usageQuestionHtml = () =>
    questionHtml({ busy: Boolean(u.busy), outcome: u.outcome, exampleOpen: u.example, example: u.example ? exampleHtml() : null, iconHtml: icon('gauge'), goes: goesHtml('usage-ask') });

function sentListHtml(days) {
    if (!days?.length) return '<p class="small muted">Nothing was sent in the last week.</p>';

    return `<ul class="usage-days">${days.map((d) => {
        const s = dayStatus(d);
        return `<li><details><summary><strong>${esc(dayTitle(d.day))}</strong> <span class="badge ${s.kind === 'ok' ? 'ok' : s.kind === 'bad' ? 'danger' : s.kind === 'warn' ? 'warn' : ''}">${esc(s.text)}</span></summary>
            ${d.report ? reportHtml(d.report, u.preview?.notes) : '<p class="small muted">The report itself is no longer kept.</p>'}</details></li>`;
    }).join('')}</ul>`;
}

/** "Show what is sent": the next reports, today's so far and the last week's, each exactly as it goes. */
function shownHtml() {
    if (u.previewing && !u.preview) return '<p class="small muted"><span class="spinner"></span> Putting the reports together…</p>';
    if (u.previewError) return alertHtml('bad', u.previewError);
    const p = u.preview;
    if (!p) return '';
    const next = (p.next ?? []).map((n) => `<h3>${esc(dayTitle(n.day))}: goes next${n.problems?.length ? ` <span class="badge warn">the site would refuse it: ${esc(n.problems.map((x) => `${x.path || 'report'} ${x.code}`).join(', '))}</span>` : ''}</h3>${reportHtml(n.report, p.notes)}`).join('');

    return `<div class="usage-shown">
        ${p.on ? '' : '<p class="small muted">The reports are off: this is what one would hold. Nothing of it is counted or sent.</p>'}
        ${next}
        ${p.today ? `<h3>Today so far (${esc(dayTitle(p.today.day))})</h3><p class="small muted">It goes tomorrow${p.on ? '' : ', if the reports are on'}.</p>${reportHtml(p.today.report, p.notes)}` : ''}
        <h3>Sent in the last week</h3>${sentListHtml(p.sent)}
    </div>`;
}

/** "When…: a; b; c" as its sentence and a list of what it names, one a line. */
function listOf(text) {
    const at = text.indexOf(': ');
    if (at < 0) return `<p class="m0">${esc(text)}</p>`;
    const items = text.slice(at + 2).replace(/\.$/, '').split('; ').map((x) => x.replace(/^and /, ''));
    return `<p class="m0">${esc(text.slice(0, at + 1))}</p><ul class="set-exact-list">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

/**
 * What goes, short, and the whole a click away: one drawing for Home’s question ( usage-ask) and Settings’ card
 * (usage), from usage-view.js USAGE_GOES: the fields, who sends it and when, what it never holds.
 */
function goesHtml(id) {
    const site = siteHost();
    const full = `${listOf(goesWith.usage(site))}<p class="m0 mt-s">${esc(USAGE_GOES.who)}</p><p class="m0 mt-s">${esc(USAGE_GOES.never)}</p>`;

    return exactHtml({ id, esc, open: Boolean(state.exactOpen?.[id]), short: goesShort.usage(site), full });
}

/** Settings' card: the switch, what is sent, turning it off and deleting what went. */
export function usageSettingsHtml() {
    const st = u.status;
    if (st === undefined) return '';
    if (st === null) {
        return `<div class="card"><h2>Usage reports</h2><p class="small muted">This keepplain program sends none: a newer one asks whether to send a daily usage report.</p></div>`;
    }
    const sentAny = Boolean(u.preview?.sent?.length) || Boolean(st.forget_waiting);
    const forget = st.on || sentAny
        ? u.confirming
            ? `<div class="alert warn">${icon('alert', 'sm')}<div class="grow">Turn the reports off, and ask ${esc(siteHost())} to delete every report this computer sent? This cannot be undone.
                <div class="row mt-s"><button class="btn danger" data-action="usage-forget" ${buttonsDisabled()}>${u.busy === 'forget' ? '<span class="spinner"></span>' : ''}Turn off and delete</button><button class="btn ghost" data-action="usage-forget-cancel" ${buttonsDisabled()}>Cancel</button></div></div></div>`
            : `<button class="btn ghost danger" data-action="usage-forget-ask" ${buttonsDisabled()}>Turn off and delete what was sent</button>`
        : '';

    // A report goes with the account: without one it is neither asked for nor turned on here (решение №2: no metrics
    // without an account). Reports on already (from before a sign-out) can always be turned off.
    const can = st.on || signedIn();

    return `<div class="card usage-card">
        <div class="setting"><div class="grow"><strong>Send daily usage reports</strong>
            ${goesHtml('usage')}
            <div class="small ${st.blocked ? 'warn-text' : 'faint'}">${esc(can ? statusLine(st) : 'They go with your account: while you are not signed in, none is counted or sent.')}</div></div>
            <label class="switch"><input type="checkbox" aria-label="Send daily usage reports" data-action="usage-switch" ${st.on ? 'checked' : ''} ${u.busy || !can ? 'disabled' : ''}><span></span></label></div>
        <div class="row mt-s usage-tools"><button class="btn ghost" data-action="usage-show" aria-expanded="${u.open}">${icon(u.open ? 'chevron' : 'file', 'sm')}${u.open ? 'Hide what is sent' : 'Show what is sent'}</button>${u.confirming ? '' : forget}</div>
        ${u.confirming ? forget : ''}
        ${u.outcome ? alertHtml(u.outcome.kind, u.outcome.text) : ''}
        ${u.open ? shownHtml() : ''}
    </div>`;
}

registerActions({
    click: {
        'usage-yes': async () => {
            if (await answerUsage(true)) toast('Usage reports on: one goes once a day. Settings shows the one that goes next.');
        },
        'usage-no': async () => {
            if (await answerUsage(false)) toast('No usage reports. You can change this in Settings.');
        },
        'usage-example': () => {
            u.example = !u.example;
            if (u.example && !u.preview && !u.previewing) loadPreview();
            render();
        },
        'usage-show': () => {
            u.open = !u.open;
            if (u.open) loadPreview();
            render();
        },
        'usage-forget-ask': () => {
            Object.assign(u, { confirming: true, outcome: null });
            render();
            document.querySelector('[data-action="usage-forget-cancel"]')?.focus();
        },
        'usage-forget-cancel': () => {
            u.confirming = false;
            render();
            document.querySelector('[data-action="usage-forget-ask"]')?.focus();
        },
        'usage-forget': () => forget(),
    },
    change: {
        'usage-switch': async (el) => {
            const on = el.checked;
            if (!(await answerUsage(on))) el.checked = !on;
            else toast(on ? 'Usage reports on' : 'Usage reports off: nothing more is counted or sent');
        },
    },
});
