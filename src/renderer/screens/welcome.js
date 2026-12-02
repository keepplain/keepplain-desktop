// The welcome: sign in with the browser, add KeepPlain to the agents (which also turns on the index of their sessions on
// this computer and starts reading them, in the background), and whether the sessions also go to the cloud (no, unless
// the person says so). Three steps, one at a time, drawn without the sidebar. Indexing has no step of its own: nothing
// waits on it, and the sidebar shows how far it is once the person is in the app. A person who signed in and connected
// their agents before never sees the welcome (app.js, firstScreen); one signed in who has not is not signed in again
// (getStarted), so the steps after the sign-in, all on this computer, work with no network too. Its state is state.wizard (core.js; Home's sign-in
// uses it too); the index's is state.local (parts/local-index.js), the cloud answer's state.cloud (parts/cloud.js).
import { alertHtml, brand, esc, icon, mark } from '../lib/html.js';
import { call, checkAccount, connectedAgents, friendly, loadStatus, render, siteHost, state } from '../core.js';
import { agentSteps, onAgentEvent, outcomesHtml, todo } from '../parts/agent-steps.js';
import { answerCloud, cloudOptionsHtml, resetCloudChoice } from '../parts/cloud.js';
import { indexBrief, startLocal } from '../parts/local-index.js';
import { WELCOME_STEPS, agentOutcomes, comparisonHtml, welcomePromise, welcomeSteps } from '../setup.js';
import { takeLinks } from '../blame-link.js';
import { go, registerScreen } from '../shell.js';


async function getStarted() {
    const w = state.wizard;
    if (w.phase === 'login' || w.phase === 'connect' || w.checking) return;
    // Signed in already (the program keeps the sign-in): not again. Its sign-in is asked after as Home asks it
    // (checkAccount): only the site's no means it expired; a site not reached says nothing of it, and connecting the
    // agents, indexing and the cloud answer are all on this computer.
    if (state.status?.signed_in) {
        Object.assign(w, { checking: true, loginError: null, error: null });
        render();
        await checkAccount();
        w.checking = false;
        if (state.status?.signed_in && state.account && !state.account.expired) {
            w.username = state.account.username ?? state.status.account?.username ?? null;
            return connectAgents();
        }
    }
    Object.assign(w, { phase: 'login', login: null, loginError: null, agents: [], error: null, done: null });
    render();

    const signed = await call('login', {}, (e) => {
        if (e.event === 'opened') {
            w.login = e;
            render();
        }
    });
    if (!signed.ok) {
        w.phase = 'idle';
        w.loginError = signed.cancelled ? null : friendly(signed.error, signed.code);
        return render();
    }
    w.username = signed.events.find((e) => e.event === 'connected')?.username;
    await connectAgents();
}

/** The second step: enable for every agent found. Again after it connected none: the sign-in stays as it is. */
async function connectAgents() {
    const w = state.wizard;
    const agents = (state.status?.agents ?? []).filter((a) => a.present).map((a) => a.id);
    if (!agents.length) {
        w.phase = 'idle';
        w.error = 'No coding agent was found on this computer. Install Claude Code, Codex, Cursor, Pi or Antigravity, then try again.';
        return render();
    }
    Object.assign(w, { phase: 'connect', asked: agents, agents: [], error: null, done: null });
    render();
    // Nothing of the past is sent from here: whether sessions go to the cloud is the last step's question.
    const r = await call('connect', { agents, importPast: false }, (e) => onAgentEvent(e, w.agents));
    if (!r.ok) w.error = friendly(r.error, r.code);
    else w.done = r.events.at(-1) ?? null;
    await loadStatus({ quiet: true });
    // With an agent connected: its sessions are indexed here from now on (the button said so), and the last question.
    if (!w.error && connectedAgents().length) {
        w.phase = 'cloud';
        resetCloudChoice();
        render();
        document.querySelector('.welcome')?.scrollTo(0, 0);
        startLocal({ connecting: true });
        return;
    }
    // With none, the welcome says what each agent said, and offers to try again or to go on without them.
    w.phase = 'done';
    render();
}

/**
 * On without a connected agent: the index of this computer's sessions turned on and read all the same (it reads the
 * agents' own files, and with it on the app opens on Home next time: setup.js, firstScreen), then Home. The cloud
 * question waits until an agent is connected (Home asks it then): sessions go to the cloud from the agent's plugin.
 */
function goOnWithout() {
    startLocal({ connecting: true });
    state.wizard = { ...state.wizard, phase: 'idle', back: false };
    go('home');
    // An address from an editor that waited on the welcome opens now.
    takeLinks(call);
}

/** The answer, kept; then the app. */
async function finish() {
    if (!(await answerCloud())) return;
    state.wizard = { ...state.wizard, phase: 'idle', back: false };
    go('home');
    takeLinks(call);
}

