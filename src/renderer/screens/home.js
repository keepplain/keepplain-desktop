// Home: whether everything is set and what waits, this computer's index of sessions, the one question about the cloud
// for a person set up before the local version, the agents with their switches, the import of past sessions while it
// goes, and the last session sent.
import { agentName, ago, alertHtml, esc, icon, mark, plural, LOCALE } from '../lib/html.js';
import { call, checkAccount, connectedAgents, friendly, loadStatus, onStatus, render, serve, siteHost, state, toast } from '../core.js';
import { waitingTotal } from '../memory.js';
import { agentSteps, noteHtml, onAgentEvent, todo } from '../parts/agent-steps.js';
import { answerCloud, cloudCardHtml, loadCloudAnswer } from '../parts/cloud.js';
import { indexSection } from '../parts/local-index.js';
import { onBuildsChanged, refreshBuilds } from '../parts/sent.js';
import { loadUsage, loadUsageAnswer, usageQuestionHtml } from '../parts/usage.js';
import { sentHtml } from '../sent-view.js';
import { cloudQuestionNeeded } from '../setup.js';
import { registerScreen } from '../shell.js';
import { usageLeaves, usageQuestionNeeded } from '../usage-view.js';

/** The agent being switched on or off, with its steps; and whether Stop of the import is under way. */
state.agentOp = null;
state.pastBusy = false;
/** The last session sent, as the index has it (sessions.get: its sent, with what the site says): {id, sent} or null. */
state.homeSent = null;

/** Reads the last sent session's state on the site (sessions.get), and asks the site again when it is one. */
async function loadLastSent() {
    const id = state.status?.last_sent?.session_id;
    if (!id) return;
    const r = await serve('sessions.get', { id });
    // Not in the index (or no index): the card says what keepplain status says, as before.
    state.homeSent = r.ok && r.result?.session?.sent ? { id, sent: r.result.session.sent } : null;
    if (state.homeSent) refreshBuilds();
    render();
}
// Another session sent since (keepplain status says), or the app's start: its state read once.
let lastSentAsked = null;
onStatus(() => {
    const id = state.status?.last_sent?.session_id ?? null;
    if (id && id !== lastSentAsked) {
        lastSentAsked = id;
        loadLastSent();
    }
});
onBuildsChanged((ids) => {
    if (state.view === 'home' && state.homeSent && (!ids.length || ids.includes(state.homeSent.id))) loadLastSent();
});

