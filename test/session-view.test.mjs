// The Session screen's arithmetic (src/renderer/session-view.js), no window: which part of a session to read for a
// turn or for a gap scrolled to, what the list is made of while parts come in any order, how the view keeps its place,
// and that a prompt in the list of prompts is the turn its anchor (kt-p-<n>, drawn by the site's code) is on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderTurns } from '../src/renderer/lib/site/transcript-html.js';
import { visibleRange } from '../src/renderer/lib/vlist.js';
import { addPart, anchorAt, endAt, anchorTop, changeNth, emptyTurns, gapPart, hasTurn, itemOf, itemsOf, layoutOf, messagesIn, partFor, promptAt, promptsBefore, promptsIn, viewTopKeeping } from '../src/renderer/session-view.js';

const user = (text, extra = {}) => ({ role: 'user', text, at: null, flags: [], ...extra });
const said = (text) => ({ role: 'assistant', text, at: null, flags: [] });
const call = (name, input) => ({ role: 'tool', text: `${name} ${input}`, call: name, at: null, flags: [] });
const reply = (text) => ({ role: 'tool', text, reply: true, at: null, flags: [] });

/**
 * A session as the index keeps it: prompts, replies, runs of tool calls (one of eight calls, which the site folds),
 * a prompt the person stopped, and a prompt an edit rewound (the earlier version, shown dimmed and not counted).
 */
function session() {
    const turns = [
        user('Fix the login form'), said('Looking.'), call('Read', '{"file_path":"a.js"}'), reply('code'), call('Edit', '{"file_path":"a.js"}'), reply('ok'), said('Done.'),
        user('Run the tests', { flags: ['interrupted'] }),
        user('Run the tests too', { rewound: true }),
        user('Run the tests'),
    ];
    for (let i = 0; i < 8; i++) turns.push(call('Bash', `{"command":"npm test -- ${i}"}`), reply(`pass ${i}`));
    turns.push(said('All pass.'), user('Ship it'), said('Shipped.'));

    return turns.map((t, cursor) => ({ ...t, cursor }));
}

/** A part as sessions.turns answers it: turns from..to-1, each with its cursor. */
const part = (turns, from, to) => ({ from, to, total: turns.length, turns: turns.slice(from, to) });

/** The prompts of sessions.get: each prompt's cursor and number, the prompts a person reads as prompts. */
const promptsOf = (turns) => turns.filter((t) => t.role === 'user' && !t.rewound && !t.flags.includes('interrupted')).map((t, i) => ({ cursor: t.cursor, n: i + 1, text: t.text }));

test('a turn not read yet asks for its part: from it on, or the end of the session from above', () => {
    const store = emptyTurns(1000);
    addPart(store, { from: 0, to: 100, turns: Array.from({ length: 100 }, (_, cursor) => ({ ...said('x'), cursor })) });
    assert.equal(partFor(store, 50), null, 'a turn read already needs no part');
    assert.deepEqual(partFor(store, 500), { cursor: 500, limit: 100 });
    assert.deepEqual(partFor(store, 950), { before: 1000, limit: 100 }, 'the last turns come with the part above the end');
    assert.deepEqual(partFor(store, 999, 50), { before: 1000, limit: 50 });
    assert.equal(partFor(store, 1000), null, 'there is no turn past the last');
});

test('a gap in view reads the part next to the turns in view, or the turn where the view is in it', () => {
    const gap = { kind: 'gap', from: 100, to: 1000 };
    const drawn = { top: 5000, bottom: 68000 };
    // The turns above the gap are in view: the part after them.
    assert.deepEqual(gapPart(gap, { ...drawn, viewTop: 4800, viewBottom: 5600 }), { cursor: 100, limit: 100 });
    // The turns below it are in view: the part above them.
    assert.deepEqual(gapPart(gap, { ...drawn, viewTop: 67500, viewBottom: 68300 }), { before: 1000, limit: 100 });
    // The scrollbar dragged into the middle of it: the turn guessed from the place, and the part from it on.
    assert.deepEqual(gapPart(gap, { ...drawn, viewTop: 30000, viewBottom: 30800 }), { cursor: 100 + Math.floor(((30000 - 5000) / 63000) * 900), limit: 100 });
    // Dragged to the very end of a session read from its start: the end's part.
    assert.deepEqual(gapPart(gap, { ...drawn, viewTop: 67600, viewBottom: 68000 }), { before: 1000, limit: 100 });
});

