// Storage (Дополнение 19), from its requirements: each part says what kind of data it is, as the program keeps it; the
// one "Free up space…" window adds up what it frees, never takes the memory, and takes what cannot all come back only
// with its own yes; it is closed while indexing, with why; the names are plain.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AFTER_CLEAR, COMES_BACK, FREE_APART, FREE_PARTS, KIND_WORDS, PART_KIND, PARTS, freeLoss, freeUp, keepLabel, kindOf } from '../src/renderer/storage-view.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
const usage = {
    total: 600, parts: {
        index: { bytes: 400, sessions: 1800, gone: 0 }, memory: { bytes: 20, records: 3 }, snapshots: { bytes: 90, files: 493, sessions: 251 },
        worktree: { bytes: 60, intervals: 657, sessions: 227 }, readers: { bytes: 0, files: 0 }, other: { bytes: 30 },
    },
};

test('each part says what kind of data it is: rebuilt from the agents’ files, temporary, only here, the program', () => {
    assert.deepEqual(PART_KIND, { index: 'rebuild', memory: 'only', snapshots: 'temp', worktree: 'only', readers: 'rebuild', other: 'program' });
    assert.equal(KIND_WORDS.rebuild, 'Can be rebuilt from your agents’ files');
    assert.equal(KIND_WORDS.temp, 'Temporary: kept 14 days');
    assert.equal(KIND_WORDS.only, 'Only here: cannot be rebuilt');
    assert.deepEqual(kindOf('index', { gone: 0 }), { kind: 'rebuild', text: 'Can be rebuilt from your agents’ files' });
    assert.deepEqual(kindOf('index', { gone: 12 }), { kind: 'rebuild', text: 'Can be rebuilt from your agents’ files (but 12 sessions only here)' });
    assert.match(kindOf('worktree').text, /^Only here: cannot be rebuilt \(the last 14 days can come back from the snapshots\)$/);
    assert.equal(kindOf('memory').kind, 'only');
    // Every part clearing costs something says it in one line; the agents' own files are said never changed.
    for (const p of PARTS) assert.ok(AFTER_CLEAR[p.part], p.part);
    assert.match(read('screens/storage.js'), /Your agents’ own files are never changed\./);
});

test('the window adds up what it frees and never takes the memory; what cannot all come back only with its own yes', () => {
    assert.deepEqual(FREE_PARTS, ['index', 'snapshots', 'readers']);
    assert.deepEqual(FREE_APART, ['worktree']);
    assert.deepEqual(freeUp(usage, ['index', 'snapshots']), { parts: ['index', 'snapshots'], bytes: 490, loss: [], ready: true });
    assert.deepEqual(freeUp(usage, ['snapshots', 'memory', 'other']).parts, ['snapshots'], 'the memory and the program are never in it');
    // What is ticked is what goes, once it may: a loss only with its own yes, nothing dropped by itself.
    const both = freeUp(usage, ['snapshots', 'worktree']);
    assert.deepEqual([both.parts, both.ready], [['snapshots', 'worktree'], false], 'ticked, not yet said yes to');
    assert.deepEqual(freeUp(usage, ['snapshots', 'worktree'], { apart: true }), { parts: ['snapshots', 'worktree'], bytes: 150, loss: ['none of the recorded changes come back: the snapshots they would come back from are cleared too'], ready: true });
    assert.equal(freeUp(usage, ['readers']).ready, false, 'an empty part is not sent');
    assert.deepEqual(freeUp(usage, []).parts, []);
    // How the window says it and asks: test/screens/storage-free.test.mjs.
});

test('one rule of what comes back, for any set of parts: what the recorded changes lose for good', () => {
    assert.deepEqual(COMES_BACK, { index: 'agents', readers: 'agents', snapshots: null, worktree: 'snapshots' });
    const loss = (parts, worktree = {}) => freeLoss({ parts: { worktree: { intervals: 5, ...worktree } } }, parts);
    assert.deepEqual(loss(['worktree']), ['the recorded changes of sessions older than 14 days do not come back']);
    assert.deepEqual(loss(['worktree', 'readers']), ['the recorded changes of sessions older than 14 days do not come back']);
    assert.deepEqual(loss(['snapshots', 'worktree']), ['none of the recorded changes come back: the snapshots they would come back from are cleared too']);
    assert.deepEqual(loss(['index', 'worktree']), ['none of the recorded changes come back: with the index they go whole']);
    assert.deepEqual(loss(['index', 'snapshots', 'worktree']), ['none of the recorded changes come back: with the index they go whole']);
    assert.deepEqual(loss(['snapshots'], { restorable: 1 }), ['the recorded changes cleared before for 1 session can no longer be brought back: their snapshots go now']);
    assert.deepEqual(loss(['snapshots']), [], 'nothing waits to come back from them');
    assert.deepEqual(loss(['index', 'readers'], { restorable: 4 }), [], 'they come back from the agents');
});

test('"Free up space…" is closed while indexing, with why; the ways back stay where they are', () => {
    const screen = read('screens/storage.js');
    assert.match(screen, /if \(going\(\)\) return 'Indexing is running: space can be freed once it is done\.';/);
    assert.match(screen, /<button class="btn" id="st-free" data-action="st-free" \$\{why \? 'disabled' : ''\}>Free up space…<\/button>\$\{why \? `<span class="small faint">\$\{esc\(why\)\}<\/span>` : ''\}/);
    assert.match(screen, /if \(clearing\.busy\(\) \|\| !st\.usage \|\| going\(\) \|\| refused\(\)\) return;/);
    assert.match(screen, /\$\{readBackHtml\(\)\}/);
    assert.match(screen, /data-action="st-restore"/);
});

test('plain names: the recorded file changes, used by Blame; the copies of other agents’ sessions; keep forever', () => {
    const by = Object.fromEntries(PARTS.map((p) => [p.part, p]));
    assert.equal(by.worktree.title, 'Recorded file changes');
    assert.equal(by.worktree.note, 'used by Blame');
    assert.equal(by.readers.title, 'Copies of other agents’ sessions');
    assert.equal(by.other.title, 'Program and settings');
    assert.equal(keepLabel(null), 'Keep forever');
    // The index's split by agent and project is under Details, not in the overview.
    assert.match(read('screens/storage.js'), /\$\{open \? `<div class="st-details">\$\{details\}<\/div>` : ''\}/);
});
