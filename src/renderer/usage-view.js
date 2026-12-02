// The daily usage report's words and HTML (parts/usage.js draws them: the question on Home, the Settings card), from what
// `keepplain serve`'s usage.* methods answer (the plugin's scripts/local/serve.mjs, "The daily usage report"). The
// report goes only with the person's yes, and the program sends it, not the app; what goes is shown exactly as it goes:
// the JSON of each report (JSON.stringify(report, null, 2)) with the program's note beside each of its keys.
import { alertHtml, esc, plural } from './lib/html.js';
import { dayLongText, dayText, momentText } from './lib/dates.js';

/**
 * What the daily usage report holds and who sends it: one source for Home's question and Settings' card (finding 2 of
 * the recheck), by the program's code (c8f76a5: lib/usage-metrics.mjs, lib/usage-report.mjs, local/serve-usage.mjs,
 * lib/hooks.mjs): install, app, program, os, os_version, arch, language, state, size, used, hooks, faults; with the
 * sign-in only; sent by the program (serve at its start and hourly, and an agent's SessionStart hook in the background
 * while the app is closed), the days not sent yet together, up to 7. Short: every kind of what goes and who sends it,
 * never less than the whole; whole: each field, behind "What exactly goes".
 */
export const USAGE_GOES = {
    short: (site) => `Once a day, with your account, to ${site}: a random id of this install, what you use in the app, your system, the state and rough sizes of your index, memory and tasks, whether the hooks ran, and what broke. The program sends it, also from an agent’s session start while the app is closed.`,
    full: (site) => `Once a day, when a day you used KeepPlain is over, to ${site}, with your sign-in, so it is tied to your account: a random id of this install; the app’s and the program’s versions; your system, its version, the processor and the language; which screens and actions you used and how often; whether the index and sending are on, how many days sessions are kept and which agents are connected; rough sizes of your sessions, memory and tasks; whether the memory and rules hooks ran; and what broke.`,
    who: 'The program sends it, not the app: while the app runs, at its start and every hour; while the app is closed, an agent’s session start runs it in the background. Days not sent yet go together, up to the last 7. Signed out, nothing goes until you sign in again. Settings shows the report that goes next; it goes without waiting for you to look.',
    never: 'It never includes your sessions, code, file names or what you search for.',
};

/** The question, as the site's session proposed it: both answers of equal weight, none picked before. */
export const QUESTION = {
    title: 'Help us make KeepPlain better?',
    after: `${USAGE_GOES.never} You can turn it off any time in Settings.`,
    yes: 'Send usage reports',
    no: 'No thanks',
    example: 'See an example',
};

/**
 * Home's card with the question: both answers the same kind of button (neither the page's primary one), nothing picked
 * before, and the example on request ($example: its HTML, drawn under the answers). $busy: the yes is being saved.
 * $goes: what goes, short, with "What exactly goes" opening the whole (USAGE_GOES, drawn as Settings draws it).
 */
export function questionHtml({ busy = false, outcome = null, example = null, exampleOpen = false, iconHtml = '', goes = '' } = {}) {
    const dis = busy ? 'disabled' : '';

    return `<section class="card usage-ask" aria-labelledby="usage-ask-title">
        <div class="row-card-head">${iconHtml}<div class="grow"><h2 id="usage-ask-title">${esc(QUESTION.title)}</h2>
            ${goes}<p class="muted">${esc(QUESTION.after)}</p></div></div>
        <div class="usage-answers"><button class="btn" data-action="usage-yes" ${dis}>${busy ? '<span class="spinner"></span>' : ''}${esc(QUESTION.yes)}</button>
            <button class="btn" data-action="usage-no" ${dis}>${esc(QUESTION.no)}</button>
            <button class="link" data-action="usage-example" aria-expanded="${exampleOpen}">${esc(QUESTION.example)}</button></div>
        ${outcome ? alertHtml(outcome.kind, outcome.text) : ''}
        ${exampleOpen && example ? example : ''}
    </section>`;
}

/**
 * Whether Home asks now: signed in (a report goes with this account's sign-in), a program that has the reports, not on
 * already (said yes elsewhere: nothing to ask), not answered in this app for this account ($saved null: undefined is
 * not read yet), and not while the cloud question is on screen (one question at a time).
 */
export function usageQuestionNeeded({ signedIn, status, saved, cloudAsked = false }) {
    return Boolean(signedIn && status && !status.on && saved === null && !cloudAsked);
}

/**
 * Whether a screen or an action goes to usage.count: the reports on, and a value the program takes. The program says
 * which it takes when it refuses one (-32602, data.allowed): $allowed is that list once known (null before), so the app
 * keeps no list of its own; a value it refused once is not sent again.
 */
