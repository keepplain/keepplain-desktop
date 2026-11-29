// A Claude Code session's subagents on the Session screen (src/renderer/session-subagents.js with the site's renderer,
// lib/site/transcript-html.js), from what `keepplain serve` gives (sessions.get.subagents, sessions.subagent): a block
// where the call is, folded to three lines, its conversation read when it is opened and put in the same object the
// renderer was given; the group "Subagents" in the list (unnumbered, a nested one a step in, a workflow run as one
// entry); the way to a nested block or a run's agent; Search's words in a subagent said whose and where.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderTurns, renderUnplacedSubagents } from '../src/renderer/lib/site/transcript-html.js';
import { subagentWhere, whoseTurn } from '../src/renderer/search-view.js';
import { addPart, changeNth, emptyTurns, itemsOf } from '../src/renderer/session-view.js';
import { byAnchor, cursorOf, hasUnplaced, markPartial, moreToRead, partWords, pathTo, reportedOf, subTocHtml, subagentsOf } from '../src/renderer/session-subagents.js';

const usage = (n) => ({ models: { 'claude-opus-5-5': { input: n, output: 0, cache_read: 0, cache_write: 0 } } });
const head = (over) => ({
    id: 'a1', parent: null, run: null, label: null, phase: null, description: 'Fetch the report', agentType: 'web-fetch', model: 'claude-haiku-5-5', background: false,
    started: Date.parse('2026-11-17T03:04:00Z'), ended: Date.parse('2026-11-17T03:07:00Z'), status: 'done', task: 'Fetch https://example.invalid/report and say what it found.', report: 'It found three numbers.',
    stats: { calls: 6, files: 0, lines: 0 }, usage: usage(114000), omitted: null, cursor: 3, turns: 12, usd: 0.01, ...over,
});
const INFO = {
    subagents: {
        subagents: [
            head({}),
            head({ id: 'b2', description: 'Verify quotes', background: true, cursor: 5, turns: 300, usd: 6.82, usage: usage(2_800_000) }),
            head({ id: 'c3', parent: 'b2', description: 'Check one quote', cursor: 5, turns: 4, usd: null, usage: null }),
            head({ id: 'r1a', run: 'run-1', phase: 'Find', description: 'Finder A', cursor: null, turns: 9 }),
            head({ id: 'r1b', run: 'run-1', phase: 'Verify', description: 'Verifier B', cursor: null, turns: 7, status: 'failed', report: null }),
        ],
        workflows: [{ id: 'run-1', name: 'audit', summary: 'Audit the code', started: 0, status: 'done', cursor: 8 }],
    },
};
const turn = (over) => ({ role: 'assistant', text: '', at: null, flags: [], ...over });
// The session's turns 3..9 as sessions.turns gives them: an Agent call and its result (sub), a Workflow call's result (run).
const TURNS = [
    turn({ role: 'tool', call: 'Agent', text: 'Agent {"description":"Fetch the report","subagent_type":"web-fetch","prompt":"Fetch it"}', sub: 'a1', cursor: 3 }),
    turn({ role: 'tool', reply: true, text: 'It found three numbers.', sub: 'a1', cursor: 4 }),
    turn({ role: 'tool', call: 'Agent', text: 'Agent {"description":"Verify quotes","run_in_background":true}', sub: 'b2', cursor: 5 }),
    turn({ role: 'tool', reply: true, text: 'Started in the background.', sub: 'b2', cursor: 6 }),
    turn({ role: 'tool', call: 'Workflow', text: 'Workflow {"name":"audit"}', cursor: 7 }),
    turn({ role: 'tool', reply: true, text: 'Run started.', run: 'run-1', cursor: 8 }),
];

test('the renderer’s Subagents: every head with its turns to read (none yet), how many there are, and the program’s price', () => {
    const subs = subagentsOf(INFO);
    assert.equal(subs.subagents.length, 5);
    assert.deepEqual(subs.subagents.map((s) => [s.turns.length, s.total]), [[0, 12], [0, 300], [0, 4], [0, 9], [0, 7]]);
    assert.equal(subs.price(subs.subagents[1].usage), 6.82);
    assert.equal(subs.price(null), null);
    assert.equal(subagentsOf({ subagents: { subagents: [], workflows: [] } }), null, 'a session without');
    assert.equal(subagentsOf({}), null, 'an older program');
});

