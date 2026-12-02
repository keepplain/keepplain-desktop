// The Storage page (screens/storage.js) as words and plain data, from what `keepplain serve`'s storage.* answer (the
// plugin's scripts/local/serve.mjs, "Storage"): sizes in one way of writing them everywhere, each part of KeepPlain's
// folder in plain words, the truth a confirmation says before a part is cleared or a shorter keeping time is set, what an
// answer or storage.pruned means for the person, and the one clearing at a time. No DOM: test/storage-view.test.mjs
// checks it as it is.
import { plural } from './lib/html.js';

const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const sessions = (value) => `${n(value)} session${Number(value) === 1 ? '' : 's'}`;
const files = (value) => `${n(value)} file${Number(value) === 1 ? '' : 's'}`;
/**
 * The worktree part as counted: the changes seen in N sessions, in M intervals (an interval: between two snapshots of a
 * session, in the agent's turns or between them).
 */
const capitalFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const seenIn = (part) => `changes seen in ${sessions(part.sessions)} (${n(part.intervals)} ${Number(part.intervals) === 1 ? 'interval' : 'intervals'})`;

/* ---------- sizes ---------- */

/**
 * Units of 1024 on Windows, as Explorer counts them (a 389,939,200-byte file is "372 MB" there), 1000 elsewhere, as
 * Finder and the Linux file managers do: the number here is the one the person sees beside the file. Set once, from the
 * platform the app runs on (screens/storage.js).
 */
let base = 1024;
export const setSizeBase = (platform) => (base = platform === 'win32' ? 1024 : 1000);

const UNITS = ['KB', 'MB', 'GB', 'TB'];
/** Bytes as a person reads them: "372 MB", "3.4 MB", "124 KB", "0 KB"; one decimal under 10. */
export function size(bytes, unit = base) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b === 0) return '0 KB';
    if (b < unit) return `${b} byte${b === 1 ? '' : 's'}`;
    let v = b / unit;
    let i = 0;
    while (v >= unit - 0.5 && i < UNITS.length - 1) {
        v /= unit;
        i++;
    }
    const text = v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v));

    return `${text} ${UNITS[i]}`;
}

/* ---------- the parts ---------- */

/**
 * The six parts of KeepPlain's folder, in the order the page shows them: what each is, where it comes from, and
 * whether it can be cleared here (memory and other never are).
 */
export const PARTS = [
    {
        part: 'index',
        title: 'Index of your sessions',
        what: 'Your agents’ sessions as KeepPlain read them, for Sessions, Search and Tasks.',
        from: 'Read from your agents’ own session files, so it can be read again from them.',
        clear: true,
    },
    {
        part: 'memory',
        title: 'Memory',
        what: 'The records you confirmed, their history and quotes, and your answers on tasks.',
        from: 'Nothing else has them, so the app never clears it: you archive records one by one on the Memory screen.',
        clear: false,
    },
    {
        part: 'snapshots',
        title: 'Snapshots of your work',
        what: 'The state of the working tree at each turn of a session, kept 14 days: what /keepplain:build shows as changed per turn.',
        from: 'Taken by KeepPlain as your agents work.',
        clear: true,
    },
    {
        part: 'worktree',
        title: 'Recorded file changes',
        note: 'used by Blame',
        what: 'Which files changed between two snapshots of the working tree, in your agents’ turns and between them: what Blame tells of lines no edit call wrote (an agent’s command, another session at work, by hand).',
        from: 'Kept after the snapshots go. Clearing or reading the index again leaves it; the keeping time below takes a session’s part with the session.',
        clear: true,
    },
    {
        part: 'readers',
        title: 'Copies of other agents’ sessions',
        note: 'Copilot, Gemini CLI, OpenCode and others',
        what: 'Sessions of agents KeepPlain reads through a reader (Copilot, Gemini CLI, OpenCode and others), written out by KeepPlain.',
        from: 'Written again from the agent’s own store whenever its session is listed, as long as the agent keeps it.',
        clear: true,
    },
    {
        part: 'other',
        title: 'Program and settings',
        what: 'The program itself, settings and sign-in, logs, and small files of the hooks.',
        from: 'Not cleared here.',
        clear: false,
    },
];
export const partOf = (name) => PARTS.find((p) => p.part === name);

