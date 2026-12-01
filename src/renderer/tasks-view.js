// What the Tasks screen (screens/tasks.js) is made of that needs no window: the list of tasks read a page at a time,
// the doubts waiting for the person with one answered taken out and put back, what an answer to tasks.decide (or its
// failure) means in words, and the words for how a session came into its task and how sure the grouping was. The
// shapes are `keepplain serve`'s (TaskItem, SessionItem, Doubt: the plugin's scripts/local/serve.mjs).

/**
 * The grouping's thresholds (the plugin's lib/grouping.mjs, from the site's config/grouping.json): from join on a
 * session goes into the task by itself, under apart it starts its own; between them it is asked about (a Doubt).
 */
export const THRESHOLDS = { apart: 0.3, join: 0.6 };

/** How a session came into its task (SessionItem.task_link). */
export const LINKS = {
    new: 'began this task',
    score: 'shared enough with it',
    continues: 'continues one of its sessions',
    fork: 'forks one of its sessions',
    // A Codex subagent (its guardian) goes with the session that ran it.
    subagent: 'a subagent of one of its sessions',
    agent: 'an agent attached it',
    person: 'you said it belongs here',
};

/**
 * The program's call that takes an answer back: tasks.withdraw {session, task} forgets it (memory.db), the grouping is
 * made again as if it had never been given, and the doubt waits again. Answering the other way (tasks.decide again) is
 * another decision, never an undo.
 */
export const UNDO_METHOD = 'tasks.withdraw';

/**
 * What tasks.withdraw's answer (or its failure) means: {kind: ok|later|gone|refused|old|failed, text, back, keep}.
 * back: the doubt waits again (the program asks again about that pair), so the screen puts it back in its place. keep:
 * Undo stays on the line (it can be tried again: the session not read back yet by a rebuild, a failure).
 * $asked: {session, candidate, same} as the answer was given.
 */
export function withdrawOutcome(r, asked, { indexing = false } = {}) {
    const s = quote(asked.session?.title);
    const t = quote(asked.candidate?.title, 'Untitled task');
    if (r.ok) {
        if (r.result?.regrouped === false) {
            return { kind: 'later', back: false, keep: false, text: `Your answer is taken back. Indexing is running right now, so the tasks change when it is done, and the question about ${s} and ${t} comes back then.` };
        }
        const asksAgain = r.result?.session?.doubt?.task === asked.candidate?.id;

        return asksAgain
            ? { kind: 'ok', back: true, keep: false, text: `Taken back: ${s} is grouped as before your answer, and the question about ${t} waits again.` }
            : { kind: 'ok', back: false, keep: false, text: `Taken back: ${s} is grouped as before your answer. KeepPlain is no longer unsure about it: the grouping changed since.` };
    }
    if (r.code === -32004) return { kind: 'gone', back: false, keep: false, text: `There is no answer about ${s} and ${t} to take back any more: it was taken back or changed elsewhere. The list is read again.` };
    if (r.code === -32002) {
        return indexing
            ? { kind: 'gone', back: false, keep: true, text: `${s} is not back in the index yet: indexing is reading your sessions again. Nothing changed, your answer stands: try again in a moment.` }
            : { kind: 'gone', back: false, keep: false, text: `${s} is no longer in the index on this computer. The list is read again.` };
    }
    if (r.code === -32001) return { kind: 'refused', back: false, keep: false, text: r.error || 'Decisions are refused in this window.' };
    if (r.code === 'old_program' || r.code === -32601) return { kind: 'old', back: false, keep: false, text: 'This KeepPlain cannot take an answer back yet: an update brings it. Nothing changed.' };

    return { kind: 'failed', back: false, keep: true, text: `Could not take the answer back: ${r.error || 'KeepPlain did not answer.'} Nothing changed.` };
}

/** "0.42": the score as the program gives it, two places. */
export const scoreText = (score) => (Number.isFinite(score) ? score.toFixed(2) : '–');

/**
 * How sure the grouping was, in words: where the score falls between keeping apart and joining (near: which one it was
 * close to, or null in the middle third).
 */