test('a block where its call is, folded to three lines, the run of a workflow with its agents by phase; the conversation read goes in the same object', () => {
    const subs = subagentsOf(INFO);
    const html = renderTurns(TURNS, { agent: 'Claude Code', prompts: 0, before: 0, subagents: subs });
    // Each subagent once, where it was called (its call and result are its block, not two calls), anchored by its place.
    assert.match(html, /<details class="kt-tool kt-sa" id="kt-s-1">/);
    assert.match(html, /<details class="kt-tool kt-sa" id="kt-s-2">/);
    assert.match(html, /<details class="kt-tool kt-sa kt-wf" id="kt-r-1">/);
    assert.equal((html.match(/id="kt-s-1"/g) ?? []).length, 1);
    // The three lines: what and how it ended with its numbers (priced as the program priced it), its task, its report.
    const one = html.slice(html.indexOf('id="kt-s-1"'), html.indexOf('id="kt-s-2"'));
    assert.match(one, /Fetch the report.*done · 3 min/s);
    assert.match(one, /\$0\.01/);
    assert.match(one, /<b>Task<\/b>Fetch https:\/\/example\.invalid\/report/);
    assert.match(one, /<b>Report<\/b>It found three numbers\./);
    // The run: its agents by phase, each a block of its own.
    const run = html.slice(html.indexOf('id="kt-r-1"'));
    assert.match(run, /Workflow · 2 agents/);
    assert.match(run, /<div class="kt-phase">Find<\/div>.*id="kt-s-4".*<div class="kt-phase">Verify<\/div>.*id="kt-s-5"/s);
    // Its conversation read (sessions.subagent): put in the head the renderer holds, the next draw shows it.
    subs.subagents[0].turns.push(turn({ role: 'user', text: 'Fetch it' }), turn({ role: 'assistant', text: 'Reading the page now.' }));
    assert.match(renderTurns(TURNS, { agent: 'Claude Code', prompts: 0, before: 0, subagents: subs }), /Reading the page now\./);
});

test('the group in the list: unnumbered, a nested one a step in, a workflow run as one entry, each linked to its block', () => {
    const subs = subagentsOf(INFO);
    const html = subTocHtml(subs);
    assert.match(html, /^<div class="kt-toc-sub"><p>Subagents<\/p><ol>/);
    assert.match(html, /<a href="#kt-s-1">Fetch the report/);
    assert.match(html, /<a href="#kt-s-3" class="kt-nest">Check one quote<small>in Verify quotes/);
    assert.equal((html.match(/href="#kt-r-1"/g) ?? []).length, 1, 'the run once, not each agent');
    assert.match(html, /Workflow audit<small>2 agents · 1 failed/);
    assert.doesNotMatch(html, /href="#kt-s-4"|href="#kt-s-5"/);
    assert.equal(subTocHtml(null), '');
});

test('to a block: the session’s turn it stands at, and what has to be open on the way (its parents, its run)', () => {
    const subs = subagentsOf(INFO);
    const nested = byAnchor(subs, '#kt-s-3');
    assert.equal(nested.head.id, 'c3');
    assert.deepEqual(pathTo(subs, nested.head), ['kt-s-2', 'kt-s-3']);
    assert.equal(cursorOf(subs, nested.head), 5);
    const agent = byAnchor(subs, 'kt-s-5').head;
    assert.deepEqual(pathTo(subs, agent), ['kt-r-1', 'kt-s-5']);
    assert.equal(cursorOf(subs, agent), 8, 'a run’s agent stands at its run');
    assert.equal(byAnchor(subs, 'kt-r-1').head.id, 'run-1');
    assert.equal(byAnchor(subs, 'kt-s-9'), null);
});