/** The parts with their bytes and share of the total, the biggest share shown first in the bar (the page keeps PARTS' order). */
export function shares(usage) {
    const total = Number(usage?.total ?? 0);

    return PARTS.map((p) => {
        const bytes = Number(usage?.parts?.[p.part]?.bytes ?? 0);
        return { ...p, bytes, share: total ? bytes / total : 0 };
    });
}

/** A part in one line under its title: "2,002 sessions", "12 records", "501 files of 253 sessions". */
export function partCount(name, part) {
    if (!part) return '';
    if (name === 'index') return sessions(part.sessions);
    if (name === 'memory') return plural(Number(part.records ?? 0), 'record');
    if (name === 'other') return files((part.items ?? []).reduce((sum, i) => sum + Number(i.files ?? 0), 0));
    if (name === 'worktree') {
        // cleared: the sessions whose part the person cleared (kept as having had snapshots).
        const cleared = Number(part.cleared ?? 0);
        if (Number(part.intervals)) return `${capitalFirst(seenIn(part))}${cleared ? `, cleared for ${sessions(cleared)}` : ''}`;
        return cleared ? `Cleared for ${sessions(cleared)}` : 'Empty';
    }
    if (!Number(part.files)) return 'Empty';

    return `${files(part.files)} of ${sessions(part.sessions)}`;
}

/**
 * What the worktree part says once cleared (storage.usage parts.worktree.cleared): for how many sessions, and that the
 * fresh ones come back. null when nothing of it was cleared.
 */
export function worktreeCleared(part) {
    const cleared = Number(part?.cleared ?? 0);
    if (!cleared) return null;

    return `The changes seen by snapshots were cleared for ${sessions(cleared)}, and that holds: they do not come back by themselves, in Blame or in what is sent to the site. ${restoreState(part).text}`;
}

/**
 * The way back of what was cleared (storage.restore, the person's to ask): {text, count, can}. restorable: of the
 * sessions cleared, those whose snapshots are still there (14 days); the others cannot come back. null when nothing
 * was cleared.
 */
export function restoreState(part) {
    const cleared = Number(part?.cleared ?? 0);
    if (!cleared) return null;
    const restorable = Math.min(cleared, Number(part?.restorable ?? 0));
    const text = !restorable
        ? `None can be brought back: the snapshots of ${cleared === 1 ? 'that session are' : `all ${sessions(cleared)} are`} gone (they are kept 14 days).`
        : restorable === cleared
            ? `It can be brought back for ${cleared === 1 ? 'that session' : `all ${sessions(cleared)}`}: ${cleared === 1 ? 'its snapshots are' : 'their snapshots are'} still here.`
            : `It can be brought back for ${sessions(restorable)} of the ${n(cleared)} cleared; the others’ snapshots are gone.`;

    return { text, count: restorable, can: restorable > 0 };
}

/** Why the button that brings it back is off, in one line (nothing when it works). */
export function restoreOff(part, { going = false, busy = false, refused = false } = {}) {
    const state = restoreState(part);
    if (!state) return null;
    if (refused) return 'Bringing back is off in this window (opened from an agent’s environment).';
    if (!state.can) return 'Nothing can be brought back: the snapshots it would come from are gone.';
    if (going) return 'Indexing is running: this can be brought back once it is done.';
    if (busy) return 'Another part is being cleared or brought back: one at a time.';

    return '';
}

/**
 * A storage.restore answer for the person: {kind, text}. Came back: for how many sessions and intervals, those whose
 * snapshots were gone, and that the index reads them again now (the sidebar says how far).
 */
