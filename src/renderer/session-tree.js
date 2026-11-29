// The Sessions list as a tree: sessions.list {tree: true} (the plugin's scripts/local/serve.mjs) gives each session
// under the one that started it, Tree = SessionItem & {matched, nested: [Tree]}. This file is what the screen
// (screens/sessions.js) draws from it, with no window: which sessions the screen's own filters keep (the agent, the
// words typed) with the sessions above them, which rows show under what is folded, and the counts. test/session-tree.test.mjs.

/**
 * A tree as the screen's filters leave it: {x: the session, match, below, kids}. match: the program's filters (project)
 * and the screen's (test: agent, words) both take it; a session they do not take stays when one below it is taken, so
 * the person sees where that one lives (drawn dimmed). below: a session under it is taken. null: nothing of it is.
 */
export function pruneTree(node, test = () => true) {
    const kids = (node.nested ?? []).map((child) => pruneTree(child, test)).filter(Boolean);
    const match = node.matched !== false && test(node);
    const below = kids.some((k) => k.match || k.below);
    if (!match && !below) return null;

    return { x: node, match, below, kids };
}

/** The trees the filters keep, in the program's order (newest activity first). */
export const pruneTrees = (trees, test) => (trees ?? []).map((t) => pruneTree(t, test)).filter(Boolean);

/** When a kept tree was last active: the latest of the sessions in it the filters take (the program orders by it). */
export function treeAt(tree) {
    let at = tree.match ? tree.x.at : null;
    for (const k of tree.kids) {
        const a = treeAt(k);
        if (a && (!at || a > at)) at = a;
    }

    return at ?? tree.x.at;
}

/** How many sessions of the kept trees the filters take. */
export const countTaken = (trees) => trees.reduce((n, t) => n + (t.match ? 1 : 0) + countTaken(t.kids), 0);

/** How many of the sessions taken another one started. */
export const countStarted = (trees) => trees.reduce((n, t) => n + (t.match && t.x.started_by ? 1 : 0) + countStarted(t.kids), 0);

/** How many sessions the kept trees hold, taken or not (what came of the program's answer). */
export const countAll = (trees) => trees.reduce((n, t) => n + 1 + countAll(t.nested ?? []), 0);

/**
 * Whether a session's children show. folded: what the person chose ({get(id) → true | false | undefined}); without a
 * choice, folded, unless the filters are on and took a session under it: then open down to it, so what was found shows.
 */
export const isOpen = (tree, folded, filtering) => {
    const chosen = folded.get(tree.x.id);
    if (chosen !== undefined) return chosen;

    return filtering && tree.below;
};

/**
 * The rows to draw, in order: each kept session with {x, level (0 at the top), match, shown (its kept children), all
 * (its children in the index: x.children), open, parent (id), pos, size (its place among its kept siblings)}; the
 * children of an open one right under it.
 */
export function visibleRows(trees, open) {
    const rows = [];
    const walk = (t, level, parent, pos, size) => {
        const opened = t.kids.length > 0 && open(t);
        rows.push({ x: t.x, level, match: t.match, shown: t.kids.length, all: Number(t.x.children ?? t.kids.length), open: opened, parent, pos, size });
        if (opened) t.kids.forEach((k, i) => walk(k, level + 1, t.x.id, i + 1, t.kids.length));
    };
    trees.forEach((t, i) => walk(t, 0, null, i + 1, trees.length));

    return rows;
}

/**
 * How a session came to be, in a few words for its row, by the kind of StartedBy: under the session that started it
 * (nested) the kind alone; at the top, one started by a session the index does not have says so. null: no one started it.
 */
export function startedWords(startedBy, { nested = false } = {}) {
    if (!startedBy) return null;
    const kind = { session: 'Side session', subagent: 'Subagent', program: 'Program run' }[startedBy.kind] ?? 'Side session';
    if (nested) return kind;
    if (!startedBy.id) {
        if (startedBy.kind === 'subagent') return 'Subagent of another session';
        if (startedBy.kind === 'program') return 'Run by a program in another session';
        return 'Started by another session';
    }

    return `${kind} of ${startedBy.title ? `“${startedBy.title}”` : 'another session'}`;
}

/** A fold the person chose, kept across visits and restarts (localStorage): the newest few thousand. */
export function createFolds(storage, key = 'keepplain.sessions.folds', most = 3000) {
    let saved = {};
    try {
        saved = JSON.parse(storage?.getItem(key) ?? '{}') ?? {};
    } catch {
        saved = {};
    }
    const map = new Map(Object.entries(saved));

    return {
        get: (id) => map.get(id),
        set(id, open) {
            map.delete(id);
            map.set(id, open);
            while (map.size > most) map.delete(map.keys().next().value);
            try {
                storage?.setItem(key, JSON.stringify(Object.fromEntries(map)));
            } catch {
                // A full or closed storage: the fold holds until the window closes.
            }
        },
    };
}
