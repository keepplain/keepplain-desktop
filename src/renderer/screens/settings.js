// Settings: when to send, rules and the sharing suggestion, asking the site for prices (parts/prices.js), the space KeepPlain takes here (its page: screens/storage.js),
// words to hide, the app's version and updates, and disconnecting this computer. Its state is state.settings.
import { alertHtml, esc } from '../lib/html.js';
import { call, connectedAgents, freshWizard, friendly, loadStatus, render, siteHost, state, toast, updateLine } from '../core.js';
import { registerScreen } from '../shell.js';
import { loadPreview, loadUsage, usageSettingsHtml } from '../parts/usage.js';
import { loadPrices, pricesSettingsHtml } from '../parts/prices.js';
import { loadStorage, storageCard } from './storage.js';

state.settings = { busy: null, input: '' };

const SEND_MODES = [
    { mode: 'off', title: 'Ask me each time', text: 'No session leaves until you pick it and press Send.', tag: 'Recommended' },
    { mode: 'on', title: 'Send automatically', text: 'Sessions go to your private drafts as you work, with secrets hidden first. Nothing is published.' },
    { mode: 'team', title: 'Only team projects', text: 'Only sessions in repositories of teams that ask for it go, to the team. Everything else stays here.' },
];

async function checkUpdates() {
    state.updateAsked = true;
    state.update = await call('checkUpdates');
    render();
}