export function restoreOutcome(r) {
    if (r?.ok) {
        const done = (r.result?.restored ?? []).find((x) => x.part === 'worktree') ?? {};
        const back = Number(done.sessions ?? 0);
        const gone = Number(done.gone ?? 0);
        const lost = gone ? `; ${sessions(gone)} had no snapshots left` : '';
        if (!back) return { kind: 'warn', text: `Nothing came back${lost}.` };

        return { kind: 'going', text: `Came back for ${sessions(back)}, ${n(done.intervals)} ${Number(done.intervals) === 1 ? 'interval' : 'intervals'}${lost}. The index reads ${back === 1 ? 'that session' : 'those sessions'} again now: Blame answers by them as it does.` };
    }
    const code = r?.code;
    if (code === -32004) return { kind: 'later', text: 'Indexing is running right now: this can be brought back once it is done. Nothing was changed.' };
    if (code === -32001) return { kind: 'refused', text: REFUSED };
    if (code === 'old_program' || code === -32601) return { kind: 'old', text: 'This needs a newer KeepPlain: restart the app after it updates, or run keepplain update.' };

    return { kind: 'failed', text: `Could not bring it back: ${r?.error || 'KeepPlain did not answer.'}` };
}

/** The sessions of the index its agents still keep (those a clear or a rebuild reads back). */
export const kept = (index) => Math.max(0, Number(index?.sessions ?? 0) - Number(index?.gone ?? 0));

/* ---------- how long reading takes ---------- */

/**
 * How long reading $count sessions again would take, from the last run of every session when it read most of what it
 * looked at (a run that read only what changed says nothing of a full one): "about 8 minutes", or null when nothing
 * says (the program gives no estimate of its own).
 */
export function readTime(run, count) {
    if (!run || run.scope === 'sessions' || run.status !== 'done' || !run.started_at || !run.finished_at) return null;
    const indexed = Number(run.indexed ?? 0);
    if (indexed < 100 || indexed < 0.5 * Number(run.total ?? 0)) return null;
    const ms = Date.parse(run.finished_at) - Date.parse(run.started_at);
    if (!(ms > 0)) return null;
    const min = (ms / indexed) * Number(count ?? 0) / 60_000;
    if (min < 1) return 'under a minute';

    return `about ${plural(Math.round(min), 'minute')}`;
}

const readTimeText = (time) => (time ? `It takes ${time} (as long as the last full reading did).` : 'How long depends on how many sessions there are: thousands take minutes. The sidebar shows how far it is.');

/* ---------- confirmations ---------- */

const UNTOUCHED = 'Your agents’ own session files and the memory are not touched.';

/**
 * What the person reads before a part is cleared: {message, detail, yes} for the window's confirmation (main.mjs: Cancel
 * is the default, so Enter does not clear). The truth of that part: the space it gives back, what comes back by itself,
 * what does not (the index's sessions whose files are gone, by number), and what stays. run: index.status's last run,
 * for how long reading back takes.
 */
export function clearConfirm(name, usage, { run = null } = {}) {
    const part = usage?.parts?.[name] ?? {};
    const back = `${size(part.bytes)} goes back to the disk.`;
    if (name === 'index') {
        const gone = Number(part.gone ?? 0);
        const keep = kept(part);
        const lost = gone
            ? `${sessions(gone)} will not come back: their agents removed their files (Claude Code removes sessions after 30 days unless told otherwise), so the index holds the only copy.`
            : 'Every session in it is still in your agents’ files: none is lost.';

        return {
            message: 'Clear the index of your sessions?',
            detail: [
                back,
                lost,
                `Nothing is read back by itself: afterwards, “Read my sessions back” reads the ${sessions(keep)} your agents still keep. ${readTimeText(readTime(run, keep))} Until then Sessions, Search and Tasks show only the sessions your agents add as they end, and Blame cannot tell which session wrote a line: it says the index has not read it yet.`,
                `${UNTOUCHED} Your answers on tasks and the agents’ links to tasks stay.`,
            ].join('\n\n'),
            yes: 'Clear the index',
        };
    }
    if (name === 'snapshots') {
        return {
            message: 'Clear the snapshots of your work?',
            detail: [
                `${back} That is ${files(part.files)} of ${sessions(part.sessions)}.`,
                'They do not come back: what /keepplain:build shows as changed at each turn is lost for these sessions. A session running now starts its snapshots again.',
                `${UNTOUCHED} The index stays as it is.`,
            ].join('\n\n'),
            yes: 'Clear the snapshots',
        };
    }
    if (name === 'worktree') {
        return {
            message: 'Clear the changes seen by snapshots?',
            detail: [
                `Most of its ${size(part.bytes)} goes back to the disk: the ${seenIn(part)}.`,
                'What is cleared does not come back by itself: Blame no longer says that an agent’s command, another session at work or your own hand made a line, and a session sent to the site goes without these changes.',
                'For sessions of the last 14 days you can bring it back with the button on this card, from their snapshots. For older ones it is gone.',
                'The snapshots themselves are not touched, nor your agents’ session files or the memory. New sessions are recorded as usual.',
            ].join('\n\n'),
            yes: 'Clear it',
        };
    }
    if (name === 'readers') {
        const loose = Number(part.not_indexed?.sessions ?? 0);
        return {
            message: 'Clear the copies for readers?',
            detail: [
                `${back} That is ${files(part.files)} of ${sessions(part.sessions)}.`,
                'Each copy is written again from its agent’s own store when its session is next listed (an index run, a session’s start), as long as the agent keeps it. The index keeps what it read either way.',
                loose ? `${sessions(loose)} of them ${loose === 1 ? 'is' : 'are'} not in the index: one whose agent no longer keeps it is gone for good.` : null,
                UNTOUCHED,
            ].filter(Boolean).join('\n\n'),
            yes: 'Clear the copies',
        };
    }
    throw new Error(`${name} is not cleared here.`);
}

