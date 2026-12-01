// Every date and time the window shows, in one form (Дополнение 23, finding 15: Plan limits said "01/12/2026, 00:04:11"
// where every other screen says "26 Nov 2026"): a day as "26 Nov 2026", a moment as "26 Nov 2026, 14:05", the year
// left out where the place says it is this year's (short), on every system the same; a value that is not a time says
// nothing (''), never "Invalid Date".

/** One form on every system: the day before the month ("26 Nov 2026"), the clock of 24 hours, as the app's words. */
const locale = () => 'en-GB';

/** A Date of $value (an ISO string, a time in ms, a Date), or null. */
function dateOf(value) {
    if (value === null || value === undefined || value === '') return null;
    const d = value instanceof Date ? value : new Date(typeof value === 'number' ? value : String(value));
    return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * "26 Nov 2026"; short: "26 Nov" (a place that is about the days of now: a chart's axis); short 'auto': without the
 * year when it is this year's (lists, lines of when).
 */
export function dayText(value, { short = false } = {}) {
    const d = dateOf(value);
    if (!d) return '';
    const noYear = short === 'auto' ? d.getFullYear() === new Date().getFullYear() : Boolean(short);
    return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(noYear ? {} : { year: 'numeric' }) });
}

/** "26 Nov 2026, 14:05"; short: "26 Nov, 14:05". */
export function momentText(value, { short = false } = {}) {
    const d = dateOf(value);
    return d ? `${dayText(d, { short })}, ${clockText(d)}` : '';
}

/** "14:05". */
export function clockText(value) {
    const d = dateOf(value);
    return d ? d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : '';
}

/** "Mon, 26 Nov 2026": a day in a tooltip or a table, said whole. */
export function dayLongText(value) {
    const d = dateOf(value);
    return d ? d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
}
