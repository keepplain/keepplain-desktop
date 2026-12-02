// Home (Дополнение 16): what KeepPlain did for the person, from what `keepplain serve` and `keepplain status` give. The
// title and one line on where the sessions go; a field that searches them; what needs the person (signing in, the one
// question about the cloud, an index that wants something); the figures as tiles, each to its screen; what waits for a
// decision; the recent sessions, to go on with one; the agents, a line each with their switches; the import of past
// sessions while it goes; and the last session sent, as one line. Words and rules: ../home-view.js.
import { agentName, ago, alertHtml, esc, icon, mark, plural, LOCALE } from '../lib/html.js';
import { momentText } from '../lib/dates.js';
import { call, checkAccount, connectedAgents, friendly, loadStatus, onStatus, render, serve, siteHost, state, toast } from '../core.js';
import { RECENT, agentLine, homeTiles, sendingLine, waitingRows } from '../home-view.js';
import { waitingTotal } from '../memory.js';
import { agentSteps, noteHtml, onAgentEvent, todo } from '../parts/agent-steps.js';
import { answerCloud, cloudCardHtml, loadCloudAnswer } from '../parts/cloud.js';
import { indexSection } from '../parts/local-index.js';
import { onBuildsChanged, refreshBuilds } from '../parts/sent.js';
import { loadUsage, loadUsageAnswer, usageQuestionHtml } from '../parts/usage.js';
import { projectName } from '../projects.js';
import { sentState } from '../sent-view.js';
import { bestTitle, titleHint } from '../sessions-view.js';
import { cloudQuestionNeeded, indexState, rebuilding } from '../setup.js';
import { go, keepElement, registerScreen } from '../shell.js';
import { size } from '../storage-view.js';
import { usageQuestionNeeded } from '../usage-view.js';
import { openInbox } from './memory.js';
import { searchFor } from './search.js';
import { openSession } from './session.js';
import { openDoubts } from './tasks.js';

/** The agent being switched on or off, with its steps; and whether Stop of the import is under way. */
state.agentOp = null;
state.pastBusy = false;
/** The last session sent, as the index has it (sessions.get: its sent, with what the site says): {id, sent} or null. */
state.homeSent = null;
/**
 * What Home reads of the index and the memory: the projects (sessions.projects), the recent sessions (sessions.list),
 * why they could not be read ({kind: noindex|newer|failed, text}), and the memory's counts (memory.counts). null: not
 * read yet, or the program could not say.
 */
state.home = { projects: null, recent: null, problem: null, counts: null };
const hm = state.home;

const n = (value) => Number(value ?? 0).toLocaleString('en-US');