export function countable(value, { on, allowed = null, refused = new Set() } = {}) {
    if (!on || typeof value !== 'string' || refused.has(value)) return false;

    return !allowed || allowed.includes(value);
}

// The one form of a date of the window (lib/dates.js).
const when = (iso) => momentText(iso, { short: 'auto' });
const since = (iso) => dayText(iso);
const dayWords = (day) => (day ? dayLongText(`${day}T12:00:00Z`) : '');

/** Where the reports stand, in a line: off, on and when the next goes, or why nothing goes now. */
export function statusLine(st) {
    if (!st) return '';
    if (!st.on) return 'Off: nothing is counted and nothing is sent.';
    const from = st.since ? ` since ${since(st.since)}` : '';
    const who = st.account ? ` for @${st.account}` : '';
    if (st.blocked) return `On${from}${who}, but the site refused the sign-in, so nothing goes until you sign in again.`;
    if (!st.signed_in) return `On${from}${who}. You are signed out here: the reports wait until you sign in.`;
    if (st.retry_at && Date.parse(st.retry_at) > Date.now()) return `On${from}${who}. The site asked to wait: the next try is after ${when(st.retry_at)}.`;

    return `On${from}${who}. A report goes once a day, for the day before.`;
}

/**
 * A report as it goes: its JSON, line by line, with the note of each top-level key beside it (notes: {key: line}, the
 * program's FIELD_NOTES). Nothing in it is HTML.
 */
export function reportHtml(report, notes = {}) {
    if (!report) return '';
    const lines = JSON.stringify(report, null, 2).split('\n');
    // Each top-level key with the lines under it, one block: its note beside the whole block, the JSON unbroken.
    const blocks = [];
    for (const line of lines) {
        const key = line.match(/^ {2}"([^"]+)":/)?.[1] ?? null;
        if (key !== null || !blocks.length || line === '}') blocks.push({ key, lines: [line] });
        else blocks.at(-1).lines.push(line);
    }

    return `<div class="uj" role="group" aria-label="The report as it is sent">${blocks.map((b) => {
        const note = b.key && notes[b.key] ? esc(notes[b.key]) : '';
        return `<pre class="uj-block">${b.lines.map((l) => `<code class="uj-line">${esc(l)}</code>`).join('\n')}</pre><span class="uj-note">${note}</span>`;
    }).join('')}</div>`;
}

/** What became of a day's report, in words (Day.status, result, problems). */
export function dayStatus(d) {
    const problems = (d.problems ?? []).map((p) => `${p.path || 'the report'}: ${p.code}`).join(', ');
    switch (d.status) {
        case 'sent': return { kind: 'ok', text: d.result === 'replaced' ? 'Sent again: it replaced the earlier one' : d.result === 'unchanged' ? 'Sent: the site already had it' : 'Sent' };
        case 'rejected': return { kind: 'bad', text: `The site refused it${problems ? ` (${problems})` : ''}; not sent again` };
        case 'invalid': return { kind: 'bad', text: `Not sent: it did not pass the check here${problems ? ` (${problems})` : ''}` };
        case 'empty': return { kind: 'muted', text: 'Nothing was counted that day, so nothing was sent' };
        case 'waiting': return { kind: 'warn', text: 'Waiting: it goes later' };
        case 'failed': return { kind: 'warn', text: `The site did not answer${d.error ? ` (${d.error})` : ''}: tried again within the hour` };
        default: return { kind: 'muted', text: String(d.status ?? '') };
    }
}

/** The day of a report, as a heading. */
export const dayTitle = (day) => dayWords(day);

/**
 * What "Turn off and delete what was sent" did (usage.forget: {deleted, asked, waiting}), said as it went: the site
 * could not be asked (no network, signed out) is not "deleted".
 */
export function forgetText(r, host = 'keepplain.com') {
    if (!r) return { kind: 'bad', text: 'KeepPlain could not do that.' };
    if (r.asked) {
        const n = Number(r.deleted ?? 0);
        return { kind: 'ok', text: `Turned off. ${host} deleted ${n ? plural(n, 'report') : 'everything'} this computer sent, and the copies here are gone.` };
    }

    return {
        kind: 'warn',
        text: `Turned off, and the copies here are gone. ${host} could not be asked to delete what was sent: KeepPlain asks it again the next time it reaches it.`,
    };
}

/**
 * The line every "what leaves this computer" adds while the reports are on: what goes and what never does. Empty
 * while they are off (then nothing of it goes).
 */
