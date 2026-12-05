// Rules: what the person's agents should do instead, for every session or for one stack. The list by stack, a rule of
// the person's own added, edited and deleted here, and, with the sync on (signed in, and "Get my rules from the site"
// on in Settings), the rules of keepplain.com in the same list. All through `keepplain serve`'s rules.* methods (serve()
// in core.js); a rule is a record of the memory, so a waiting one is accepted with memory.accept and a deleted one put
// back with memory.restore. Its state is state.rules.
//
// What it holds to: the list is drawn from this computer first (rules.list never asks the network) and only then
// checked with the site (rules.sync), which is never asked while the sync is off; an edit and a removal name the
// version of the rule the screen showed; a site not reached is a quiet line, never an error over the rules, which work
// here either way. The form's fields and the notice are Memory's (screens/memory.css: the mm- classes).
import { addIcons, ago, alertHtml, esc, icon } from '../lib/html.js';
import { friendly, render, serve, siteHost, state } from '../core.js';
import { signedIn } from '../parts/signin.js';
import { registerScreen } from '../shell.js';
// The icons it shares with Memory (plus, pencil, undo) are added there.
import '../memory.js';
import './rules.css';

addIcons({
    rules: '<path d="M10 6h11M10 12h11M10 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
});

state.rules = {
    /** serve.hello's decisions: {allowed, why?}; null until it answered. */
    hello: null,
    /** Why the rules cannot be shown: {kind: old|failed, text}. */
    problem: null,
    loading: false,
    loaded: false,
    /** rules.list's answer, then rules.sync's: {sync, rules, stacks, limit}. */
    data: null,
    /** The pass with the site is out (rules.sync). */
    syncing: false,
    /** The decision out now: {id, action}. One at a time. */
    busy: null,
    /** A word at the top after a decision: {kind: ok|warn|bad, text, undo: {id}|null}. */
    notice: null,
    /**
     * The rule being written, one at a time: {mode: add|edit, id, version (the one shown: rules.edit names it), stack,
     * symptom, avoid, fields: {symptom|avoid|stack: the program's sentence}, problem (its sentence on the whole)|null, busy}.
     */
    form: null,
};
const rl = state.rules;

