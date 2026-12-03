// What the screens share: the state they read, the bridge to the app (window.ct.call, preload.cjs), render, toasts,
// the CLI's errors in plain words, and the loaders more than one screen needs (status, account, sessions). A screen's
// own state lives in its own file (state.<screen>, set there); what is here is read by several.

export const call = (method, params = {}, onEvent = null) => window.ct.call(method, params, onEvent);

/**
 * A method of `keepplain serve` (src/main/serve.mjs): {ok, result} or {ok: false, error, code}. Only the methods
 * src/main/api.mjs lists (SERVE_METHODS) get through.
 */
export const serve = (method, params = {}) =>
    call('serve', { method, params }).then((r) => {
        // A method the program does not have: it is older than this app needs (counted once: parts/usage.js).
        if (r && !r.ok && r.code === -32601 && method !== 'usage.count') serveOutdated?.(method);
        return r;
    });
let serveOutdated = null;
/** Who hears that the program lacked a method the app asked for. */
export const onServeOutdated = (fn) => (serveOutdated = fn);

/**
 * The welcome's state as it starts (screens/welcome.js). phase: idle, connect, done (no agent was connected: what each
 * said, then try again or go on without them), then the last page: cloud (the question, for a person signed in) or
 * ready (the sessions indexed here, for everyone else). asked: the agents connect was asked for; agents: their steps;
 * done: enable's done event. No sign-in in it: the account is asked for where the site is needed (parts/signin.js).
 */
export const freshWizard = () => ({ phase: 'idle', back: false, asked: [], agents: [], error: null, done: null });

export const state = {
    view: 'boot',
    init: null,
    status: null,
    statusError: null,
    loading: false,
    loadedAt: 0,
    account: null,
    wizard: freshWizard(),
    sessions: { list: null, loading: false, error: null, query: '', agent: 'all', folder: null },
    toasts: [],
    /** The app's own update (src/main/updater.mjs); asked: the person pressed "Check for updates" and expects an answer. */
    update: { state: 'off' },
    updateAsked: false,
};

let draw = () => {};
/** Draws the window again from the state (shell.js puts its renderer here). */
export const render = () => draw();
export const setRenderer = (fn) => (draw = fn);

export const connectedAgents = () => (state.status?.agents ?? []).filter((a) => a.connected);
export const siteHost = () => (state.status?.site ? new URL(state.status.site).host : 'keepplain.com');

/**
 * What a failure is: the program's code ({"error", "code"}, cli.mjs runCli; the serve's codes are numbers and are not
 * these), else, from a program before codes, read from its sentence. not_connected, unauthorized, offline (the site not
 * reached: also network_denied, proxy_refused), unavailable (the site answered 5xx), rate_limited, or null.
 */
export function failureKind(error, code = null) {
    if (typeof code === 'string' && code) return ['network_denied', 'proxy_refused'].includes(code) ? 'offline' : code;
    const text = String(error ?? '');
    if (/not connected to .* yet/i.test(text)) return 'not_connected';
    if (/token was not accepted/i.test(text)) return 'unauthorized';
    // "Unable to connect. Is the computer …": the program's runtime (bun) when nothing answers, as a price check passes it on.
    if (/Could not reach|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|Unable to connect\. Is the computer able to access/i.test(text)) return 'offline';
    if (/Too many requests/i.test(text)) return 'rate_limited';

    return null;
}

/** The CLI's words, said for someone who has not read its manual; code: what the failure is (failureKind). */
export function friendly(error, code = null) {
    const text = String(error ?? '');
    const kind = failureKind(error, code);
    // Said where the sign-in itself is offered (parts/signin.js): no way elsewhere to name.
    if (kind === 'not_connected') return `This needs your ${siteHost()} account: sign in first.`;
    if (kind === 'unauthorized') return `${siteHost()} did not accept your sign-in: sign in again.`;
    if (kind === 'offline') return `Can't reach ${siteHost()}. Check your internet connection and try again.`;
    if (kind === 'unavailable') return `${siteHost()} is not answering right now. Try again in a while.`;
    if (/nothing to send yet/i.test(text)) return 'This session has no prompts yet, so there is nothing to send.';
    if (kind === 'rate_limited') return text.replace('Too many requests.', 'KeepPlain is busy.');

    return text;
}

export function toast(text, kind = '') {
    const t = { text, kind, id: Math.random() };
    // One at a time: a newer one says what matters now.
    state.toasts = [t];
    render();
    setTimeout(() => {
        state.toasts = state.toasts.filter((x) => x !== t);
        render();
    }, 2600);
}

/** What the update's state says (Settings, and the toast after "Check for updates"). */
export function updateLine(u) {
    return {
        off: 'Updates are checked by the installed app.',
        store: 'Updates come from the Microsoft Store.',
        idle: '',
        checking: 'Checking for updates…',
        none: 'You have the latest version.',
        downloading: `Downloading ${u.version ?? 'the update'}… ${u.percent ?? 0}%`,
        ready: `Version ${u.version} is ready: restart to use it.`,
        // GitHub not reached is said as every other place says a site it could not reach (friendly).
        error: u.unreached ? "Can't reach GitHub, where the updates are. Check your internet connection and try again." : `Could not check for updates: ${u.error}`,
    }[u.state] ?? '';
}

/** What runs after each status is read (Home follows the import of past sessions this way). */
const afterStatus = [];
export const onStatus = (fn) => afterStatus.push(fn);

/**
 * How many changes this window made to what the status says (an agent connected, the sending mode, a setting: ops.js
 * counts one as each starts and as it ends). A status read that a change started or ended during may say what was there
 * before it: it is dropped, and the read that change asks for when it ends says how things are. Without this a read the
 * focus or an earlier change started came back after a switch had landed and put it back where it was.
 */
let statusChanges = 0;
export const statusChanged = () => {
    statusChanges += 1;
};

export async function loadStatus({ quiet = false } = {}) {
    if (!quiet) {
        state.loading = true;
        render();
    }
    const at = statusChanges;
    const r = await call('status');
    state.loading = false;
    if (r.ok && at !== statusChanges) {
        render();
        return true;
    }
    state.loadedAt = Date.now();
    if (r.ok) {
        state.status = r.result;
        state.statusError = null;
    } else state.statusError = friendly(r.error, r.code);
    render();
    afterStatus.forEach((fn) => fn());

    return r.ok;
}

/** The site said no to the saved sign-in (its 401, code unauthorized): the only answer that means it expired. */
export const signInRejected = (error, code = null) => failureKind(error, code) === 'unauthorized';

/**
 * Whether the saved sign-in still works: asked in the background. state.account: {ok: true, username}; or {ok: false,
 * expired, error}: expired only when the site said no to it. A site that did not answer (no network, a timeout, its own
 * failure) says nothing of the sign-in: it is kept, the person is not asked to sign in again (expired false), and
 * everything on this computer works as before.
 */
export async function checkAccount() {
    if (!state.status?.signed_in) {
        state.account = null;
        return render();
    }
    state.account = { ...(state.account ?? {}), checking: true };
    render();
    const r = await call('whoami');
    state.account = r.ok ? { ok: true, username: r.result.username } : { ok: false, expired: signInRejected(r.error, r.code), error: friendly(r.error, r.code) };
    render();
}

export async function loadSessions({ quiet = false } = {}) {
    const s = state.sessions;
    if (!quiet) s.loading = true;
    s.error = null;
    render();
    const r = await call('sessions', { folder: s.folder });
    s.loading = false;
    if (r.ok) s.list = r.result.sessions;
    else s.error = friendly(r.error, r.code);
    render();
}
