// Settings (Дополнение 19): sections with the page's own list of them. Sending sessions (the one dictionary of
// send-words.js), what new sessions get (rules from the site, the sharing suggestion), everything that leaves this
// computer in one list (settings-view.js outgoingRows: each row's switch is the one of its own screen), words to hide,
// prices, storage, the app and its updates, and disconnecting with what it does and does not. Each setting says when it
// applies, as the program reads it. Its state is state.settings.
import { ago, alertHtml, esc, plural } from '../lib/html.js';
import { call, connectedAgents, freshWizard, friendly, loadStatus, render, serve, siteHost, state, toast, updateLine } from '../core.js';
import { serves } from '../parts/local-index.js';
import { shareSwitchHtml } from '../limits.js';
import { loadPrices, pricesNow, pricesSettingsHtml } from '../parts/prices.js';
import { loadPreview, loadUsage, usageSettingsHtml } from '../parts/usage.js';
import { SEND_MODES, modeOf } from '../send-words.js';
import { APPLIES, SECTIONS, disconnectWords, outgoingRows, rulesLine, splitWords, trialLines } from '../settings-view.js';
import { go, registerActions, registerScreen } from '../shell.js';
import { openModal } from '../parts/modal.js';
import { ensureLimitsStatus } from './limits.js';
import { openInbox } from './memory.js';
import { loadStorage, storageCard } from './storage.js';

state.settings = { busy: null, input: '', at: null, on: 'sending', rules: null, trial: { open: false, text: '', result: null, busy: false, error: null } };
const set = state.settings;

/** The choices the program takes from here (`keepplain auto` off, on, team); "When you push" is set in a terminal. */
const CHOICES = [
    { mode: 'off', text: 'No session is sent by itself. A session goes only when you send it from Sessions (⋯ → Send…), after you saw what goes.', tag: 'Default' },
    { mode: 'on', text: 'Each session goes as you work, to your private drafts or your team’s space. Secrets and your hidden words are replaced first; nothing is published.' },
    { mode: 'team', text: 'Only sessions in repositories of teams that ask for it go, to the team. Everything else stays here.' },
];

/** Settings at one of its sections (Home's line, "What leaves this computer" anywhere in the app). */
export function openSettingsAt(section) {
    set.at = section;
    go('settings');
}

async function checkUpdates() {
    state.updateAsked = true;
    state.update = await call('checkUpdates');
    render();
}

const applies = (key) => `<p class="small faint m0 set-applies">${esc(APPLIES[key])}</p>`;

function sendingHtml(agents) {
    const mode = agents.length ? modeOf(agents) : null;

    return `<div class="card" id="set-sending">
        <h2>Sending sessions</h2>
        <p class="small muted">${state.local?.status?.enabled && !state.local.problem ? 'Your sessions are indexed and kept on this computer either way.' : 'Your sessions stay on this computer either way; this says only whether they also go to the cloud.'}</p>
        ${agents.length ? '' : '<p class="small muted">Connect an agent on Home first.</p>'}
        ${CHOICES.map((c) => `<label class="option"><input type="radio" name="auto" value="${c.mode}" data-action="auto" ${mode === c.mode ? 'checked' : ''} ${!agents.length || set.busy ? 'disabled' : ''}>
            <span class="grow"><strong>${esc(SEND_MODES[c.mode].title)}</strong> ${c.tag ? `<span class="badge accent">${c.tag}</span>` : ''}<div class="small muted">${esc(c.text)}</div></span></label>`).join('')}
        ${mode === 'push' ? `<p class="small muted mt-s">Right now: ${esc(SEND_MODES.push.title)} (set from the terminal): a session goes when you push its commits, from repositories where KeepPlain put its git hooks.</p>` : ''}
        ${mode === 'mixed' ? '<p class="small muted mt-s">Right now it differs per agent. Picking one applies it to all.</p>' : ''}
        ${applies('auto')}
    </div>`;
}

function inSessionsHtml(st) {
    const waiting = Number(state.memory?.counts?.site_waiting ?? 0);

    return `<div class="card" id="set-in-sessions">
        <h2>In your sessions</h2>
        <div class="setting mt-s"><div class="grow"><strong>Get my rules from ${esc(siteHost())}</strong>
            <div class="small muted">The coding rules you keep there for this kind of project come into Memory for you to review; those you accept reach new sessions. Off, none are fetched; the ones you accepted stay in Memory. No code is sent to pick them.</div>
            ${set.rules && rulesLine(set.rules, ago) ? `<div class="small muted m0 set-rules-now">${esc(rulesLine(set.rules, ago))}</div>` : ''}
            <div class="small m0">${waiting ? `<button class="link" data-action="set-inbox">${plural(waiting, 'rule')} from the site wait for you in Memory</button>` : '<span class="faint">No rule from the site waits in Memory now.</span>'}</div>
            ${applies('rules')}</div>
            <label class="switch"><input type="checkbox" aria-label="Get my rules from the site" data-action="rules" ${st.rules ? 'checked' : ''} ${set.busy ? 'disabled' : ''}><span></span></label></div>
        <div class="setting"><div class="grow"><strong>Suggest sharing helpful sessions</strong>
            <div class="small muted">When a session used ideas from the library and changed code, your agent says once how to share yours. It never sends anything itself.</div>
            ${applies('nudge')}</div>
            <label class="switch"><input type="checkbox" aria-label="Suggest sharing" data-action="nudge" ${st.nudge ? 'checked' : ''} ${set.busy ? 'disabled' : ''}><span></span></label></div>
    </div>`;
}

