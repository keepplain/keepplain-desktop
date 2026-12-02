// The confirmation before a send: who can see the session, the secrets found and hidden, what is included, then Send.
// Opened from Sessions; leaving it without sending discards what preview prepared. Its state is state.confirm.
import { agentName, alertHtml, capital, esc, icon, mark, plural } from '../lib/html.js';
import { call, friendly, loadSessions, loadStatus, render, siteHost, state } from '../core.js';
import { onSignedIn, signInHtml } from '../parts/signin.js';
import { countAction } from '../parts/usage.js';
import { back as stepBack, go, registerScreen } from '../shell.js';
import { sendFoundLine } from '../session-view.js';
import { bestTitle } from '../sessions-view.js';

state.confirm = null;

/**
 * Opens the confirmation for a session of the list Sessions read (state.sessions), or the one given: {id, agent, title,
 * first_prompt, project, folder} (the Session screen's, from the index). back: the screen Back returns to.
 */
export async function openConfirm(id, agent, { session: given = null, back = 'sessions' } = {}) {
    const session = given ?? state.sessions.list?.find((s) => s.id === id && s.agent === agent);
    if (!session) return;
    state.confirm = { session, back, folder: session.folder ?? (given ? null : state.sessions.folder), preview: null, offered: null, loading: true, error: null, sending: false, stage: null, progress: 0, done: null, sendError: null };
    // Entered as every screen is (shell.js go): the screen it leaves keeps its place (Sessions its row and scroll).
    go('confirm');
    await runPreview(null);
}

async function runPreview(space) {
    const c = state.confirm;
    c.loading = true;
    c.error = null;
    render();
    const r = await call('preview', { id: c.session.id, agent: c.session.agent, folder: c.folder, space });
    if (state.confirm !== c) return;
    c.loading = false;
    c.preview = r.ok ? r.result : null;
    // The teams the program offered for this session (its repository's), kept while the person picks among them: its
    // answer to --private names none, and "Only me" is not to take the way back to the team away.
    const g = c.preview?.goes_to;
    if (space === null || !r.ok) c.offered = null;
    if (g?.choices) c.offered = g.choices;
    else if (g?.space === 'team' && g.team) c.offered = [g.team];
    c.error = r.ok ? null : friendly(r.error, r.code);
    render();
}

// Signed in from this screen (its own Sign in, the preview said it is not connected): the same session checked again,
// now with the account, so where it can go is the site's answer (the spaces it offers), and Send is the person's next
// press. The confirmation is the same one: nothing was sent, nothing to start over.
onSignedIn('send', () => {
    if (state.view === 'confirm' && state.confirm && !state.confirm.done && !state.confirm.sending) return runPreview(null);
});

/**
 * Leaving the confirmation without sending: what preview prepared goes now. Only what is the confirmation's own: the
 * screen asked for is opened by go() (shell.js), which also lets it load what it shows (its enter).
 */
function dropConfirm() {
    const c = state.confirm;
    state.confirm = null;
    if (c && !c.done && !c.sending) call('discard', { id: c.session.id, agent: c.session.agent });
    if (c?.done) loadSessions({ quiet: true });
}

async function sendConfirmed() {
    const c = state.confirm;
    if (!c?.preview || c.sending || c.done || !c.preview.connected || c.preview.goes_to?.space === 'choose' || c.loading) return;
    Object.assign(c, { sending: true, sendError: null, stage: 'Sending the checked session…', progress: 15 });
    render();
    const r = await call('send', { id: c.session.id }, (e) => {
        if (e.event === 'created') Object.assign(c, { stage: 'Sent. KeepPlain is preparing your draft…', progress: 45, editUrl: e.edit_url, space: e.space });
        else if (e.event === 'stage') Object.assign(c, { stage: e.minutes ? `${e.label}… a long session takes about ${e.minutes} minutes` : `${e.label}…`, progress: Math.min(90, c.progress + 15) });
        else if (e.event === 'pending' || e.event === 'done') Object.assign(c, { progress: 100, result: e });
        render();
    });
    c.sending = false;
    if (r.ok) {
        countAction('session_send');
        c.done = { editUrl: c.editUrl, team: c.space?.type === 'team' ? c.space.name : null, pending: c.result?.event === 'pending' };
        loadStatus({ quiet: true });
    } else {
        c.sendError = friendly(r.error, r.code);
        // A send that never reached the site needs a fresh check before trying again.
        if (!c.editUrl) c.preview = null;
    }
    render();
}

/**
 * What goes is the session with the earlier ones it continued (preview --whole: includes), as one: its prompts and time
 * span are of them all, more than the session's own head says. Said beside them, so the two do not look at odds.
 */
const chainHtml = (p) => {
    const n = p.includes?.length ?? 0;

    return n ? `<span class="sep"></span><span>with the ${n === 1 ? 'earlier session' : `${n} earlier sessions`} it continued</span>` : '';
};

/**
 * Where the person may choose that the session goes (preview's goes_to, the program's step 26). It goes to the team of
 * its repository, and who there sees it is the team's settings: the app lists no other team. A choice only where the
 * program offers one: the repository's teams when it is several of the person's (choices), and "Only me" where the
 * team lets a member keep it (keep_private true) and the session would otherwise go to a team. Fewer than two: none.
 */
