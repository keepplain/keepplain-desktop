// What the screens share: the state they read, the bridge to the app (window.ct.call, preload.cjs), render, toasts,
// the CLI's errors in plain words, and the loaders more than one screen needs (status, account, sessions). A screen's
// own state lives in its own file (state.<screen>, set there); what is here is read by several.

export const call = (method, params = {}, onEvent = null) => window.ct.call(method, params, onEvent);

/**
 * A method of `keepplain serve` (src/main/serve.mjs): {ok, result} or {ok: false, error, code}. Only the methods
 * src/main/api.mjs lists (SERVE_METHODS) get through.
 */
export const serve = (method, params = {}) => call('serve', { method, params });

/**
 * The welcome's state as it starts (screens/welcome.js; Home's sign-in uses phase and login too). phase: idle, login,
 * connect, done (connecting failed: try again), cloud (the last question).
 */
export const freshWizard = () => ({ phase: 'idle', back: false, login: null, loginError: null, agents: [], error: null, done: null, username: null });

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

/** The CLI's words, said for someone who has not read its manual. */
export function friendly(error) {
    const text = String(error ?? '');
    if (/not connected to .* yet/i.test(text)) return 'You are not signed in yet. Sign in from Home first.';
    if (/token was not accepted/i.test(text)) return 'Your sign-in has expired. Sign in again from Home.';
    if (/Could not reach|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(text)) return `Can't reach ${siteHost()}. Check your internet connection and try again.`;
    if (/nothing to send yet/i.test(text)) return 'This session has no prompts yet, so there is nothing to send.';
    if (/Too many requests/i.test(text)) return text.replace('Too many requests.', 'KeepPlain is busy.');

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
        error: `Could not check for updates: ${u.error}`,
    }[u.state] ?? '';
}

/** What runs after each status is read (Home follows the import of past sessions this way). */
const afterStatus = [];
export const onStatus = (fn) => afterStatus.push(fn);

export async function loadStatus({ quiet = false } = {}) {
    if (!quiet) {
        state.loading = true;
        render();
    }
    const r = await call('status');
    state.loading = false;
    state.loadedAt = Date.now();
    if (r.ok) {
        state.status = r.result;
        state.statusError = null;
    } else state.statusError = friendly(r.error);
    render();
    afterStatus.forEach((fn) => fn());

    return r.ok;
}

/** Whether the saved sign-in still works: asked in the background. */
export async function checkAccount() {
    if (!state.status?.signed_in) {
        state.account = null;
        return render();
    }
    const r = await call('whoami');
    state.account = r.ok ? { ok: true, username: r.result.username } : { ok: false, error: friendly(r.error) };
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
    else s.error = friendly(r.error);
    render();
}