test('parts come in any order: the list is their blocks and a gap for each stretch not read', () => {
    const turns = session();
    const store = emptyTurns(turns.length);
    // A jump to the middle first, cutting the run of eight calls (10..25) in two.
    addPart(store, part(turns, 14, 20));
    assert.deepEqual(itemsOf(store).map((i) => [i.kind, i.from, i.to]), [['gap', 0, 14], ['block', 14, 20], ['gap', 20, turns.length]]);
    assert.ok(hasTurn(store, 14) && !hasTurn(store, 13));
    addPart(store, part(turns, 0, 14));
    addPart(store, part(turns, 20, turns.length));
    assert.deepEqual(store.ranges, [[0, turns.length]], 'parts that touch are one range');
    const items = itemsOf(store);
    assert.deepEqual(items.map((i) => [i.kind, i.from, i.to]), [
        ['block', 0, 1], ['block', 1, 2], ['block', 2, 6], ['block', 6, 7], ['block', 7, 8], ['block', 8, 9], ['block', 9, 10],
        ['block', 10, 26], ['block', 26, 27], ['block', 27, 28], ['block', 28, 29],
    ], 'the run cut by a part is one block once both parts are here');
    assert.equal(items[itemOf(items, 17)].from, 10);
    assert.equal(itemOf(items, 99), -1);
});

test('a prompt in the list of prompts is the turn its anchor is on, whichever part it came in', () => {
    const turns = session();
    const prompts = promptsOf(turns);
    assert.deepEqual(prompts.map((p) => [p.cursor, p.n]), [[0, 1], [9, 2], [27, 3]]);
    const store = emptyTurns(turns.length);
    for (const [from, to] of [[20, turns.length], [9, 20], [0, 9]]) {
        addPart(store, part(turns, from, to));
        for (const item of itemsOf(store)) {
            if (item.kind !== 'block') continue;
            const html = renderTurns(store.turns.slice(item.from, item.to), { agent: 'Claude Code', prompts: prompts.length, before: promptsBefore(prompts, item.from) });
            const anchors = [...html.matchAll(/id="kt-p-(\d+)"/g)].map((m) => Number(m[1]));
            const listed = prompts.filter((p) => p.cursor >= item.from && p.cursor < item.to).map((p) => p.n);
            assert.deepEqual(anchors, listed, `turns ${item.from}..${item.to - 1}`);
            for (const n of anchors) assert.match(html, new RegExp(`<span class="kt-nth">${n} of ${prompts.length}</span>`));
        }
    }
    // The prompt stopped by the person and the earlier version an edit rewound are drawn, numbered by no one.
    const stopped = renderTurns([store.turns[7]], { agent: null, prompts: 3, before: promptsBefore(prompts, 7) });
    const rewound = renderTurns([store.turns[8]], { agent: null, prompts: 3, before: promptsBefore(prompts, 8) });
    assert.match(stopped, /Stopped by the user/);
    assert.match(rewound, /earlier version, edited away/);
    assert.doesNotMatch(stopped + rewound, /kt-p-/);
    // The prompt being read, from the turn at the view's top.
    assert.equal(promptAt(prompts, 0), 0);
    assert.equal(promptAt(prompts, 26), 1);
    assert.equal(promptAt(prompts, 28), 2);
});

