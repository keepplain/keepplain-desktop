/**
 * The app's address, keepplain://blame?file=<whole path, percent-encoded>[&line=<n>[&to=<n>]]: what an editor (through
 * `keepplain blame --open file[:line]`) hands the system to open Blame at a line, or on the file alone. It comes from outside the app, so it is
 * read strictly and only read: one action (blame), only these parameters, each once; the file a whole path of this
 * computer, the lines numbers. Anything else is not an address of this app, and the app just comes to the front.
 * Nothing of it is run, or put into a command: the path goes to `keepplain serve`'s blame.file as data, as a file
 * dropped on the window does.
 */

export const SCHEME = 'keepplain';
/** Longer than any path and line a person could mean. */
const MAX = 4096;
/** api.mjs takes a path of up to 1000 characters. */
const MAX_PATH = 1000;
const LINE = /^[1-9][0-9]{0,6}$/;
/** A whole path: a drive (C:\ or C:/) on Windows, from the root elsewhere. No share (\\server): not a file an editor opens here. */
const WHOLE = { win32: /^[A-Za-z]:[\\/]/, other: /^\// };

/**
 * The address read: {file, line, to} (to: the last line of a range, line when none; both null for an address with no
 * line: the file alone), or null when it is not an address of this app's Blame (another action, a parameter not known
 * or given twice, a path not whole, a line not a number, a range with no start, broken percent-encoding, control
 * characters). platform: whose paths are whole (process.platform).
 */
export function parseLink(text, platform = process.platform) {
    if (typeof text !== 'string' || text.length > MAX) return null;
    const m = /^keepplain:\/\/blame\/?\?([^#]*)$/i.exec(text);
    if (!m) return null;
    const params = new Map();
    for (const pair of m[1].split('&')) {
        const at = pair.indexOf('=');
        if (at <= 0) return null;
        const key = pair.slice(0, at);
        let value;
        try {
            // Percent-encoding only: a "+" is a plus, as in a path (not a space, as a form would have it).
            value = decodeURIComponent(pair.slice(at + 1));
        } catch {
            return null;
        }
        if (!['file', 'line', 'to'].includes(key) || params.has(key)) return null;
        params.set(key, value);
    }
    const file = params.get('file');
    if (!file) return null;
    // eslint-disable-next-line no-control-regex
    if (file.length > MAX_PATH || /[\u0000-\u001f\u007f]/.test(file)) return null;
    if (!(platform === 'win32' ? WHOLE.win32 : WHOLE.other).test(file)) return null;
    // No line (`keepplain blame --open <file>`, an editor's empty macros): the file, no line picked. A range needs its start.
    if (!params.has('line')) return params.has('to') ? null : { file, line: null, to: null };
    const line = params.get('line');
    if (!LINE.test(line)) return null;
    const to = params.has('to') ? params.get('to') : line;
    if (!LINE.test(to) || Number(to) < Number(line)) return null;

    return { file, line: Number(line), to: Number(to) };
}

/** The app's address among a command line's arguments (a second start, a cold start): the first that is one, or null. */
export function linkIn(argv) {
    if (!Array.isArray(argv)) return null;
    const arg = argv.find((a) => typeof a === 'string' && a.toLowerCase().startsWith(`${SCHEME}:`));

    return arg ?? null;
}

/**
 * Where an address goes until the page can take it: the page asks once it can (take), and from then on each address
 * is sent to it as it comes (deliver). A second address before the page is ready replaces the first: the last one the
 * person clicked is the one they mean. A keepplain: address the app could not read goes on as {refused: true} (nothing
 * of it: the person is told nothing was opened); a command line with no address at all, nothing (the window only
 * comes to the front).
 */
export function createLinks({ send, wait = () => {}, platform = process.platform }) {
    let pending = null;
    let ready = false;

    return {
        /** Takes an address (or a command line holding one); true when it was one of this app's and read. */
        take(textOrArgv) {
            const text = Array.isArray(textOrArgv) ? linkIn(textOrArgv) : textOrArgv;
            if (typeof text !== 'string' || !text.toLowerCase().startsWith(`${SCHEME}:`)) return false;
            const link = parseLink(text, platform) ?? { refused: true };
            if (ready) send(link);
            else {
                // Kept for the page (the welcome is open): it is told that one waits, each time one comes.
                pending = link;
                wait(link);
            }

            return !link.refused;
        },
        /** What waits for the page, without taking it (the welcome says that something does). */
        peek() {
            return pending;
        },
        /** The page is ready: the address kept until now, if any (once). */
        ready() {
            ready = true;
            const link = pending;
            pending = null;

            return link;
        },
    };
}