export function sureness(score) {
    const { apart, join } = THRESHOLDS;
    const at = Number.isFinite(score) ? Math.min(1, Math.max(0, (score - apart) / (join - apart))) : 0.5;
    const near = at >= 2 / 3 ? 'join' : at <= 1 / 3 ? 'apart' : null;
    const text = near === 'join' ? 'close to joining it by itself' : near === 'apart' ? 'close to keeping them apart' : 'halfway between';

    return { at, near, text };
}

/**
 * What the app itself can see the two sides share, from the lists alone (the program does not say which signals
 * matched): the same folder as one of the candidate's sessions, and how long after the candidate's latest session this
 * one started. [{text}] in the order to show.
 */
export function likeness(doubt) {
    const s = doubt?.session;
    const recent = doubt?.candidate?.recent ?? [];
    if (!s) return [];
    const facts = [];
    const folder = (cwd) => String(cwd ?? '').replace(/[\\/]+$/, '').toLowerCase();
    if (s.cwd && recent.some((r) => r.cwd && folder(r.cwd) === folder(s.cwd))) facts.push({ text: 'the same folder as its sessions' });
    else if (s.cwd && recent.some((r) => r.cwd)) facts.push({ text: 'another folder than its latest sessions' });
    const last = recent.map((r) => Date.parse(r.at)).filter(Number.isFinite).sort((a, b) => b - a)[0];
    const start = Date.parse(s.started_at ?? s.at);
    if (Number.isFinite(last) && Number.isFinite(start)) {
        const gap = start - last;
        facts.push({ text: gap >= 0 ? `started ${span(gap)} after its latest session ended` : 'started while its latest session was still going' });
    }

    return facts;
}

/** "40 min", "3 hours", "2 days". */
export function span(ms) {
    const min = Math.round(ms / 60_000);
    if (min < 60) return `${Math.max(1, min)} min`;
    const h = Math.round(min / 60);
    if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
    const d = Math.round(h / 24);

    return `${d} days`;
}

/** A task's name, or what one with none is called (a session's is "Untitled session": sessions-view.js bestTitle). */
export const taskName = (task) => String(task?.title ?? '').trim() || 'Untitled task';
const quote = (text, none = 'Untitled session') => `“${String(text ?? '').trim() || none}”`;

/**
 * What an answer to tasks.decide means for the screen: {kind, text, undo, reload}. kind: ok (done, the grouping
 * made again), later (kept; the grouping takes it in at the end of the index run going on: not a failure), gone
 * (-32004: nothing is asked about this pair any more, -32002: no such session: the list is read again), refused
 * (-32001: an agent's environment), old (a program without it), failed. $asked: {session: SessionItem, candidate:
 * TaskItem, same} as the screen showed it.
 *
 * undo: the pair answered ({session, task}), on ok and later: what Undo takes back. Undo puts back what was before the
 * answer, the doubt included (UNDO_METHOD: tasks.withdraw); the other answer is another decision, never an undo.
 */
export function decideOutcome(r, asked, { indexing = false } = {}) {
    const { session, candidate, same } = asked;
    const s = quote(session?.title);
    const t = quote(candidate?.title, 'Untitled task');
    if (r.ok) {
        const undo = { session: session.id, task: candidate.id };
        if (r.result?.regrouped === false) {
            return { kind: 'later', undo, reload: true, text: `Your answer is saved. Indexing is running right now, so the tasks change when it is done: ${same ? `${s} then joins ${t}` : `${s} stays apart from ${t}`}.` };
        }
        const now = r.result?.task;
        // Kept out of that task, the session may come close to another one: the program asks about that next.
        const next = !same && r.result?.session?.doubt && r.result.session.doubt.task !== candidate.id ? r.result.session.doubt : null;
        const text = same
            ? `${s} is part of ${t} now${now?.sessions ? ` (${now.sessions} sessions)` : ''}.`
            : `${s} stays a task of its own. KeepPlain will not ask about ${t} for it again.${next ? ` It may be part of ${quote(next.title, 'Untitled task')} instead: that question waits in the list.` : ''}`;

        return { kind: 'ok', undo, reload: true, text };
    }
    if (r.code === -32004) return { kind: 'gone', reload: true, text: `KeepPlain no longer asks whether ${s} belongs to ${t}: it was answered elsewhere, or the grouping changed since. The list is read again.` };
    if (r.code === -32002) {
        // An index run that reads everything again (a rebuild) empties the index first: the session comes back as it
        // is read, and the question with it once the run has grouped them.
        return indexing
            ? { kind: 'gone', reload: true, text: `${s} is not back in the index yet: indexing is reading your sessions again. Your answer was not saved; KeepPlain asks again once it is done, if it is still unsure.` }
            : { kind: 'gone', reload: true, text: `${s} is no longer in the index on this computer. The list is read again.` };
    }
    if (r.code === -32001) return { kind: 'refused', reload: false, text: r.error || 'Decisions are refused in this window.' };
    if (r.code === 'old_program' || r.code === -32601) return { kind: 'old', reload: false, text: r.error || 'This KeepPlain cannot take this answer.' };

    return { kind: 'failed', reload: false, text: `The answer did not go through: ${r.error || 'KeepPlain did not answer.'} Nothing changed.` };
}

