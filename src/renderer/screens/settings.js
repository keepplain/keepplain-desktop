// Settings (Дополнение 22): one column under quiet group headings, each setting once, with its own switch and, in its own
// words, what goes over the network while it is on (settings-view.js goesWith). The account first (signed in or not,
// both ordinary: Sign in and Sign out here; what needs the site asks on its own spot, parts/signin.js). Sending sessions (the one dictionary of
// send-words.js), what new sessions get (rules from the site, the sharing suggestion), words to hide, the usage reports,
// prices, storage, what else goes with no setting (networkLines: no state, no switch; the plan limits' numbers are
// switched on Plan limits only), the app and its updates, and disconnecting. Each setting says when it applies, as the
// program reads it. Its state is state.settings.
import { agentName, ago, alertHtml, esc, plural } from '../lib/html.js';
import { change, failure, pending, pendingWords } from '../ops.js';
import { call, connectedAgents, freshWizard, friendly, render, serve, siteHost, state, toast, updateLine } from '../core.js';
import { serves } from '../parts/local-index.js';
import { loadPrices, pricesSettingsHtml } from '../parts/prices.js';
import { loadPreview, loadUsage, usageSettingsHtml } from '../parts/usage.js';
import { SEND_MODES, modeOf } from '../send-words.js';
import { APPLIES, SECTIONS, THEME_CHOICES, disconnectWords, exactHtml, goesShort, goesWith, networkLines, rulesLine, splitWords, trialLines } from '../settings-view.js';
import { go, registerActions, registerScreen } from '../shell.js';
import { openModal } from '../parts/modal.js';
import { afterAnySignIn, signInHtml } from '../parts/signin.js';
import { openInbox } from './memory.js';
import { loadStorage, storageCard } from './storage.js';

state.settings = { input: '', at: null, rules: null, theme: null, usageOffBySignOut: false, trial: { open: false, text: '', result: null, busy: false, error: null } };
const set = state.settings;

