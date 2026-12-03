// The Memory screen's words and HTML (screens/memory.js), from what `keepplain serve`'s memory.* methods answer (the
// plugin's scripts/local/serve.mjs describes them). Pure functions of their arguments, so the tests run them under Node.
// Every text of a record was written by an agent, the site or the person: all of it goes through esc, none is HTML.
import { addIcons, agentName, ago, esc, icon, mark, plural, LOCALE } from './lib/html.js';
import { momentText } from './lib/dates.js';

addIcons({
    memory: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h7M9 11h5"/>',
    archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pencil: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="m15 5 4 4"/>',
});

export const KINDS = { fact: 'Fact', decision: 'Decision', procedure: 'Procedure', preference: 'Preference' };

/** The state of the person's words a record came from: checked against the session by the indexer, or not yet. */
export const QUOTE_STATES = {
    verified: { label: 'Found in the session', cls: 'ok' },
    not_found: { label: 'Not found in the session', cls: 'warn' },
    agent_said: { label: 'As the agent quoted it, not checked yet', cls: '' },
    person_said: { label: 'Your words', cls: '' },
    others_said: { label: 'Found only in someone else’s words', cls: 'warn' },
};

/** How a step of a record's history was taken (history[].way, confirmed_by). */
export const WAYS = {
    app: 'in this app',
    cli: 'in the terminal',
    chat: "in an agent's chat",
    mcp: "through the agent's tools",
    'rules-fetch': 'from keepplain.com',
    disk: 'from the files on disk',
    queue: 'by the inbox limit',
    turn: 'in a session',
};
/** Ways a person's decision was taken outside this app: the screen marks them, so a decision not taken here is seen. */
export const ELSEWHERE = ['cli', 'chat'];

const EVENTS = {
    proposed: 'Proposed',
    revised: 'Text changed',
    confirmed: 'Confirmed',
    added: 'Added',
    rejected: 'Rejected',
    deferred: 'Skipped for now',
    archived: 'Archived',
    archive_proposed: 'Archive asked for',
    archive_declined: 'Kept: the archive request was declined',
    check_flagged: 'Marked “check”',
    check_cleared: '“Check” mark cleared',
    superseded: 'Replaced',
    restored: 'In force again',
    unconfirmed: 'Confirmation taken back',
    unaccepted: 'Accept undone: back in the inbox',
    edited: 'Text edited',
    crowded_out: 'Left the inbox: too many were waiting',
    expired: 'Expired without a decision',
    corrected: 'An agent was corrected on it',
    pinned: 'Pinned',
    unpinned: 'Unpinned',
    // Who gets it changed (memory.triggers, or with an Accept): the note says the part now and before, in the program's words.
    area: 'Who gets it changed',
};
const ARCHIVE_REASONS = {
    rejected: 'rejected',
    removed: 'removed',
    expired: 'expired without a decision',
    crowded_out: 'crowded out of the inbox',
    superseded: 'replaced',
    revised: 'withdrawn by the agent',
};

/** The agent a record's client names (claude_plugin, codex_plugin, pi_plugin…): an id of lib/html.js AGENTS, or null. */
export function agentOf(client) {
    if (!client) return null;
    const id = String(client).replace(/_plugin$/, '').replace(/_/g, '-');

    return id === 'claude' ? 'claude-code' : id;
}

/** A project as the person knows it: its name (the folder's, as last seen), never the key or the lower-cased path. */
export function projectLabel(project) {
    if (!project) return null;
    if (project.name) return project.name;
    const tail = String(project.root ?? '').split(/[\\/]/).filter(Boolean).at(-1);

    return tail || 'A project without a name';
}

/** Where a record holds: {key, label} of its project, its stack, or every project. */
export function areaOf(record) {
    if (record.scope === 'stack') return { key: `stack:${record.stack}`, label: `${record.stack} projects` };
    if (record.scope === 'everywhere') return { key: 'everywhere', label: 'Every project' };

    return { key: `project:${record.project?.key ?? ''}`, label: projectLabel(record.project) ?? 'A project' };
}

/** Where a record holds, inside a sentence: "ShopApi", "php projects", "every project". */
export const areaWords = (record) => (record.scope === 'everywhere' ? 'every project' : areaOf(record).label);

/**
 * The part of its project a record is given for (Record.triggers): null, every session of it; else {label, keywords,
 * paths}, only the sessions whose work is about that part. A part without a name (an agent's words from before names)
 * is called by its first words.
 */
export function scopeOf(record) {
    const t = record?.triggers;
    if (!t || (!t.keywords?.length && !t.paths?.length && !t.label)) return null;
    const keywords = t.keywords ?? [];
    const paths = t.paths ?? [];

    return { label: t.label || [...keywords, ...paths].slice(0, 2).join(', ') || 'A part of the project', keywords, paths };
}