/** Everything that leaves this computer, a row each, and the usage report's own card under it. */
function outgoingHtml(st, agents) {
    const ls = state.limits?.status ?? null;
    const rows = outgoingRows({
        agents, site: siteHost(), signedIn: Boolean(st.signed_in), user: st.account?.username ?? null,
        usage: state.usage?.status ? Boolean(state.usage.status.on) : null,
        limitsShare: ls ? Boolean(ls.share?.on) : null,
        pricesOnline: state.prices?.answer ? Boolean(state.prices.answer.online) : pricesNow()?.online ?? null,
        updates: ['off', 'store'].includes(state.update?.state) ? 'off' : 'on',
        rules: Boolean(st.rules),
    });
    const control = (r) => {
        const c = r.control;
        if (c.kind === 'switch') return shareSwitchHtml(ls, { signedIn: Boolean(st.signed_in), busy: Boolean(state.limits?.busy), label: c.label });
        if (c.kind === 'section') return `<button class="link small" data-action="set-go" data-id="${c.section}">${esc(c.label)}</button>`;
        return c.label ? `<span class="small faint">${esc(c.label)}</span>` : '';
    };
    const show = (r) => (!r.show ? '' : r.show.kind === 'usage'
        ? `<button class="link small" data-action="usage-show" aria-expanded="${Boolean(state.usage?.open)}">${esc(r.show.label)}</button>`
        : `<button class="link small" data-action="go" data-view="${r.show.view}">${esc(r.show.label)}</button>`);
    const tone = (s) => (['Off', 'Signed out'].includes(s) ? 'off' : ['On', 'Signed in', 'Every session', 'Only your teams’', 'On push', 'Differs per agent'].includes(s) ? 'on' : '');

    return `<div class="card" id="set-outgoing">
        <h2>What leaves this computer</h2>
        <p class="small muted">Everything KeepPlain sends over the network, and what it asks for. Nothing else goes. <button class="link" data-action="open" data-url="${esc(st.what_leaves ?? 'https://keepplain.com/plugins#what-leaves-your-machine')}">Read more on ${esc(siteHost())}</button></p>
        <div class="out-list" role="list">${rows.map((r) => `<div class="out-row" role="listitem" data-out="${r.id}">
            <div class="out-main"><strong>${esc(r.what)}</strong><span class="out-state ${tone(r.state)}">${esc(r.state)}</span></div>
            <div class="small muted">${r.incoming ? 'Comes from' : 'Goes to'} ${esc(r.to)}. ${esc(r.carries)}</div>
            <div class="out-ways">${control(r)}${show(r)}</div>
        </div>`).join('')}</div>
    </div>
    ${usageSettingsHtml()}`;
}

function wordsHtml(st) {
    const words = st.privacy.words;
    const more = splitWords(set.input, words).length;

    return `<div class="card" id="set-words">
        <h2>Always hide these words</h2>
        <p class="small muted">Client names, internal services, anything private: replaced before a session leaves this computer, as secrets are. It lowers the risk; it cannot promise that every sensitive thing is found.</p>
        ${st.privacy.error ? alertHtml('bad', st.privacy.error) : ''}
        ${words.length ? `<div class="words">${words.map((w) => `<span class="word">${esc(w)}<button title="Remove" aria-label="Remove ${esc(w)}" data-action="remove-word" data-word="${esc(w)}">×</button></span>`).join('')}</div>` : '<p class="small faint">No words yet.</p>'}
        <div class="words-add"><label class="sr" for="word-input">Words to hide</label>
            <textarea id="word-input" class="text" rows="2" data-action="word-input" placeholder="Add words: one per line, or several with commas" ${set.busy === 'words' ? 'disabled' : ''} spellcheck="false">${esc(set.input)}</textarea>
            <button class="btn" data-action="add-words" ${set.busy === 'words' || !more ? 'disabled' : ''}>${set.busy === 'words' ? '<span class="spinner"></span> ' : ''}${more > 1 ? `Add ${more}` : 'Add'}</button></div>
        ${trialHtml()}
        ${applies('words')}
    </div>`;
}