/** The choices the program takes from here (`keepplain auto` off, on, team); "When you push" is set in a terminal. */
const CHOICES = [
    { mode: 'off', text: 'No session is sent by itself. A session goes only when you send it from Sessions (⋯ → Send…), after you saw what goes.', tag: 'Default' },
    { mode: 'on', text: 'Each session goes as you work, to your private drafts or your team’s space. Secrets and your hidden words are replaced first; nothing is published.' },
    { mode: 'team', text: 'Only sessions in repositories of teams that ask for it go, to the team; other sessions stay here.', asks: goesShort.team },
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

/**
 * A setting's short line and its whole a click away (settings-view.js exactHtml; Дополнение 25). What is open is kept
 * only while the app runs (state.exactOpen), for Settings and the cards of other screens alike.
 */
state.exactOpen ??= {};
export const exact = (id, short, full, { inline = false } = {}) => exactHtml({ id, short, full, inline, esc, open: Boolean(state.exactOpen[id]) });

/**
 * The account: who is signed in, and Sign out; not signed in, an ordinary state (everything here works without it),
 * with what signing in gives and Sign in; a sign-in the site refused, Sign in again.
 */
function accountHtml(st) {
    const user = st.account?.username ?? state.account?.username ?? null;
    const expired = st.signed_in && Boolean(state.account?.expired);
    // Usage reports go with the account: signing out turns them off (the program's logout, step 27: usage_off), said
    // once it is done, by its answer: a program before step 27 keeps them on, so nothing is promised beforehand.
    const body = !st.signed_in
        ? `${signInHtml('settings', `You are not signed in. Everything on this computer works without an account; signing in to ${siteHost()} lets you send sessions, get your rules from there and send your plan limits’ numbers.`)}${set.usageOffBySignOut ? '<p class="small muted m0 mt-s set-usage-off">Usage reports were turned off with the sign-out: they go with an account. Once you sign in again, you can turn them on in Usage reports below.</p>' : ''}`
        : expired
          ? signInHtml('settings', `${siteHost()} did not accept your sign-in. Sending waits until you sign in again; everything on this computer keeps working.`, { label: 'Sign in again' })
          : `<div class="setting"><div class="grow"><strong>${user ? `Signed in as @${esc(user)}` : 'Signed in'}</strong><div class="small muted">To ${esc(siteHost())}. Signing out keeps your agents connected and everything on this computer as it is.</div></div>
              <button class="btn" data-action="sign-out" ${held('sign-out') ? 'disabled' : ''}>${held('sign-out') ? '<span class="spinner"></span> Signing out…' : 'Sign out'}</button></div>`;

    return `<div class="card" id="set-account">${body}</div>`;
}

async function signOut() {
    const r = await setting('sign-out', true, () => call('signOut'), {
        apply: () => {
            if (state.status) Object.assign(state.status, { signed_in: false, account: null });
        },
        saved: (done) => (done.result?.usage_off ? 'Signed out. Usage reports are off too.' : 'Signed out'),
        failed: (x) => `Still signed in: ${friendly(x.error, x.code)}`,
    });
    if (r.ok) {
        // What was read for the account that was signed in: read again for none. The reports' state too: the program
        // turned them off with the sign-out when they were on (usage_off), and the card says so.
        set.usageOffBySignOut = Boolean(r.result?.usage_off);
        state.account = null;
        state.cloud.saved = undefined;
        state.usage.saved = undefined;
        await loadUsage();
        render();
    }
}
afterAnySignIn(() => (set.usageOffBySignOut = false));

function sendingHtml(agents, st) {
    // The person's choice while it is applied, else what the agents have.
    const mode = pending('auto')?.value ?? (agents.length ? modeOf(agents) : null);
    // Sending needs the account: not signed in, only "off" (what it is) can be picked here, and the ask says why.
    const off = (m) => !st.signed_in && m !== 'off';

    return `<div class="card" id="set-sending">
        <h2>Sending sessions</h2>
        <p class="small muted">${state.local?.status?.enabled && !state.local.problem ? 'Your sessions are indexed and kept on this computer either way.' : 'Your sessions stay on this computer either way; this says only whether they also go to the cloud.'}</p>
        ${agents.length ? '' : '<p class="small muted">Connect an agent on Home first.</p>'}
        ${agents.length && !st.signed_in ? signInHtml('auto', `Sending sessions by themselves puts them in your drafts on ${siteHost()}, so it needs your account.`) : ''}
        ${CHOICES.map((c) => `<label class="option"><input type="radio" name="auto" value="${c.mode}" data-action="auto" ${mode === c.mode ? 'checked' : ''} ${!agents.length || held('auto') || off(c.mode) ? 'disabled' : ''}>
            <span class="grow"><strong>${esc(SEND_MODES[c.mode].title)}</strong> ${c.tag ? `<span class="badge accent">${c.tag}</span>` : ''}<div class="small muted">${esc(c.text)}${c.asks ? ` <span class="set-team-asks">${esc(c.asks(siteHost()))}</span>` : ''}</div></span></label>`).join('')}
        ${mode === 'push' ? `<p class="small muted mt-s">Right now: ${esc(SEND_MODES.push.title)} (set from the terminal): a session goes when you push its commits, from repositories where KeepPlain put its git hooks.</p>` : ''}
        ${mode === 'mixed' ? '<p class="small muted mt-s">Right now it differs per agent. Picking one applies it to all.</p>' : ''}
        ${stateLine('auto')}
        <div class="mt-s">${exact('sessions', goesShort.sessions(siteHost()), `<p class="m0">${esc(goesWith.sessions(siteHost()))}</p><p class="m0 mt-s"><strong>${esc(SEND_MODES.team.title)}.</strong> ${esc(goesWith.team(siteHost()))}</p>`)}</div>
        <p class="small m0"><button class="link" data-action="go" data-view="sessions">Sessions: Send… shows what goes</button></p>
        ${applies('auto')}
    </div>`;
}

function inSessionsHtml(st) {
    const waiting = Number(state.memory?.counts?.site_waiting ?? 0);

    return `<div class="card" id="set-in-sessions">
        <h2>In your sessions</h2>
        <div class="setting mt-s"><div class="grow"><strong>Get my rules from ${esc(siteHost())}</strong>
            <div class="small muted">The coding rules you keep there for this kind of project come into Memory for you to review; those you accept reach new sessions. Off, none come at a session’s start; the ones you accepted stay in Memory.</div>
            ${exact('rules', goesShort.rules(siteHost()), `<p class="m0">${esc(goesWith.rules(siteHost()))}</p><p class="m0 mt-s set-team-rules">${esc(goesWith.teamRules(siteHost()))}</p><p class="m0 mt-s">Off, keepplain rules --refresh in a terminal asks the site when you run it.</p>`)}
            ${set.rules && rulesLine(set.rules, ago) ? `<div class="small muted m0 set-rules-now">${esc(rulesLine(set.rules, ago))}</div>` : ''}
            ${st.signed_in ? '' : signInHtml('rules', `Your rules come from your account on ${siteHost()}: none come while you are not signed in. The ones you accepted stay in Memory either way.`)}
            <div class="small m0">${waiting ? `<button class="link" data-action="set-inbox">${plural(waiting, 'rule')} from the site wait for you in Memory</button>` : '<span class="faint">No rule from the site waits in Memory now.</span>'}</div>
            ${applies('rules')}</div>
            <label class="switch"><input type="checkbox" aria-label="Get my rules from the site" data-action="rules" ${(pending('rules')?.value ?? st.rules) ? 'checked' : ''} ${held('rules') ? 'disabled' : ''}><span></span></label></div>
        ${stateLine('rules')}
        <div class="setting"><div class="grow"><strong>Suggest sharing helpful sessions</strong>
            <div class="small muted">When a session used ideas from the library and changed code, your agent says once how to share yours. It never sends anything itself.</div>
            ${applies('nudge')}</div>
            <label class="switch"><input type="checkbox" aria-label="Suggest sharing" data-action="nudge" ${(pending('nudge')?.value ?? st.nudge) ? 'checked' : ''} ${held('nudge') ? 'disabled' : ''}><span></span></label></div>
        ${stateLine('nudge')}
        <div class="setting"><div class="grow"><strong>Teammates’ sessions in Blame</strong>
            <div class="small muted">In a team’s repository, Blame asks ${esc(siteHost())} which session made the commits no session on this computer made: it sends each commit’s sha, its file’s path and title, its Agent-Session line and dates, never the code. What comes back is up to the team’s settings. Nothing is asked for a repository of no team, or while you are not signed in.</div>
            ${applies('blameTeam')}</div>
            <label class="switch"><input type="checkbox" aria-label="Teammates’ sessions in Blame" data-action="blameTeam" ${(pending('blameTeam')?.value ?? st.blame_team !== false) ? 'checked' : ''} ${held('blameTeam') ? 'disabled' : ''}><span></span></label></div>
        ${stateLine('blameTeam')}
    </div>`;
}

/**
 * "Also over the network": what goes and has no setting above, a line each, without state or switch (settings-view.js
 * networkLines); the plan limits' numbers are switched on Plan limits only.
 */
function networkHtml(st) {
    const lines = networkLines({ site: siteHost(), signedIn: Boolean(st.signed_in) });

    return `<div class="card set-network" id="set-network">
        <h2>Also over the network</h2>
        <ul class="small muted set-network-list">${lines.map((l) => `<li data-id="${l.id}"><strong>${esc(l.what)}.</strong> ${l.short === l.text ? esc(l.text) : exact(`net-${l.id}`, l.short, `<p class="m0">${esc(l.text)}</p>`, { inline: true })}${l.link ? ` <button class="link" data-action="go" data-view="${l.link.view}">${esc(l.link.label)}</button>` : ''}</li>`).join('')}</ul>
        <p class="small m0"><button class="link" data-action="open" data-url="${esc(st.what_leaves ?? 'https://keepplain.com/plugins#what-leaves-your-machine')}">Read more on ${esc(siteHost())}</button></p>
    </div>`;
}

function wordsHtml(st) {
    // The words as the person left them while they are saved.
    const words = pending('words')?.value ?? st.privacy.words;
    const more = splitWords(set.input, words).length;

    return `<div class="card" id="set-words">
        <h2>Always hide these words</h2>
        <p class="small muted">Client names, internal services, anything private: replaced before a session leaves this computer, as secrets are. It lowers the risk; it cannot promise that every sensitive thing is found.</p>
        ${st.privacy.error ? alertHtml('bad', st.privacy.error) : ''}
        ${words.length ? `<div class="words">${words.map((w) => `<span class="word">${esc(w)}<button title="Remove" aria-label="Remove ${esc(w)}" data-action="remove-word" ${held('words') ? 'disabled' : ''} data-word="${esc(w)}">×</button></span>`).join('')}</div>` : '<p class="small faint">No words yet.</p>'}
        <div class="words-add"><label class="sr" for="word-input">Words to hide</label>
            <textarea id="word-input" class="text" rows="2" data-action="word-input" placeholder="Add words: one per line, or several with commas" ${held('words') ? 'disabled' : ''} spellcheck="false">${esc(set.input)}</textarea>
            <button class="btn" data-action="add-words" ${held('words') || !more ? 'disabled' : ''}>${held('words') ? '<span class="spinner"></span> ' : ''}${more > 1 ? `Add ${more}` : 'Add'}</button></div>
        ${stateLine('words')}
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

/** The app's theme, as the app keeps it (main.mjs theme): one row, three choices; undrawn until read. */
function themeHtml() {
    if (!set.theme) return '';

    return `<div class="card" id="set-theme">
        <div class="setting"><div class="grow"><h2>Theme</h2>${applies('theme')}</div>
            <div class="pills" role="group" aria-label="Theme">${THEME_CHOICES.map((t) => `<button type="button" class="${set.theme === t.id ? 'on' : ''}" data-action="theme" data-id="${t.id}" aria-pressed="${set.theme === t.id}">${t.label}</button>`).join('')}</div></div>
    </div>`;
}

async function loadTheme() {
    const t = await call('theme');
    if (t && t !== set.theme) {
        set.theme = t;
        render();
    }
}

async function chooseTheme(id) {
    const t = await call('setTheme', { theme: id });
    if (!t) return toast('The theme was not saved.', 'bad');
    set.theme = t;
    render();
    document.querySelector(`[data-action="theme"][data-id="${t}"]`)?.focus();
}

function aboutHtml(st) {
    return `<div class="card" id="set-about">
        <div class="setting"><div class="grow"><h2>KeepPlain ${esc(state.init?.app ?? '')}</h2>
            <div class="small muted">${esc(updateLine(state.update)) || 'Updates are checked when the app starts and every six hours, and install when you restart it.'}</div></div>
            ${state.update.state === 'ready'
                ? '<button class="btn primary" data-action="install-update">Restart to update</button>'
                : `<button class="btn" data-action="check-updates" ${['off', 'store', 'checking', 'downloading'].includes(state.update.state) ? 'disabled' : ''}>${state.update.state === 'checking' ? '<span class="spinner"></span> Checking…' : 'Check for updates'}</button>`}</div>
        <p class="small faint mt-s m0">Command line ${esc(st.version)} · ${esc(siteHost())}</p>
    </div>`;
}

function viewSettings() {
    const st = state.status;
    if (!st) return `<div class="page">${alertHtml('bad', state.statusError) || '<p class="muted"><span class="spinner"></span> Loading…</p>'}</div>`;
    const agents = connectedAgents();

    return `<div class="page set-page">
        <header class="page-head"><div class="grow"><h1>Settings</h1><p class="sub">These apply on this computer.</p></div></header>
        <div class="set-main">
        <p class="eyebrow set-group">Account</p>
        <div class="set-list">${accountHtml(st)}</div>
        <p class="eyebrow set-group">Your sessions</p>
        <div class="set-list">${sendingHtml(agents, st)}${inSessionsHtml(st)}${wordsHtml(st)}</div>
        <p class="eyebrow set-group">Reports and prices</p>
        <div class="set-list"><div id="set-usage">${usageSettingsHtml()}</div><div id="set-prices">${pricesSettingsHtml()}</div></div>
        <p class="eyebrow set-group">This computer</p>
        <div class="set-list">${themeHtml()}<div id="set-storage">${storageCard()}</div>${networkHtml(st)}${aboutHtml(st)}
            <div class="card" id="set-disconnect">
                <div class="setting"><div class="grow"><h2>Disconnect this computer</h2>
                    <div class="small muted">${st.signed_in ? 'Takes KeepPlain out of your agents and signs out here. What stays on this computer and on the site is said before anything happens.' : 'Takes KeepPlain out of your agents. What stays on this computer is said before anything happens.'}</div></div>
                    <button class="btn danger" data-action="disconnect" ${held('disconnect') ? 'disabled' : ''}>${held('disconnect') ? '<span class="spinner"></span> Disconnecting…' : 'Disconnect…'}</button></div>
            </div>
        </div>
        </div>
    </div>`;
}

/** The page at one of its places (SECTIONS): scrolled to it. */
function goTo(id) {
    document.getElementById(`set-${SECTIONS.some((x) => x.id === id) ? id : 'sending'}`)?.scrollIntoView({ block: 'start' });
}

/**
 * A setting changed: shown at once, its command in the queue of changes (ops.js), only its own control held meanwhile.
 * $apply(r) puts what it did in the status the page reads; $saved: the toast's words. A failure says what was not
 * applied, and the control reads the status again.
 */
function setting(key, value, work, { apply = () => {}, saved = 'Saved', failed = (r) => friendly(r.error, r.code) } = {}) {
    return new Promise((resolve) => {
        const asked = change(key, {
            value,
            run: work,
            done: (r) => {
                if (r.ok) apply(r);
                resolve(r);
                return r.ok ? (typeof saved === 'function' ? saved(r) : saved) : failed(r);
            },
        });
        if (!asked) resolve({ ok: false, skipped: true });
    });
}

/** This setting's control held: its own change waits or works. */
const held = (key) => Boolean(pending(key));

/** Its state in words under the control: where its change is, or what of the last one was not applied. */
function stateLine(key) {
    const now = pendingWords(key);
    if (now) return `<p class="small muted m0 mt-s set-saving" data-for="${key}"><span class="spinner"></span> ${esc(now)}</p>`;
    const bad = failure(key);

    return bad ? `<div class="mt-s set-failed" data-for="${key}">${alertHtml('bad', bad)}</div>` : '';
}

/**
 * The sending mode for the connected agents: what each took is put in the status at once; one that did not is named.
 * The agents are those connected when its turn comes, not when it was asked: one a switch before it connected takes it
 * too, so the choice shown is the one every agent has.
 */
function setAuto(mode) {
    return setting('auto', mode, () => call('setAuto', { mode, agents: connectedAgents().map((a) => a.id) }), {
        apply: (r) => {
            for (const a of state.status?.agents ?? []) if ((r.result?.applied ?? []).includes(a.id)) a.auto = mode;
        },
        failed: (r) => {
            for (const a of state.status?.agents ?? []) if ((r.result?.applied ?? []).includes(a.id)) a.auto = mode;
            const missed = (r.result?.failed ?? []).map((f) => agentName(f.agent));
            const why = friendly(r.error, r.code);

            return missed.length
                ? `Sending was not changed for ${listWords(missed)}: ${why}${(r.result?.applied ?? []).length ? ` The others send as ${SEND_MODES[mode].title.toLowerCase()} now.` : ''}`
                : `Sending was not changed: ${why}`;
        },
    });
}

/** "A", "A and B", "A, B and C". */
const listWords = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

function saveWords(words) {
    return setting('words', words, () => call('setWords', { words }), {
        apply: () => {
            if (state.status?.privacy) state.status.privacy.words = words;
        },
        failed: (r) => `The words were not saved: ${friendly(r.error, r.code)}`,
    });
}

/** Disconnect, after the app's own window said what happens and what stays (settings-view.js disconnectWords). */
function disconnect() {
    const ls = state.limits?.status;
    const w = disconnectWords(siteHost(), { limits: ls ? Boolean(ls.installed) : null, sharing: ls?.share ? Boolean(ls.share.on) : null, signedIn: Boolean(state.status?.signed_in) });
    const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    openModal({
        id: 'disconnect', title: w.title, yes: w.yes, danger: true,
        body: `<h3 class="field-label">What happens</h3>${list(w.happens)}<h3 class="field-label">What stays</h3>${list(w.stays)}`,
        onYes: () => disconnectNow(),
    });
}

async function disconnectNow() {
    const r = await setting('disconnect', true, () => call('disconnect', {}, () => {}), { saved: 'Disconnected', failed: (x) => `Not disconnected: ${friendly(x.error, x.code)}` });
    if (r.ok) {
        // Every field the welcome reads, as it starts (a wizard without them left the welcome undrawn).
        state.wizard = freshWizard();
        state.account = null;
        state.cloud.saved = undefined;
        go('welcome');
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
        loadRules();
        loadTheme();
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
            'sign-out': () => signOut(),
            'check-updates': () => checkUpdates(),
            'set-inbox': () => openInbox(),
            'try-open': () => {
                set.trial.open = true;
                render();
                document.getElementById('try-input')?.focus();
            },
            'try-check': () => tryText(),
            theme: (el) => chooseTheme(el.dataset.id),
        },
        change: {
            auto: (el) => setAuto(el.value),
            rules: (el) => {
                const on = el.checked;
                setting('rules', on, () => call('setRules', { on }), {
                    apply: () => (state.status.rules = on),
                    saved: on ? 'Rules from the site: on' : 'Rules from the site: off',
                    failed: (r) => `Rules from the site stay ${on ? 'off' : 'on'}: ${friendly(r.error, r.code)}`,
                }).then((r) => (r.ok ? loadRules() : null));
            },
            blameTeam: (el) => {
                const on = el.checked;
                setting('blameTeam', on, () => call('setBlameTeam', { on }), {
                    apply: () => (state.status.blame_team = on),
                    saved: on ? 'Teammates’ sessions in Blame: on' : 'Teammates’ sessions in Blame: off',
                    failed: (r) => `Teammates’ sessions in Blame stay ${on ? 'off' : 'on'}: ${friendly(r.error, r.code)}`,
                });
            },
            nudge: (el) => {
                const on = el.checked;
                setting('nudge', on, () => call('setNudge', { on }), {
                    apply: () => (state.status.nudge = on),
                    failed: (r) => `The sharing suggestion stays ${on ? 'off' : 'on'}: ${friendly(r.error, r.code)}`,
                });
            },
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

registerActions({
    click: {
        'set-go': (el) => (state.view === 'settings' ? goTo(el.dataset.id) : openSettingsAt(el.dataset.id)),
        // "What exactly goes" opened or closed in place; the focus stays on its button.
        'exact-toggle': (el) => {
            const id = el.dataset.id;
            state.exactOpen[id] = !state.exactOpen[id];
            render();
            document.querySelector(`[data-action="exact-toggle"][data-id="${id}"]`)?.focus();
        },
    },
});
