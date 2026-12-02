/**
 * The person's answers to the app's two questions, kept in the app's own settings (main.mjs, settings.json beside the
 * window's size), each as {"<site> <username>": {answer, at}}: whether sessions also go to the cloud (cloud), and
 * whether a daily usage report goes to the site (usage). The answers themselves are the program's settings (`keepplain
 * auto` per agent; usage.consent); what is kept here is only that this person was asked in this app and what they
 * said, so each question is put once: a no leaves nothing in the program to tell it was asked. A person signed in as
 * someone else, or to another site, is asked again. No Electron here: read and write are the settings file's (the tests
 * give stand-ins).
 *
 *   cloudAnswer('cloudAnswer', {site, username}, store)          → {answer, at} or null
 *   cloudAnswer('setCloudAnswer', {site, username, answer}, store) → {answer, at}, or null for what is not an answer
 *   usageAnswer('usageAnswer', {site, username}, store)          → {answer: on | off, at} or null
 *   usageAnswer('setUsageAnswer', {site, username, answer}, store) → the same, or null for what is not an answer
 */
export const CLOUD_ANSWERS = ['off', 'on', 'keep', 'later'];
export const USAGE_ANSWERS = ['on', 'off'];

function answerOf(field, answers, read, write, now) {
    return (method, params) => {
        const site = typeof params?.site === 'string' && params.site && params.site.length < 300 ? params.site : null;
        const username = typeof params?.username === 'string' && params.username && params.username.length < 200 ? params.username : null;
        if (!site || !username) return null;
        const key = `${site} ${username}`;
        const kept = read()[field] ?? {};
        if (method.startsWith('set')) {
            if (!answers.includes(params?.answer)) return null;
            const answer = { answer: params.answer, at: now().toISOString() };
            write({ [field]: { ...kept, [key]: answer } });
            return answer;
        }

        return kept[key] ?? null;
    };
}

export function cloudAnswer(method, params, { read, write, now = () => new Date() }) {
    if (method !== 'cloudAnswer' && method !== 'setCloudAnswer') return null;

    return answerOf('cloud', CLOUD_ANSWERS, read, write, now)(method, params);
}

export function usageAnswer(method, params, { read, write, now = () => new Date() }) {
    if (method !== 'usageAnswer' && method !== 'setUsageAnswer') return null;

    return answerOf('usage', USAGE_ANSWERS, read, write, now)(method, params);
}

/**
 * The app's theme (Дополнение 26), kept in settings.json (theme): the system's (the default), light or dark. It is
 * Electron's nativeTheme.themeSource, so the page's prefers-color-scheme, the window's colour before the page and the
 * system's own parts all follow it; set before the window is made, so a start shows no flash of the other theme.
 *   theme('theme', {}, store)                 → 'system' | 'light' | 'dark' (anything else kept reads as 'system')
 *   theme('setTheme', {theme}, store)         → the theme, kept and applied at once; null for what is not one
 *   themeAtStart(store)                       → the kept theme, applied (main.mjs, before the window)
 */
export const THEMES = ['system', 'light', 'dark'];
/** The page's own background in each (style.css --bg), the window's while the page loads or the theme changes. */
export const WINDOW_BACKGROUND = { light: '#f3efe8', dark: '#12100e' };
export const themeOf = (settings) => (THEMES.includes(settings?.theme) ? settings.theme : 'system');

export function theme(method, params, { read, write, nativeTheme }) {
    if (method === 'theme') return themeOf(read());
    if (method !== 'setTheme' || !THEMES.includes(params?.theme)) return null;
    write({ theme: params.theme });
    nativeTheme.themeSource = params.theme;

    return params.theme;
}

export function themeAtStart({ read, nativeTheme }) {
    nativeTheme.themeSource = themeOf(read());

    return nativeTheme.themeSource;
}

/** How many files Blame keeps as "Opened in Blame". */
export const BLAME_OPENED_MAX = 20;
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;

/**
 * The files the person opened in Blame, the last first, kept across the app's runs (settings.json, blameOpened):
 *   blameOpened('blameOpened', {}, store)                → [path]: those still on the disk (store.exists): one
 *                                                          removed since is not listed, and is kept, should it
 *                                                          come back
 *   blameOpened('setBlameOpened', {files: [path]}, store) → [path] as kept: whole paths of this computer only, each
 *                                                          once, at most BLAME_OPENED_MAX
 *   blameOpened('setBlameOpened', {add: path}, store)     → [path]: that one first, the kept ones after it
 */
export function blameOpened(method, params, { read, write, exists = () => true }) {
    const kept = () => (read().blameOpened ?? []).filter((f) => typeof f === 'string' && ABSOLUTE.test(f));
    if (method === 'blameOpened') return kept().filter((f) => exists(f));
    if (method !== 'setBlameOpened') return null;
    const ok = (f) => typeof f === 'string' && f.length <= 1000 && ABSOLUTE.test(f);
    // {add: path}: put first in the list as it is kept here, the others staying (a window that has not read the list yet,
    // as on a start from an editor's address, cannot wipe it). {files}: the whole list.
    let files;
    if (params?.add !== undefined) {
        if (!ok(params.add)) return null;
        const key = (f) => f.replace(/\\/g, '/').toLowerCase();
        files = [params.add, ...kept().filter((f) => key(f) !== key(params.add))];
    } else if (Array.isArray(params?.files)) files = [...new Set(params.files.filter(ok))];
    else return null;
    files = files.slice(0, BLAME_OPENED_MAX);
    write({ blameOpened: files });

    return files;
}

/** Where a session goes on: in its agent's app, or in a terminal. */
export const RESUME_PLACES = ['app', 'terminal'];

/**
 * Where the person last continued a session of each agent, kept across the app's runs (settings.json, resumeFirst:
 * {agent: place}): the Session screen puts that way first where a session has both. Only the order: a place a session
 * does not have is not offered for it, and what is kept stays.
 *   resumeFirst(read)                      → {agent: place}, only the known places
 *   setResumeFirst(agent, place, store)    → that kept, the other agents' as they were; null for an unknown place
 */
export function resumeFirst(read) {
    const kept = read().resumeFirst;
    if (!kept || typeof kept !== 'object') return {};

    return Object.fromEntries(Object.entries(kept).filter(([agent, place]) => /^[a-z-]{1,40}$/.test(agent) && RESUME_PLACES.includes(place)));
}
export function setResumeFirst(agent, place, { read, write }) {
    if (typeof agent !== 'string' || !/^[a-z-]{1,40}$/.test(agent) || !RESUME_PLACES.includes(place)) return null;
    const next = { ...resumeFirst(read), [agent]: place };
    write({ resumeFirst: next });

    return next;
}
