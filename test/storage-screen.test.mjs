// Storage (Дополнение 19), from its requirements: each part says what kind of data it is, as the program keeps it; the
// one "Free up space…" window adds up what it frees, never takes the memory, and takes what cannot all come back only
// with its own yes; it is closed while indexing, with why; the names are plain.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AFTER_CLEAR, FREE_APART, FREE_PARTS, KIND_WORDS, PART_KIND, PARTS, freeUp, keepLabel, kindOf } from '../src/renderer/storage-view.js';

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
    assert.deepEqual(freeUp(usage, ['index', 'snapshots']), { parts: ['index', 'snapshots'], bytes: 490 });
    assert.deepEqual(freeUp(usage, ['snapshots', 'memory', 'other']), { parts: ['snapshots'], bytes: 90 }, 'the memory and the program are never in it');
    assert.deepEqual(freeUp(usage, ['snapshots', 'worktree']), { parts: ['snapshots'], bytes: 90 }, 'ticked, but not yet said yes to');
    assert.deepEqual(freeUp(usage, ['snapshots', 'worktree'], { apart: true }), { parts: ['snapshots', 'worktree'], bytes: 150 });
    assert.deepEqual(freeUp(usage, ['readers']), { parts: [], bytes: 0 }, 'an empty part is not sent');
    assert.deepEqual(freeUp(usage, []), { parts: [], bytes: 0 });
    const screen = read('screens/storage.js');
    assert.match(screen, /yesOff: \(\) => !freeUp\(u, pick\.ticked, \{ apart: pick\.apart \}\)\.parts\.length/);
    assert.doesNotMatch(screen, /class="btn sm danger"/, 'no red button on each part');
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
