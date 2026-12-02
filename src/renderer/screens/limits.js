// Plan limits: what a percent of the Claude or ChatGPT plan is worth, measured on this computer (`keepplain limits`).
// The numbers and bars are drawn by ../limits.js. Its state is state.limits.
import { alertHtml, esc, icon, plural, LOCALE } from '../lib/html.js';
import { dayText } from '../lib/dates.js';
import { AGENT_NAMES, nowHtml, planName, shareHtml, windowHtml } from '../limits.js';
import { call, friendly, render, state, toast } from '../core.js';
import { registerScreen } from '../shell.js';
import { signInHtml } from '../parts/signin.js';

/** `keepplain limits status --json`, then `limits fit --json` (it reads the transcripts). */
state.limits = { agent: 'claude', status: null, fit: null, loading: false, fitting: false, error: null, busy: false, how: {} };

const NEWER_CLI = 'This needs a newer KeepPlain command line. Restart the app after it updates, or run keepplain update.';
const limitsError = (r) => (/Unknown command "limits"|keepplain limits install \| status|share \[on/.test(r.error ?? '') ? NEWER_CLI : friendly(r.error, r.code));

/** What has been recorded, then the fit of it: the fit reads every transcript since the first sample, so it comes second. */
async function loadLimits() {
    const l = state.limits;
    const { agent } = l;
    Object.assign(l, { loading: true, error: null });
    render();
    const r = await call('limitsStatus', { agent });
    // The other agent was picked meanwhile: its own load shows.
    if (l.agent !== agent) return;
    l.loading = false;
    l.status = r.ok ? r.result : l.status;
    l.error = r.ok ? null : limitsError(r);
    render();
    if (!r.ok || !r.result?.installed || !r.result.samples) return;
    l.fitting = true;
    render();
    const f = await call('limitsFit', { agent });
    if (l.agent !== agent) return;
    l.fitting = false;
    l.fit = f.ok ? f.result : l.fit;
    if (!f.ok) l.error = limitsError(f);
    render();
}

async function installLimits() {
    const l = state.limits;
    l.busy = true;
    render();
    const r = await call('limitsInstall');
    l.busy = false;
    if (!r.ok) toast(limitsError(r), 'bad');
    else toast('Recording. Numbers show after a few days of work in Claude Code.');
    loadLimits();
}

async function shareLimits(on) {
    const l = state.limits;
    l.busy = true;
    render();
    const r = await call('limitsShare', { on });
    l.busy = false;
    // A command line from before `limits share` prints its usage line and no JSON: that is no answer.
    if (!r.ok || !r.result) toast(r.ok ? NEWER_CLI : limitsError(r), 'bad');
    else toast(on ? 'Sent. From now on once a day.' : 'Sending off. What was sent stays on your page until you delete it.');
    const s = await call('limitsStatus', { agent: l.agent });
    if (s.ok) l.status = s.result;
    render();
}

/** The status read once from another screen (Settings' list of what leaves shows the sharing switch). */
export async function ensureLimitsStatus() {
    const l = state.limits;
    if (l.status || l.loading) return;
    const r = await call('limitsStatus', { agent: l.agent });
    if (r.ok && !l.status) l.status = r.result;
    render();
}

/** Claude Code or Codex: each has its own plan, numbers and prices. */
function pickLimitsAgent(agent) {
    const l = state.limits;
    if (!AGENT_NAMES[agent] || l.agent === agent) return;
    Object.assign(l, { agent, status: null, fit: null, fitting: false, loading: false, error: null });
    loadLimits();
}

/** The screen in its page: the same margins as every other screen. */
const page = (html) => `<div class="page">${html}</div>`;

function viewLimits() {
    const l = state.limits;
    const st = l.status;
    const busy = l.loading || l.fitting;
    const codex = l.agent === 'codex';
    const pills = `<div class="pills">${Object.entries(AGENT_NAMES).map(([a, name]) => `<button class="${l.agent === a ? 'on' : ''}" data-action="limits-agent" data-agent="${a}">${name}</button>`).join('')}</div>`;
    const head = `<header class="page-head"><div class="grow"><h1>Plan limits</h1><p class="sub">What a percent of your ${codex ? 'ChatGPT plan in Codex' : 'Claude plan'} is worth, measured on this computer.</p></div>
        <div class="head-actions">${pills}${st?.installed ? `<button class="btn ghost icon" title="Measure again" aria-label="Measure again" data-action="limits-reload" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span><span class="sr">Measuring…</span>' : icon('refresh', 'sm')}</button>` : ''}</div></header>`;
    if (l.error && !st) return page(head + alertHtml('bad', l.error));
    if (!st) return page(`${head}<div class="card loading-card"><span class="spinner"></span><span class="muted">Reading what was recorded…</span></div>`);
    if (!st.installed) {
        return page(`${head}<div class="card"><h2>Measure your plan</h2>
            <p class="small muted">Anthropic publishes no token counts for Pro, Max or Ultra. After every answer Claude Code knows how much of the five-hour and the weekly window is used; KeepPlain keeps that next to the tokens of the same minutes, on this computer, and works out what one percent is worth.</p>
            <p class="small muted">It records in the Claude app through the KeepPlain plugin, and in the terminal through Claude Code's status line (yours keeps showing what it showed). None of it leaves this computer unless you turn on sending.</p>
            <div class="card-foot"><button class="btn primary" data-action="limits-install" ${l.busy ? 'disabled' : ''}>${icon('gauge', 'sm')}Start recording</button></div></div>`);
    }
    const since = st.first ? dayText(st.first, { short: 'auto' }) : null;
    const none = codex ? 'No Codex session of the last four weeks on this computer has its limits yet: work in Codex for a while.' : 'No samples yet: use Claude Code for a while.';
    let body = `${l.error ? alertHtml('bad', l.error) : ''}<div class="card"><div class="row"><div class="grow"><h2 class="m0">${esc(planName(l.agent, st.plan))}</h2>
        <p class="small muted m0">${st.samples ? `${plural(st.samples, 'sample')} since ${esc(since)}${codex ? ', from your Codex sessions' : ''}` : none}</p></div></div>${nowHtml(st, Date.now(), l.fit)}</div>`;
    if (l.fitting && !l.fit) body += `<div class="card row"><span class="spinner"></span><span class="small muted">Reading your ${codex ? 'Codex sessions' : 'Claude Code transcripts'}…</span></div>`;
    else if (l.fit) {
        // Each window the plan has: what it is worth, how good the estimate is, the weights; how, a click away (with
        // the models that have no list price: their tokens count for nothing).
        const card = (title, w, id) => windowHtml(title, w, l.agent, { open: Boolean(l.how[id]), id, unpriced: l.fit.unpriced, share: Boolean(st.share?.on) });
        body += card('Weekly window', l.fit.seven_day, 'seven_day') + card('Five-hour window', l.fit.five_hour, 'five_hour');
        if (l.fit.fiveHourWindowsPerWeek) body += `<p class="small muted">A week holds about <strong>${l.fit.fiveHourWindowsPerWeek.toFixed(1)}</strong> five-hour windows of the same work.</p>`;
    }
    const site = state.status?.site ?? 'https://keepplain.com';
    body += shareHtml(st, { site, signedIn: Boolean(state.status?.signed_in), busy: l.busy, open: Boolean(state.exactOpen?.['limits-share']), signInAsk: signInHtml('limits-share', `The numbers go to your account on ${new URL(site).host}: sign in to send them. Everything above is measured here and works without it.`) });
    body += `<p class="small faint">${codex ? 'OpenAI API list prices are the yardstick, not what the plan costs. Use of this account elsewhere (ChatGPT, Codex cloud, another computer) is left out where a whole step rose by it; while work ran here it cannot be told apart, and a percent then looks cheaper than it is.' : 'Claude API list prices are the yardstick, not what the plan costs. Use of this account elsewhere (claude.ai, another computer) is left out where a whole step rose by it; while work ran here it cannot be told apart, and a percent then looks cheaper than it is.'}</p>`;

    return page(head + body);
}

registerScreen({
    id: 'limits',
    nav: { label: 'Plan limits', icon: 'gauge' },
    view: viewLimits,
    enter() {
        if (!state.limits.loading) loadLimits();
    },
    actions: {
        click: {
            'limits-install': () => installLimits(),
            'limits-reload': () => loadLimits(),
            'limits-agent': (el) => pickLimitsAgent(el.dataset.agent),
            'limits-how': (el) => {
                const l = state.limits;
                l.how[el.dataset.id] = !l.how[el.dataset.id];
                render();
            },
        },
        change: { 'limits-share': (el) => shareLimits(el.checked) },
    },
});