test('a conversation read in parts says one number of turns folded, read in part and whole, and what is read in the same words', () => {
    // The program's turns are the rows to read (300: each call and its result); turn_count, its turns as the block counts them.
    const subs = subagentsOf({ subagents: { subagents: [head({ id: 'b2', description: 'Verify quotes', cursor: 5, turns: 300, turn_count: 12, stats: { calls: 140, files: 0, lines: 0 } })], workflows: [] } });
    const long = subs.subagents[0];
    const block = () => renderTurns(TURNS.slice(2, 4), { agent: 'Claude Code', prompts: 0, before: 0, subagents: { ...subs } });
    assert.match(block(), /<span>12 turns<\/span>/, 'folded, not read');
    assert.equal(moreToRead(long), true, 'not read yet');
    long.turns.push(turn({ role: 'user', text: 'Verify the quotes.' }), ...Array.from({ length: 49 }, (_, i) => turn({ role: 'tool', call: 'Read', text: `Read {"file_path":"q${i}.md"}` })), ...Array.from({ length: 50 }, () => turn({ role: 'tool', reply: true, text: 'x' })));
    long.next = 100;
    assert.match(block(), /<span>12 turns<\/span>/, 'read in part: the same number');
    assert.doesNotMatch(block(), /300 turns|1 turn/);
    // What is read, in what the block counts: its turns and its calls, never the program's 300 rows beside its 12 turns.
    assert.equal(partWords(long), 'Read so far: 1 of 12 turns, 49 of 140 tool calls.');
    assert.doesNotMatch(partWords(long), /300/);
    assert.equal(moreToRead(long), true);
    long.next = null;
    assert.equal(moreToRead(long), false, 'the program says no next part');
});

test('an agent read in part says the numbers of its whole conversation, as its run does, before, while and after it is read', () => {
    // A run of two agents: 53 and 18 calls in their heads; the first one's conversation read 50 calls at a time.
    const subs = subagentsOf({
        subagents: {
            subagents: [
                head({ id: 'r1a', run: 'run-1', phase: 'Find', description: 'Finder A', cursor: null, turns: 106, turn_count: 2, files_outside: 1, stats: { calls: 53, files: 2, lines: 9 } }),
                head({ id: 'r1b', run: 'run-1', phase: 'Find', description: 'Finder B', cursor: null, turns: 36, turn_count: 2, stats: { calls: 18, files: 0, lines: 0 } }),
            ],
            workflows: [{ id: 'run-1', name: 'audit', summary: 'Audit the code', started: 0, status: 'done', cursor: 8 }],
        },
    });
    const a = subs.subagents[0];
    let shown = subs;
    const draw = () => renderTurns(TURNS.slice(4), { agent: 'Claude Code', prompts: 0, before: 0, subagents: shown });
    const numbers = (html) => ({
        row: html.slice(html.indexOf('id="kt-s-1"')).match(/<span class="kt-sa-stat">(.*?)<\/span><\/span>/)?.[1].replace(/<[^>]+>/g, ''),
        run: html.slice(html.indexOf('id="kt-r-1"')).match(/<span class="kt-sa-stat">(.*?)<\/span><\/span>/)?.[1].replace(/<[^>]+>/g, ''),
        // Its foot: its files changed, and how many of them are outside the project (the program's files_outside).
        foot: html.slice(html.indexOf('id="kt-s-1"')).match(/class="kt-sa-foot">(.*?)<\/p>/)?.[1].replace(/<[^>]+>/g, '').match(/[^·]*files? changed[^·]*/)?.[0].trim(),
    });
    const whole = numbers(draw());
    assert.match(whole.row, /^53 calls · 2 files/);
    assert.match(whole.run, /^71 calls/);
    assert.equal(whole.foot, '2 files changed, 1 outside the project');
    // Read in part: its calls so far are 50 of 53, its files 1 of 2.
    const call = (i) => turn({ role: 'tool', call: 'Edit', text: `Edit {"file_path":"f${i}.md"}`, ...(i < 1 ? { change: { path: 'f0.md', op: 'update' } } : {}) });
    a.turns.push(turn({ role: 'user', text: 'Find it.' }), ...Array.from({ length: 50 }, (_, i) => call(i)));
    a.next = 51;
    if (markPartial(a)) shown = { ...subs };
    assert.deepEqual(numbers(draw()), whole, 'read in part: the same numbers');
    assert.equal(a.partial, true);
    // Read to its end: no longer partial, and still the same.
    a.turns.push(...Array.from({ length: 3 }, (_, i) => call(50 + i)), turn({ role: 'tool', reply: true, text: 'done', change: { path: 'f1.md', op: 'add', outside: true } }));
    a.next = null;
    if (markPartial(a)) shown = { ...subs };
    assert.deepEqual(numbers(draw()), whole, 'read whole: the same numbers');
    assert.equal(a.partial, undefined);
    assert.equal(markPartial(a), false, 'unchanged: no new object needed');
    assert.equal(markPartial(subs.subagents[1]), false, 'not read at all: no mark');
});