function stepperHtml(w) {
    const s = welcomeSteps(w);
    const at = s.findIndex((x) => x === 'current' || x === 'failed');

    return `<div class="stepper-wrap"><p class="eyebrow">Step ${at + 1} of ${WELCOME_STEPS.length}</p>
        <ol class="stepper">${WELCOME_STEPS.map((label, i) => `<li class="${s[i]}" ${s[i] === 'current' ? 'aria-current="step"' : ''}><span class="dot">${s[i] === 'done' ? icon('check', 'sm') : i + 1}</span><span>${label}</span></li>`).join('')}</ol></div>`;
}

function introHtml(w) {
    const agents = state.status?.agents ?? [];
    const found = agents.filter((a) => a.present);
    const busy = w.phase === 'login' || Boolean(w.checking);
    // Signed in already: Get started does not sign in again (getStarted).
    const who = state.status?.signed_in ? (state.status.account?.username ?? null) : null;
    const names = found.map((a) => esc(a.name)).join(', ');
    // Still looking for the agents: nothing is said of what is missing until the search is done. A search that failed
    // is no search going on: its error is said, with a way to look again.
    const searching = !state.statusError && (!state.status || (state.loading && !agents.length));
    const none = welcomePromise({ searching, found, statusError: state.statusError });

    return `<h1>Welcome to KeepPlain</h1>
        <p class="lead">Your agents’ past work and what they learned, searchable on this computer.</p>
        <div class="field-label">Agents on this computer</div>
        ${
            searching
                ? '<p class="muted small"><span class="spinner"></span> Looking on this computer…</p>'
                : `<div class="chips">${agents.map((a) => `<span class="chip ${a.present ? '' : 'off'}">${mark(a.id, `sm ${a.present ? '' : 'off'}`)}${esc(a.name)}${a.present ? '' : ' · not installed'}</span>`).join('')}</div>`
        }
        ${state.statusError ? `<div class="alert bad">${icon('alert', 'sm')}<div class="grow">${esc(state.statusError)}</div><button class="btn sm" data-action="welcome-look-again" ${state.loading ? 'disabled' : ''}>${state.loading ? '<span class="spinner"></span> Looking…' : 'Look again'}</button></div>` : ''}${alertHtml('bad', w.error)}
        <div class="step-actions">
            <button class="btn primary lg" data-action="get-started" ${busy || state.loading || !found.length ? 'disabled' : ''}>${w.checking ? '<span class="spinner"></span> ' : ''}${w.error ? 'Try again' : 'Get started'}${w.checking ? '' : icon('arrow', 'sm')}</button>
        </div>
        ${found.length ? `<p class="promise">${icon('lock', 'sm')}<span>${state.status?.signed_in ? `${who ? `Signed in as <strong>@${esc(who)}</strong>` : 'You are signed in'}: adds` : 'Signs you in with your browser, adds'} KeepPlain to ${names}, and indexes their sessions <strong>on this computer</strong>. The sessions are not sent.</span></p>` : none ? `<p class="promise">${icon('lock', 'sm')}<span>${esc(none)}</span></p>` : ''}`;
}

function loginHtml(w) {
    // A sign-in that failed: on its own step's page (the stepper marks Sign in), its words and Try again.
    if (w.phase === 'idle') {
        return `<h1>Sign in with your browser</h1>
            ${alertHtml('bad', w.loginError)}
            <div class="step-actions"><button class="btn primary lg" data-action="get-started" ${state.loading ? 'disabled' : ''}>Try again${icon('arrow', 'sm')}</button></div>
            <p class="promise">${icon('shield', 'sm')}<span>No password is typed here.</span></p>`;
    }
    if (!w.login) return `<h1>Sign in with your browser</h1><p class="lead"><span class="spinner"></span> Opening your browser…</p>`;

    return `<h1>Sign in with your browser</h1>
        <p class="lead">Your browser opened ${esc(siteHost())}. Check that it shows this code, then press <strong>Connect</strong> there.</p>
        <div class="code-box"><span class="code">${esc(w.login.user_code)}</span><span class="small muted"><span class="spinner"></span> Waiting for you to press Connect…</span></div>
        <div class="step-actions"><button class="btn" data-action="open" data-url="${esc(w.login.url)}">Open the page again${icon('out', 'sm')}</button><button class="btn ghost" data-action="cancel-login">Cancel</button></div>
        <p class="promise">${icon('shield', 'sm')}<span>No password is typed here.</span></p>`;
}

function connectHtml(w) {
    if (w.phase === 'done') return notConnectedHtml(w);

    return `<h1>Connecting your agents</h1>
        <p class="lead">Signed in as <strong>@${esc(w.username ?? '')}</strong>. KeepPlain is added to each agent as a small plugin.</p>
        ${w.agents.length ? agentSteps(w.agents) : '<p class="muted small"><span class="spinner"></span> Starting…</p>'}
        <p class="promise">${icon('disk', 'sm')}<span>Next, their sessions are indexed on this computer. They are not sent.</span></p>`;
}

/**
 * No agent connected: what the program said of each (a step that failed, or a note: one it cannot add from here, say
 * its command is not in PATH, has no step at all), what works without them and what does not, and the two ways on.
 */