export function whereOptions(g, offered = null) {
    const teams = g?.choices ?? (g?.space === 'team' && g.team ? [g.team] : g?.space === 'personal' ? (offered ?? []) : []);
    const options = teams.map((t) => ({ value: t.slug, name: t.name ?? t.slug }));
    if (options.length && g.keep_private === true) options.push({ value: 'personal', name: 'Only me' });

    return options.length > 1 ? options : [];
}

/** The program's words for where it goes, as they are: a sentence, and an address in it opened in the browser. */
function goesToHtml(text) {
    const words = capital(String(text ?? '').trim());
    const sentence = /[.!?]$/.test(words) ? words : `${words}.`;

    return sentence
        .split(/(https?:\/\/[^\s]+?)(?=[.,;:)]?(?:\s|$))/)
        .map((part, i) => (i % 2 ? `<button class="link" data-action="open" data-url="${esc(part)}">${esc(part)}</button>` : esc(part)))
        .join('');
}

function viewConfirm() {
    const c = state.confirm;
    const s = c.session;
    const p = c.preview;
    const what = bestTitle(s, s.first_prompt ?? null).text;
    const head = `<button class="back" data-action="cancel-confirm">${icon('back', 'sm')}${c.back === 'session' ? 'Session' : 'Sessions'}</button>
        <h1 class="clamp-2" title="${esc(what)}">${esc(what)}</h1>
        <div class="metas">${mark(s.agent, 'sm')}<span>${esc(agentName(s.agent))}</span>${s.project ? `<span class="sep"></span><span>${esc(s.project)}</span>` : ''}${p ? `<span class="sep"></span><span>${plural(p.prompts, 'prompt')}</span><span class="sep"></span><span>${esc(p.duration)}</span>${chainHtml(p)}` : ''}</div>`;

    if (c.done) {
        return `<div class="page">${head}<div class="card success mt">
            <div class="big-check">${icon('check')}</div>
            <h1>Your draft is ready</h1>
            <p class="muted">${c.done.team ? `It is in the ${esc(c.done.team)} team’s drafts: who there can see it is up to the team’s settings.` : 'It is in your private drafts: only you can see it.'} Nothing is published until you do it on the site.</p>
            <div class="welcome-actions">${c.done.editUrl ? `<button class="btn primary big" data-action="open" data-url="${esc(c.done.editUrl)}">Review and publish ${icon('out', 'sm')}</button>` : ''}<button class="btn big" data-action="cancel-confirm">${c.back === 'session' ? 'Back to the session' : 'Back to sessions'}</button></div>
        </div></div>`;
    }
    if (c.loading && !p) {
        return `<div class="page">${head}<div class="card mt"><div class="check-head"><span class="spinner"></span><div><strong>Checking the session for secrets…</strong><div class="small muted">On this computer. The session does not leave it.</div></div></div></div></div>`;
    }
    if (!p) {
        // A send that failed before the site took it: nothing left, said so; the check runs again before another try.
        const kept = !c.error && c.sendError && !c.editUrl ? '<p class="muted cf-kept">Nothing was sent: the session is only on this computer. Check it again, then send.</p>' : '';
        return `<div class="page">${head}<div class="mt">${alertHtml('bad', c.error ?? c.sendError)}</div>${kept}
            <div class="row"><button class="btn" data-action="cancel-confirm">Back</button><button class="btn primary" data-action="retry-preview">Check again</button></div></div>`;
    }

    const findings = p.privacy.findings;
    const g = p.goes_to;
    const team = g.space === 'team' ? (g.team?.name ?? g.team?.slug) : null;
    const choose = g.space === 'choose';
    const locked = c.loading || c.sending;
    const where = whereOptions(g, c.offered);
    const current = g.space === 'team' ? g.team?.slug : g.space === 'personal' ? 'personal' : null;

    const picker = where.length
        ? `<div class="choices">${where
              .map((o) => `<button class="choice ${current === o.value ? 'on' : ''}" data-action="space" data-space="${esc(o.value)}" aria-pressed="${current === o.value}" ${locked ? 'disabled' : ''}>${icon(o.value === 'personal' ? 'lock' : 'users', 'sm')}<span><strong>${esc(o.name)}</strong><div class="small muted">${o.value === 'personal' ? 'Private draft' : 'Team draft'}</div></span></button>`)
              .join('')}</div>`
        : '';

    return `<div class="page">
        ${head}
        <div class="gap"></div>
        <div class="card">
            <h2>Who can see it</h2>
            <p>${goesToHtml(g.text)}</p>
            ${picker}
            ${choose ? '<p class="small mt-s cf-choose">Pick the team it goes to: Send waits for it.</p>' : ''}
            <p class="small muted">It is not published until you publish it on the site.${p.draft_url ? ' You sent this session before: your draft is updated, not duplicated.' : ''}</p>
            ${c.loading ? '<p class="small muted mt-s"><span class="spinner"></span> Updating…</p>' : ''}
        </div>

        <div class="card">
            <div class="check-head">
                <span class="check-icon ${findings.length ? 'warn' : 'ok'}">${icon(findings.length ? 'shield' : 'shieldCheck')}</span>
                <div class="grow"><h2>${esc(sendFoundLine(findings))}</h2>
                <div class="small muted">${findings.length ? 'They are replaced on this computer. The real values never leave it.' : 'The check found nothing to hide.'}</div></div>
            </div>
            ${
                findings.length
                    ? `<ul class="findings">${findings.map((f) => `<li><span class="grow">${esc(capital(f.label))}${f.count > 1 ? ` <span class="faint small">· ${f.count} places</span>` : ''}</span><span class="badge ${f.kept ? 'warn' : 'ok'}">${f.kept ? 'Sent as is (your choice)' : `${icon('check', 'sm')} Hidden`}</span></li>`).join('')}</ul>`
                    : ''
            }
            <p class="small faint mt-s m0">The check catches common patterns, not everything. You read the draft before anyone else can. Names to always hide go in <button class="link" data-action="go" data-view="settings">Settings</button>.</p>
        </div>

        <div class="card">
            <details class="more"><summary>What’s included</summary>
                <dl class="facts">
                    <dt>Title</dt><dd>${p.title ? esc(p.title) : 'The session’s title, as your list of sessions shows it'}</dd>
                    <dt>Project</dt><dd>${esc(p.project ?? 'unknown')} <span class="faint">(name only, never the path)</span></dd>
                    ${p.folders.length ? `<dt>Added folders</dt><dd>${p.folders.map(esc).join(', ')}</dd>` : ''}
                    <dt>Conversation</dt><dd>${plural(p.prompts, 'prompt')}, ${plural(p.tool_calls, 'tool call')}, over ${esc(p.duration)}</dd>
                    <dt>Size</dt><dd>${esc(p.size.compressed)} (screenshots and long outputs left out)</dd>
                    ${p.git.map((g) => `<dt>Git</dt><dd>${esc(g)}</dd>`).join('')}
                    ${p.code ? `<dt>Code changes</dt><dd>${esc(p.code)}</dd>` : ''}
                    ${p.tokens ? `<dt>Tokens</dt><dd>${esc(p.tokens)}</dd>` : ''}
                    ${p.library ? `<dt>Library</dt><dd>${esc(p.library)}</dd>` : ''}
                    <dt>The check</dt><dd>What it replaced, by kind and how many places: never the values</dd>
                    <dt>Task numbers</dt><dd>Up to five found in your prompts and commit titles, if any: tickets such as ABC-123, issues such as #42, a plan’s stage such as “stage 3”</dd>
                    ${p.includes.length ? `<dt>Includes</dt><dd>${plural(p.includes.length, 'earlier session')} it continued</dd>` : ''}
                </dl>
            </details>
        </div>

        ${alertHtml('bad', c.sendError)}
        ${!p.connected ? signInHtml('send', `Sending puts the session in your drafts on ${siteHost()}, so it needs your account. Sign in, and it is checked again here before anything goes.`) : ''}

        <div class="bar">
            ${
                c.sending
                    ? `<div class="grow"><div class="small"><span class="spinner"></span> ${esc(c.stage)}</div><progress class="progress" max="100" value="${c.progress}"></progress></div>`
                    : `<div class="grow small faint note">${icon('shield', 'sm')} The session has not left your computer${p.connected ? ': only who you are was asked of the site, to say where it can go' : ''}.</div>
                       <button class="btn" data-action="cancel-confirm">Cancel <span class="kbd">Esc</span></button>
                       <button class="btn primary big" data-action="confirm-send" ${c.loading || !p.connected || choose ? 'disabled' : ''}>${icon('send', 'sm')} ${team ? `Send to ${esc(team)}` : g.space === 'personal' ? 'Send to my drafts' : 'Send'}</button>`
            }
        </div>
    </div>`;
}

registerScreen({
    id: 'confirm',
    navAs: 'sessions',
    // Not a step of the history: shown over the screen it was opened from, its preview let go as it is left.
    passing: true,
    view: viewConfirm,
    // go() goes on to the next screen and its enter() (Plan limits loads what it shows there).
    leave(next) {
        if (next !== 'confirm') dropConfirm();
        return false;
    },
    keydown(event) {
        if (event.key === 'Escape' && !state.confirm?.sending) stepBack(state.confirm?.back ?? 'sessions');
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) sendConfirmed();
    },
    actions: {
        click: {
            'cancel-confirm': () => stepBack(state.confirm?.back ?? 'sessions'),
            'retry-preview': () => runPreview(null),
            // Another place among those offered: the program checks it again (--team=<slug> or --private). Refused
            // (space_refused): its words on the screen, and the earlier preview is gone with nothing marked (runPreview).
            space: (el) => {
                const c = state.confirm;
                const g = c?.preview?.goes_to;
                const now = g?.space === 'team' ? g.team?.slug : g?.space === 'personal' ? 'personal' : null;
                if (c && !c.loading && !c.sending && el.dataset.space !== now) runPreview(el.dataset.space);
            },
            'confirm-send': () => sendConfirmed(),
        },
    },
});