test('the subagents and runs no call starts come after the session’s last turn, once it is read, drawn as the site draws them', () => {
    const subs = subagentsOf({
        subagents: {
            subagents: [head({}), head({ id: 'lost', description: 'Research without a call', cursor: null, unplaced: true }), head({ id: 'r9a', run: 'run-9', description: 'An agent of a run', cursor: null })],
            workflows: [{ id: 'run-9', name: 'audit', summary: 'Resumed elsewhere', started: 0, status: 'done', cursor: null, unplaced: true }],
        },
    });
    assert.deepEqual(subs.unplaced, { subagents: ['lost'], runs: ['run-9'] }, 'a run’s agents go with their run');
    assert.equal(hasUnplaced(subs), true);
    assert.equal(hasUnplaced(subagentsOf(INFO)), false);
    // In the list after the last turn, only once it is read; a session of no turns is that group alone.
    const store = emptyTurns(10);
    addPart(store, { from: 0, to: 5, total: 10, turns: Array.from({ length: 5 }, (_, i) => turn({ cursor: i })) });
    assert.equal(itemsOf(store, { tail: true }).at(-1).kind, 'gap', 'the end not read: no group yet');
    addPart(store, { from: 5, to: 10, total: 10, turns: Array.from({ length: 5 }, (_, i) => turn({ cursor: 5 + i })) });
    assert.deepEqual(itemsOf(store, { tail: true }).at(-1), { kind: 'block', tail: true, from: 10, to: 11, key: 'tail' });
    assert.equal(itemsOf(store).at(-1).tail, undefined, 'none without such subagents');
    assert.deepEqual(itemsOf(emptyTurns(0), { tail: true }).map((i) => i.key), ['tail']);
    // Drawn: the line saying why, the subagent's block with its own anchor, the run with its agent.
    const html = renderUnplacedSubagents({ agent: 'Claude Code', prompts: 0, subagents: subs }, subs.unplaced);
    assert.match(html, /Subagents no call of this session names:/);
    assert.match(html, /id="kt-s-2"/);
    assert.match(html, /id="kt-r-1"/);
    assert.match(html, /An agent of a run/);
});

test('a background one’s report: its time at once from the program (report_at), before that turn is read', () => {
    const at = Date.parse('2026-11-17T03:20:00Z');
    const subs = subagentsOf({ subagents: { subagents: [head({ id: 'b2', description: 'Verify quotes', background: true, cursor: 5, report_cursor: 41, report_at: at })], workflows: [] } });
    const [back] = subs.subagents;
    back.reported = reportedOf(back, []);
    assert.deepEqual(back.reported, { at });
    assert.match(renderTurns(TURNS, { agent: 'Claude Code', prompts: 0, before: 0, subagents: { ...subs } }), /<a class="kt-report-ref" href="#kt-sr-1">Report came at \d\d:\d\d ↓ below<\/a>/);
});