function notConnectedHtml(w) {
    const outcomes = agentOutcomes(w.asked ?? [], w.agents, w.done, state.status?.agents ?? []);
    const general = (w.done?.notes ?? []).filter((n) => !outcomes.some((o) => n.startsWith(`${o.name}: `)) && !/^Not signed in/.test(n));
    const line = (ok, text) => `<li class="${ok ? 'done' : 'failed'}"><span class="ico">${icon(ok ? 'check' : 'x', 'sm')}</span><div class="grow">${text}</div></li>`;

    return `<h1>Your agents are not connected yet</h1>
        <p class="lead">${w.error ? 'KeepPlain could not be added to them.' : 'KeepPlain could not be added to any of them from here. What each one said is below.'}</p>
        ${alertHtml('bad', w.error)}
        ${w.error ? '' : outcomesHtml(outcomes)}
        ${general.map((n) => `<p class="small muted">${esc(n)}</p>`).join('')}
        <div class="without">
            <h2>You can go on without them</h2>
            <ul class="mini">
                ${line(true, 'Their sessions are still indexed on this computer: KeepPlain reads the files your agents keep. Sessions, Tasks, Search and Statistics work. None of them is sent.')}
                ${line(false, 'Your memory and your rules do not reach your agents, and they cannot look up your past work: KeepPlain’s plugin in the agent is what does that.')}
                ${line(false, 'New sessions are not added by themselves as an agent finishes them: index again from Home.')}
                ${line(false, 'Whether sessions also go to the cloud is asked once an agent is connected: its plugin is what sends them.')}
            </ul>
            <p class="small muted">Connect an agent any time from Home, once it can be added (the steps above say how).</p>
        </div>
        <div class="step-actions"><button class="btn primary lg" data-action="go-on-without">Go on without them${icon('arrow', 'sm')}</button>
            <button class="btn lg" data-action="connect-again">Try again</button></div>`;
}

function cloudHtml(w) {
    const c = state.cloud;
    const steps = todo(w.done);

    return `<h1>Send your sessions to the cloud too?</h1>
        <p class="lead">Everything works on this computer without it. You can change this any time in Settings.</p>
        <p class="ix-brief">${/indexed on this computer\.$/.test(indexBrief()) ? icon('check', 'sm') : '<span class="spinner"></span>'}<span>${esc(indexBrief())}</span></p>
        ${cloudOptionsHtml()}
        ${comparisonHtml()}
        ${alertHtml('bad', c.error)}
        <div class="step-actions"><button class="btn primary lg" data-action="cloud-answer" ${c.busy || !c.choice ? 'disabled' : ''}>${c.busy ? '<span class="spinner"></span> Saving…' : 'Continue'}${c.busy ? '' : icon('arrow', 'sm')}</button>
            <span class="small muted">Not sure? <button class="link" data-action="cloud-try" ${c.busy ? 'disabled' : ''}>Send one session you pick</button> and look at it on the site first.</span></div>
        ${steps.length ? `<div class="alert warn todo">${icon('alert', 'sm')}<div class="grow"><strong>${steps.length === 1 ? 'One thing to do in your agents' : `${steps.length} things to do in your agents`}</strong><ul>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : ''}`;
}

function viewWelcome() {
    const w = state.wizard;
    if (state.init?.cliError) {
        return `<div class="welcome"><div class="welcome-card"><div class="welcome-top">${brand(24)}</div><div class="card step-card">
            <h1>KeepPlain could not start</h1>${alertHtml('bad', state.init.cliError)}<p class="muted small">Reinstalling the app usually fixes this.</p></div></div></div>`;
    }
    const body = w.phase === 'idle' && w.loginError ? loginHtml : ({ idle: introHtml, login: loginHtml, connect: connectHtml, done: connectHtml, cloud: cloudHtml }[w.phase] ?? introHtml);

    return `<div class="welcome"><div class="welcome-card ${w.phase === 'cloud' ? 'wide' : ''}">
        <div class="welcome-top">${brand(24)}</div>
        ${stepperHtml(w)}
        <div class="card step-card">${body(w)}</div>
        ${state.update.state === 'ready' ? `<div class="alert ok">${icon('download', 'sm')}<div class="grow">KeepPlain ${esc(state.update.version)} is ready. <button class="link" data-action="install-update">Restart to update</button></div></div>` : ''}
        <p class="foot">${icon('shield', 'sm')}<span>Nothing is sent while setting up. <button class="link" data-action="open" data-url="${esc(state.status?.what_leaves ?? 'https://keepplain.com/plugins#what-leaves-your-machine')}">What leaves your computer</button></span></p>
    </div></div>`;
}

registerScreen({
    id: 'welcome',
    frame: false,
    view: viewWelcome,
    actions: {
        click: {
            'get-started': getStarted,
            'welcome-look-again': () => loadStatus(),
            'cloud-answer': finish,
            'connect-again': connectAgents,
            'go-on-without': goOnWithout,
            // Sessions first, the question later: it stays unanswered, and Home asks it once more.
            'cloud-try': () => {
                state.wizard = { ...state.wizard, phase: 'idle', back: false };
                go('sessions');
            },
        },
    },
});