/** Before every session is read again (index.run with rebuild): how long, what is lost, what stays. */
export function rebuildConfirm(usage, { run = null } = {}) {
    const index = usage?.parts?.index ?? {};
    const gone = Number(index.gone ?? 0);
    const keep = kept(index);

    return {
        message: 'Read every session again?',
        detail: [
            `The index is emptied and the ${sessions(keep)} your agents still keep are read again. ${readTimeText(readTime(run, keep))}`,
            gone ? `${sessions(gone)} will not come back: their agents removed their files, so the index holds the only copy.` : 'Every session in it is still in your agents’ files: none is lost.',
            'It goes on in the background, also when KeepPlain is closed. Sessions, Search and Tasks fill up again as it reads.',
            `${UNTOUCHED} Your answers on tasks and the agents’ links to tasks stay.`,
        ].join('\n\n'),
        yes: 'Read again',
    };
}

/* ---------- answers ---------- */

const REFUSED = 'Changes are off in this window: KeepPlain was started from an agent’s environment, and clearing or the keeping time is yours to decide. Open KeepPlain on its own to change them.';

/**
 * storage.clear's answer for one part, for the person: {kind, text, cleared?}. kind ok (all of it went), partly (some
 * files are held open), later (an index run holds the index: not a failure), refused (this window takes no decisions),
 * old (a program without the call), failed.
 */
export function clearOutcome(name, r) {
    const title = partOf(name)?.title.toLowerCase() ?? name;
    if (r?.ok) {
        const done = (r.result?.cleared ?? []).find((c) => c.part === name) ?? { bytes: 0, files: 0, failed: 0 };
        const failed = Number(done.failed ?? 0);
        const what = name === 'index' ? 'The index is cleared' : `${partOf(name)?.title ?? name}: cleared`;
        const count = Number(done.files) ? ` (${files(done.files)})` : '';
        if (failed) {
            return {
                kind: 'partly', cleared: done,
                text: `${what}: ${size(done.bytes)} back${count}. ${files(failed)} could not be removed: a session is writing ${failed === 1 ? 'it' : 'them'} right now. Clear again once it ends.`,
            };
        }

        return { kind: 'ok', cleared: done, text: `${what}: ${size(done.bytes)} back${count}.` };
    }
    const code = r?.code;
    if (code === -32004 && (r.details?.why ?? 'indexing') === 'indexing') return { kind: 'later', text: `Indexing is running right now: ${name === 'index' ? 'the index' : 'this'} can be cleared once it is done. Nothing was cleared.` };
    if (code === -32001) return { kind: 'refused', text: REFUSED };
    if (code === 'old_program' || code === -32601) return { kind: 'old', text: 'This needs a newer KeepPlain: restart the app after it updates, or run keepplain update.' };

    return { kind: 'failed', text: `Could not clear the ${title}: ${r?.error || 'KeepPlain did not answer.'}` };
}

/* ---------- the keeping time ---------- */