function viewSettings() {
    const st = state.status;
    if (!st) return `<div class="page">${alertHtml('bad', state.statusError) || '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const set = state.settings;
    const agents = connectedAgents();
    const modes = [...new Set(agents.map((a) => a.auto))];
    const mode = modes.length === 1 ? modes[0] : null;

    return `<div class="page">
        <header class="page-head"><div class="grow"><h1>Settings</h1><p class="sub">These apply on this computer.</p></div></header>

        <div class="set-list">

        <div class="card">
            <h2>When to send sessions to the cloud</h2>
            <p class="small muted">${state.local?.status?.enabled && !state.local.problem ? 'Your sessions are indexed and kept on this computer either way.' : 'Your sessions stay on this computer either way; this says only whether they also go to the cloud.'}</p>
            ${agents.length ? '' : '<p class="small muted">Connect an agent on Home first.</p>'}
            ${SEND_MODES.map(
                (c) => `<label class="option"><input type="radio" name="auto" value="${c.mode}" data-action="auto" ${mode === c.mode ? 'checked' : ''} ${!agents.length || set.busy ? 'disabled' : ''}>
                <span class="grow"><strong>${c.title}</strong> ${c.tag ? `<span class="badge accent">${c.tag}</span>` : ''}<div class="small muted">${c.text}</div></span></label>`,
            ).join('')}
            ${mode === 'push' ? '<p class="small muted mt-s">Right now: only when you push commits (set from the terminal).</p>' : ''}
            ${modes.length > 1 ? `<p class="small muted mt-s">Right now it differs per agent. Picking one applies it to all.</p>` : ''}
        </div>

        <div class="card">
            <h2>In your sessions</h2>
            <div class="setting mt-s"><div class="grow"><strong>Add my rules to new sessions</strong>
                <div class="small muted">Your agent starts with the coding rules you keep on KeepPlain for this kind of project. No code is sent to pick them.</div></div>
                <label class="switch"><input type="checkbox" aria-label="Add my rules" data-action="rules" ${st.rules ? 'checked' : ''} ${set.busy ? 'disabled' : ''}><span></span></label></div>
            <div class="setting"><div class="grow"><strong>Suggest sharing helpful sessions</strong>
                <div class="small muted">When a session used ideas from the library, your agent offers once to share it. It never sends anything itself.</div></div>
                <label class="switch"><input type="checkbox" aria-label="Suggest sharing" data-action="nudge" ${st.nudge ? 'checked' : ''} ${set.busy ? 'disabled' : ''}><span></span></label></div>
        </div>

        ${usageSettingsHtml()}

        ${pricesSettingsHtml()}

        ${storageCard()}

        <div class="card">
            <h2>Always hide these words</h2>
            <p class="small muted">Client names, internal services, anything private. They’re replaced before a session leaves this computer.</p>
            ${st.privacy.error ? alertHtml('bad', st.privacy.error) : ''}
            <div class="words" data-action="focus-words">
                ${st.privacy.words.map((w) => `<span class="word">${esc(w)}<button title="Remove" aria-label="Remove ${esc(w)}" data-action="remove-word" data-word="${esc(w)}">×</button></span>`).join('')}
                <input id="word-input" data-action="word-input" placeholder="${st.privacy.words.length ? 'Add another…' : 'Type a word and press Enter'}" value="${esc(set.input)}" ${set.busy === 'words' ? 'disabled' : ''} autocomplete="off" spellcheck="false">
            </div>
        </div>

        <div class="card">
            <div class="setting"><div class="grow"><h2>KeepPlain ${esc(state.init?.app ?? '')}</h2>
                <div class="small muted">${esc(updateLine(state.update)) || 'Updates are checked when the app starts and every few hours, and install when you restart it.'}</div></div>
                ${
                    state.update.state === 'ready'
                        ? '<button class="btn primary" data-action="install-update">Restart to update</button>'
                        : `<button class="btn" data-action="check-updates" ${['off', 'store', 'checking', 'downloading'].includes(state.update.state) ? 'disabled' : ''}>${state.update.state === 'checking' ? '<span class="spinner"></span> Checking…' : 'Check for updates'}</button>`
                }</div>
            <p class="small faint mt-s m0">Command line ${esc(st.version)} · ${esc(siteHost())} · <button class="link" data-action="open" data-url="${esc(st.what_leaves)}">What leaves your computer</button></p>
        </div>

        <div class="card">
            <div class="setting"><div class="grow"><h2>Disconnect this computer</h2>
                <div class="small muted">Removes KeepPlain from your agents and signs out here. Your drafts stay on the site.</div></div>
                <button class="btn danger" data-action="disconnect" ${set.busy ? 'disabled' : ''}>${set.busy === 'disconnect' ? '<span class="spinner"></span> Disconnecting…' : 'Disconnect'}</button></div>
        </div>
        </div>
    </div>`;
}

async function setting(name, work, done) {
    const set = state.settings;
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

async function disconnect() {
    const yes = await call('confirm', {
        message: 'Disconnect this computer from KeepPlain?',
        detail: 'KeepPlain is removed from your agents and you are signed out here. Your drafts and Builds stay on the site.',
        yes: 'Disconnect',
    });
    if (!yes) return;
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
    // The storage card's sizes (storage.usage answers in about a tenth of a second).
    // And whether the usage reports are on (read again: the terminal may have changed it), with what is shown of them.
    enter: () => {
        loadStorage({ quiet: true });
        loadUsage().then(() => (state.usage.open ? loadPreview() : null));
        loadPrices();
    },
    actions: {
        click: {
            'remove-word': (el) => saveWords(state.status.privacy.words.filter((w) => w !== el.dataset.word)),
            'focus-words': () => document.getElementById('word-input')?.focus(),
            disconnect: () => disconnect(),
            'check-updates': () => checkUpdates(),
        },
        change: {
            auto: (el) => setting('auto', () => call('setAuto', { mode: el.value, agents: connectedAgents().map((a) => a.id) }), 'Saved'),
            rules: (el) => setting('rules', () => call('setRules', { on: el.checked }), el.checked ? 'Rules on' : 'Rules off'),
            nudge: (el) => setting('nudge', () => call('setNudge', { on: el.checked }), 'Saved'),
        },
        input: {
            'word-input': (el) => (state.settings.input = el.value),
        },
        keydown: {
            'word-input': (el, event) => {
                const word = el.value.replace(/,$/, '').trim();
                if ((event.key === 'Enter' || event.key === ',') && word) {
                    event.preventDefault();
                    state.settings.input = '';
                    if (!state.status.privacy.words.includes(word)) saveWords([...state.status.privacy.words, word]);
                    else render();
                } else if (event.key === 'Backspace' && !el.value && state.status.privacy.words.length) {
                    saveWords(state.status.privacy.words.slice(0, -1));
                }
            },
        },
    },
});
