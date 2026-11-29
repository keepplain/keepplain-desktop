// The Sessions list as a tree (src/renderer/session-tree.js), from sessions.list {tree: true} as the plugin's
// scripts/local/serve.mjs gives it: each session under the one that started it, Tree = SessionItem & {matched, nested}.
// What is checked is what the list must do: children folded under their parent by default and shown where they are
// when the filters find them inside; a session around one found shown but marked; the counts in sessions, not trees;
// the folds the person chose kept.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countStarted, countTaken, createFolds, isOpen, pruneTrees, startedWords, treeAt, visibleRows } from '../src/renderer/session-tree.js';

const s = (id, over = {}) => ({ id, agent: 'claude-code', title: id, at: '2026-11-27T10:00:00.000Z', started_by: null, children: 0, subagents: 0, matched: true, nested: [], ...over });
const by = (id, kind = 'session', cursor = 5) => ({ kind, id, title: id, cursor });
// An orchestrator with three side sessions, one of which started one more; a Codex session and its guardian; a child
// whose parent is not in the index (the top of its own tree).
const trees = () => [
    s('orch', { children: 3, at: '2026-11-27T09:00:00.000Z', nested: [
        s('a', { started_by: by('orch'), at: '2026-11-27T11:00:00.000Z' }),
        s('b', { started_by: by('orch'), children: 1, nested: [s('b1', { started_by: by('b'), title: 'deep one' })] }),
        s('c', { started_by: by('orch') }),
    ] }),
    s('codex', { agent: 'codex', children: 1, nested: [s('guard', { agent: 'codex', title: 'Guardian review', started_by: by('codex', 'subagent', null) })] }),
    s('orphan', { started_by: { kind: 'session', id: null, title: null, cursor: null } }),
];
const none = { get: () => undefined };
const ids = (rows) => rows.map((r) => `${'  '.repeat(r.level)}${r.x.id}${r.match ? '' : ' (dim)'}${r.shown ? (r.open ? ' ▾' : ` ▸${r.all}`) : ''}`);

test('children are folded under the session that started them, and unfold in place, at any depth', () => {
    const kept = pruneTrees(trees());
    // Folded by default (a parent of 17, Codex's guardians): the list is the sessions at the top, each with how many it started.
    assert.deepEqual(ids(visibleRows(kept, (t) => isOpen(t, none, false))), ['orch ▸3', 'codex ▸1', 'orphan']);
    // The person unfolds the orchestrator, then its child that started one more.
    const folds = new Map([['orch', true], ['b', true]]);
    const rows = visibleRows(kept, (t) => isOpen(t, folds, false));
    assert.deepEqual(ids(rows), ['orch ▾', '  a', '  b ▾', '    b1', '  c', 'codex ▸1', 'orphan']);
    // Their places among their siblings, for aria-level / aria-posinset / aria-setsize, and the way up.
    const b1 = rows.find((r) => r.x.id === 'b1');
    assert.deepEqual({ level: b1.level, pos: b1.pos, size: b1.size, parent: b1.parent }, { level: 2, pos: 1, size: 1, parent: 'b' });
    assert.deepEqual(rows.filter((r) => r.level === 1).map((r) => `${r.pos}/${r.size}`), ['1/3', '2/3', '3/3']);
});

test('a session found inside a tree shows there, the sessions above it shown dimmed and open down to it', () => {
    // The program's filter (a project) took only b1: everything above it comes, matched false.
    const answer = trees();
    for (const t of [answer[0], answer[0].nested[1]]) t.matched = false;
    for (const t of [answer[0].nested[0], answer[0].nested[2], answer[1], answer[1].nested[0], answer[2]]) t.matched = false;
    const kept = pruneTrees(answer);
    assert.deepEqual(ids(visibleRows(kept, (t) => isOpen(t, none, true))), ['orch (dim) ▾', '  b (dim) ▾', '    b1']);
    // The screen's own filter (the words typed) finds the guardian by its name: inside its Codex session.
    const words = pruneTrees(trees(), (x) => /guardian/i.test(x.title));
    assert.deepEqual(ids(visibleRows(words, (t) => isOpen(t, none, true))), ['codex (dim) ▾', '  guard']);
    // What the person folds while the filters are on holds.
    assert.deepEqual(ids(visibleRows(words, (t) => isOpen(t, new Map([['codex', false]]), true))), ['codex (dim) ▸1']);
});

test('the counts are sessions: those taken, not the trees nor the sessions shown around them', () => {
    const all = pruneTrees(trees());
    assert.equal(countTaken(all), 8);
    assert.equal(all.length, 3, 'three trees');
    // a, b, c, b1, the guardian, and the one whose starter is not in the index.
    assert.equal(countStarted(all), 6);
    const words = pruneTrees(trees(), (x) => x.id === 'b1');
    assert.equal(countTaken(words), 1, 'the two above it are shown, not counted');
});

test('a tree is as recent as the latest session in it the filters take', () => {
    const [orch] = pruneTrees(trees());
    assert.equal(treeAt(orch), '2026-11-27T11:00:00.000Z');
    const [only] = pruneTrees(trees(), (x) => x.id === 'c');
    assert.equal(treeAt(only), '2026-11-27T10:00:00.000Z');
});

test('how a session was started reads by its kind; one whose starter is not in the index says so', () => {
    assert.equal(startedWords(by('orch'), { nested: true }), 'Side session');
    assert.equal(startedWords(by('codex', 'subagent'), { nested: true }), 'Subagent');
    assert.equal(startedWords(by('x', 'program'), { nested: true }), 'Program run');
    assert.equal(startedWords({ kind: 'session', id: null, title: null, cursor: null }), 'Started by another session');
    assert.equal(startedWords({ kind: 'session', id: 'orch', title: 'Memory plan review', cursor: 3 }), 'Side session of “Memory plan review”');
    assert.equal(startedWords(null), null);
});

test('the folds the person chose are kept across restarts', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const folds = createFolds(storage);
    folds.set('orch', true);
    folds.set('codex', false);
    const again = createFolds(storage);
    assert.equal(again.get('orch'), true);
    assert.equal(again.get('codex'), false);
    assert.equal(again.get('never'), undefined);
    // A storage that breaks keeps the folds for the window's life, and fails nothing.
    const broken = createFolds({ getItem: () => '{not json', setItem: () => { throw new Error('full'); } });
    broken.set('a', true);
    assert.equal(broken.get('a'), true);
});
