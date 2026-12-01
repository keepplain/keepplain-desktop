// The one history of the window (Дополнение 23, finding 6): every way back is a step back along it — a screen's back
// button, Escape, Alt+←, a crumb of a trail — and forward is Alt+→. A step is a screen and its place there, as the
// screen gives it (shell.js: a screen's place() and restore(place)): a session and its turn, a file of Blame and its
// lines, the filters of Sessions, the words of Search, a task. Going somewhere (shell.js go) keeps where the person is
// now in the step they leave, then adds the new one; a step back restores the place kept, and is not a new step.
//
// No window here: the tests run it under Node.

/**
 * A history of at most $max steps: [{view, place}], `at` the step shown. A visit after steps back drops the steps
 * ahead (as a browser's). The same screen with the same place again is not a new step.
 */
export function createHistory(max = 50) {
    let list = [];
    let at = -1;
    // The same step: the same screen at the same thing (a place's key: a session's id, a file), wherever in it.
    const keyOf = (place) => (place && 'key' in place ? place.key : JSON.stringify(place ?? null));
    const same = (a, b) => a?.view === b?.view && keyOf(a?.place) === keyOf(b?.place);

    return {
        /** A screen shown by going there: a new step; the step shown again (opened anew) is the same step, its place now. */
        visit(view, place = null) {
            const step = { view, place };
            if (same(list[at], step)) {
                list[at] = step;
                return;
            }
            list = [...list.slice(0, at + 1), step].slice(-max);
            at = list.length - 1;
        },
        /** Where the person is now on the step shown (kept when they go elsewhere, restored when they come back). */
        keep(place) {
            if (list[at]) list[at] = { ...list[at], place };
        },
        /** $n steps back (1 by default): the step there, or null when there is none so far back. */
        back(n = 1) {
            if (at - n < 0) return null;
            at -= n;
            return list[at];
        },
        /** A step forward: the step there, or null. */
        forward() {
            if (at >= list.length - 1) return null;
            at += 1;
            return list[at];
        },
        /** The step $n back from the one shown, without going there (a trail's crumbs, a back button's words). */
        peek(n = 1) {
            return list[at - n] ?? null;
        },
        get now() {
            return list[at] ?? null;
        },
        get size() {
            return list.length;
        },
    };
}