function viewHome() {
    const st = state.status;
    if (!st) return `<div class="page">${alertHtml('bad', state.statusError) || '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const acc = state.account;
    const agents = connectedAgents();
    const user = st.account?.username ?? acc?.username;
    // Only the site's no to the saved sign-in asks the person to sign in again; a site that does not answer is said as such.
    const signedOut = !st.signed_in || Boolean(acc?.expired);
    const away = st.signed_in && acc?.ok === false && !acc.expired;
    const waiting = waitingTotal(state.memory?.counts);
    const askCloud = cloudQuestionNeeded({ signedIn: st.signed_in, connected: agents.length > 0, saved: state.cloud.saved });
    // The usage question after the cloud one, once, for an account signed in (the report goes with its sign-in).
    const askUsage = usageQuestionNeeded({ signedIn: st.signed_in && !acc?.expired, status: state.usage.status, saved: state.usage.saved, cloudAsked: askCloud });

    // One thing to press on this screen, the one that matters most now: signing in, then what waits in Memory.
    let lead;
    if (signedOut) lead = 'Sign in again to send sessions and get the rules you keep on the site.';
    else if (!agents.length) lead = 'No agent is connected: switch one on below so KeepPlain works inside it and keeps the index up to date.';
    else lead = `Connected to ${agents.map((a) => esc(a.name)).join(', ')}. ${closedNote(agents)}`;
    const primary = signedOut
        ? `<button class="btn primary" data-action="relogin" ${state.wizard.phase === 'login' ? 'disabled' : ''}>${state.wizard.phase === 'login' ? '<span class="spinner"></span> Waiting…' : 'Sign in'}</button>`
        : waiting && !askCloud
          ? `<button class="btn primary" data-action="go" data-view="memory">Review ${plural(waiting, 'record')}${icon('arrow', 'sm')}</button>`
          : '';
    const present = st.agents.filter((a) => a.present);
    const absent = st.agents.filter((a) => !a.present);

    return `<div class="page">
        <header class="page-head"><div class="grow"><h1>${user ? `Hi, @${esc(user)}` : 'Hi there'}</h1><p class="sub">${lead}</p></div>${primary}</header>
        ${signedOut ? `<div class="notice warn">${icon('alert', 'sm')}<div class="grow"><strong>${st.signed_in ? 'Your sign-in has expired' : 'You are not signed in'}</strong> Everything on this computer keeps working. Signing in opens your browser.</div></div>
            ${state.wizard.phase === 'login' && state.wizard.login ? `<div class="code-box">Check that your browser shows <span class="code">${esc(state.wizard.login.user_code)}</span> then press Connect. <button class="link" data-action="cancel-login">Cancel</button></div>` : ''}` : ''}
        ${away ? `<div class="notice">${icon('cloud', 'sm')}<div class="grow"><strong>${esc(siteHost())} is not answering right now</strong> You are still signed in, and everything on this computer keeps working; sending waits until it answers.<div class="small faint">${esc(acc.error)}</div></div><button class="btn sm" data-action="recheck" ${acc.checking ? 'disabled' : ''}>${acc.checking ? '<span class="spinner"></span> ' : ''}Try again</button></div>` : ''}
        ${askCloud ? cloudCardHtml() : ''}
        ${askUsage ? usageQuestionHtml() : ''}
        ${waiting && askCloud ? waitingCard(waiting) : ''}
        ${indexSection()}
        ${pastCard(st.past_import)}
        <section class="section">
            <div class="section-head"><h2>Your agents</h2><span class="small muted">Switch one on to give it your memory and keep its sessions indexed as it works.</span></div>
            <div class="agents">${present.map(agentCard).join('')}</div>
            ${absent.length ? `<p class="small faint absent-line">Not installed here: ${absent.map((a) => `<span class="chip off">${mark(a.id, 'xs off')}${esc(a.name)}</span>`).join('')}</p>` : ''}
        </section>
        <section class="section">
            <div class="section-head"><h2>Sent to keepplain.com</h2></div>
            ${lastSentCard(st.last_sent)}
        </section>
        <p class="foot">${icon('shield', 'sm')}<span>${whatLeaves()}</span></p>
    </div>`;
}

/** What waits in Memory, when the cloud card takes the screen's one button. */
function waitingCard(waiting) {
    return `<div class="card row-card">${icon('memory')}<div class="grow"><strong>${plural(waiting, 'record')} wait for you in Memory</strong><div class="small muted">What your agents proposed to remember. Nothing reaches them until you accept it.</div></div>
        <button class="btn" data-action="go" data-view="memory">Review</button></div>`;
}

/** What keeps working with the window closed: the agents' own plugin, which the app only sets up. */
function closedNote(agents) {
    const one = agents.length === 1;

    return agents.some((a) => a.auto !== 'off')
        ? `KeepPlain works inside ${one ? 'it' : 'them'}, also with this window closed; ${one ? 'it sends' : 'they send'} sessions on ${one ? 'its' : 'their'} own.`
        : `KeepPlain works inside ${one ? 'it' : 'them'}, also with this window closed.`;
}

function whatLeaves() {
    const auto = connectedAgents().filter((a) => a.auto !== 'off');
    const text = auto.length
        ? `Sessions from ${auto.map((a) => esc(a.name)).join(', ')} are sent automatically, with secrets hidden first.`
        : 'Only sessions you choose leave this computer, with secrets hidden first.';
    const usage = usageLeaves(state.usage.status?.on);

    return `${text}${usage ? ` ${usage}` : ''} <button class="link" data-action="open" data-url="${esc(state.status?.what_leaves ?? 'https://keepplain.com/plugins#what-leaves-your-machine')}">What leaves your computer</button>`;
}

function agentCard(a) {
    const op = state.agentOp?.agent === a.id ? state.agentOp : null;
    const plugin = a.plugins.find((p) => p.source === 'local') ?? a.plugins[0];
    const busy = Boolean(state.agentOp && !state.agentOp.finished);
    const canSwitch = a.present && a.can_install && (a.managed || !a.connected) && !busy;
    // While it works, the switch stays where the person put it.
    const on = op && !op.finished ? op.target : a.connected;
    let line;
    if (!a.present) line = 'Not installed on this computer';
    else if (op && !op.finished) line = '<span class="spinner"></span> Working…';
    else if (a.connected) line = `${a.auto === 'off' ? 'Connected' : 'Connected · sends automatically'}${plugin?.source === 'directory' ? ' · from Claude’s plugin directory' : ''}`;
    else line = a.can_install ? 'Off' : 'Found, but it needs a manual step';
    const note = a.outdated ? 'An update is ready: switch it off and on to install it.' : (a.notes ?? [])[0];

    return `<div class="agent ${a.present ? '' : 'absent'}">
        <div class="row">${mark(a.id, a.present ? '' : 'off')}<div class="grow"><div class="name">${esc(a.name)}</div><div class="state">${line}</div></div>
            <label class="switch" title="${on ? 'Disconnect' : 'Connect'} ${esc(a.name)}"><input type="checkbox" aria-label="${esc(a.name)}" data-action="toggle-agent" data-agent="${esc(a.id)}" ${on ? 'checked' : ''} ${canSwitch ? '' : 'disabled'}><span></span></label></div>
        ${note && a.present ? noteHtml(note) : ''}
        ${op ? agentSteps(op.steps.filter((s) => s.status === 'failed')) + alertHtml('bad', op.error) + (op.todo.length ? alertHtml('warn', op.todo.join(' ')) : '') : ''}
    </div>`;
}


/** The import of past sessions while it goes (keepplain import-past): how far, why it waits, and Stop. */
function pastCard(p) {
    if (!p || !['running', 'login'].includes(p.status) || !p.left) return '';
    const done = Number(p.sent) + Number(p.skipped) + Number(p.failed);
    const why = p.status === 'login'
        ? p.why === 'login' ? 'Your sign-in was not accepted: sign in again and it goes on.' : 'It starts once you sign in.'
        : p.next_at
          ? `${p.why === 'daily_limit' ? 'Today’s share is in' : 'KeepPlain could not be reached'}; the rest go on ${esc(new Date(p.next_at).toLocaleString(LOCALE))} or later, when an agent session starts.`
          : p.active
            ? 'Oldest first, one every 15 seconds, while your agents work as usual.'
            : 'It goes on when an agent session starts.';
    const shared = Number(p.shared) ? `, ${Number(p.shared)} of them shared with a team` : '';

    return `<div class="card row-card">${icon('download')}<div class="grow"><strong>Importing your past sessions: ${done} of ${Number(p.total)}</strong>
        <div class="small muted">${Number(p.sent)} imported${shared}. ${why}</div></div>
        <button class="btn" data-action="past-stop" ${state.pastBusy ? 'disabled' : ''}>Stop</button></div>`;
}

async function stopPast() {
    state.pastBusy = true;
    render();
    const r = await call('pastStop');
    state.pastBusy = false;
    if (!r.ok) toast(friendly(r.error, r.code), 'bad');
    await loadStatus({ quiet: true });
}

/**
 * While the import goes on, Home reads the status every so often; and when it waits for nothing with no runner at work
 * (after a restart), asking import-past starts it again.
 */
let pastTimer = null;
let pastNudged = false;
function watchPast() {
    const p = state.status?.past_import;
    const going = p && p.status === 'running' && p.left > 0;
    // Once a window: a runner that cannot start (no sign-in) is not asked again every few seconds.
    if (going && !p.active && !pastNudged && !(p.next_at && Date.parse(p.next_at) > Date.now())) {
        pastNudged = true;
        call('pastFound');
    }
    if (going && !pastTimer) {
        pastTimer = setInterval(() => {
            if (state.view === 'home' && document.visibilityState === 'visible') loadStatus({ quiet: true });
        }, 20_000);
    } else if (!going && pastTimer) {
        clearInterval(pastTimer);
        pastTimer = null;
    }
}

function lastSentCard(last) {
    if (!last) {
        return `<div class="card row-card">${icon('inbox')}<div class="grow"><strong>Nothing sent yet</strong><div class="small muted">Your sessions stay on this computer. One you pick, and send, shows up here.</div></div>
            <button class="btn" data-action="go" data-view="sessions">${icon('send', 'sm')}Send a session</button></div>`;
    }
    const where = last.space?.type === 'team' ? `the ${esc(last.space.name)} team` : last.space?.type === 'personal' ? 'your private drafts' : null;
    // What the site says of it now (the index has it): its state and what can be done with it.
    const known = state.homeSent?.id === last.session_id ? state.homeSent.sent : null;
    const title = known?.build?.title;

    return `<div class="card row-card sent-card">${mark(last.agent ?? 'claude-code')}<div class="grow"><strong>Last sent ${esc(ago(last.at))}${title ? `: ${esc(title)}` : ''}</strong>
        <div class="small muted">${esc(agentName(last.agent ?? 'claude-code'))} session${where ? ` to ${where}` : ''}${last.how === 'auto' ? ', automatically' : last.how === 'past' ? ', imported from before KeepPlain' : ''}</div>
        ${known ? sentHtml(known, { builds: state.builds, host: siteHost(), place: 'card' }) : ''}</div>
        ${!known && last.url ? `<button class="btn" data-action="open" data-url="${esc(last.url)}">Open draft ${icon('out', 'sm')}</button>` : ''}</div>`;
}

async function toggleAgent(id, on) {
    const op = { agent: id, target: on, steps: [], error: null, todo: [], finished: false };
    state.agentOp = op;
    render();
    const r = await call('setAgent', { agent: id, on }, (e) => onAgentEvent(e, op.steps));
    const last = r.events.at(-1);
    if (!r.ok) op.error = friendly(r.error, r.code);
    op.todo = on ? todo(last) : [];
    op.finished = true;
    const worked = !op.error && !op.steps.some((s) => s.status === 'failed');
    if (worked) {
        // The switch lands at once: reading the status again takes the agents' own commands a second or more, and
        // until then the old status would put it back where it was.
        const agent = state.status?.agents.find((a) => a.id === id);
        if (agent) Object.assign(agent, { connected: on, managed: on, outdated: false, notes: [], plugins: on ? [{ id: 'keepplain@keepplain-local', version: state.status.version, source: 'local' }] : [] });
        toast(on ? `${agentName(id)} connected` : `${agentName(id)} disconnected`);
        if (!op.todo.length) state.agentOp = null;
    }
    render();
    await loadStatus({ quiet: true });
}

async function relogin() {
    const w = state.wizard;
    w.phase = 'login';
    w.login = null;
    render();
    const r = await call('login', {}, (e) => {
        if (e.event === 'opened') {
            w.login = e;
            render();
        }
    });
    w.phase = 'idle';
    if (r.ok) toast('Signed in');
    else if (!r.cancelled) toast(friendly(r.error, r.code), 'bad');
    await loadStatus({ quiet: true });
    await checkAccount();
}

onStatus(watchPast);

registerScreen({
    id: 'home',
    nav: { label: 'Home', icon: 'home' },
    view: viewHome,
    enter() {
        if (state.status?.signed_in && !state.account) checkAccount();
        if (state.cloud.saved === undefined && state.status?.signed_in) loadCloudAnswer();
        if (state.status?.signed_in && state.usage.saved === undefined) loadUsageAnswer();
        if (state.usage.status === undefined) loadUsage();
        loadLastSent();
    },
    actions: {
        click: {
            relogin,
            recheck: () => checkAccount(),
            'past-stop': stopPast,
            'cloud-save': () => answerCloud(),
            'cloud-later': () => answerCloud('later'),
            'cloud-compare': () => {
                state.cloud.compare = !state.cloud.compare;
                render();
            },
        },
        change: { 'toggle-agent': (el) => toggleAgent(el.dataset.agent, el.checked) },
    },
});
