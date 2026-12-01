// Room for the code: the sidebar folded to its icons (its button, Ctrl+B), the width of Blame's panel (its grip) and of a
// session's list of prompts (its grip),
// kept across restarts (localStorage). The width a panel gets is always one the window has room for: the code keeps
// CODE_MIN beside it, the panel never goes below WHY_W.min.
export const WHY_W = { min: 300, max: 760, def: 400, step: 24 };
export const CODE_MIN = 440;

/** The panel's width: the one wanted (the default when none), within what the layout's $room leaves the code. */
export function whyWidth(want, room) {
    const w = Number.isFinite(want) && want > 0 ? want : WHY_W.def;
    const top = Number.isFinite(room) ? Math.max(WHY_W.min, Math.min(WHY_W.max, room - CODE_MIN)) : WHY_W.max;

    return Math.round(Math.max(WHY_W.min, Math.min(top, w)));
}

/** A session's list of prompts (its grip, as Blame's panel): the turns keep TURNS_MIN beside it. */
export const TOC_W = { min: 180, max: 520, def: 236, step: 24 };
export const TURNS_MIN = 480;

/** The list's width: the one wanted (the default when none), within what the session's $room leaves the turns. */
export function tocWidth(want, room) {
    const w = Number.isFinite(want) && want > 0 ? want : TOC_W.def;
    const top = Number.isFinite(room) ? Math.max(TOC_W.min, Math.min(TOC_W.max, room - TURNS_MIN)) : TOC_W.max;

    return Math.round(Math.max(TOC_W.min, Math.min(top, w)));
}

const SIDE = 'kp.side.mini';
const WHY = 'kp.blame.why-width';
const TOC = 'kp.session.toc-width';

/** What the person chose, in $store (localStorage; none, or one that refuses: nothing is kept, nothing breaks). */
export function createRoom(store) {
    const read = (k) => {
        try {
            return store?.getItem(k) ?? null;
        } catch {
            return null;
        }
    };
    const write = (k, v) => {
        try {
            if (v === null) store?.removeItem(k);
            else store?.setItem(k, String(v));
        } catch {
            // kept for this run only
        }
    };

    return {
        get sideMini() {
            return read(SIDE) === '1';
        },
        set sideMini(on) {
            write(SIDE, on ? '1' : null);
        },
        get whyWidth() {
            const v = Number(read(WHY));
            return Number.isFinite(v) && v > 0 ? v : null;
        },
        set whyWidth(w) {
            write(WHY, Number.isFinite(w) && w > 0 ? Math.round(w) : null);
        },
        get tocWidth() {
            const v = Number(read(TOC));
            return Number.isFinite(v) && v > 0 ? v : null;
        },
        set tocWidth(w) {
            write(TOC, Number.isFinite(w) && w > 0 ? Math.round(w) : null);
        },
    };
}

export const room = createRoom(globalThis.localStorage);
