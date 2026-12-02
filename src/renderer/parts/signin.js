// Signing in where the site is needed. The account is optional: everything on this computer works without it (the
// index, Memory, Sessions, Tasks, Search, Statistics, Blame, Plan limits, Storage, going on with a session in its
// agent). What needs keepplain.com asks for the sign-in on its own spot, in its own words: Send…, sending sessions by
// themselves, the rules from the site, the plan limits' numbers. One sign-in at a time, the browser's device code
// (keepplain login); once it is done, the place that asked gets its turn again (onSignedIn) and the person is where
// they were. Its state is state.signin.
import { alertHtml, esc, icon } from '../lib/html.js';
import { call, checkAccount, friendly, loadStatus, render, siteHost, state, toast } from '../core.js';
import { registerActions } from '../shell.js';

/** place: which spot asked; busy: waiting for the browser; code: the login's opened event (its user_code and url). */
state.signin = { place: null, busy: false, code: null, error: null };
const si = state.signin;

const again = new Map();
/** What $place does once the person signed in from it (Send…: check the session again, now knowing their spaces). */
export const onSignedIn = (place, fn) => again.set(place, fn);
const everywhere = [];
/** What every sign-in changes wherever it was asked (the answers kept per account: the cloud's, the usage reports'). */
export const afterAnySignIn = (fn) => everywhere.push(fn);

/** Signed in now, as the program says it (a sign-in the site refused since is still one: it is said where it matters). */
export const signedIn = () => Boolean(state.status?.signed_in);

/** The sign-in, from $place: the browser opens, the person presses Connect there. True once signed in. */
export async function signIn(place) {
    if (si.busy) return false;
    Object.assign(si, { place, busy: true, code: null, error: null });
    render();
    const r = await call('login', {}, (e) => {
        if (e.event === 'opened') {
            si.code = e;
            render();
        }
    });
    Object.assign(si, { busy: false, code: null });
    if (!r.ok) {
        si.error = r.cancelled ? null : friendly(r.error, r.code);
        render();
        return false;
    }
    const name = r.events?.find((e) => e.event === 'connected')?.username;
    toast(name ? `Signed in as @${name}` : 'Signed in');
    si.place = null;
    await loadStatus({ quiet: true });
    await checkAccount();
    for (const fn of everywhere) fn();
    await again.get(place)?.();
    render();

    return true;
}

/**
 * A spot's ask: why the site is needed here ($why, one sentence) and Sign in; while this spot's sign-in waits, the code
 * to check in the browser, and Cancel; a sign-in that failed here, its words. $label: the button's words.
 */
export function signInHtml(place, why, { label = 'Sign in' } = {}) {
    const here = si.place === place;
    if (here && si.busy) {
        const c = si.code;
        return `<div class="notice signin-wait" data-place="${esc(place)}">${icon('lock', 'sm')}<div class="grow">${c
            ? `Your browser opened ${esc(siteHost())}. Check that it shows <span class="code">${esc(c.user_code)}</span> then press <strong>Connect</strong> there.`
            : '<span class="spinner"></span> Opening your browser…'}
            <div class="row mt-s">${c?.url ? `<button class="btn sm" data-action="open" data-url="${esc(c.url)}">Open the page again</button>` : ''}<button class="btn sm ghost" data-action="cancel-login">Cancel</button></div></div></div>`;
    }

    return `<div class="notice signin-need" data-place="${esc(place)}">${icon('lock', 'sm')}<div class="grow">${esc(why)}</div>
        <button class="btn sm" data-action="sign-in" data-place="${esc(place)}" ${si.busy ? 'disabled' : ''}>${esc(label)}</button></div>
        ${here ? alertHtml('bad', si.error) : ''}`;
}

registerActions({
    click: {
        'sign-in': (el) => signIn(el.dataset.place),
    },
});
