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

/** How many files Blame keeps as "Opened in Blame". */
export const BLAME_OPENED_MAX = 20;
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;

/**
 * The files the person opened in Blame, the last first, kept across the app's runs (settings.json, blameOpened):
 *   blameOpened('blameOpened', {}, store)                → [path]
 *   blameOpened('setBlameOpened', {files: [path]}, store) → [path] as kept: whole paths of this computer only, each
 *                                                          once, at most BLAME_OPENED_MAX
 */
export function blameOpened(method, params, { read, write }) {
    if (method === 'blameOpened') return (read().blameOpened ?? []).filter((f) => typeof f === 'string' && ABSOLUTE.test(f));
    if (method !== 'setBlameOpened' || !Array.isArray(params?.files)) return null;
    const files = [...new Set(params.files.filter((f) => typeof f === 'string' && f.length <= 1000 && ABSOLUTE.test(f)))].slice(0, BLAME_OPENED_MAX);
    write({ blameOpened: files });

    return files;
}