/** Who gets a record, as a line under its text; $change: the button that opens its editor, or ''. */
export function scopeHtml(record, { change = '' } = {}) {
    const s = scopeOf(record);
    const where = areaWords(record);
    if (!s) {
        const wide = record.kind === 'decision' ? ' <span class="faint">A decision about one part is better given only for that part.</span>' : '';
        return `<p class="mm-scope small"><span class="mm-label">Given to</span><span>Every session of ${esc(where)}.${wide}</span>${change}</p>`;
    }
    const words = s.keywords.length ? `Words: ${s.keywords.map((w) => `<code>${esc(w)}</code>`).join(' ')}` : '';
    const paths = s.paths.length ? `Files: ${s.paths.map((p) => `<code>${esc(p)}</code>`).join(' ')}` : '';
    const detail = [words, paths].filter(Boolean).join('<span class="sep"></span>');

    return `<p class="mm-scope small"><span class="mm-label">Given to</span><span>Only work on <strong>${esc(s.label)}</strong> in ${esc(where)}: a session gets it when a prompt is about it.${detail ? `<span class="mm-scope-detail faint">${detail}</span>` : ''}</span>${change}</p>`;
}

/** A record's part as its editor starts: {part, label, keywords, paths} with the lists as the person types them. */
export function scopeDraft(record) {
    const s = scopeOf(record);

    return { part: Boolean(s), label: s && record.triggers?.label ? s.label : '', keywords: (s?.keywords ?? []).join(', '), paths: (s?.paths ?? []).join('\n') };
}