test('the view stays on its turn while the list changes under it', () => {
    const turns = session();
    const store = emptyTurns(turns.length);
    addPart(store, part(turns, 0, 1));
    const measured = new Map([['b:0-1', 100]]);
    let items = itemsOf(store);
    let { offsets } = layoutOf(items, store, measured);
    // One turn measured at 100px: the 28 not read are guessed at 100px each.
    assert.equal(offsets.at(-1), 100 + 28 * 100);
    // The view is in the gap, at turn 1 + half of 28.
    const anchor = anchorAt(items, offsets, 100 + 14 * 100 + 30);
    assert.deepEqual([anchor.cursor, anchor.gap], [15, true]);
    // The part comes and its blocks are drawn: the view goes to the block that turn is in.
    addPart(store, part(turns, 1, turns.length));
    items = itemsOf(store);
    ({ offsets } = layoutOf(items, store, measured));
    assert.equal(anchorTop(items, offsets, anchor), offsets[itemOf(items, 15)]);
    // A block above the view turns out taller once drawn: the view moves down with it, by as much.
    const reading = anchorAt(items, offsets, offsets[itemOf(items, 27)] + 7);
    assert.deepEqual([reading.cursor, reading.delta], [27, 7]);
    measured.set(items[1].key, (offsets[2] - offsets[1]) + 250);
    const after = layoutOf(items, store, measured).offsets;
    assert.equal(anchorTop(items, after, reading), after[itemOf(items, 27)] + 7);
});

test('a turn jumped to stays put when the part above it comes, though the view starts in the gap above it', () => {
    const turns = session();
    const store = emptyTurns(turns.length);
    // Jumped to prompt 2 (turn 9): its part is read, the turns above it are not; the view starts 12px above it.
    addPart(store, part(turns, 9, turns.length));
    const measured = new Map([['b:9-10', 120], ['b:10-26', 300]]);
    let items = itemsOf(store);
    let { offsets } = layoutOf(items, store, measured);
    const at = offsets[itemOf(items, 9)];
    const anchor = anchorAt(items, offsets, at - 12, at - 12 + 600);
    assert.deepEqual([anchor.cursor, anchor.delta, anchor.gap], [9, -12, false]);
    // The part above comes, its blocks taller than the gap was: turn 9 is still 12px below the view's top.
    addPart(store, part(turns, 0, 9));
    for (const item of itemsOf(store)) if (item.to <= 9) measured.set(item.key, 200);
    items = itemsOf(store);
    ({ offsets } = layoutOf(items, store, measured));
    assert.equal(anchorTop(items, offsets, anchor), offsets[itemOf(items, 9)] - 12);
    // Now the view's top is in the turn above it, and that turn is measured again, taller: turn 9 still holds.
    const again = anchorAt(items, offsets, offsets[itemOf(items, 9)] - 12, offsets[itemOf(items, 9)] + 588);
    assert.deepEqual([again.cursor, again.delta], [9, -12]);
    measured.set(items[itemOf(items, 8)].key, 240);
    ({ offsets } = layoutOf(items, store, measured));
    assert.equal(anchorTop(items, offsets, again), offsets[itemOf(items, 9)] - 12);
});

