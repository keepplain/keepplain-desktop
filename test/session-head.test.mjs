// The Session screen (Дополнение 17, B), from its requirements: the head's figures in one even row of pairs; the ways to
// look at a session show their own; the prompt being read is marked as the turns scroll; the list of prompts' width is
// kept; the privacy line says what the program does, and where.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SESSION_MODES, changesInOrder, headFigures, privacyWords, promptAt } from '../src/renderer/session-view.js';
import { TOC_W, TURNS_MIN, createRoom, tocWidth } from '../src/renderer/room.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
const screen = read('screens/session.js');

test('the head’s figures: a figure and its word each, prompts, tool calls and turns always, the rest when there is any', () => {
    const stats = { prompts: 4, calls: 526, subagent_calls: 291, files: 32, subagent_files: 10, subagents: 4 };
    const f = headFigures(stats, { total: 132_000_000, subagents: 50_160_000 }, 507, (v) => `${Math.round(v / 1e6)}M`);
    assert.deepEqual(f.map((x) => [x.id, x.value, x.word]), [['prompts', '4', 'prompts'], ['calls', '526', 'tool calls'], ['files', '32', 'files changed'], ['turns', '507', 'turns'], ['tokens', '132M', 'tokens'], ['subagents', '4', 'subagents']]);
    assert.equal(f.find((x) => x.id === 'calls').title, '526 tool calls, 291 of them by subagents');
    assert.equal(f.find((x) => x.id === 'files').title, '32 files changed, 10 of them by subagents');
    assert.match(f.find((x) => x.id === 'tokens').title, /^132,000,000 tokens, 50,160,000 of them its subagents spent \(38%\)/);
    const one = headFigures({ prompts: 1, calls: 1, messages: 2 }, null, 1);
    assert.deepEqual(one.map((x) => [x.id, x.value, x.word]), [['prompts', '1', 'prompt'], ['messages', '2', 'messages from sessions'], ['calls', '1', 'tool call'], ['turns', '1', 'turn']]);
    assert.deepEqual(headFigures({}, null, 0).map((x) => x.id), ['prompts', 'calls', 'turns'], 'no files, tokens or subagents: not shown as 0');
    // Drawn as pairs in their own row, not run together with "·".
    assert.match(screen, /<div class="sv-figures" aria-label="In numbers">\$\{headFigures\(stats, sv\.info\.tokens, sv\.store\.total, tokens, sv\.outside \? \{ files: sv\.files \?\? \[\], outside: sv\.outside \} : null\)\.map\(figure\)\.join\(''\)\}<\/div>/);
    assert.doesNotMatch(screen, /facts\.map\(\(f\) => `\$\{sep\}/);
});

test('each way to look at a session shows its own: the conversation, the prompts alone, the files changed in order', () => {
    assert.deepEqual(SESSION_MODES.map((m) => [m.id, m.label]), [['conversation', 'Conversation'], ['prompts', 'Prompts only'], ['calls', 'Tool calls'], ['changes', 'Changes']]);
    // The turns stay drawn and kept, hidden, while another way shows; that way's own panel in their place (the whole
    // prompts, the calls, the changes with diffs from a program of 1.12.2026; the lists from before otherwise).
    assert.match(screen, /<div class="sv-conv"\$\{mode === 'conversation' \? '' : ' hidden'\}>[^\n]*?<div data-keep="sv-body"><\/div><\/div>\$\{mode === 'prompts' \? \(sv\.pr && !sv\.pr\.old \? promptsWholeHtml\(sv\) : promptsModeHtml\(sv\)\) : mode === 'calls' \? callsModeHtml\(sv\) : mode === 'changes' \? \(serves\('sessions\.changes'\) \? changesWholeHtml\(sv\) : changesModeHtml\(sv\)\) : ''\}/);
    // A session with no turns read says so, in place of the turns (Дополнение 20).
    assert.match(screen, /!sv\.store\.total && !hasUnplaced\(sv\.subs\) \? '<p class="muted sv-none">This session has no turns KeepPlain could read/);
    assert.match(screen, /function promptsModeHtml\(sv\) \{[\s\S]*?sv\.prompts\.map\(row\)/);
    assert.match(screen, /function changesModeHtml\(sv\) \{[\s\S]*?changesInOrder\(sv\.files\)\.map\(row\)/);
    // Hidden, the turns are not measured (they would be kept as 0 tall, and the conversation would come back empty).
    assert.match(screen, /function draw\(sv\) \{\s*\/\/[^\n]*\n\s*if \(sv\.dead \|\| sv\.phase !== 'ready' \|\| !sv\.dom\.scroll\.isConnected \|\| !sv\.dom\.scroll\.clientHeight\) return;/);
    const files = [{ path: 'b.md', first_cursor: 40 }, { path: 'a.md', first_cursor: 3 }, { path: 'c.md', first_cursor: 40 }, { path: 'd.md' }];
    assert.deepEqual(changesInOrder(files).map((f) => f.path), ['d.md', 'a.md', 'b.md', 'c.md']);
    assert.deepEqual(files.map((f) => f.path), ['b.md', 'a.md', 'c.md', 'd.md'], 'the answer itself is left as it came');
});

test('the prompt being read is marked as the turns scroll', () => {
    const prompts = [{ kind: 'prompt', cursor: 0 }, { kind: 'prompt', cursor: 70 }, { kind: 'message', cursor: 200 }, { kind: 'prompt', cursor: 300 }];
    assert.equal(promptAt(prompts, 0), 0);
    assert.equal(promptAt(prompts, 69), 0);
    assert.equal(promptAt(prompts, 70), 1);
    assert.equal(promptAt(prompts, 250), 2);
    assert.equal(promptAt(prompts, 506), 3);
    // Each draw marks it, from the turn at the view's top.
    assert.match(screen, /markPrompt\(sv, sv\.pinned \?\? anchorAt\(sv\.items, offsets, probe\)\?\.cursor \?\? 0\);/);
});

test('the list of prompts takes the width the person dragged it to, kept across restarts, the turns keeping their room', () => {
    assert.equal(tocWidth(null, 1200), TOC_W.def);
    assert.equal(tocWidth(400, 1200), 400);
    assert.equal(tocWidth(9999, 1200), TOC_W.max);
    assert.equal(tocWidth(400, 800), 800 - TURNS_MIN, 'the turns keep their room');
    assert.equal(tocWidth(100, 1200), TOC_W.min);
    const m = new Map();
    const store = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
    createRoom(store).tocWidth = 368.6;
    assert.equal(createRoom(store).tocWidth, 369);
    createRoom(store).tocWidth = null;
    assert.equal(m.size, 0);
    assert.match(screen, /room\.tocWidth = w === null \? null : tocWidth\(w, body\.clientWidth\);/);
});

test('the privacy line says what the program did and where: the index here, the send again, the agent’s files untouched', () => {
    const w = privacyWords({ values: 10, home_paths: 19 });
    assert.equal(w.line, '10 values replaced with [REDACTED], 19 home folders shortened to ~');
    assert.equal(w.more.length, 3);
    assert.match(w.more[0], /when the session was read into the index on this computer: the index keeps it so/);
    assert.match(w.more[1], /Sending it runs the same check again on your agent’s file before anything leaves this computer/);
    assert.match(w.more[2], /only read: nothing in them is changed/);
    assert.equal(privacyWords({ values: 1 }).line, '1 value replaced with [REDACTED]');
    assert.equal(privacyWords({}).line, 'No keys, tokens or addresses found');
    assert.match(privacyWords({}).more[0], /found nothing to hide/);
});

test('an output of a call and a diff have Copy; long lines wrap on one switch; a failed call says so folded', () => {
    assert.match(screen, /for \(const pre of el\.querySelectorAll\('\.kt-out > pre'\)\) \{[\s\S]*?class="kt-copy sv-copy">Copy<\/button>/);
    assert.match(screen, /const code = copy\?\.closest\('\.sv-out-tools'\) \? copy\.parentElement\.nextElementSibling/);
    assert.match(screen, /sv\.dom\.scroll\.classList\.toggle\('sv-wrap', sv\.wrap\);/);
    const css = read('screens/session.css');
    assert.match(css, /\.sv-scroll\.sv-wrap \.kt-out pre,[\s\S]*?white-space: pre-wrap;/);
    assert.match(css, /\.sv-scroll \.kt-tool > summary \.kt-err::before,[\s\S]*?content: '✕ ';/);
});