const KEEP_LABELS = { null: 'Keep forever', 365: '1 year', 90: '90 days', 30: '30 days' };
export const keepLabel = (days) => KEEP_LABELS[days ?? null] ?? `${days} days`;
/** Longest first: the default, then each shorter one. */
const KEEP_ORDER = [null, 365, 90, 30];
const longer = (a, b) => (a === null ? b !== null : b !== null && a > b);

/**
 * storage.keep's choices as the page offers them, longest first: {days, label, text, current, shorter, sessions, bytes}.
 * text: what that choice takes out of the index now, said before it is chosen.
 */
export function keepOptions(keep) {
    const current = keep?.days ?? null;
    const byDays = new Map((keep?.choices ?? []).map((c) => [c.days ?? null, c]));

    return KEEP_ORDER.filter((d) => d === null || byDays.has(d)).map((days) => {
        const c = byDays.get(days) ?? { sessions: 0, bytes: 0 };
        let text;
        if (days === null) text = 'Every session stays in the index, however old (the default).';
        else if (!Number(c.sessions)) text = `Sessions last changed more than ${keepLabel(days)} ago leave the index. None is that old now.`;
        else text = `Sessions last changed more than ${keepLabel(days)} ago leave the index: ${sessions(c.sessions)} now, about ${size(c.bytes)}.`;

        return { days, label: keepLabel(days), text, current: days === current, shorter: longer(current, days), sessions: Number(c.sessions ?? 0), bytes: Number(c.bytes ?? 0) };
    });
}

/** Before a shorter keeping time: what leaves the index now, that it is only the index, and how a session comes back. */
export function keepConfirm(option) {
    const now = option.sessions ? `${sessions(option.sessions)} (about ${size(option.bytes)}) leave the index now` : 'No session is that old now';

    return {
        message: `Keep only the last ${option.label} of sessions in the index?`,
        detail: [
            `Sessions whose files last changed more than ${option.label} ago are taken out of KeepPlain’s index. ${now}, and every session that gets that old leaves it later.`,
            'Only the index: your agents’ own session files and the memory stay as they are.',
            'A session comes back when its agent writes to it again, or when you make the time longer (at the next indexing). One whose file its agent has removed since does not come back.',
        ].join('\n\n'),
        yes: `Keep ${option.label}`,
    };
}

/**
 * storage.pruned for the person: {kind: ok | later | bad, text}. busy: an index run held the index and applies the time
 * itself; by_run: that run did, at its end (removed: what it took out); error: applying it failed (the time is set all
 * the same).
 */
export function prunedText(p) {
    const label = p?.keep_days ? keepLabel(p.keep_days) : 'forever';
    if (p?.error) return { kind: 'bad', text: `The keeping time is set to ${label}, but taking the older sessions out failed: ${p.error}` };
    if (p?.by_run) {
        const removed = Number(p.removed ?? 0);
        return { kind: 'ok', text: removed ? `Indexing is done, and it took ${sessions(removed)} older than ${label} out of the index.` : `Indexing is done: no session in the index is older than ${label}.` };
    }
    if (p?.busy) return { kind: 'later', text: `The keeping time is set to ${label}. Indexing is running, so it takes the older sessions out itself when it is done.` };
    const removed = Number(p?.removed ?? 0);
    const took = Number(p?.ms) ? ` in ${Math.max(1, Math.round(p.ms / 1000))} s` : '';
    if (!removed) return { kind: 'ok', text: p?.keep_days ? `Nothing to take out: every session in the index changed in the last ${label}.` : 'The index keeps every session again.' };

    return { kind: 'ok', text: `Took ${sessions(removed)} older than ${label} out of the index${took}.` };
}

/** A storage.keep answer that failed, for the person: {kind, text}. */
export function keepFailed(r) {
    if (r?.code === -32001) return { kind: 'refused', text: REFUSED };
    if (r?.code === 'old_program' || r?.code === -32601) return { kind: 'old', text: 'This needs a newer KeepPlain.' };

    return { kind: 'bad', text: `Could not set the keeping time: ${r?.error || 'KeepPlain did not answer.'}` };
}

/* ---------- one clearing at a time ---------- */

/**
 * Clears one part at a time through serve (storage.clear): a second clear while one is out is not sent (busy). The page
 * draws the one going on from busy(); onChange runs as it starts and ends.
 */