test('a background one’s block leads to the turn its report came in, and that turn back to it, before that turn is read', () => {
    // An older program says which turn (report_cursor) but not its time: known once that part is read.
    const subs = subagentsOf({ subagents: { subagents: [head({}), head({ id: 'b2', description: 'Verify quotes', background: true, cursor: 5, report_cursor: 41 })], workflows: [] } });
    const [front, back] = subs.subagents;
    const turns = [];
    assert.equal(reportedOf(front, turns), undefined, 'a foreground one’s report is in its block');
    assert.equal(reportedOf(head({ background: true, report_cursor: null }), turns), undefined, 'no turn named: no line, no link to nowhere');
    back.reported = reportedOf(back, turns);
    assert.deepEqual(back.reported, { at: null });
    let html = renderTurns(TURNS, { agent: 'Claude Code', prompts: 0, before: 0, subagents: { ...subs } });
    assert.match(html, /<a class="kt-report-ref" href="#kt-sr-2">Report came later ↓ below<\/a>/);
    // The report turn read: its time, and the turn drawn with the anchor the link goes to and the way back up.
    const at = Date.parse('2026-11-17T03:20:00Z');
    turns[41] = turn({ role: 'user', text: 'Three quotes hold.', at, origin: { kind: 'subagent', id: 'b2' }, cursor: 41 });
    back.reported = reportedOf(back, turns);
    assert.deepEqual(back.reported, { at });
    const again = { ...subs };
    html = renderTurns(TURNS, { agent: 'Claude Code', prompts: 0, before: 0, subagents: again });
    assert.match(html, /<a class="kt-report-ref" href="#kt-sr-2">Report came at \d\d:\d\d ↓ below<\/a>/);
    const report = renderTurns([turns[41]], { agent: 'Claude Code', prompts: 0, before: 0, subagents: again });
    assert.match(report, /id="kt-sr-2"/);
    assert.match(report, /<a class="kt-back" href="#kt-s-2">↑ launched at/);
});

test('an edit read from its call (no line numbers, not confirmed) is still found by its path, as Blame and Search open it', () => {
    const turns = [
        turn({ role: 'tool', call: 'Edit', text: 'Edit {"file_path":"src/a.js","old_string":"x","new_string":"y"}', cursor: 20 }),
        turn({ role: 'tool', reply: true, text: '-x\n+y', change: { path: 'src/a.js', op: 'update', additions: 1, deletions: 1, basis: 'call', before: 'unknown', unconfirmed: true }, cursor: 21 }),
        turn({ role: 'tool', call: 'Write', text: 'Write {"file_path":"src/a.js"}', cursor: 22 }),
        turn({ role: 'tool', reply: true, text: '+z', change: { path: 'src/a.js', op: 'update', additions: 1, deletions: 0, basis: 'call', before: 'unknown' }, cursor: 23 }),
    ];
    const html = renderTurns(turns, { agent: 'Claude Code', prompts: 0, before: 0 });
    // The screen finds the n-th "changed <path>" line of a block (changeNth, then the rows whose code is the path).
    const rows = [...html.matchAll(/<p class="kt-row">(.*?)<\/p>/g)].map((m) => m[1]).filter((r) => r.includes('<code>src/a.js</code>'));
    assert.equal(rows.length, 2);
    assert.match(rows[0], /as asked, not confirmed/);
    assert.match(rows[1], /new content only/);
    assert.equal(changeNth(turns.map((t, i) => t), 0, 3, 'src/a.js'), 1, 'the second edit of the file is the second line');
});

test('Search: words in a subagent’s conversation say whose and where, never "your prompt"', () => {
    assert.equal(subagentWhere({ id: 'a1', description: 'Stores allowing external billing', cursor: 113, text_offset: 40 }), 'Subagent · Stores allowing external billing, turn 114');
    assert.equal(subagentWhere({ id: 'a1', description: '', cursor: 0 }), 'Subagent · a subagent, turn 1');
    assert.equal(whoseTurn({ role: 'user', subagent: { id: 'a1', cursor: 0 } }).label, 'Its task');
    assert.equal(whoseTurn({ role: 'tool', subagent: { id: 'a1', cursor: 3 } }).label, 'Its tool output');
    assert.equal(whoseTurn({ role: 'user' }).label, 'Your prompt');
});