/**
 * "Try it on a text": a text pasted here, as the privacy check a session gets leaves it (privacy.check: the secrets,
 * these words, the user name, home folders), and what it found by kind, never a value. Nothing is written or sent.
 */
function trialHtml() {
    if (!serves('privacy.check')) return '';
    const t = set.trial;
    if (!t.open) return '<button class="link small set-try-open" data-action="try-open">Try it on a text</button>';
    const r = t.result;

    return `<div class="set-try">
        <label class="field-label" for="try-input">Try it on a text</label>
        <textarea id="try-input" class="text" rows="4" data-action="try-input" placeholder="Paste a text to see what the check hides in it" spellcheck="false">${esc(t.text)}</textarea>
        <div class="row"><button class="btn sm" data-action="try-check" ${t.busy || !t.text.trim() ? 'disabled' : ''}>${t.busy ? '<span class="spinner"></span> ' : ''}Check it</button><span class="small muted">Checked on this computer: nothing is written, kept or sent.</span></div>
        ${t.error ? alertHtml('bad', t.error) : ''}
        ${r ? `<pre class="set-try-out">${esc(r.text)}</pre><ul class="small set-try-found">${trialLines(r).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
    </div>`;
}

/** The text tried, through the privacy check the program runs on a session (privacy.check). */
async function tryText() {
    const t = set.trial;
    if (t.busy || !t.text.trim()) return;
    Object.assign(t, { busy: true, error: null });
    render();
    const r = await serve('privacy.check', { text: t.text.slice(0, 200_000) });
    Object.assign(t, { busy: false, result: r.ok ? r.result : null, error: r.ok ? null : r.error || 'KeepPlain did not answer.' });
    render();
}

/** What the site's rules brought, as the last fetch kept it (rules.status). */
async function loadRules() {
    if (!serves('rules.status')) return;
    const r = await serve('rules.status');
    if (r.ok) {
        set.rules = r.result;
        render();
    }
}

function aboutHtml(st) {
    return `<div class="card" id="set-about">
        <div class="setting"><div class="grow"><h2>KeepPlain ${esc(state.init?.app ?? '')}</h2>
            <div class="small muted">${esc(updateLine(state.update)) || 'Updates are checked when the app starts and every six hours, and install when you restart it.'}</div></div>
            ${state.update.state === 'ready'
                ? '<button class="btn primary" data-action="install-update">Restart to update</button>'
                : `<button class="btn" data-action="check-updates" ${['off', 'store', 'checking', 'downloading'].includes(state.update.state) ? 'disabled' : ''}>${state.update.state === 'checking' ? '<span class="spinner"></span> Checking…' : 'Check for updates'}</button>`}</div>
        <p class="small faint mt-s m0">Command line ${esc(st.version)} · ${esc(siteHost())} · <button class="link" data-action="set-go" data-id="outgoing">What leaves this computer</button> · <button class="link" data-action="open" data-url="${esc(st.what_leaves ?? '')}">Read more on ${esc(siteHost())}</button></p>
    </div>`;
}

function viewSettings() {
    const st = state.status;
    if (!st) return `<div class="page">${alertHtml('bad', state.statusError) || '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const agents = connectedAgents();
    const nav = `<nav class="set-nav" aria-label="Sections of Settings"><ul>${SECTIONS.map((s) => `<li><button class="${set.on === s.id ? 'on' : ''}" data-action="set-go" data-id="${s.id}" ${set.on === s.id ? 'aria-current="true"' : ''}>${esc(s.title)}</button></li>`).join('')}</ul></nav>`;

    return `<div class="page set-page">
        <header class="page-head"><div class="grow"><h1>Settings</h1><p class="sub">These apply on this computer.</p></div></header>
        <div class="set-layout">${nav}
        <div class="set-main">
        <div class="set-list">${sendingHtml(agents)}${inSessionsHtml(st)}</div>
        <div class="set-list">${outgoingHtml(st, agents)}</div>
        <div class="set-list">${wordsHtml(st)}</div>
        <div class="set-list" id="set-prices">${pricesSettingsHtml()}</div>
        <div class="set-list" id="set-storage">${storageCard()}</div>
        <div class="set-list">${aboutHtml(st)}
            <div class="card" id="set-disconnect">
                <div class="setting"><div class="grow"><h2>Disconnect this computer</h2>
                    <div class="small muted">Takes KeepPlain out of your agents and signs out here. What stays on this computer and on the site is said before anything happens.</div></div>
                    <button class="btn danger" data-action="disconnect" ${set.busy ? 'disabled' : ''}>${set.busy === 'disconnect' ? '<span class="spinner"></span> Disconnecting…' : 'Disconnect…'}</button></div>
            </div>
        </div>
        </div></div>
    </div>`;
}

/** The page at a section: scrolled to it, the list's item marked. */
function goTo(id) {
    set.on = id;
    render();
    document.getElementById(`set-${id}`)?.scrollIntoView({ block: 'start' });
}

async function setting(name, work, done) {
    set.busy = name;
    render();
    const r = await work();
    set.busy = null;
    await loadStatus({ quiet: true });
    toast(r.ok ? done : friendly(r.error, r.code), r.ok ? '' : 'bad');

    return r;
}

function saveWords(words) {
    return setting('words', () => call('setWords', { words }), 'Saved');
}

/** Disconnect, after the app's own window said what happens and what stays (settings-view.js disconnectWords). */
function disconnect() {
    const w = disconnectWords(siteHost());
    const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    openModal({
        id: 'disconnect', title: w.title, yes: w.yes, danger: true,
        body: `<h3 class="field-label">What happens</h3>${list(w.happens)}<h3 class="field-label">What stays</h3>${list(w.stays)}`,
        onYes: () => disconnectNow(),
    });
}

async function disconnectNow() {
    const r = await setting('disconnect', () => call('disconnect', {}, () => {}), 'Disconnected');
    if (r.ok) {
        // Every field the welcome reads, as it starts (a wizard without them left the welcome undrawn).
        state.wizard = freshWizard();
        state.account = null;
        state.cloud.saved = undefined;
        state.view = 'welcome';
        render();
    }
}

registerScreen({
    id: 'settings',
    nav: { label: 'Settings', icon: 'gear' },
    view: viewSettings,
    // The storage card's sizes, whether the usage reports are on (read again: the terminal may have changed it), the
    // prices' table and the plan limits' sharing (each its own screen's state, shown here as it is).
    enter: () => {
        loadStorage({ quiet: true });
        loadUsage().then(() => (state.usage.open ? loadPreview() : null));
        loadPrices();
        ensureLimitsStatus();
        loadRules();
        if (set.at) {
            const at = set.at;
            set.at = null;
            requestAnimationFrame(() => goTo(at));
        }
    },
    actions: {
        click: {
            'remove-word': (el) => saveWords(state.status.privacy.words.filter((w) => w !== el.dataset.word)),
            'add-words': () => {
                const more = splitWords(set.input, state.status.privacy.words);
                if (!more.length) return;
                set.input = '';
                saveWords([...state.status.privacy.words, ...more]);
            },
            disconnect: () => disconnect(),
            'check-updates': () => checkUpdates(),
            'set-inbox': () => openInbox(),
            'try-open': () => {
                set.trial.open = true;
                render();
                document.getElementById('try-input')?.focus();
            },
            'try-check': () => tryText(),
        },
        change: {
            auto: (el) => setting('auto', () => call('setAuto', { mode: el.value, agents: connectedAgents().map((a) => a.id) }), 'Saved'),
            rules: (el) => setting('rules', () => call('setRules', { on: el.checked }), el.checked ? 'Rules from the site: on' : 'Rules from the site: off').then(() => loadRules()),
            nudge: (el) => setting('nudge', () => call('setNudge', { on: el.checked }), 'Saved'),
        },
        input: {
            'try-input': (el) => {
                set.trial.text = el.value;
                const b = document.querySelector('[data-action="try-check"]');
                if (b && !set.trial.busy) b.disabled = !el.value.trim();
            },
            'word-input': (el) => {
                set.input = el.value;
                // The button's count follows what is typed, without drawing the field again.
                const n = splitWords(el.value, state.status.privacy.words).length;
                const b = document.querySelector('[data-action="add-words"]');
                if (b) {
                    b.disabled = !n;
                    b.textContent = n > 1 ? `Add ${n}` : 'Add';
                }
            },
        },
        keydown: {
            'word-input': (el, event) => {
                // Ctrl+Enter adds; Enter alone is a new line (a word per line).
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    document.querySelector('[data-action="add-words"]')?.click();
                }
            },
        },
    },
});

// The page's list follows the scroll: the section at the top is marked.
document.addEventListener('scroll', (event) => {
    if (state.view !== 'settings' || !event.target.classList?.contains('main')) return;
    const top = event.target.getBoundingClientRect().top + 80;
    let on = SECTIONS[0].id;
    for (const s of SECTIONS) {
        const el = document.getElementById(`set-${s.id}`);
        if (el && el.getBoundingClientRect().top <= top) on = s.id;
    }
    if (on === set.on) return;
    set.on = on;
    for (const b of document.querySelectorAll('.set-nav button')) {
        b.classList.toggle('on', b.dataset.id === on);
        if (b.dataset.id === on) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
    }
}, true);

registerActions({
    click: {
        'set-go': (el) => (state.view === 'settings' ? goTo(el.dataset.id) : openSettingsAt(el.dataset.id)),
    },
});