export function createClearing({ serve, onChange = () => {} }) {
    let going = null;

    return {
        busy: () => going,
        /**
         * Several parts in one storage.clear ("Free up space…"): {kind, text, ok, usage}, the text a line for each part
         * as clearOutcome says it; kind the worst of them.
         */
        async clearMany(names) {
            if (going) return { kind: 'busy', text: 'Something is being cleared: wait for it to finish.' };
            going = names[0];
            onChange();
            try {
                const r = await serve('storage.clear', { parts: names });
                const each = names.map((name) => clearOutcome(name, r));
                const order = ['failed', 'old', 'refused', 'later', 'partly', 'ok'];
                const kind = order.find((k) => each.some((x) => x.kind === k)) ?? 'ok';
                const text = r.ok ? each.map((x) => x.text).join(' ') : each[0].text;
                return { kind, text, ok: Boolean(r.ok), usage: r.ok ? r.result.usage : null };
            } finally {
                going = null;
                onChange();
            }
        },
        async clear(name) {
            if (going) return { kind: 'busy', text: `The ${going === 'index' ? 'index' : partOf(going)?.title.toLowerCase()} is being cleared: wait for it to finish.` };
            going = name;
            onChange();
            try {
                const r = await serve('storage.clear', { parts: [name] });
                return { ...clearOutcome(name, r), usage: r.ok ? r.result.usage : null };
            } finally {
                going = null;
                onChange();
            }
        },
    };
}

/* ---------- Дополнение 19: what kind of data each part is, what clearing it costs, the one window to free space ---------- */

/**
 * What kind of data each part is, as the program keeps it (serve-storage.mjs; storage.* in serve.mjs): read again from
 * the agents' own files (the index; the copies, from the agents' stores), temporary (the snapshots, 14 days), only here
 * (the memory; the recorded changes, of which only the last 14 days can come back from the snapshots), the program.
 */
export const KIND_WORDS = {
    rebuild: 'Can be rebuilt from your agents’ files',
    temp: 'Temporary: kept 14 days',
    only: 'Only here: cannot be rebuilt',
    program: 'The program and its settings',
};
export const PART_KIND = { index: 'rebuild', memory: 'only', snapshots: 'temp', worktree: 'only', readers: 'rebuild', other: 'program' };

/**
 * Whether a clear of the recorded changes now could come back, from what storage.usage says now: a session's come back
 * only from its own snapshots (storage.restore), which are kept 14 days and go whole when the snapshots are cleared.
 * {none: true} when there are no snapshots at all (cleared, or none taken yet): nothing would come back; else {back},
 * the sessions of the recorded changes whose snapshots are here now, when the program says it (worktree.snapshotted),
 * or null when it does not: then which come back is not known here, only the rule.
 */
export function worktreeBack(usage) {
    const snap = usage?.parts?.snapshots;
    const worktree = usage?.parts?.worktree ?? {};
    if (snap && !Number(snap.bytes ?? 0) && !Number(snap.files ?? 0)) return { none: true, back: 0 };
    const back = worktree.snapshotted;

    return { none: false, back: Number.isFinite(back) ? Math.min(Number(back), Number(worktree.sessions ?? 0)) : null };
}

/**
 * A part's kind in words; the index's sessions whose files their agents removed are said apart (gone: only here); the
 * recorded changes with what of them could come back now (worktreeBack: never "the last 14 days" once their snapshots
 * are gone).
 */
export function kindOf(name, part = {}, usage = null) {
    const kind = PART_KIND[name] ?? 'program';
    const gone = Number(part.gone ?? 0);
    let extra = '';
    if (name === 'index' && gone) extra = ` (but ${sessions(gone)} only here)`;
    if (name === 'worktree') {
        const w = worktreeBack(usage ?? { parts: { worktree: part } });
        // Of what is recorded and not cleared (sessions): with none of it left, nothing here to come back (the way back
        // of what was cleared is the card's own line, restoreState).
        const recorded = Number((usage?.parts?.worktree ?? part).sessions ?? 0) > 0;
        extra = !recorded ? '' : w.none ? ' (there are no snapshots to bring it back from)' : w.back !== null ? ` (${sessions(w.back)} can come back from their snapshots)` : ' (a session’s can come back while its snapshots are kept: 14 days, unless cleared)';
    }

    return { kind, text: `${KIND_WORDS[kind]}${extra}` };
}