const allowed = () => rl.hello?.allowed !== false;
const old = (r) => r.code === 'old_program' || r.code === -32601;
const problemOf = (r) => (old(r) ? { kind: 'old', text: r.error } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' });
const ruleOf = (id) => rl.data?.rules.find((r) => r.id === Number(id)) ?? null;
/** The site as a person names it: the host the program gave, without its scheme. */
const hostOf = (sync) => String(sync?.site || siteHost()).replace(/^https?:\/\//, '').replace(/\/+$/, '');

/* ---------- reading ---------- */

/** What the program answered, shown; the rule being edited follows it (its version now), or closes when it is gone. */
function show(data) {
    rl.data = { ...data, rules: data.rules ?? [], stacks: data.stacks ?? [] };
    const f = rl.form;
    if (f?.mode !== 'edit') return;
    const now = ruleOf(f.id);
    if (!now || !now.editable) rl.form = null;
    else f.version = now.version;
}

function stop(problem) {
    Object.assign(rl, { problem, loading: false, loaded: true });
    render();
}

async function loadOnce({ quiet }) {
    if (!quiet) {
        rl.loading = true;
        render();
    }
    if (!rl.hello) {
        const h = await serve('serve.hello');
        if (!h.ok) return stop(problemOf(h));
        // A program from before the rules had a screen: said as such, and never asked for what it does not have.
        if (!(h.result.methods ?? []).includes('rules.list')) return stop({ kind: 'old', text: null });
        rl.hello = h.result.decisions ?? { allowed: true };
    }
    const list = await serve('rules.list');
    if (!list.ok) return stop(problemOf(list));
    show(list.result);
    Object.assign(rl, { problem: null, loading: false, loaded: true });
    // The sync off: the site is not asked, the rules are the ones on this computer.
    if (!rl.data.sync?.on) return render();
    rl.syncing = true;
    render();
    const pass = await serve('rules.sync');
    rl.syncing = false;
    if (pass.ok) show(pass.result);
    else rl.data.sync = { ...rl.data.sync, error: { kind: 'server', message: pass.error } };
    render();
}

/** Reads the rules again; a call while a read is out reads once more after it, never twice at once. */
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

/* ---------- deciding ---------- */

/** A decision that did not go through: what it means for what the screen shows. */
function failed(r) {
    if (r.code === -32001) rl.hello = { allowed: false, why: r.error };
    else if (old(r)) rl.problem = problemOf(r);
    else if (r.code === -32003) rl.notice = { kind: 'warn', text: 'It changed while you were reading. It is shown as it is now: read it and decide again.' };
    else if (r.code === -32002 || r.code === -32004) rl.notice = { kind: 'warn', text: r.error || 'It is not there any more.' };
    else rl.notice = { kind: 'bad', text: friendly(r.error || 'KeepPlain could not do that.', r.code) };
}

/** One decision: $method with $params; done(result) says what happened. Then the rules are read again. */
async function decide(id, action, method, params, done) {
    if (rl.busy || rl.form?.busy) return;
    rl.busy = { id, action };
    rl.notice = null;
    render();
    const r = await serve(method, params);
    rl.busy = null;
    if (r.ok) done(r.result);
    else failed(r);
    render();
    await load({ quiet: true });
}

const quoted = (rule) => `“${rule.symptom}”`;

function accept(rule) {
    decide(rule.id, 'rl-accept', 'memory.accept', { id: rule.id, version: rule.version }, () => {
        rule.status = 'active';
        rl.notice = { kind: 'ok', text: `Accepted ${quoted(rule)}: new sessions get it.`, undo: null };
    });
}

/** Deleted at once (the program archives it), with the way back in the notice. */
function remove(rule) {
    decide(rule.id, 'rl-delete', 'rules.remove', { id: rule.id, version: rule.version }, () => {
        rl.data.rules = rl.data.rules.filter((r) => r.id !== rule.id);
        if (rl.form?.id === rule.id) rl.form = null;
        rl.notice = { kind: 'ok', text: `Deleted ${quoted(rule)}. No session gets it any more.`, undo: { id: rule.id } };
    });
}

async function undo(id) {
    let done = false;
    await decide(null, 'rl-undo', 'memory.restore', { id }, () => {
        done = true;
        rl.notice = { kind: 'ok', text: 'Put back: it is in force again.', undo: null };
    });
    // The Undo button is gone with what it undid: the focus on the rule that is back.
    if (done) document.querySelector(`.rl-rule[data-id="${id}"] button`)?.focus();
}

/* ---------- a rule written by the person ---------- */

function openAdd() {
    if (rl.busy || !allowed() || !rl.data) return;
    rl.form = { mode: 'add', id: null, version: null, stack: rl.data.stacks[0]?.value ?? '*', symptom: '', avoid: '', fields: {}, problem: null, busy: false };
    rl.notice = null;
    render();
    document.getElementById('rl-symptom')?.focus();
}

function openEdit(rule) {
    if (rl.busy || !allowed() || !rule?.editable) return;
    rl.form = { mode: 'edit', id: rule.id, version: rule.version, stack: rule.stack, symptom: rule.symptom, avoid: rule.avoid, fields: {}, problem: null, busy: false };
    rl.notice = null;
    render();
    const field = document.getElementById('rl-symptom');
    if (field) {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
    }
}

/** The form closed; the focus back on the button that opened it. */
function closeForm() {
    const f = rl.form;
    if (!f || f.busy) return;
    rl.form = null;
    render();
    (f.mode === 'edit' ? document.querySelector(`[data-action="rl-edit"][data-id="${f.id}"]`) : document.querySelector('[data-action="rl-add-open"]'))?.focus();
}

/**
 * Saves the rule being written (rules.add, or rules.edit at the version shown). What the program says of a field
 * stays under that field with what the person typed; a rule changed meanwhile is read again, and the next save names
 * the version now.
 */
async function save() {
    const f = rl.form;
    if (!f || f.busy || rl.busy) return;
    Object.assign(f, { busy: true, fields: {}, problem: null });
    rl.notice = null;
    render();
    const text = { symptom: f.symptom.trim(), avoid: f.avoid.trim() };
    const r = f.mode === 'add' ? await serve('rules.add', { stack: f.stack, ...text }) : await serve('rules.edit', { id: f.id, version: f.version, ...text });
    f.busy = false;
    let reread = true;
    if (r.ok) {
        const rule = r.result.rule;
        rl.form = null;
        rl.data.rules = f.mode === 'add' ? [...rl.data.rules, rule] : rl.data.rules.map((x) => (x.id === rule.id ? rule : x));
        const where = rule.stack === '*' ? 'every new session gets it' : `new sessions that work on ${rule.label ?? rule.stack} get it`;
        rl.notice = { kind: 'ok', text: f.mode === 'add' ? `Added: ${where}.` : 'Saved: new sessions get it as it says now.', undo: null };
    } else if (r.code === -32602) {
        // The program's sentence for each field it turned down; one for a field the form does not have, under the form.
        const fields = r.details?.fields && typeof r.details.fields === 'object' ? r.details.fields : null;
        const known = Object.fromEntries(Object.entries(fields ?? {}).filter(([k]) => ['symptom', 'avoid', 'stack'].includes(k)));
        f.fields = known;
        const rest = Object.entries(fields ?? {}).filter(([k]) => !(k in known)).map(([, v]) => String(v));
        if (!Object.keys(known).length) f.problem = rest.join(' ') || r.error;
        else if (rest.length) f.problem = rest.join(' ');
        reread = false;
    } else if (r.code === -32003) f.problem = 'It changed while you were editing. Your text is kept: save again to put it in its place.';
    else if (r.code === -32001 || old(r) || r.code === -32002 || r.code === -32004) {
        rl.form = null;
        failed(r);
    } else {
        f.problem = friendly(r.error || 'KeepPlain could not save the rule.', r.code);
        reread = false;
    }
    render();
    // Kept open: the focus on the first field the program turned down, with the person's text.
    if (rl.form) document.getElementById(f.fields.symptom || !f.fields.avoid ? 'rl-symptom' : 'rl-avoid')?.focus();
    else if (f.mode === 'edit') document.querySelector(`[data-action="rl-edit"][data-id="${f.id}"]`)?.focus();
    if (reread) await load({ quiet: true });
}

/* ---------- the screen ---------- */

function head() {
    const tools = rl.problem?.kind === 'old' ? '' : `${rl.data && allowed() ? `<button class="btn" data-action="rl-add-open" ${rl.form?.mode === 'add' ? 'disabled' : ''}>${icon('plus', 'sm')}Add a rule</button>` : ''}
        <button class="btn ghost icon" title="Read again" aria-label="Read again" data-action="rl-reload" ${rl.loading || rl.syncing ? 'disabled' : ''}>${rl.loading ? '<span class="spinner"></span><span class="sr">Reading…</span>' : icon('refresh', 'sm')}</button>`;

    return `<header class="page-head"><div class="grow"><h1>Rules</h1>
        <p class="sub">What your agents do instead when something comes up: in every session, or in work on one stack.</p></div>${tools}</header>`;
}

function noticeHtml() {
    const n = rl.notice;
    if (!n) return '';
    const back = n.undo && allowed() ? `<button class="btn" data-action="rl-undo" ${rl.busy ? 'disabled' : ''}>${rl.busy?.action === 'rl-undo' ? '<span class="spinner"></span>' : icon('undo', 'sm')}Undo</button>` : '';

    return `<div class="mm-notice ${n.kind}" role="status">${icon(n.kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(n.text)}</div>${back}
        <button class="btn ghost icon" title="Close" aria-label="Close" data-action="rl-notice-close">${icon('x', 'sm')}</button></div>`;
}

function refusedHtml() {
    if (allowed()) return '';

    return `<div class="banner warn"><span class="dot">${icon('lock', 'sm')}</span><div class="grow"><strong>Changes are off in this window</strong>
        <div class="small muted">This KeepPlain was started from an agent's environment, so it shows your rules but changes none of them: otherwise an agent could write rules for you. Open KeepPlain on its own, not from an agent's terminal, to change them.</div>
        ${rl.hello?.why ? `<details><summary>Details</summary><pre>${esc(rl.hello.why)}</pre></details>` : ''}</div></div>`;
}

/**
 * Where the rules stand with the site. Off: the rules are the person's own, and where to turn the sync on (signing in,
 * or the switch in Settings). On: when it was last checked; a site not reached said plainly, as the rules work here.
 */
function syncHtml() {
    const sync = rl.data.sync ?? { on: false, why: null };
    const host = esc(hostOf(sync));
    if (!sync.on) {
        const signIn = sync.why ? sync.why === 'not_signed_in' : !signedIn();
        const link = signIn
            ? '<button class="link" data-action="go" data-view="settings">Sign in from Settings</button>'
            : '<button class="link" data-action="set-go" data-id="in-sessions">Turn it on in Settings</button>';

        return `<div class="notice rl-off">${icon('cloud', 'sm')}<div class="grow">Rules here are the ones you write. To have rules suggested automatically from your sessions, turn on sync with ${host}. ${link}</div></div>`;
    }
    const retry = '<button class="link" data-action="rl-reload">Try again</button>';
    let words;
    if (rl.syncing) words = `<span class="spinner"></span><span>Checking ${host}…</span>`;
    else if (sync.error?.kind === 'unauthorized') words = `${icon('cloud', 'sm')}<span>${host} did not accept your sign-in: your rules work here and will be sent once you sign in again. <button class="link" data-action="go" data-view="settings">Settings</button></span>`;
    else if (sync.error) words = `${icon('cloud', 'sm')}<span>Could not reach ${host}: your rules work here and will be sent later. ${retry}</span>`;
    else if (sync.synced_at) words = `${icon('cloud', 'sm')}<span>In step with ${host} · checked ${esc(ago(new Date(sync.synced_at).toISOString()))}</span>`;
    else words = `${icon('cloud', 'sm')}<span>Not checked with ${host} yet. ${retry}</span>`;

    return `<p class="small muted rl-sync">${words}</p>`;
}

/** The fields of a rule: the stack to choose when it is added (an edit keeps its stack), When, and Do instead. */
function fieldsHtml(f) {
    const err = (field) => (f.fields[field] ? `<p class="mm-err" role="alert">${icon('alert', 'sm')}${esc(f.fields[field])}</p>` : '');
    const area = (field, label, placeholder) => `<label class="mm-field wide"><span class="mm-label">${label}</span>
        <textarea id="rl-${field}" class="mm-textarea${f.fields[field] ? ' bad' : ''}" rows="2" data-action="rl-input" data-field="${field}" placeholder="${esc(placeholder)}" spellcheck="true" aria-invalid="${Boolean(f.fields[field])}">${esc(f[field])}</textarea>${err(field)}</label>`;
    const stack = f.mode === 'add'
        ? `<label class="mm-field wide"><span class="mm-label">For</span><select id="rl-stack" class="mm-select" data-action="rl-stack">
            ${rl.data.stacks.map((s) => `<option value="${esc(s.value)}" ${f.stack === s.value ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>${err('stack')}</label>`
        : err('stack');
    const dis = f.busy || !allowed() ? 'disabled' : '';

    return `<div class="mm-form">${stack}
            ${area('symptom', 'When', 'A test fails after a change')}
            ${area('avoid', 'Do instead', 'Read the failure and fix its cause; never loosen the test')}
        </div>
        ${f.problem ? alertHtml('bad', f.problem) : ''}
        <div class="row mt-s"><button class="btn primary" data-action="rl-save" ${dis}>${f.busy ? '<span class="spinner"></span>' : icon('check', 'sm')}${f.mode === 'add' ? 'Add' : 'Save'}</button>
            <button class="btn ghost" data-action="rl-cancel" ${f.busy ? 'disabled' : ''}>Cancel</button><span class="small faint">Ctrl+Enter saves · Esc cancels</span></div>`;
}

function addHtml() {
    const f = rl.form;
    if (f?.mode !== 'add') return '';

    return `<section class="card mm-add rl-add">
        <div class="row"><div class="grow"><h2>Add a rule</h2><p class="small muted m0">In force at once. One line each, in English, so every agent reads it; no links or secrets. A stack holds up to ${Number(rl.data.limit) || 12} rules.</p></div></div>
        ${fieldsHtml(f)}
    </section>`;
}

/** Where a rule is from and how it stands with the site, as small tags. */
function tagsHtml(rule, sync) {
    const host = hostOf(sync);
    const tags = [];
    if (rule.status === 'waiting') tags.push('<span class="badge accent">Waiting for you</span>');
    if (rule.from === 'team') tags.push(`<span class="badge">${icon('users', 'sm')}team ${esc(rule.team ?? '')}</span>`);
    else if (rule.origin === 'site') tags.push(`<span class="badge">from ${esc(host)}</span>`);
    if (rule.site?.state === 'pending') tags.push('<span class="badge">change not sent yet</span>');
    // Said only while the sync is on: with it off no rule is on the site, and the note above says so once.
    else if (!rule.site && rule.origin === 'hand' && sync?.on) tags.push('<span class="badge">not on the site yet</span>');

    return tags.join('');
}

function ruleHtml(rule, sync) {
    const f = rl.form;
    if (f?.mode === 'edit' && f.id === rule.id && allowed()) return `<div class="mm-item rl-rule editing" data-id="${rule.id}"><div class="mm-edit rl-body">${fieldsHtml(f)}</div></div>`;
    const dis = rl.busy || rl.form?.busy ? 'disabled' : '';
    const spin = (action, ico) => (rl.busy?.action === action && rl.busy.id === rule.id ? '<span class="spinner"></span>' : icon(ico, 'sm'));
    const acts = [];
    if (allowed()) {
        if (rule.status === 'waiting') acts.push(`<button class="btn primary sm" data-action="rl-accept" data-id="${rule.id}" ${dis}>${spin('rl-accept', 'check')}Accept</button>`);
        else if (rule.editable) {
            acts.push(`<button class="btn ghost sm" data-action="rl-edit" data-id="${rule.id}" ${dis}>${icon('pencil', 'sm')}Edit</button>`);
            acts.push(`<button class="btn ghost sm" data-action="rl-delete" data-id="${rule.id}" ${dis}>${spin('rl-delete', 'x')}Delete</button>`);
        }
    }
    const tags = tagsHtml(rule, sync);
    const refused = rule.site?.state === 'refused' ? `<p class="small rl-refused">${icon('alert', 'sm')}<span>Not accepted by the site${rule.site.reason ? `: ${esc(rule.site.reason)}` : '.'} It works on this computer; edit it to send it again.</span></p>` : '';

    return `<div class="mm-item rl-rule${rule.status === 'waiting' ? ' waiting' : ''}" data-id="${rule.id}">
        <div class="rl-body"><p class="rl-text written"><strong>${esc(rule.symptom)}</strong> <span class="rl-then">— ${esc(rule.avoid)}</span></p>
            ${tags ? `<div class="rl-tags">${tags}</div>` : ''}${refused}</div>
        ${acts.length ? `<div class="rl-acts">${acts.join('')}</div>` : ''}</div>`;
}

/** The rules by stack: Everywhere first, then the stacks by their names. */
function groups() {
    // A team's rule whose stack the program no longer knows (its fetched copy is gone) has neither: it is listed last.
    const label = (r) => r.label ?? rl.data.stacks.find((s) => s.value === r.stack)?.label ?? r.stack ?? 'Team rules';
    const by = new Map();
    for (const r of rl.data.rules) {
        if (!by.has(r.stack)) by.set(r.stack, { stack: r.stack, label: label(r), rules: [] });
        by.get(r.stack).rules.push(r);
    }

    return [...by.values()].sort((a, b) => (a.stack === '*' ? -1 : b.stack === '*' ? 1 : a.label.localeCompare(b.label, 'en')));
}

function listHtml() {
    const sync = rl.data.sync;

    return groups().map((g) => `<p class="eyebrow group mm-group">${esc(g.label)}<span class="faint"> · ${g.rules.length}</span></p>
        <div class="mm-list">${g.rules.map((r) => ruleHtml(r, sync)).join('')}</div>`).join('');
}

function viewRules() {
    if (rl.problem?.kind === 'old') {
        return `<div class="page">${head()}<div class="empty-state mm-state">${icon('rules')}<h2>Rules need a newer KeepPlain</h2>
            <p class="small muted">The keepplain program on this computer is from before the rules had a place in this app. Update KeepPlain (restart the app after it updates, or run <code>keepplain update</code>), then come back here. Everything else works as before.</p>
            <button class="btn" data-action="rl-retry">Try again</button></div></div>`;
    }
    if (rl.problem && !rl.data) return `<div class="page">${head()}${alertHtml('bad', rl.problem.text)}<button class="btn" data-action="rl-retry">Try again</button></div>`;
    if (!rl.loaded || !rl.data) return `<div class="page">${head()}<div class="mm-list">${'<div class="skeleton"></div>'.repeat(3)}</div></div>`;
    const top = `${head()}${rl.problem ? alertHtml('bad', rl.problem.text) : ''}${refusedHtml()}${syncHtml()}${noticeHtml()}${addHtml()}`;
    if (!rl.data.rules.length) {
        return `<div class="page">${top}${rl.form ? '' : `<div class="empty-state mm-state">${icon('rules')}<h2>No rules yet</h2>
            <p class="muted">A rule says what to do instead when something comes up, such as “When a test fails after a change — fix its cause, never loosen the test”. Your agents get the rules for Everywhere in every session, and a stack's rules when the work is on that stack.</p>
            ${allowed() ? `<button class="btn" data-action="rl-add-open">${icon('plus', 'sm')}Add a rule</button>` : ''}</div>`}</div>`;
    }

    return `<div class="page">${top}${listHtml()}</div>`;
}

registerScreen({
    id: 'rules',
    nav: { label: 'Rules', icon: 'rules' },
    keys: [["Ctrl Enter","save the rule you wrote"], ["Esc","cancel it"]],
    view: viewRules,
    enter() {
        // The program is asked again each time the screen is opened: whether it takes decisions now, and whether it
        // has the rules at all (it may have been updated since).
        rl.hello = null;
        load({ quiet: rl.loaded });
    },
    leave() {
        // Opened again later: the notes of this visit gone, nothing half written left open.
        rl.notice = null;
        rl.form = null;
    },
    // The site and the agents change rules while the window is away: read again when it comes back.
    focus() {
        if (rl.loaded && rl.problem?.kind !== 'old') load({ quiet: true });
    },
    actions: {
        click: {
            'rl-reload': () => load(),
            'rl-retry': () => {
                Object.assign(rl, { hello: null, problem: null, loaded: false });
                load();
            },
            'rl-add-open': () => openAdd(),
            'rl-edit': (el) => openEdit(ruleOf(el.dataset.id)),
            'rl-save': () => save(),
            'rl-cancel': () => closeForm(),
            'rl-accept': (el) => ruleOf(el.dataset.id) && allowed() && accept(ruleOf(el.dataset.id)),
            'rl-delete': (el) => ruleOf(el.dataset.id)?.editable && allowed() && remove(ruleOf(el.dataset.id)),
            'rl-undo': () => rl.notice?.undo && undo(rl.notice.undo.id),
            'rl-notice-close': () => {
                rl.notice = null;
                render();
            },
        },
        change: {
            'rl-stack': (el) => {
                if (!rl.form) return;
                rl.form.stack = el.value;
                delete rl.form.fields.stack;
                render();
            },
        },
        input: {
            'rl-input': (el) => {
                const f = rl.form;
                if (!f) return;
                f[el.dataset.field] = el.value;
                // The program's sentence on a field goes once the person writes in it again.
                if (f.fields[el.dataset.field] || f.problem) {
                    delete f.fields[el.dataset.field];
                    f.problem = null;
                    render();
                }
            },
        },
        keydown: {
            'rl-input': (_el, event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    save();
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    closeForm();
                }
            },
        },
    },
});