test('while the person scrolls up a long session, the turn on the screen stays drawn where it is as parts come above', () => {
    // 10,000 turns: the last 100 read and measured (100px each), the rest a gap guessed from them.
    const turns = Array.from({ length: 10_000 }, (_, cursor) => ({ ...said(`turn ${cursor}`), cursor }));
    const store = emptyTurns(turns.length);
    addPart(store, part(turns, 9900, 10_000));
    const measured = new Map(itemsOf(store).filter((i) => i.kind === 'block').map((i) => [i.key, 100]));
    let items = itemsOf(store);
    let { offsets } = layoutOf(items, store, measured);
    const reading = itemOf(items, 9950);
    const viewTop = offsets[reading] + 40; // turn 9951 starts 40px above the view's top
    // The part above comes, its turns 30px each: a turn is 65px on average now, and the guess for the 9,800 still above
    // drops by some 340,000px.
    addPart(store, part(turns, 9800, 9900));
    for (const item of itemsOf(store)) if (item.from >= 9800 && item.from < 9900) measured.set(item.key, 30);
    items = itemsOf(store);
    ({ offsets } = layoutOf(items, store, measured));
    const at = itemOf(items, 9950);
    assert.ok(offsets[at] < viewTop - 300_000, 'the heights above the view changed a lot');
    // Drawn around the old scrollTop, the turn on the screen is left out (past the end of the list now): the browser
    // has nothing to hold the view by, and lets it go.
    const old = visibleRange(offsets, viewTop, viewTop + 700, 900);
    assert.ok(!(old.start <= at && at < old.end), 'the old range leaves the turn out');
    // Drawn around where that turn stays on the screen: it is in, 40px above the view's top as before.
    const kept = viewTopKeeping(offsets, at, -40);
    const range = visibleRange(offsets, kept, kept + 700, 900);
    assert.ok(range.start <= at && at < range.end);
    assert.equal(offsets[at] - kept, -40);
});

