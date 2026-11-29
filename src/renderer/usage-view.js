// The daily usage report's words and HTML (parts/usage.js draws them: the question on Home, the Settings card), from what
// `keepplain serve`'s usage.* methods answer (the plugin's scripts/local/serve.mjs, "The daily usage report"). The
// report goes only with the person's yes, and the program sends it, not the app; what goes is shown exactly as it goes:
// the JSON of each report (JSON.stringify(report, null, 2)) with the program's note beside each of its keys.
import { alertHtml, esc, plural, LOCALE } from './lib/html.js';

/** The question, as the site's session proposed it: both answers of equal weight, none picked before. */
export const QUESTION = {
    title: 'Help us make KeepPlain better?',
    text: 'Once a day, the app can send us a short report: which screens you opened and how often, the versions you run, your system, and when something broke. It never includes your sessions, code, file names or what you search for. You can see every report before it goes, and turn this off any time in Settings.',
    yes: 'Send usage reports',
    no: 'No thanks',
    example: 'See an example',
};

/**
 * Home's card with the question: both answers the same kind of button (neither the page's primary one), nothing picked
 * before, and the example on request ($example: its HTML, drawn under the answers). $busy: the yes is being saved.
 */
export function questionHtml({ busy = false, outcome = null, example = null, exampleOpen = false, iconHtml = '' } = {}) {
    const dis = busy ? 'disabled' : '';

    return `<section class="card usage-ask" aria-labelledby="usage-ask-title">
        <div class="row-card-head">${iconHtml}<div class="grow"><h2 id="usage-ask-title">${esc(QUESTION.title)}</h2>
            <p class="muted">${esc(QUESTION.text)}</p></div></div>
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

const when = (iso, opts = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) => (iso ? new Date(iso).toLocaleString(LOCALE, opts) : '');
const dayWords = (day) => (day ? new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, { weekday: 'short', month: 'short', day: 'numeric' }) : '');

/** Where the reports stand, in a line: off, on and when the next goes, or why nothing goes now. */
export function statusLine(st) {
    if (!st) return '';
    if (!st.on) return 'Off: nothing is counted and nothing is sent.';
    const since = st.since ? ` since ${when(st.since, { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
    const who = st.account ? ` for @${st.account}` : '';
    if (st.blocked) return `On${since}${who}, but the site refused the sign-in, so nothing goes until you sign in again.`;
    if (!st.signed_in) return `On${since}${who}. You are signed out here: the reports wait until you sign in.`;
    if (st.retry_at && Date.parse(st.retry_at) > Date.now()) return `On${since}${who}. The site asked to wait: the next try is after ${when(st.retry_at)}.`;

    return `On${since}${who}. A report goes once a day, for the day before.`;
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
export const usageLeaves = (on) => (on ? 'With your yes, a daily usage report goes too: counts of screens and actions, never your sessions, code or searches.' : '');
