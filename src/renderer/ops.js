// The changes a person makes to the program's own state from the window (an agent connected or disconnected, the sending
// mode, the rules, the nudge, the words to hide, signing out, disconnecting): one at a time, in the order asked, because
// they write the same settings files. A control asked while another one works is not refused: its choice shows at once
// and it waits its turn ("Waiting…"), then works ("Saving…"); only that control is held, never its neighbours. Each
// command has an end (api.mjs: COMMAND_TIMEOUT_MS, or its own time), and a failure says in words what was not applied
// and puts the control back where things truly are.
//
// What the window shows comes from the outcome at once, not from a status read: the read that follows runs when nothing
// is left in the queue, and one that a change started or ended during is dropped (core.js loadStatus), so no late read
// puts an old value back. The pending state lives here, not on a screen: leaving a screen and coming back shows the
// change still waiting, still saving, or how it ended.
//
//   queued(work)                     → work's answer, run after everything asked before it
//   change(key, {value, run, done})  the control $key shows $value until its command ended; done(r) puts the outcome in
//                                    the state (r.ok) or returns the words of what was not applied (!r.ok); false when
//                                    $key is already pending
//   pending(key)                     → {value, phase: waiting | saving} while asked, else null
//   failure(key)                     → the words of its last failure, until it is asked again
import { loadStatus, render, state, statusChanged, toast } from './core.js';

state.ops = { pending: {}, failed: {} };
const ops = state.ops;
let tail = Promise.resolve();
let waiting = 0;

/** $work after everything asked before it; the status is read again once nothing is left to do. */
export function queued(work) {
    waiting += 1;
    const turn = tail.then(async () => {
        statusChanged();
        try {
            return await work();
        } finally {
            statusChanged();
            waiting -= 1;
            if (!waiting) loadStatus({ quiet: true });
        }
    });
    // A work that throws does not stop the ones after it.
    tail = turn.catch(() => {});

    return turn;
}

/** True while something asked is waiting or working. */
export const busy = () => waiting > 0;

export const pending = (key) => ops.pending[key] ?? null;
export const failure = (key) => ops.failed[key] ?? null;

/**
 * The control $key changed to $value: shown so at once, its command run in its turn. done(r): on success it puts the
 * outcome in state.status (what the control reads) and may return the toast's words; on failure it returns the words of
 * what was not applied (shown beside the control and as a toast) and the control reads the status again.
 */
export function change(key, { value, run, done }) {
    if (ops.pending[key]) return false;
    ops.pending[key] = { value, phase: waiting > 0 ? 'waiting' : 'saving' };
    delete ops.failed[key];
    render();
    queued(async () => {
        ops.pending[key] = { value, phase: 'saving' };
        render();
        let r;
        try {
            r = await run();
        } catch (e) {
            r = { ok: false, error: e?.message ?? String(e) };
        }
        delete ops.pending[key];
        const words = done(r);
        if (!r.ok) ops.failed[key] = words || r.error || 'It was not saved.';
        if (r.ok && words) toast(words);
        else if (!r.ok) toast(ops.failed[key], 'bad');
        render();
    });

    return true;
}

/** A line saying where a pending control is ("Waiting for the change before it…", "Saving…"), or ''. */
export function pendingWords(key, { saving = 'Saving…' } = {}) {
    const p = pending(key);
    if (!p) return '';

    return p.phase === 'waiting' ? 'Waiting for the change before it…' : saving;
}