/**
 * The doubts shown, by their session: one answered leaves at once (take), and comes back to the same place if the
 * answer fails or is taken back (putBack). A list read again keeps out what is being answered now.
 */
export function createDoubts() {
    const d = {
        items: [],
        total: 0,
        loaded: false,
        /** Sessions answered here whose answer is out: a page read meanwhile does not bring them back. */
        out: new Set(),
        set(items, total) {
            d.items = items.filter((x) => !d.out.has(x.session.id));
            d.total = Math.max(0, total - (items.length - d.items.length));
            d.loaded = true;
        },
        add(items, total) {
            const seen = new Set(d.items.map((x) => x.session.id));
            const fresh = items.filter((x) => !seen.has(x.session.id) && !d.out.has(x.session.id));
            d.items.push(...fresh);
            d.total = Math.max(d.items.length, total - items.filter((x) => d.out.has(x.session.id)).length);
        },
        /** Takes the doubt of $session out: {item, at} to put back, or null. */
        take(session) {
            const at = d.items.findIndex((x) => x.session.id === session);
            if (at < 0) return null;
            const [item] = d.items.splice(at, 1);
            d.total = Math.max(0, d.total - 1);
            d.out.add(session);

            return { item, at };
        },
        /** The answer went through (or was found needless): it is no longer out. */
        settle(session) {
            d.out.delete(session);
        },
        putBack(taken) {
            if (!taken) return;
            d.out.delete(taken.item.session.id);
            if (d.items.some((x) => x.session.id === taken.item.session.id)) return;
            d.items.splice(Math.min(taken.at, d.items.length), 0, taken.item);
            d.total += 1;
        },
    };

    return d;
}

/**
 * The list of tasks a page at a time, by place: total from the last answer, pages kept by their number. at(i): the
 * task at place i or null (its page not read yet); missing(start, end): the pages of those places not read and not
 * being read.
 */
export function createPages(size = 100) {
    const p = {
        size,
        total: null,
        pages: new Map(),
        asking: new Set(),
        /** Pages read before the list changed: shown until read again, so nothing blinks. */
        stale: new Set(),
        at: (i) => p.pages.get(Math.floor(i / size))?.[i % size] ?? null,
        set(page, tasks, total) {
            p.pages.set(page, tasks);
            p.asking.delete(page);
            p.stale.delete(page);
            p.total = total;
        },
        missing(start, end) {
            const out = [];
            if (p.total === null) return out;
            for (let page = Math.floor(start / size); page * size < Math.min(end, p.total); page++) if ((!p.pages.has(page) || p.stale.has(page)) && !p.asking.has(page)) out.push(page);

            return out;
        },
        /** The list changed (an answer, an index run): every page read again as it is seen, shown as it was till then. */
        refresh() {
            p.stale = new Set(p.pages.keys());
            p.asking.clear();
        },
        clear() {
            p.pages.clear();
            p.asking.clear();
            p.stale.clear();
            p.total = null;
        },
    };

    return p;
}

/** The last activity of a task: its newest session's (tasks.list orders by when its last session began). */
export const lastActive = (task) => task?.recent?.[0]?.at ?? task?.updated_at ?? null;