test('in a session another one runs, prompts and messages each keep their own numbers, whichever part they came in', () => {
    const from = (kind, name) => ({ kind, ...(name ? { name } : {}) });
    const turns = [
        user('Build the proxy', { origin: from('session') }), said('On it.'), call('Bash', '{"command":"go build"}'), reply('ok'),
        user('Coordinator: run the e2e', { origin: from('session', 'Coordinator') }), said('Running.'),
        user('report of the explore agent', { origin: from('subagent') }),
        user('ci went green', { origin: from('app', 'ci-monitor-event') }),
        user('nightly import', { origin: from('scheduled', 'nightly') }),
        user('look at this:\nline 1\nline 2', { pasted: [[1, 3]] }), said('Seen.'),
        user('Coordinator: ship it', { origin: from('session', 'Coordinator') }), said('Shipped.'),
        user('thanks'),
    ].map((t, cursor) => ({ ...t, cursor }));
    // sessions.get's list, as the protocol has it: the person's prompts numbered, the sessions' messages apart.
    let n = 0;
    let m = 0;
    const list = turns.filter((t) => t.role === 'user' && (!t.origin || t.origin.kind === 'session')).map((t) => (t.origin ? { kind: 'message', cursor: t.cursor, m: ++m, from: t.origin.name, text: t.text } : { kind: 'prompt', cursor: t.cursor, n: ++n, text: t.text }));
    const prompts = promptsIn(list);
    const messages = messagesIn(list);
    assert.deepEqual(prompts.map((p) => [p.cursor, p.n]), [[9, 1], [13, 2]]);
    assert.deepEqual(messages.map((p) => [p.cursor, p.m]), [[0, 1], [4, 2], [11, 3]]);
    const store = emptyTurns(turns.length);
    for (const [a, b] of [[9, 14], [4, 9], [0, 4]]) {
        addPart(store, part(turns, a, b));
        for (const item of itemsOf(store)) {
            if (item.kind !== 'block') continue;
            const html = renderTurns(store.turns.slice(item.from, item.to), { agent: 'Claude Code', prompts: prompts.length, before: promptsBefore(prompts, item.from), beforeMessages: promptsBefore(messages, item.from) });
            const inside = (xs) => xs.filter((p) => p.cursor >= item.from && p.cursor < item.to);
            assert.deepEqual([...html.matchAll(/id="kt-p-(\d+)"/g)].map((x) => Number(x[1])), inside(prompts).map((p) => p.n), `prompts in ${item.from}..${item.to - 1}`);
            assert.deepEqual([...html.matchAll(/id="kt-m-(\d+)"/g)].map((x) => Number(x[1])), inside(messages).map((p) => p.m), `messages in ${item.from}..${item.to - 1}`);
        }
    }
    const one = (cursor) => renderTurns([store.turns[cursor]], { agent: null, prompts: 2, before: promptsBefore(prompts, cursor), beforeMessages: promptsBefore(messages, cursor) });
    // A message reads under its session's name, with no "n of N"; the others' reports fold, numbered by no one.
    assert.match(one(4), /class="kt-turn kt-peer" id="kt-m-2"><h3><span class="kt-who">Session · Coordinator<\/span>/);
    assert.doesNotMatch(one(4), /kt-nth/);
    for (const [cursor, kind] of [[6, 'kt-sub'], [7, 'kt-event'], [8, 'kt-sched']]) {
        assert.match(one(cursor), new RegExp(`<details class="kt-turn kt-aside ${kind}">`));
        assert.doesNotMatch(one(cursor), /id="kt-[pm]-/);
    }
    // What the person pasted folds inside their prompt.
    assert.match(one(9), /id="kt-p-1"[^]*<details class="kt-paste"><summary>Pasted text · 2 lines<\/summary>/);
    // The list's place for a view: the messages count, j and k go along both.
    assert.equal(promptAt(list, 5), 1);
    assert.equal(list[promptAt(list, 12)].kind, 'message');
});

test('a turn that changed a file is the change drawn in its place: the n-th "changed" line of that file in its block', () => {
    // Blame and Search open a session at the turn that changed a file (its reply, change.path); the block draws each
    // change as a "changed <path>" line in the call that made it, in order, and that line is what is opened and shown.
    const T = (cursor, over) => ({ cursor, role: 'tool', text: 'ok', at: null, flags: [], ...over });
    const turns = [
        T(0, { text: '{"file_path":"E:/r/a.md"}', call: 'Edit' }), T(1, { reply: true, change: { path: 'a.md', op: 'update', additions: 1, deletions: 0 } }),
        T(2, { text: '{"file_path":"E:/r/b.md"}', call: 'Edit' }), T(3, { reply: true, change: { path: 'b.md', op: 'update', additions: 2, deletions: 0 } }),
        T(4, { text: '{"file_path":"E:/r/a.md"}', call: 'Edit' }), T(5, { reply: true, change: { path: 'a.md', op: 'update', additions: 3, deletions: 1 } }),
    ];
    const drawn = [...renderTurns(turns, { agent: 'Claude Code', prompts: 0, before: 0, beforeMessages: 0 }).matchAll(/<span class="kt-tn">changed<\/span><code>([^<]*)<\/code><span class="kt-n"><span class="a">\+(\d+)/g)].map((m) => `${m[1]} +${m[2]}`);
    const line = (cursor, path) => drawn.filter((d) => d.startsWith(`${path} `))[changeNth(turns, 0, cursor, path)];
    assert.equal(line(1, 'a.md'), 'a.md +1');
    assert.equal(line(5, 'a.md'), 'a.md +3');
    assert.equal(line(3, 'b.md'), 'b.md +2');
    // A turn before any change of the file: none to show.
    assert.equal(changeNth(turns, 0, 0, 'a.md'), -1);
    assert.equal(changeNth(turns, 0, 5, null), -1);
});

test('a session read back shorter: the store ends at its new total, no stretch past it left to read', () => {
    const store = emptyTurns(217);
    addPart(store, { from: 0, to: 40, turns: Array.from({ length: 40 }, (_, cursor) => ({ cursor, role: 'user', text: 'x' })) });
    addPart(store, { from: 100, to: 120, turns: Array.from({ length: 20 }, (_, i) => ({ cursor: 100 + i, role: 'user', text: 'y' })) });
    endAt(store, 110);
    assert.equal(store.total, 110);
    assert.equal(store.turns.length, 110);
    assert.deepEqual(store.ranges, [[0, 40], [100, 110]]);
    endAt(store, 40);
    assert.deepEqual(store.ranges, [[0, 40]]);
    assert.deepEqual(itemsOf(store).filter((i) => i.kind === 'gap'), [], 'nothing past the end to read');
});
