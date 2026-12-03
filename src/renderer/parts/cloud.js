// The question whether sessions also go to the cloud (no by default), as the welcome's last step and, for a person set
// up before the local version, as one card on Home. The answer is the program's own setting, `keepplain auto` per
// connected agent; the app keeps only that this person answered here and what (main.mjs, settings.json, per site and
// account), so the question is put once. Words and the comparison: ../setup.js. Its state is state.cloud.
import { alertHtml, esc, icon } from '../lib/html.js';
import { call, connectedAgents, friendly, render, state, toast } from '../core.js';
import { queued } from '../ops.js';
import { cloudChoice, cloudNow, comparisonHtml, sendingNow } from '../setup.js';
import { SEND_MODES } from '../send-words.js';
import { registerActions } from '../shell.js';
import { afterAnySignIn } from './signin.js';

state.cloud = {
    /** The answer kept for this account: {answer, at}, null when there is none, undefined until it was read. */
    saved: undefined,
    /** The answer picked on the screen, the call out, why it failed, and whether the comparison is open (Home). */
    choice: null,
    busy: false,
    error: null,
    compare: false,
    /** The person signed in in this window: Home's card asks as of now, not as news of this version. */
    signedInHere: false,
};
const cl = state.cloud;

const who = () => ({ site: state.status?.site ?? 'https://keepplain.com', username: state.status?.account?.username ?? null });
// Signed in now (anywhere in the app): the answer kept for this account, read, so Home asks it if it never was.
afterAnySignIn(() => {
    cl.saved = undefined;
    cl.signedInHere = true;
    loadCloudAnswer();
});

/** Reads the answer kept for the account signed in now (null for none). */
export async function loadCloudAnswer() {
    const { site, username } = who();
    cl.saved = username ? await call('cloudAnswer', { site, username }) : null;
    if (!cl.choice) cl.choice = cloudChoice(connectedAgents());
    render();

    return cl.saved;
}

/** The choice shown picked before the person picks: no, unless they said yes before (setup.js, cloudChoice). */
export function resetCloudChoice() {
    Object.assign(cl, { choice: cloudChoice(connectedAgents()), busy: false, error: null });
}

/**
 * The person's answer: auto mode of every connected agent set to it when it is not that already ("keep" and "later"
 * leave what they chose before as it is), then kept as answered. Returns true when it is done.
 */
export async function answerCloud(answer = cl.choice) {
    if (cl.busy || !answer) return false;
    const agents = connectedAgents();
    if (['on', 'off'].includes(answer) && agents.some((a) => a.auto !== answer)) {
        cl.busy = true;
        cl.error = null;
        render();
        // In the queue of changes (ops.js): after a switch or a setting asked before it; what each agent took is put in
        // the status at once, and the status is read again when nothing is left to do. The agents connected when its turn
        // comes, not when it was asked: one a switch before it connected takes the answer too.
        const r = await queued(() => call('setAuto', { mode: answer, agents: connectedAgents().map((a) => a.id) }));
        for (const a of state.status?.agents ?? []) if ((r.result?.applied ?? []).includes(a.id)) a.auto = answer;
        cl.busy = false;
        if (!r.ok) {
            cl.error = friendly(r.error, r.code);
            render();
            return false;
        }
    }
    const { site, username } = who();
    if (username) cl.saved = (await call('setCloudAnswer', { site, username, answer })) ?? { answer };
    else cl.saved = { answer };
    if (answer === 'on') toast('Your sessions go to keepplain.com as you work');
    else if (answer === 'off') toast('Your sessions stay on this computer');
    render();

    return true;
}

/** The answers as radio cards: no (the default), yes, and the person's own earlier choice when there is one. */
export function cloudOptionsHtml() {
    const agents = connectedAgents();
    const option = (value, ico, title, text, tag = '') => `<label class="choice-card ${cl.choice === value ? 'on' : ''}"><input type="radio" name="cloud" value="${value}" data-action="cloud-pick" ${cl.choice === value ? 'checked' : ''} ${cl.busy ? 'disabled' : ''}>
        <span class="grow"><span class="choice-title">${ico ? icon(ico, 'sm') : ''}<span>${title}${tag}</span></span><span class="choice-text">${text}</span></span></label>`;

    return `<div class="choice-cards">
        ${option('off', 'lock', SEND_MODES.off.title, 'None of them is sent. You can still send one session you pick, from Sessions.', ' <span class="badge accent">Default</span>')}
        ${option('on', 'cloud', SEND_MODES.on.title, 'Each session goes to keepplain.com as you work, to your private drafts or your team’s space. Secrets are hidden first; nothing is published.', cloudNow('on', agents) ? ' <span class="badge">What you have now</span>' : '')}
        ${cl.choice === 'keep' || cloudChoice(agents) === 'keep' ? option('keep', null, 'Keep what you chose before', `Right now ${esc(sendingNow(agents))}. Settings shows it per agent.`) : ''}
    </div>`;
}

/**
 * Home's card for a person set up before the local version (KeepPlain works on this computer now), or for one who has
 * just signed in here: the question, answered or put off here. Nothing on Home waits on it.
 */
export function cloudCardHtml() {
    const head = cl.signedInHere ? '<h2>Your sessions and the cloud</h2>' : '<p class="eyebrow">New in this version</p><h2>KeepPlain now works on this computer</h2>';

    return `<section class="card cloud-card">
        <div class="card-head"><div class="grow">${head}
            <p class="muted">${state.local?.status?.enabled && !state.local.problem ? 'Your sessions are indexed here and stay here.' : 'Your sessions stay on this computer.'} Should they also go to the cloud?</p></div>
            <button class="btn ghost icon" data-action="cloud-later" title="Decide later in Settings" aria-label="Decide later in Settings">${icon('x', 'sm')}</button></div>
        ${cloudOptionsHtml()}
        ${cl.compare ? comparisonHtml() : ''}
        ${alertHtml('bad', cl.error)}
        <div class="card-foot"><button class="btn primary" data-action="cloud-save" ${cl.busy || !cl.choice ? 'disabled' : ''}>${cl.busy ? '<span class="spinner"></span> Saving…' : 'Save'}</button>
            <button class="btn ghost" data-action="cloud-compare" aria-expanded="${cl.compare}">${cl.compare ? 'Hide the comparison' : 'Compare in detail'}</button>
            <span class="small faint grow">You can change this any time in Settings.</span></div>
    </section>`;
}

registerActions({
    change: {
        'cloud-pick': (el) => {
            cl.choice = el.value;
            render();
        },
    },
});