/** What stops working, or gets poorer, once a part is cleared: one line. */
export const AFTER_CLEAR = {
    index: 'Sessions, Search, Tasks, Statistics and Blame are empty until you read your sessions back.',
    snapshots: '/keepplain:build no longer shows what changed at each turn of these sessions, and recorded changes cleared can no longer be brought back from them.',
    worktree: 'Blame no longer tells which lines a command, another session or your own hand changed, and sent sessions go without these changes.',
    readers: 'Nothing is lost while the agents keep their sessions: each copy is written again when its session is next listed.',
    memory: 'Never cleared here: archive records one by one in Memory.',
    other: 'Not cleared here.',
};

/** The parts "Free up space…" offers in its list; the recorded changes, which cannot all come back, are a step apart. */
export const FREE_PARTS = ['index', 'snapshots', 'readers'];
export const FREE_APART = ['worktree'];

/**
 * Where each part comes back from once cleared, one rule for the whole window (the program's storage.*: serve.mjs,
 * Storage; serve-storage.mjs, restoreTheTree): the index from the agents' own files (not the sessions their agents
 * removed since: index.gone); the copies of readers from the agents' own stores; the snapshots from nothing; the
 * recorded changes from the snapshots of the last 14 days (storage.restore reads them), and only while tree.db is kept,
 * which a clear of them with the index takes whole.
 */
export const COMES_BACK = { index: 'agents', readers: 'agents', snapshots: null, worktree: 'snapshots' };

/**
 * What clearing $parts together loses of the recorded changes for good, worked out from the whole set (any of them):
 * the lines the window's own yes says, [] when it loses nothing of them. The recorded changes cleared come back from the
 * snapshots unless those go too, or the index goes with them; the snapshots cleared alone take away the way back of
 * changes cleared before (usage.parts.worktree.restorable).
 */
export function freeLoss(usage, parts = []) {
    const picked = new Set(parts);
    if (picked.has('worktree')) {
        // What comes back is what the snapshots hold now, not what they held once: cleared before (in another pass),
        // they bring back nothing (finding 1 of the recheck).
        const w = worktreeBack(usage);
        const all = Number(usage?.parts?.worktree?.sessions ?? 0);
        const whole = picked.has('index') ? 'with the index they go whole' : picked.has('snapshots') ? 'the snapshots they would come back from are cleared too' : w.none ? 'there are no snapshots left to bring them back from' : null;
        if (whole) return [`none of the recorded changes come back: ${whole}`];
        if (w.back !== null) return w.back >= all ? [] : [`the recorded changes of ${sessions(all - w.back)} do not come back: their snapshots are gone`];
        return ['the recorded changes come back only for sessions whose snapshots are still here: none older than 14 days, none whose snapshots were cleared'];
    }
    const restorable = Number(usage?.parts?.worktree?.restorable ?? 0);
    if (picked.has('snapshots') && restorable > 0) return [`the recorded changes cleared before for ${sessions(restorable)} can no longer be brought back: their snapshots go now`];

    return [];
}

/**
 * What the window frees: the parts ticked with something in them, never the memory or the program. {parts, bytes, loss,
 * ready}: loss, what the set loses for good (freeLoss); ready, whether it may go: a loss only with the person's own yes
 * ($apart). Nothing ticked is dropped by itself: what is ticked is what goes, once it may.
 */
export function freeUp(usage, ticked = [], { apart = false } = {}) {
    const has = (name) => (name === 'worktree' ? Number(usage?.parts?.worktree?.intervals ?? 0) > 0 : Number(usage?.parts?.[name]?.bytes ?? 0) > 0);
    const parts = [...FREE_PARTS, ...FREE_APART].filter((x) => ticked.includes(x) && has(x));
    const loss = freeLoss(usage, parts);

    return { parts, bytes: parts.reduce((sum, x) => sum + Number(usage?.parts?.[x]?.bytes ?? 0), 0), loss, ready: parts.length > 0 && (!loss.length || apart) };
}