const listOf = (text) => [...new Set(String(text ?? '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];

/** What memory.triggers and memory.accept are sent for a draft: null (the whole project) or {label, keywords, paths}. */
export function scopeValue(draft) {
    if (!draft.part) return null;

    return { label: draft.label.trim(), keywords: listOf(draft.keywords), paths: listOf(draft.paths) };
}

/**
 * The editor of who gets a record ($draft: state.memory.scope): the whole project or a part, the part's name, words and
 * files. $accept: a candidate, accepted with this choice in one step. $where: the project, in words.
 */
export function scopeEditHtml(draft, { accept = false, busy = null, where = 'the project' } = {}) {
    const dis = busy || draft.busy ? 'disabled' : '';
    const spin = (action, ico) => (busy?.action === action ? '<span class="spinner"></span>' : icon(ico, 'sm'));
    const radio = (part, title, text) => `<label class="option"><input type="radio" name="mm-scope-part" value="${part ? 'part' : 'whole'}" data-action="mm-scope-part" ${draft.part === part ? 'checked' : ''} ${dis}>
        <span><strong>${title}</strong><span class="small muted mm-option-text">${text}</span></span></label>`;
    const fields = draft.part
        ? `<div class="mm-form mm-scope-fields">
            <label class="mm-field"><span class="mm-label">Name of the part</span><input id="mm-scope-label" class="text" data-action="mm-scope-input" data-field="label" value="${esc(draft.label)}" placeholder="Send screen" ${dis}></label>
            <label class="mm-field"><span class="mm-label">Words <span class="faint">(comma between them)</span></span><input id="mm-scope-keywords" class="text" data-action="mm-scope-input" data-field="keywords" value="${esc(draft.keywords)}" placeholder="send, preview, отправка" ${dis}></label>
            <label class="mm-field wide"><span class="mm-label">Files or folders <span class="faint">(one per line)</span></span><textarea id="mm-scope-paths" class="mm-textarea" rows="2" data-action="mm-scope-input" data-field="paths" placeholder="src/renderer/screens/confirm.js" ${dis}>${esc(draft.paths)}</textarea></label>
            <p class="small faint m0 wide mm-field">A session gets it when its prompt is about this part: has its words or names its files. Put the words in each language you write prompts in.</p>
        </div>`
        : '';
    const problem = draft.problem ? `<p class="mm-err" role="alert">${icon('alert', 'sm')}${esc(draft.problem)}</p>` : '';

    return `<div class="mm-scope-edit">
        <fieldset class="mm-scope-choice"><legend class="mm-label">Who gets it</legend>
            ${radio(false, `Every session of ${esc(where)}`, 'For what any work there needs to know: how to run the tests, the conventions.')}
            ${radio(true, 'Only work on a part of it', 'For a decision about one screen, feature or file: other sessions are not given it.')}
        </fieldset>${fields}${problem}
        <div class="row mt-s">${accept ? `<button class="btn primary" data-action="mm-scope-accept" ${dis}>${spin('mm-scope-accept', 'check')}Accept for ${draft.part ? 'this part' : 'every session'}</button>` : ''}
            <button class="btn ${accept ? '' : 'primary'}" data-action="mm-scope-save" ${dis}>${spin('mm-scope-save', 'pencil')}Save who gets it</button>
            <button class="btn ghost" data-action="mm-scope-cancel" ${draft.busy ? 'disabled' : ''}>Cancel</button></div>
    </div>`;
}

/** All that waits for the person: the sidebar's number. */
export const waitingTotal = (counts) => (counts ? (counts.waiting ?? 0) + (counts.site_waiting ?? 0) + (counts.flagged ?? 0) + (counts.archive_requests ?? 0) : 0);

/** Nothing recorded yet: no project, nothing waiting, nothing in force. */
export const memoryEmpty = (counts, projects) => !projects?.length && !waitingTotal(counts) && !counts?.active;

/**
 * The inbox (memory.inbox) as the items the screen lists, in the order it answered: the agents' proposals (a replacement
 * with the record it would switch off), the records flagged "check", the agents' requests to archive. Each {key, type:
 * candidate|replacement|flagged|request, record, area}. The site's rules are a group of their own (site.records).
 */
export function inboxItems(inbox) {
    const items = [];
    for (const r of inbox?.candidates ?? []) items.push({ key: `c${r.id}`, type: r.replaces_record ? 'replacement' : 'candidate', record: r });
    for (const r of inbox?.flagged ?? []) items.push({ key: `f${r.id}`, type: 'flagged', record: r });
    for (const r of inbox?.archive_requests ?? []) items.push({ key: `a${r.id}`, type: 'request', record: r });

    return items.map((item) => ({ ...item, area: areaOf(item.record) }));
}

/**
 * The inbox as the screen keeps it while it stays open, from $prev (what it showed: {order: [key], items: Map key →
 * item}, or null) and a new answer. What was shown keeps its place, and what came meanwhile goes after it, so a reload
 * (after a decision, or when the window comes back) moves nothing the person is reading. An item that left the inbox
 * without a decision here stays where it was, marked gone (decided elsewhere, perhaps in an agent's chat), until the
 * person dismisses it. An item whose text changed since it was shown is marked changed with the text shown before
 * ({was}): a new text is never decided on unseen. The screen removes what the person decided here before it reloads.
 */
export function mergeInbox(prev, inbox) {
    const fresh = inboxItems(inbox);
    const byKey = new Map(fresh.map((item) => [item.key, item]));
    if (!prev) return { order: fresh.map((item) => item.key), items: byKey };
    const order = [];
    const items = new Map();
    for (const key of prev.order) {
        const was = prev.items.get(key);
        if (!was) continue;
        const now = byKey.get(key);
        order.push(key);
        if (!now) {
            items.set(key, { ...was, gone: true });
            continue;
        }
        const changed = now.record.version !== was.record.version || now.record.text !== was.record.text ? { was: was.record.text } : (was.changed ?? null);
        items.set(key, { ...now, changed, skipped: was.skipped ?? false });
    }
    for (const item of fresh) {
        if (items.has(item.key)) continue;
        order.push(item.key);
        items.set(item.key, item);
    }

    return { order, items };
}

/**
 * The kept inbox with an item put back where it stood ($place: {key, at}, its index in the order before it left): an
 * Accept undone brings its record back to the inbox, and mergeInbox would add it at the end, as one that came meanwhile.
 * Without $place, or with a key the inbox does not hold (decided elsewhere since), the inbox as it is.
 */
export function putBack(kept, place) {
    if (!kept || !place || !kept.order.includes(place.key)) return kept;
    const order = kept.order.filter((k) => k !== place.key);
    order.splice(Math.max(0, Math.min(place.at, order.length)), 0, place.key);

    return { ...kept, order };
}

/** The kept inbox by area (project, stack, every project), each area where its first item is: [{key, label, items}]. */
export function groupInbox(kept) {
    const groups = [];
    const byArea = new Map();
    for (const key of kept?.order ?? []) {
        const item = kept.items.get(key);
        if (!item) continue;
        let group = byArea.get(item.area.key);
        if (!group) {
            group = { key: item.area.key, label: item.area.label, items: [] };
            byArea.set(item.area.key, group);
            groups.push(group);
        }
        group.items.push(item);
    }

    return groups;
}

/**
 * What a failed decision means for the screen, from serve()'s answer ({ok: false, error, code, details}):
 *   stale    the record changed since it was shown (-32003): show details.record as it is now and ask again
 *   gone     no such record, or not in a state this decision applies to (-32002, -32004): it was decided elsewhere;
 *            read the inbox again and say so
 *   refused  this KeepPlain takes no decisions: started from an agent's environment (-32001)
 *   old      the program has no `serve`
 *   failed   anything else, said as it is (a take-back of a record the person added: archive it instead)
 */
export function decisionOutcome(r) {
    const text = r?.error || 'KeepPlain could not do that.';
    switch (r?.code) {
        case -32003: return { kind: 'stale', record: r.details?.record ?? null, text };
        case -32002: return { kind: 'gone', why: 'missing', record: null, text };
        case -32004:
            // Said as the program says it: the person did something since (not_last: the accept cannot be undone).
            // site: who gets a rule of keepplain.com is the site's to say (memory.triggers).
            if (['not_confirmed', 'not_site', 'not_last', 'site'].includes(r.details?.why)) return { kind: 'failed', text };
            return { kind: 'gone', why: r.details?.why ?? null, record: r.details?.record ?? null, text };
        case -32001: return { kind: 'refused', text, variables: r.details?.variables ?? [] };
        case 'old_program': return { kind: 'old', text };
        default: return { kind: 'failed', text };
    }
}

/**
 * Whether the Accept of a record in force can still be undone (memory.unaccept: back to the inbox as it was): the
 * person's last step on it is its confirmation (the agents' and KeepPlain's steps may follow). Not for a record the
 * person added (never confirmed), nor once they pinned, edited, cleared a mark of it or anything else. Needs its
 * history (memory.get); without one, false.
 */
export function canUnaccept(record) {
    if (record?.status !== 'active' || record.source === 'person' || !record.history?.length) return false;
    const last = record.history.findLast((s) => s.by === 'person');

    return last?.event === 'confirmed';
}

/**
 * What a refused memory.edit means for the person's text being edited, from serve()'s answer:
 *   stale      the record changed while they edited (an agent rewrote the candidate): its text and version now, to show
 *              beside what they typed, which is kept (-32003)
 *   invalid    the text did not pass the checks every record's text goes through: the program's sentence (-32602)
 *   unchanged  it says that already (-32004 unchanged)
 *   gone       not a record this applies to any more: archived, replaced, or no such record (-32004, -32002)
 *   other      decisionOutcome's (refused, old, failed)
 */
export function editOutcome(r) {
    const text = r?.error || 'KeepPlain could not save the text.';
    if (r?.code === -32003) return { kind: 'stale', record: r.details?.record ?? null, text };
    if (r?.code === -32602) return { kind: 'invalid', text };
    if (r?.code === -32004 && r.details?.why === 'unchanged') return { kind: 'unchanged', text };

    return decisionOutcome(r);
}

/** That the person rewrote the record's text, and when (Record.edited_at), or ''. */
export function editedHtml(record, { long = false } = {}) {
    if (!record?.edited_at) return '';
    const when = momentText(record.edited_at, { short: 'auto' });
    if (!long) return `<span class="badge mm-edited" title="You rewrote its text ${esc(when)}">${icon('pencil', 'sm')}Edited by you</span>`;

    return `<p class="mm-edited-line small muted">${icon('pencil', 'sm')}<span>Text edited by you, ${esc(when)}. What it said before is in its history.</span></p>`;
}

/** What the screen says when a record was decided somewhere else meanwhile. */
export const goneText = (outcome) => `${outcome.text.replace(/\.?$/, '.')} It was decided somewhere else meanwhile, perhaps by you in an agent's chat or the terminal. The inbox now shows what still waits.`;

/**
 * Which field of the Add form a refusal of memory.add is about ({field: kind|text|reason|area|null, message}): the
 * program's sentence is shown as it is, beside that field.
 */
export function addProblem(message) {
    const m = String(message ?? '');
    let field = null;
    if (/^(The reason|reason is|A decision needs its reason)/i.test(m)) field = 'reason';
    else if (/^(The text|text is)/i.test(m)) field = 'text';
    else if (/^kind is/i.test(m)) field = 'kind';
    else if (/project|scope|stack/i.test(m)) field = 'area';

    return { field, message: m };
}

/* ---------- HTML ---------- */

const short = (session) => (String(session).length > 12 ? `${String(session).slice(0, 8)}…` : String(session));
export const kindBadge = (kind) => `<span class="badge mm-kind">${esc(KINDS[kind] ?? kind)}</span>`;

/** Who proposed a record: the agent and the session, or the site, or the person. */
export function originHtml(record) {
    const when = record.created_at ? `<span class="sep"></span><span>${esc(ago(record.created_at))}</span>` : '';
    if (record.source === 'site') return `<span class="mm-origin">${icon('users', 'sm')}<span>Rule from keepplain.com</span>${when}</span>`;
    if (record.source === 'person') return `<span class="mm-origin">${icon('check', 'sm')}<span>Added by you</span>${when}</span>`;
    const agent = agentOf(record.agent);
    const session = record.session_id ? `<span class="sep"></span><span>session <code title="${esc(record.session_id)}">${esc(short(record.session_id))}</code></span>` : '';

    return `<span class="mm-origin">${agent ? mark(agent, 'xs') : ''}<span>${esc(agent ? agentName(agent) : 'An agent')}</span>${session}${when}</span>`;
}

/**
 * How a record in force was confirmed, as a badge: one not decided in this app (the terminal, an agent's chat) stands
 * out, so the person sees a decision they may not have taken themself.
 */
export function confirmedBadge(record) {
    const way = record.confirmed_by;
    if (!way) return '';
    const what = record.source === 'person' ? 'Added' : 'Confirmed';
    if (ELSEWHERE.includes(way)) {
        return `<span class="badge warn mm-elsewhere" title="Not decided in this app. If it wasn't you, take it back or archive it.">${icon('alert', 'sm')}${what} ${esc(WAYS[way])}</span>`;
    }

    return `<span class="badge mm-way">${what} ${esc(WAYS[way] ?? way)}</span>`;
}

/**
 * The person's words a record came from, with whether the session holds them. $edited: its text is (or is being)
 * rewritten by the person, so the quote says where the record came from, not who wrote what it says now.
 */
export function quoteHtml(record, { edited = false } = {}) {
    if (!record.quote) return '';
    const state = QUOTE_STATES[record.quote_state] ?? null;
    const note = edited ? '<span class="small faint">Where the record came from: the words it was made of. Its text is yours.</span>' : '';

    return `<figure class="mm-quote"><blockquote class="written">“${esc(record.quote)}”</blockquote>${state || note ? `<figcaption>${state ? `<span class="badge ${state.cls}">${esc(state.label)}</span>` : ''}${note}</figcaption>` : ''}</figure>`;
}

const reasonHtml = (record) => (record.reason ? `<p class="mm-why written"><span class="mm-label">Why</span>${esc(record.reason)}</p>` : '');

/** The buttons of an inbox item, by its type; while a decision is out, all of them wait. */
function actionsHtml(item, { busy }) {
    const id = item.record.id;
    const dis = busy ? 'disabled' : '';
    const spin = (action) => (busy?.key === item.key && busy.action === action ? '<span class="spinner"></span>' : '');
    const btn = (action, label, cls = '', ico = null) => `<button class="btn ${cls}" data-action="${action}" data-key="${esc(item.key)}" data-id="${id}" ${dis}>${spin(action) || (ico ? icon(ico, 'sm') : '')}${label}</button>`;
    if (item.type === 'flagged') return btn('mm-clear-check', 'Clear the mark', 'primary', 'check') + btn('mm-archive', 'Archive', '', 'archive');
    if (item.type === 'request') return btn('mm-archive', 'Archive', 'primary', 'archive') + btn('mm-keep', 'Keep it');

    return btn('mm-accept', item.type === 'replacement' ? 'Accept the change' : 'Accept', 'primary', 'check') + btn('mm-reject', 'Reject', '', 'x') + btn('mm-skip', 'Skip', 'ghost') + btn('mm-edit', 'Edit', 'ghost', 'pencil');
}

/**
 * The text of a record being edited (state.memory.edit: {text, problem, stale, busy}): the field, what the program said
 * of the text, and, when an agent rewrote the record meanwhile, what it says now beside what the person typed (kept).
 * $accept: the item is a candidate of the inbox, "Accept with this text" in one step. Ctrl+Enter saves, Escape leaves.
 */
export function editHtml(edit, { accept = false, busy = null } = {}) {
    const dis = busy || edit.busy ? 'disabled' : '';
    const spin = (action) => (busy?.action === action ? '<span class="spinner"></span>' : '');
    const stale = edit.stale
        ? `<div class="alert warn mm-changed">${icon('alert', 'sm')}<div class="grow"><strong>Changed while you were editing.</strong> It says now: <q>${esc(edit.stale.text)}</q> Your text is kept below: saving puts yours in its place.</div></div>`
        : '';
    const problem = edit.problem ? `<p class="mm-err" role="alert">${icon('alert', 'sm')}${esc(edit.problem)}</p>` : '';

    return `<div class="mm-edit">${stale}
        <label class="mm-field wide"><span class="mm-label">Text <span class="faint">(one or two lines in English, so every agent reads it)</span></span>
            <textarea id="mm-edit-text" class="mm-textarea${edit.problem ? ' bad' : ''}" rows="3" data-action="mm-edit-input" spellcheck="true" aria-invalid="${Boolean(edit.problem)}">${esc(edit.text)}</textarea></label>${problem}
        <div class="row mt-s">${accept ? `<button class="btn primary" data-action="mm-edit-accept" ${dis}>${spin('mm-edit-accept') || icon('check', 'sm')}Accept with this text</button>` : ''}
            <button class="btn ${accept ? '' : 'primary'}" data-action="mm-edit-save" ${dis}>${spin('mm-edit-save') || icon('pencil', 'sm')}Save the text</button>
            <button class="btn ghost" data-action="mm-edit-cancel" ${edit.busy ? 'disabled' : ''}>Cancel</button><span class="small faint">Ctrl+Enter saves · Esc cancels</span></div>
    </div>`;
}

/**
 * One item of the inbox. $allowed false: this KeepPlain takes no decisions, and the buttons give way to a word on why
 * (the page says the rest above). $busy: the decision out now ({key, action}), or null.
 */
export function itemHtml(item, { allowed = true, busy = null, edit = null, scope = null, canScope = false } = {}) {
    const r = item.record;
    // This item's text is being edited (edit.key): the field in place of the text, its own buttons in place of the item's.
    const editing = edit && edit.key === item.key && !item.gone && allowed;
    // Who gets it being chosen (scope.key): its editor in place of the line, its own buttons in place of the item's.
    const proposal = item.type === 'candidate' || item.type === 'replacement';
    const scoping = scope && scope.key === item.key && !item.gone && allowed && !editing;
    const change = proposal && canScope && allowed && !item.gone && !editing && !scoping && r.source !== 'site'
        ? `<button class="link mm-scope-change" data-action="mm-scope-open" data-key="${esc(item.key)}" ${busy ? 'disabled' : ''}>Change</button>`
        : '';
    const tags = [];
    if (r.edited_at) tags.push(editedHtml(r));
    if (item.type === 'replacement') tags.push('<span class="badge accent">Replaces a record</span>');
    if (item.type === 'flagged') tags.push(`<span class="badge warn">${icon('alert', 'sm')}Check</span>`);
    if (item.type === 'request') tags.push(`<span class="badge warn">${icon('archive', 'sm')}Archive?</span>`);
    if (item.type === 'flagged' || item.type === 'request') tags.push(confirmedBadge(r));

    let body = '';
    // While its text is edited, a rewrite meanwhile is said beside the field (editHtml), once.
    if (item.changed && !(editing && edit.stale)) {
        body += `<div class="alert warn mm-changed">${icon('alert', 'sm')}<div class="grow"><strong>Changed while you were reading.</strong> It said: <s>${esc(item.changed.was)}</s> Read what it says now and decide again.</div></div>`;
    }
    if (item.type === 'replacement') {
        const old = r.replaces_record;
        body += `<div class="mm-replaced"><div class="mm-label">Now in force · <button class="link" data-action="mm-open" data-id="${old.id}">#${old.id}</button> ${confirmedBadge(old)}</div>
            <p class="mm-old written">${esc(old.text)}</p><p class="small faint m0">Switches off if you accept the change.</p></div>
            <div class="mm-label mm-new">Proposed instead</div>`;
    }
    body += editing ? `${editHtml(edit, { accept: item.type === 'candidate' || item.type === 'replacement', busy })}${reasonHtml(r)}` : `<p class="mm-text written">${esc(r.text)}</p>${reasonHtml(r)}`;
    if (item.type === 'flagged') body += `<p class="mm-note">${icon('alert', 'sm')}<span>Not given to your agents until you decide: ${esc(r.check?.reason ?? 'something it depends on changed')}.</span></p>`;
    if (item.type === 'request') {
        const q = r.request ?? {};
        body += `<p class="mm-note">${icon('archive', 'sm')}<span>An agent asks to archive it${q.reason ? `: ${esc(q.reason)}` : '.'}${q.session_id ? ` <span class="faint">Session <code title="${esc(q.session_id)}">${esc(short(q.session_id))}</code>${q.at ? `, ${esc(ago(q.at))}` : ''}.</span>` : ''} It is still given to your agents until you decide.</span></p>`;
    }
    body += scoping ? scopeEditHtml(scope, { accept: proposal, busy, where: areaWords(r) }) : scopeHtml(r, { change });
    if (proposal) body += quoteHtml(r, { edited: Boolean(r.edited_at) });

    let foot;
    if (item.gone) foot = `<p class="mm-gone">${icon('check', 'sm')}<span>Decided somewhere else meanwhile, perhaps in an agent's chat or the terminal.</span><button class="link" data-action="mm-dismiss" data-key="${esc(item.key)}">Dismiss</button></p>`;
    else if (!allowed) foot = `<p class="mm-noact">${icon('lock', 'sm')}<span>Decisions are off in this window (see above).</span></p>`;
    else if (editing || scoping) foot = '';
    else foot = `<div class="mm-acts">${actionsHtml(item, { busy })}${item.skipped ? '<span class="small faint">Skipped: it waits at the end of the inbox next time.</span>' : ''}</div>`;
    const skipped = r.deferred_at && !item.skipped ? `<span class="small faint">Skipped ${esc(ago(r.deferred_at))}</span>` : '';

    return `<article class="mm-item${item.gone ? ' gone' : ''}" data-key="${esc(item.key)}">
        <div class="mm-top">${kindBadge(r.kind)}${tags.join('')}${originHtml(r)}<span class="grow"></span>${skipped}<button class="link mm-id" data-action="mm-open" data-id="${r.id}" title="Open #${r.id}">#${r.id}</button></div>
        ${body}${foot}
    </article>`;
}

/** Where a site rule holds, for its row. */
const siteArea = (r) => (r.scope === 'project' ? `${projectLabel(r.project)} (team rule)` : areaOf(r).label);

/**
 * The site's rules as one group: each ticked unless the person left it to wait ($left: ids), and "accept" for the ticked
 * ones at the versions shown. $changed: ids refused as changed on the last accept (shown again as they are now).
 */
export function siteHtml(site, { left = new Set(), changed = new Set(), allowed = true, busy = null } = {}) {
    const records = site?.records ?? [];
    if (!records.length) return '';
    const picked = records.filter((r) => !left.has(r.id)).length;
    const label = picked === records.length ? (records.length === 1 ? 'Accept' : `Accept all ${records.length}`) : picked ? `Accept ${picked}` : 'Accept';
    const spin = busy?.key === 'site' ? '<span class="spinner"></span>' : icon('check', 'sm');
    const action = allowed
        ? `<button class="btn primary" data-action="mm-accept-site" ${busy || !picked ? 'disabled' : ''}>${spin}${label}</button>`
        : `<span class="mm-noact">${icon('lock', 'sm')}<span>Decisions are off in this window.</span></span>`;
    const rows = records.map((r) => `<li class="mm-rule${left.has(r.id) ? ' left' : ''}">
        <label class="mm-pick"><input type="checkbox" data-action="mm-site-pick" data-id="${r.id}" ${left.has(r.id) ? '' : 'checked'} ${allowed && !busy ? '' : 'disabled'} aria-label="Accept #${r.id}"></label>
        <div class="grow"><p class="mm-text written">${esc(r.text)}</p>
            ${r.replaces_record ? `<p class="small muted m0">Replaces the version in force: <s class="written">${esc(r.replaces_record.text)}</s></p>` : ''}
            <div class="mm-meta"><span>${esc(siteArea(r))}</span>${r.triggers?.keywords?.length ? `<span class="sep"></span><span>when a prompt mentions ${esc(r.triggers.keywords.join(', '))}</span>` : ''}
            ${changed.has(r.id) ? `<span class="badge warn">${icon('alert', 'sm')}Changed on the site: read it again</span>` : ''}</div></div>
        <button class="link mm-id" data-action="mm-open" data-id="${r.id}" title="Open #${r.id}">#${r.id}</button>
    </li>`);

    return `<section class="mm-site">
        <div class="mm-site-head"><div class="grow"><h2>Rules from keepplain.com <span class="badge">${records.length}</span></h2>
            <p class="small muted m0">The rules you keep on the site wait here before your agents get them. Untick one to leave it waiting.</p></div>${action}</div>
        <ul class="mm-rules">${rows.join('')}</ul>
    </section>`;
}

/** One record of "What agents know": a row that opens it. */
export function rowHtml(r) {
    const tags = [];
    if (r.status === 'candidate') tags.push('<span class="badge accent">Waiting</span>');
    if (r.status === 'superseded') tags.push(`<span class="badge">Replaced${r.superseded_by ? ` by #${r.superseded_by}` : ''}</span>`);
    if (r.status === 'archived') tags.push(`<span class="badge">Archived${r.archive_reason ? `: ${esc(ARCHIVE_REASONS[r.archive_reason] ?? r.archive_reason)}` : ''}</span>`);
    if (r.check) tags.push(`<span class="badge warn">${icon('alert', 'sm')}Check</span>`);
    if (r.pinned) tags.push(`<span class="badge">${icon('pin', 'sm')}Pinned</span>`);
    if (r.status === 'active') tags.push(confirmedBadge(r));
    // Who gets it, beside its kind: a part's name; a decision given to every session is marked, quietly, to be looked at.
    const s = scopeOf(r);
    const scope = s
        ? `<span class="badge mm-scope-name" title="Given only to work on this part">${esc(s.label)}</span>`
        : r.kind === 'decision' ? '<span class="mm-scope-wide faint small" title="No part set: every session of the project gets it">every session</span>' : '';

    return `<button class="mm-row" data-action="mm-open" data-id="${r.id}">
        <span class="mm-row-kind">${kindBadge(r.kind)}${scope}</span>
        <span class="grow"><span class="mm-row-text">${esc(r.text)}</span>
            <span class="mm-meta"><span>${esc(areaOf(r).label)}</span>${tags.length ? `<span class="sep"></span>${tags.join('')}` : ''}</span></span>
        <span class="mm-id faint">#${r.id}</span>
    </button>`;
}

/** The counters: what waits, what is in force, what needs a look, and what did not fit a session's budget. */
export function countsHtml(counts) {
    const c = counts ?? {};
    const waiting = (c.waiting ?? 0) + (c.site_waiting ?? 0);
    const look = (c.flagged ?? 0) + (c.archive_requests ?? 0);
    const parts = [c.waiting ? `${c.waiting} from agents` : '', c.site_waiting ? plural(c.site_waiting, 'site rule') : ''].filter(Boolean).join(' · ');
    const tile = (n, label, note = '', cls = '') => `<div class="mm-count ${cls}"><strong>${n}</strong><span>${label}</span>${note ? `<small>${note}</small>` : ''}</div>`;

    return `<div class="mm-counts">
        ${tile(waiting, 'waiting for you', esc(parts), waiting ? 'on' : '')}
        ${tile(c.active ?? 0, 'in force', 'given to your agents')}
        ${tile(look, 'to look at', [c.flagged ? `${c.flagged} marked “check”` : '', c.archive_requests ? plural(c.archive_requests, 'archive request') : ''].filter(Boolean).join(' · '), look ? 'on' : '')}
        ${tile(c.skipped ?? 0, "didn't fit", c.skipped ? "Records in force a session had no room for: a sign to archive what's no longer needed." : 'Every record in force fit.', c.skipped ? 'warn' : '')}
    </div>`;
}

/** Who took a step of the history. */
function byWhom(step, record) {
    if (step.by === 'person') return 'You';
    if (step.by === 'agent') {
        const agent = step.event === 'proposed' || step.event === 'revised' ? agentOf(record.agent) : null;
        return agent ? agentName(agent) : 'An agent';
    }
    if (step.by === 'site') return 'keepplain.com';

    return 'KeepPlain';
}

/**
 * A record's history, step by step: what happened, who did it and how. A confirmation not taken in this app (the
 * terminal, an agent's chat) stands out. $missing: the sessions the index said it does not hold (no link to them).
 */
export function historyHtml(record, missing = new Set()) {
    const steps = record.history ?? [];
    if (!steps.length) return '<p class="small muted">No history.</p>';
    let shownText = null;
    const source = sourceTurn(record);

    return `<ol class="mm-history">${steps.map((s) => {
        const elsewhere = s.by === 'person' && ELSEWHERE.includes(s.way) && ['confirmed', 'added'].includes(s.event);
        const text = s.text && s.text !== shownText ? `<p class="mm-step-text">${esc(s.text)}</p>` : '';
        if (s.text) shownText = s.text;
        const when = momentText(s.at, { short: 'auto' });

        return `<li class="${elsewhere ? 'elsewhere' : ''}">
            <span class="mm-dot"></span>
            <div class="grow"><div class="mm-step"><strong>${esc(EVENTS[s.event] ?? s.event)}</strong><span class="muted">${esc(byWhom(s, record))} ${esc(WAYS[s.way] ?? s.way ?? '')}</span>
                ${elsewhere ? `<span class="badge warn">${icon('alert', 'sm')}Not in this app</span>` : ''}<span class="grow"></span><span class="mm-when">${esc(when)}${s.version ? ` · v${s.version}` : ''}</span></div>
                ${s.note ? `<p class="small muted m0">${esc(s.note)}</p>` : ''}${s.session_id ? `<p class="small faint m0">Session <code>${esc(s.session_id)}</code> ${sessionLink(s.session_id, ['proposed', 'revised'].includes(s.event) && source?.session_id === s.session_id ? source.turn : null, missing.has(s.session_id))}</p>` : ''}${text}</div>
        </li>`;
    }).join('')}</ol>`;
}

/**
 * The turn a record came from: its source evidence in the record's own session that the index bound to a turn (the
 * quote found in it), as {session_id, turn}; with no such turn, the record's session alone (turn null); null without.
 */
export function sourceTurn(record) {
    const bound = (record.evidence ?? []).find((e) => e.kind === 'source' && e.session_id && Number.isInteger(e.turn) && (!record.session_id || e.session_id === record.session_id));
    if (bound) return { session_id: bound.session_id, turn: bound.turn };

    return record.session_id ? { session_id: record.session_id, turn: null } : null;
}

/** The words where a session the index does not hold would have its link: there is nothing to open. */
export const NOT_INDEXED = 'not in the index on this computer';

/**
 * A link that opens a session on the Session screen: at turn $turn (a cursor) when one is known, else at its start.
 * $missing: the index said it holds no such session; no link then, and the words why.
 */
export function sessionLink(sessionId, turn = null, missing = false) {
    if (!sessionId) return '';
    if (missing) return `<span class="faint small">${NOT_INDEXED}</span>`;
    const at = Number.isInteger(turn) ? ` data-turn="${turn}"` : '';

    return `<button class="link" data-action="mm-open-session" data-session="${esc(sessionId)}"${at}>${Number.isInteger(turn) ? `Go to turn ${turn + 1}` : 'Open the session'}</button>`;
}

/** The words for a record's status, as a badge. */
export function statusBadge(r) {
    if (r.status === 'active') return '<span class="badge ok">In force</span>';
    if (r.status === 'candidate') return '<span class="badge accent">Waiting for you</span>';
    if (r.status === 'superseded') return `<span class="badge">Replaced${r.superseded_by ? ` by #${r.superseded_by}` : ''}</span>`;

    return `<span class="badge">Archived${r.archive_reason ? `: ${esc(ARCHIVE_REASONS[r.archive_reason] ?? r.archive_reason)}` : ''}</span>`;
}