/** Reads the last sent session's state on the site (sessions.get), and asks the site again when it is one. */
async function loadLastSent() {
    const id = state.status?.last_sent?.session_id;
    if (!id) return;
    const r = await serve('sessions.get', { id });
    // Not in the index (or no index): the line says what keepplain status says.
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

/** The projects, the recent sessions and the memory's counts, read again (one read at a time). */
let reading = null;
let readAt = 0;
function loadHome() {
    if (reading) return reading;
    readAt = Date.now();
    reading = (async () => {
        const [projects, recent, counts] = await Promise.all([serve('sessions.projects'), serve('sessions.list', { limit: RECENT }), serve('memory.counts')]);
        hm.counts = counts.ok ? counts.result : null;
        if (projects.ok && recent.ok) {
            Object.assign(hm, { projects: projects.result.projects ?? [], recent: recent.result.sessions ?? [], problem: null });
        } else {
            const r = recent.ok ? projects : recent;
            Object.assign(hm, { projects: projects.ok ? projects.result.projects ?? [] : null, recent: null, problem: r.code === -32005 ? { kind: 'noindex' } : r.code === -32008 ? { kind: 'newer' } : { kind: 'failed', text: r.error || 'KeepPlain did not answer.' } });
        }
        render();
    })().finally(() => (reading = null));

    return reading;
}
// While a run reads the index, its figures grow: read again now and then while Home is shown, and once it ends.
const GROWING_MS = 15_000;
window.ct.onServe?.(({ method } = {}) => {
    if (state.view !== 'home') return;
    if (method === 'index.finished' || (method === 'index.progress' && Date.now() - readAt >= GROWING_MS)) loadHome();
});
window.addEventListener('focus', () => {
    if (state.view === 'home' && document.visibilityState === 'visible') loadHome();
});

/* ---------- the screen ---------- */

function viewHome() {
    const st = state.status;
    if (!st) return `<div class="page">${alertHtml('bad', state.statusError) || '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const acc = state.account;
    const agents = connectedAgents();
    // Only the site's no to the saved sign-in asks the person to sign in again; a site that does not answer is said as such.
    const signedOut = !st.signed_in || Boolean(acc?.expired);
    const away = st.signed_in && acc?.ok === false && !acc.expired;
    const askCloud = cloudQuestionNeeded({ signedIn: st.signed_in, connected: agents.length > 0, saved: state.cloud.saved });
    // The usage question after the cloud one, once, for an account signed in (the report goes with its sign-in).
    const askUsage = usageQuestionNeeded({ signedIn: st.signed_in && !acc?.expired, status: state.usage.status, saved: state.usage.saved, cloudAsked: askCloud });
    const going = state.wizard.phase === 'login';
    const signIn = signedOut ? `<button class="btn primary" data-action="relogin" ${going ? 'disabled' : ''}>${going ? '<span class="spinner"></span> Waiting…' : 'Sign in'}</button>` : '';

    return `<div class="page home">
        <header class="page-head"><div class="grow"><h1>Home</h1>${statusLine(agents)}</div>${signIn}</header>
        <div data-keep="home-find"></div>
        ${signedOut ? `<div class="notice warn">${icon('alert', 'sm')}<div class="grow"><strong>${st.signed_in ? 'Your sign-in has expired' : 'You are not signed in'}</strong> Everything on this computer keeps working. Signing in opens your browser.</div></div>
            ${going && state.wizard.login ? `<div class="code-box">Check that your browser shows <span class="code">${esc(state.wizard.login.user_code)}</span> then press Connect. <button class="link" data-action="cancel-login">Cancel</button></div>` : ''}` : ''}
        ${away ? `<div class="notice">${icon('cloud', 'sm')}<div class="grow"><strong>${esc(siteHost())} is not answering right now</strong> You are still signed in, and everything on this computer keeps working; sending waits until it answers.<div class="small faint">${esc(acc.error)}</div></div><button class="btn sm" data-action="recheck" ${acc.checking ? 'disabled' : ''}>${acc.checking ? '<span class="spinner"></span> ' : ''}Try again</button></div>` : ''}
        ${askCloud ? cloudCardHtml() : ''}
        ${askUsage ? usageQuestionHtml() : ''}
        ${indexSection()}
        ${tilesHtml()}
        ${waitingHtml()}
        ${recentHtml()}
        ${pastCard(st.past_import)}
        ${agentsHtml(st, agents)}
        ${lastSentLine(st.last_sent)}
        ${footHtml()}
    </div>`;
}

/** Where the sessions are and whether any leave, by the agents' modes now; Settings changes it. */
function statusLine(agents) {
    const line = sendingLine(agents, siteHost());

    return `<p class="home-status">${icon(line.mode === 'off' ? 'lock' : 'cloud', 'sm')}<span>${esc(line.text)}</span><button class="link" data-action="set-go" data-id="sending">Change</button></p>`;
}

/** The field that searches the sessions: kept across draws, so what is typed in it stays. */
let field = null;
function findField() {
    if (field) return field;
    field = document.createElement('form');
    field.className = 'search home-search';
    field.setAttribute('role', 'search');
    field.innerHTML = `${icon('search', 'sm')}<input class="text" type="search" placeholder="Find a session, a decision or a change…" aria-label="Find a session, a decision or a change" autocomplete="off" spellcheck="false"><kbd class="kbd home-kbd" title="Opens Search from any screen">Ctrl K</kbd>`;
    field.addEventListener('submit', (event) => {
        event.preventDefault();
        const input = field.querySelector('input');
        const text = input.value.trim();
        if (!text) return input.focus();
        input.value = '';
        searchFor(text);
    });

    return field;
}

/** The figures, each to its screen; while the index is read, the index's figures say they grow. */
function tilesHtml() {
    const loc = state.local;
    const st = loc?.status;
    const fromIndex = st && !loc.problem && !st.newer && st.built;
    const growing = indexState(st) === 'going';
    const counts = hm.counts ?? state.memory?.counts ?? null;
    // The first run: its sessions read so far are a figure before the index's own counts are; projects and tasks wait for those.
    const sessions = growing && st && !loc.problem && !st.newer ? Math.max(Number(st.sessions ?? 0), Number(st.run?.indexed ?? 0)) : fromIndex ? st.sessions : null;
    const tiles = homeTiles({
        sessions,
        projects: fromIndex && hm.projects ? hm.projects.length : null,
        active: counts?.active,
        waiting: waitingTotal(counts),
        tasks: fromIndex ? st.tasks : null,
        growing,
    });
    if (!tiles.length) return '';
    const tile = (t) => `<div class="tile">
        <button class="tile-main" data-action="home-tile" data-view="${t.view}"><strong>${n(t.value)}</strong><span>${esc(t.label)}${t.grows ? ' <em class="tile-grows">so far</em>' : ''}</span></button>
        ${t.waiting ? `<button class="link tile-sub" data-action="home-inbox">${n(t.waiting)} wait for you</button>` : ''}
    </div>`;

    return `<div class="home-tiles">${tiles.map(tile).join('')}</div>`;
}

/** What waits for a decision, a line each; nothing waits, no block. */
function waitingHtml() {
    const counts = hm.counts ?? state.memory?.counts ?? null;
    const doubts = state.tasks?.doubtCount ?? state.local?.status?.doubts ?? 0;
    const rows = waitingRows({ counts, doubts }, siteHost());
    if (!rows.length) return '';
    const row = (r) => `<button class="home-row" data-action="home-wait" data-wait="${r.id}"><span class="home-n">${n(r.n)}</span><span class="grow">${esc(r.text)}</span>${icon('arrow', 'sm')}</button>`;

    return `<section class="section"><div class="section-head"><h2>Waiting for you</h2></div><div class="list home-list">${rows.map(row).join('')}</div></section>`;
}

/** The recent sessions, to go on with one; when there is none, one line of what to do. */
function recentHtml() {
    if (hm.problem?.kind === 'newer') return '';
    let body;
    if (hm.problem?.kind === 'failed') {
        body = `<p class="home-empty">Could not read your sessions: ${esc(hm.problem.text)} <button class="link" data-action="home-reload">Try again</button></p>`;
    } else if (hm.recent === null && !hm.problem) {
        body = '<p class="home-empty muted"><span class="spinner"></span> Reading your sessions…</p>';
    } else if (!hm.recent?.length) {
        const off = hm.problem?.kind === 'noindex' || indexState(state.local?.status) === 'off';
        // Indexing reads them now (a first run, or every session again for a new version: finding 7 of the recheck, 44
        // minutes for 1,800 sessions): they come as it reads, nothing to connect.
        const going = !off && indexState(state.local?.status) === 'going';
        body = `<p class="home-empty muted">${going ? (rebuilding(state.local.status) ? 'Your sessions are being read again for this version of KeepPlain: they show up here as they are read. On a few thousand sessions that can take an hour or more.' : 'Indexing is reading your sessions: they show up here as they are read.') : off ? 'Nothing is indexed yet: turn the index on above, and your agents’ sessions show up here.' : connectedAgents().length ? 'No sessions yet: work with a connected agent, and each session shows up here as it ends.' : 'No sessions yet: connect an agent below, and each session shows up here as it ends.'}</p>`;
    } else {
        body = `<div class="list home-list">${hm.recent.map(recentRow).join('')}</div>`;
    }

    return `<section class="section"><div class="section-head"><h2>Recent sessions</h2><span class="grow"></span>${hm.recent?.length ? '<button class="link" data-action="go" data-view="sessions">View all</button>' : ''}</div>${body}</section>`;
}

function recentRow(x) {
    const project = projectName(x.project);
    const bits = [project ? esc(project) : null, x.at ? esc(ago(x.at)) : null, Number(x.prompts) ? plural(Number(x.prompts), 'prompt') : null].filter(Boolean);

    return `<button class="home-row" data-action="home-open" data-id="${esc(x.id)}" title="Open this session">${mark(x.agent, 'sm')}<span class="grow home-title"${titleHint(bestTitle(x)) ? ` title="${esc(titleHint(bestTitle(x)))}"` : ''}>${esc(bestTitle(x).text)}</span><span class="small muted home-meta">${bits.join(' · ')}</span></button>`;
}

/** The agents in one card, a line each; those not installed folded under one line. */
function agentsHtml(st, agents) {
    const present = st.agents.filter((a) => a.present);
    const absent = st.agents.filter((a) => !a.present);
    const sub = agents.length
        ? `KeepPlain works inside ${agents.length === 1 ? 'it' : 'them'}, also with this window closed.`
        : 'No agent is connected: switch one on so KeepPlain works inside it and keeps the index up to date.';

    return `<section class="section">
        <div class="section-head"><h2>Your agents</h2><span class="small muted">${sub}</span></div>
        <div class="card agent-list">${present.map(agentRow).join('')}
            ${absent.length ? `<details class="agent-more"><summary>${absent.length} more not installed</summary>${absent.map(agentRow).join('')}</details>` : ''}</div>
    </section>`;
}

function agentRow(a) {
    const op = state.agentOp?.agent === a.id ? state.agentOp : null;
    const plugin = a.plugins.find((p) => p.source === 'local') ?? a.plugins[0];
    const busy = Boolean(state.agentOp && !state.agentOp.finished);
    const canSwitch = a.present && a.can_install && (a.managed || !a.connected) && !busy;
    // While it works, the switch stays where the person put it.
    const on = op && !op.finished ? op.target : a.connected;
    const line = op && !op.finished ? '<span class="spinner"></span> Working…' : `${esc(agentLine(a).text)}${a.connected && plugin?.source === 'directory' ? ' · from Claude’s plugin directory' : ''}`;
    const note = a.outdated ? 'An update is ready: switch it off and on to install it.' : (a.notes ?? [])[0];

    return `<div class="agent-row ${a.present ? '' : 'absent'}">
        <div class="row">${mark(a.id, a.present ? '' : 'off')}<span class="name">${esc(a.name)}</span><span class="grow state">${line}</span>
            ${a.present ? `<label class="switch" title="${on ? 'Disconnect' : 'Connect'} ${esc(a.name)}"><input type="checkbox" aria-label="${esc(a.name)}" data-action="toggle-agent" data-agent="${esc(a.id)}" ${on ? 'checked' : ''} ${canSwitch ? '' : 'disabled'}><span></span></label>` : ''}</div>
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
          ? `${p.why === 'daily_limit' ? 'Today’s share is in' : 'KeepPlain could not be reached'}; the rest go on ${esc(momentText(p.next_at))} or later, when an agent session starts.`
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

/**
 * The last session sent, one line: when, its title and where it stands on the site as the index has it, and a way to
 * it (the session, whose head says what can be done with it; or its draft, when the index does not have it).
 */
function lastSentLine(last) {
    if (!last) return '';
    const known = state.homeSent?.id === last.session_id ? state.homeSent.sent : null;
    const title = known?.build?.title;
    const where = sentState(known)?.label;
    const open = known
        ? `<button class="link" data-action="home-open" data-id="${esc(last.session_id)}">Open it</button>`
        : last.url ? `<button class="link" data-action="open" data-url="${esc(last.url)}">Open draft</button>` : '';

    return `<p class="home-sent small muted">${icon('send', 'sm')}<span class="grow">Last sent to ${esc(siteHost())} ${esc(ago(last.at))}: ${esc(title || `a ${agentName(last.agent ?? 'claude-code')} session`)}${where ? ` · ${esc(where)}` : ''}. ${open} <button class="link" data-action="go" data-view="sessions">Every sent session is marked in Sessions</button></span></p>`;
}

function footHtml() {
    const st = state.local?.status;
    const space = st?.built && !state.local.problem ? `The index takes ${esc(size(st.bytes))} on this computer. <button class="link" data-action="st-open">Storage</button> · ` : '';

    return `<p class="foot">${icon('shield', 'sm')}<span>${space}<button class="link" data-action="set-go" data-id="network">What leaves this computer</button> · <button class="link" data-action="open" data-url="${esc(state.status?.what_leaves ?? 'https://keepplain.com/plugins#what-leaves-your-machine')}">Read more on ${esc(siteHost())}</button></span></p>`;
}

/* ---------- actions ---------- */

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
keepElement('home-find', findField());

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
        loadHome();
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
            'home-tile': (el) => go(el.dataset.view),
            'home-inbox': () => openInbox(),
            'home-wait': (el) => (el.dataset.wait === 'doubts' ? openDoubts() : openInbox()),
            'home-open': (el) => openSession(el.dataset.id, { back: 'home' }),
            'home-reload': () => loadHome(),
        },
        change: { 'toggle-agent': (el) => toggleAgent(el.dataset.agent, el.checked) },
    },
});
