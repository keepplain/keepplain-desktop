/**
 * The person's answer to the app's question whether sessions also go to the cloud, kept in the app's own settings
 * (main.mjs, settings.json beside the window's size) as cloud: {"<site> <username>": {answer, at}}. The answer itself is
 * the program's setting (`keepplain auto`, per agent); what is kept here is only that this person was asked in this app
 * and what they said, so the question is put once. A person signed in as someone else, or to another site, is asked
 * again. No Electron here: read and write are the settings file's (the tests give stand-ins).
 *
 *   cloudAnswer('cloudAnswer', {site, username}, store)          → {answer, at} or null
 *   cloudAnswer('setCloudAnswer', {site, username, answer}, store) → {answer, at}, or null for what is not an answer
 */
export const CLOUD_ANSWERS = ['off', 'on', 'keep', 'later'];

export function cloudAnswer(method, params, { read, write, now = () => new Date() }) {
    const site = typeof params?.site === 'string' && params.site && params.site.length < 300 ? params.site : null;
    const username = typeof params?.username === 'string' && params.username && params.username.length < 200 ? params.username : null;
    if (!site || !username) return null;
    const key = `${site} ${username}`;
    const kept = read().cloud ?? {};
    if (method === 'cloudAnswer') return kept[key] ?? null;
    if (method !== 'setCloudAnswer' || !CLOUD_ANSWERS.includes(params?.answer)) return null;
    const answer = { answer: params.answer, at: now().toISOString() };
    write({ cloud: { ...kept, [key]: answer } });

    return answer;
}
