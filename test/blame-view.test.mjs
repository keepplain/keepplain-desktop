// The Blame screen's parts that need no window (src/renderer/blame.js), from what `keepplain serve` gives in its two
// steps (blame.file, blame.edits: the plugin's scripts/local/serve.mjs, "Blame"): the runs the gutter labels, the "why"
// panel, opening at an edit, the bar, and the file picker's match.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCK_SHOWN, HUNK_SHOWN, UNCOMMITTED, blameWay, commandBadge, stepTime, when, commandOf, diskNote, followLines, fileDoc, keysHtml, fuzzy, groupOfEdit, groupsOf, highlight, labelOf, pickSections, summaryOf, summaryHtml, PLACE_AROUND, indexNote, indexingNote, ownersHtml, pickItemHtml, untrackedWords, placeLabels, versionBodyHtml, versionGroups, versionHunk, versionsHtml as versionsList, versionsOpen, blameTrailHtml, gutterTitle, whyHtml, withEdits } from '../src/renderer/blame.js';
import { readFileSync } from 'node:fs';

// The tests of what a version says read every version opened (as the person would open them); the list's own lines and
// what is open at first: versionsList itself (the test of the short list).
const versionsHtml = (file, hist, sel, opts = {}) => versionsList(file, hist, sel, { open: new Set((hist.versions ?? []).map((v) => v.key)), ...opts });

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const text = (s) => s.replace(/<[^>]+>/g, '');
const NOW = Date.parse('2026-11-29T12:00:00Z');

/** A file of 30 lines: an edit of a session (lines 1–4, and again 9–10 after a person's lines), a subagent's (line 11),
 *  lines past an edit's diff kept (12–13), a person's commit (14–20), lines not committed by an edit (21–22) and by none
 *  (23), lines older than the index (24–30). */
function doc() {
    const lines = Array.from({ length: 30 }, (_, i) => ({ n: i + 1, commit: i < 13 ? A : i < 20 ? B : i < 23 ? UNCOMMITTED : B, text: `line ${i + 1}` }));
    lines[1].text = '    if (retry) {';
    lines[2].text = '        key = order.key;';
    const file = fileDoc({ ticket: 't1', file: 'src/pay.ts', root: 'F:/shop', rev: 'HEAD', lines, commits: { [A]: { short: 'aaaaaaa', subject: 'Retries <safe>', author: 'Olga', author_time: '2026-11-20T10:00:00Z' }, [B]: { short: 'bbbbbbb', subject: 'Tidy', author: 'Omar Haddad', author_time: '2026-10-01T10:00:00Z' }, [UNCOMMITTED]: { short: '0000000', subject: null, author: 'Not Committed Yet' } } });
    const edit = (key, over = {}) => ({
        key, session: 's1', agent: 'claude-code', title: 'Idempotent retries', cursor: 13, path: 'src/pay.ts', op: 'update', at: '2026-11-24T10:00:00Z', own: true, found_by: 'commit',
        request: { cursor: 4, text: 'Payments go through twice <b>: make the retry idempotent', from: 'person', prompt: 3 }, then: null, prompts: 6, said: 'The retry had no key, so `charge` ran twice.',
        // places: the file's line of each added line now, at one place only (the first "if (retry) {" is not in the file).
        hunks: [{ header: '@@ -1,2 +1,4 @@', old_start: 1, new_start: 1, at: 2, lines: [' line 1', '+    if (retry) {', '+        other();', '+    if (retry) {', '+        key = order.key;', '-    old', '+line 4'], places: [null, null, null, 2, 3, null, null] }],
        additions: 3, deletions: 1, lines: 6, ...over,
    });
    const edits = {
        e1: edit('e1'),
        e2: edit('e2', { cursor: 40, subagent: { id: 'ag1', name: 'Gateway tests', cursor: 7 }, basis: 'call', request: { cursor: 30, text: 'Add the gateway’s timeout tests please', from: 'session', message: 2, by: 'Memory plan review' } }),
        e3: edit('e3', { cursor: 90, truncated: true, before: 'unknown', request: null, said: null }),
        e4: edit('e4', { cursor: 120, at: '2026-11-28T10:00:00Z', found_by: 'after_last_commit', then: { cursor: 118, prompt: 5, text: 'go on' } }),
    };
    const le = (n, edit, match = 'text', hunk = 0) => ({ n, edit, match, hunk });
    const none = (n, why, last) => ({ n, edit: null, none: why, ...(last ? { last } : {}) });
    const lineEdits = [
        le(1, 'e1'), le(2, 'e1'), le(3, 'e1'), le(4, 'e1', 'repeated'),
        none(5, 'not_in_edits', { edit: 'e1', wrote: 'line five as the agent wrote it' }), none(6, 'not_in_edits'), none(7, 'not_in_edits'), none(8, 'not_in_edits'),
        le(9, 'e1'), le(10, 'e1'), le(11, 'e2'), le(12, 'e3'), le(13, 'e3', 'past_cut'),
        ...[14, 15, 16, 17, 18, 19, 20].map((n) => none(n, 'no_session')),
        le(21, 'e4'), le(22, 'e4'), none(23, 'not_in_edits'),
        ...[24, 25, 26, 27, 28, 29, 30].map((n) => none(n, 'before_index')),
    ];
    return withEdits(file, { ticket: 't1', status: 'ok', project: 'p1', commits: {}, lines: lineEdits, edits, kept_since: '2026-11-01T00:00:00Z', summary: [], sessions: [] });
}

test('a line of code: its comments, strings, keywords, numbers and calls marked, the rest escaped', () => {
    assert.equal(highlight('const n = parse("a<b") + 42; // why'),
        '<span class="tok-k">const</span> n = <span class="tok-f">parse</span>(<span class="tok-s">&quot;a&lt;b&quot;</span>) + <span class="tok-n">42</span>; <span class="tok-c">// why</span>');
    assert.equal(highlight('<div>&</div>'), '&lt;div&gt;&amp;&lt;/div&gt;');
});

test('the gutter: a run of one edit’s lines says the request behind it, the agent, the turn and the commit; again close below, “same edit as line N”', () => {
    const d = doc();
    const groups = groupsOf(d);
    const runs = groups.map((g) => `${g.from}-${g.to}`);
    assert.deepEqual(runs, ['1-4', '5-8', '9-10', '11-11', '12-12', '13-13', '14-20', '21-22', '23-23', '24-30']);
    const first = labelOf(d, groups[0], { now: NOW });
    assert.match(first.t, /Payments go through twice &lt;b&gt;: make the retry idempotent/, 'the request, escaped');
    // Wording table: the person's own prompt by its number among theirs, not the session's turn (that stays in the title).
    assert.match(text(first.meta), /Claude Code · prompt 3 of 6 · aaaaaaa/);
    assert.match(first.title, /turn 14/);
    assert.doesNotMatch(text(first.meta), /turn/);
    assert.equal(first.when, '5 d');
    // The same edit 4 lines below: not its request again.
    assert.equal(groups[2].again, 1);
    // A subagent's edit says it is one; lines past the diff kept are their own run, "not checked".
    // Its request was another session's message: that message's number; no number at all: the turn, not a made-up one.
    assert.match(text(labelOf(d, groups[3], { now: NOW }).meta), /Subagent · Gateway tests · message 2/);
    assert.match(text(labelOf(d, groups[4], { now: NOW }).meta), /Claude Code · turn 91 · /);
    assert.match(labelOf(d, groups[3]).cls, /\bsub\b/);
    assert.doesNotMatch(labelOf(d, groups[4]).cls, /\bweak\b/, 'the lines of the same edit its diff holds: checked');
    const cut = labelOf(d, groups[5], { now: NOW });
    assert.match(cut.cls, /\bweak\b/);
    assert.match(text(cut.meta), /likely, not checked/);
    // Not committed: dashed (unc), a single line a dot; its commit "not committed".
    const unc = labelOf(d, groups[7], { now: NOW });
    assert.match(unc.cls, /\bunc\b/);
    assert.match(text(unc.meta), /not committed/);
});

test('lines no agent edit wrote say why, by their commit’s author, and never “by hand”', () => {
    const d = doc();
    const groups = groupsOf(d);
    const words = (i) => text(labelOf(d, groups[i], { now: NOW }).t);
    // Wording table: what is known — no agent edit matches the line; no session was found (looked for, not "there was none").
    assert.equal(words(1), 'Olga · no agent wrote it as it is');
    assert.equal(words(6), 'Omar Haddad · no session found');
    assert.equal(words(8), 'Not committed · no agent edit');
    assert.equal(words(9), 'Omar Haddad · before KeepPlain');
    for (const g of groups) assert.doesNotMatch(text(labelOf(d, g).t + labelOf(d, g).meta + labelOf(d, g).title), /by hand(?!,? or)|You ·/i, `${g.from}: never “by hand” as a fact`);
    // git's own gutter: the author and the day, a run per commit.
    const git = groupsOf(d, 'git');
    assert.deepEqual(git.map((g) => `${g.from}-${g.to}`), ['1-13', '14-20', '21-23', '24-30']);
    assert.match(text(labelOf(d, git[0], { mode: 'git' }).t), /^Olga · /);
});

test('the panel of an edit: the request with its prompt’s number, what the agent said, the diff with the lines picked marked, the way to its turn, the commit', () => {
    const d = doc();
    const html = whyHtml(d, { from: 2, to: 3 }, { now: NOW });
    assert.match(text(html), /You asked · prompt 3 of 6/);
    assert.match(html, /Payments go through twice &lt;b&gt;/);
    assert.match(html, /<code class="inl">charge<\/code>/, 'what it said, its code marked');
    // The two lines picked, and only they, marked in the diff.
    // The edit wrote “if (retry) {” twice: the lines picked are where it is followed by the next one picked (4 and 5).
    assert.deepEqual([...html.matchAll(/<span class="a here"><i>(\d*)<\/i><em>\+<\/em>([^<]*)/g)].map((m) => [m[1], m[2]]), [['4', '    if (retry) {'], ['5', '        key = order.key;']]);
    assert.match(html, /data-action="bl-open-session" data-key="e1"/);
    assert.match(html, /Open the session at this turn/);
    assert.match(text(html), /aaaaaaa Retries &lt;safe&gt;/);
    // A repeated line says so; another session's message is that session's ask; "then"; a subagent's turn and basis.
    // A line written at several places alike: where it is now said, no line of the diff marked as it.
    const repeated = whyHtml(d, { from: 4, to: 4 });
    assert.match(text(repeated), /several places alike/);
    assert.match(text(repeated), /Numbers are as the file was after this edit; your line is line 4 now\. None of them is marked/);
    assert.doesNotMatch(repeated, / here"/);
    assert.match(text(html), /Numbers are as the file was after this edit; your lines are lines 2–3 now\. The lines you picked are marked\./);
    assert.doesNotMatch(text(html), /after turn|diff holds/);
    const sub = text(whyHtml(d, { from: 11, to: 11 }));
    assert.match(sub, /Memory plan review asked · message 2/);
    assert.match(sub, /Open the subagent at this edit/);
    assert.match(sub, /Read from the call, as asked/);
    assert.match(text(whyHtml(d, { from: 21, to: 22 })), /Then you said · prompt 5: “go on”/);
    // What the diff cannot say, said: cut, written over whole, lines past it not checked; no request found.
    const cut = text(whyHtml(d, { from: 12, to: 13 }));
    assert.match(cut, /cut at 300 lines/);
    assert.match(cut, /only its new content is known/);
    assert.match(cut, /past the part of the diff kept: likely this edit’s, not checked/);
    assert.match(cut, /No request found before this edit/);
});

test('the panel of lines no edit wrote: why, what an agent wrote there and what the file has now, the way to that edit', () => {
    const d = doc();
    const html = whyHtml(d, { from: 5, to: 5 });
    assert.match(text(html), /none of their edits wrote this line as it is/);
    assert.match(html, /<span class="d"><i>5<\/i><em>−<\/em>line five as the agent wrote it<\/span><span class="a here"><i>5<\/i><em>\+<\/em>line 5<\/span>/);
    assert.match(html, /data-action="bl-open-session" data-key="e1"/);
    assert.match(text(whyHtml(d, { from: 24, to: 24 })), /before this computer’s index holds sessions of the project \(since 1 Nov 2026\)/);
    assert.doesNotMatch(text(html), /by hand(?!,? or)|You,/);
    // 18 (finding 8): a lone bracket is not compared with what an edit wrote at its place; said that its text tells too little.
    const brace = doc();
    brace.lines[4].text = '    });';
    const bh = whyHtml(brace, { from: 5, to: 5 });
    assert.doesNotMatch(bh, /the agent wrote → the file has|line five as the agent wrote it/);
    assert.match(text(bh), /A line of a lone bracket, or a blank one, says too little to tell by the text which edit wrote it\./);
    assert.doesNotMatch(text(html), /lone bracket/);
});

test('15. while the index has not read the sessions through, a line no edit read holds says so: not "by hand", not "no session"; the note says why and what to do', () => {
    const lines = [{ n: 1, commit: A, text: 'a' }, { n: 2, commit: A, text: 'b' }, { n: 3, commit: UNCOMMITTED, text: 'c' }];
    const file = fileDoc({ file: 'src/a.js', root: 'F:/x', lines, commits: { [A]: { short: 'aaaaaaa', author: 'Olga', author_time: '2026-11-20T10:00:00Z' }, [UNCOMMITTED]: { short: '0000000', author: 'Not Committed Yet' } } });
    const e1 = { key: 'e1', session: 's1', agent: 'codex', title: 'T', cursor: 2, at: '2026-11-20T09:00:00Z', found_by: 'commit', hunks: [] };
    const answer = (why, extra = {}) => withEdits(file, { lines: [{ n: 1, edit: 'e1', match: 'text', hunk: 0 }, { n: 2, edit: null, none: 'not_read_yet' }, { n: 3, edit: null, none: 'not_read_yet' }], edits: { e1 }, index: { complete: false, why, sessions: 12 }, ...extra });
    const d = answer('cleared');
    // The gutter and the bar: their own kind, never a person's.
    const g = groupsOf(d).find((x) => x.from === 2);
    const label = labelOf(d, g);
    assert.match(text(label.t), /Not read yet/);
    assert.match(label.meta, /the index was cleared/);
    assert.doesNotMatch(label.title + label.t + label.meta, /by hand|no session|Olga/);
    assert.deepEqual(summaryOf(d).map((p) => [p.kind, p.lines]), [['codex', 1], ['unread', 2]]);
    assert.match(text(summaryHtml(d)), /Not read by the index yet/);
    // The panel: why, in the index's own case, and the way to read the sessions back after a clear.
    const panel = whyHtml(d, { from: 2, to: 2 });
    assert.match(text(panel), /Not read yet\. The index was cleared on the Storage page and has not read your sessions back \(it holds 12 sessions so far\): the sessions of commit aaaaaaa’s time may not be read yet, so which edit wrote this line, or whether one did, cannot be told until it has\./);
    assert.match(panel, /data-action="ix-run">Read my sessions back/);
    assert.doesNotMatch(text(panel), /by hand|never had|No agent session/);
    assert.match(text(whyHtml(d, { from: 3, to: 3 })), /the sessions since the last commit may not be read yet/);
    assert.doesNotMatch(text(whyHtml(d, { from: 3, to: 3 })), /No agent edit wrote it/);
    // The note above the code, by why: cleared → read them back; new → the first indexing; update → it reads again.
    const cleared = indexNote(d, false);
    assert.equal(cleared.title, 'The index was cleared: it holds only the 12 sessions added since.');
    assert.equal(cleared.text, '2 lines are of sessions it has not read: they say so, not who wrote them. Read your sessions back. Blame again once they are read.');
    // Step 10: a run could not write sessions (a full disk), or a run of every session did not get to its end — the
    // same words as the sidebar, Home and Storage say (indexStateWords); the lines still not "by hand".
    const full = indexNote(answer('failed', { index: { complete: false, why: 'failed', sessions: 12, failed: { sessions: 3, disk_full: 3, locked: 0, other: 0 } } }), false);
    assert.equal(full.title, 'There is no space left on the disk: 3 sessions were not read.');
    assert.equal(full.text, '2 lines are of sessions it has not read: they say so, not who wrote them. Free some space, then continue indexing. Blame again once they are read.');
    assert.deepEqual(full.action, { name: 'ix-run', label: 'Continue indexing' });
    const stopped = indexNote(answer('stopped', { index: { complete: false, why: 'stopped', sessions: 12, failed: null } }), false);
    assert.equal(stopped.title, 'Indexing stopped before the end.');
    assert.deepEqual(stopped.action, { name: 'ix-run', label: 'Continue indexing' });
    const fd = answer('failed', { index: { complete: false, why: 'failed', sessions: 12, failed: { sessions: 1, disk_full: 1, locked: 0, other: 0 } } });
    // One pair of brackets (seen live: "(they wait to be read again) (it holds 1,800 sessions so far)").
    assert.match(text(whyHtml(fd, { from: 2, to: 2 })), /Not read yet\. The index could not read some of your sessions, which wait to be read again \(it holds 12 sessions so far\): /);
    assert.doesNotMatch(text(whyHtml(fd, { from: 2, to: 2 })), /by hand|no session found/);
    assert.deepEqual(cleared.action, { name: 'ix-run', label: 'Read my sessions back' });
    assert.equal(indexNote(withEdits(file, { lines: [], edits: {}, index: { complete: false, why: 'cleared', sessions: 0 } }), false).title, 'The index is empty: it was cleared.');
    // Indexing going on is work in progress: information, not a warning (Дополнение 15).
    assert.deepEqual(indexNote(answer('cleared'), true), { kind: 'info', title: 'Your sessions are being read back.', text: '2 lines are of sessions it has not read: they say so, not who wrote them. Blame again once it is done.', action: { name: 'ix-toggle', label: 'See how far it is' } });
    assert.equal(indexNote(answer('new'), true).title, 'Your sessions are being indexed for the first time.');
    assert.equal(indexNote(answer('upgrade'), true).title, 'The index is being updated: it reads your sessions again.');
    assert.equal(indexNote(answer('upgrade'), false).action.name, 'ix-toggle');
    assert.equal(indexNote(answer('rebuild'), true).title, 'The index is being read again from the start.');
    assert.deepEqual(indexNote(answer('new'), false).action, { name: 'ix-run', label: 'Continue indexing' });
    // Read back after the answer came (a run of every session, started after it, none failing): the answer is old, Blame
    // again — not "read your sessions back" (seen live: the note went back to it once the read-back was over).
    const old = { ...answer('cleared'), answeredAt: '2026-11-30T07:50:00.000Z' };
    const run = { status: 'done', scope: 'all', failed: 0, started_at: '2026-11-30T07:54:44.454Z' };
    assert.deepEqual(indexNote(old, false, run), { kind: 'info', title: 'Indexing is done.', text: 'This answer is from before it: Blame again for what it read.', action: { name: 'bl-reload', label: 'Blame again' } });
    assert.equal(indexNote(old, false, { ...run, failed: 3 }).action.name, 'ix-run');
    assert.equal(indexNote(old, false, { ...run, started_at: '2026-11-30T07:40:00.000Z' }).action.name, 'ix-run');
    assert.equal(indexNote(old, false, { ...run, scope: 'session' }).action.name, 'ix-run');
    assert.equal(indexNote(old, true, run).action.name, 'ix-toggle');
    // A run went on during the answer and is over now: Blame again.
    assert.deepEqual(indexNote(answer('new', { indexing: { status: 'running' } }), false).action, { name: 'bl-reload', label: 'Blame again' });
    // A complete index: only what a run during the answer left out (indexingNote), or nothing.
    const whole = withEdits(file, { lines: [{ n: 1, edit: 'e1', match: 'text', hunk: 0 }], edits: { e1 }, index: { complete: true, why: null, sessions: 12 } });
    assert.equal(indexNote(whole, false), null);
    assert.equal(indexNote({ ...whole, indexing: { status: 'running' } }, true).title, 'Your sessions are being indexed.');
    // "Who wrote": the lines not read named as such, and its tip says the index has not read them all.
    const solo = answer('new');
    solo.lineEdits[0] = { n: 1, edit: null, none: 'not_read_yet' };
    const owners = text(ownersHtml(solo));
    assert.match(owners, /Not read by the index yet/);
    assert.match(owners, /No agent edit holds a line of it in what the index has read so far: the index has not read all your sessions yet: its first indexing is not over\./);
    assert.doesNotMatch(owners, /that this computer’s index holds/);
});

test('a file git does not know: said so in the head’s words and its commit line, not "not committed"', () => {
    const lines = [{ n: 1, commit: UNCOMMITTED, text: 'a' }];
    const base = { file: 'app/New.php', root: 'F:/x', lines, commits: { [UNCOMMITTED]: { short: '0000000', author: 'Not Committed Yet' } } };
    assert.equal(untrackedWords(fileDoc(base)), null);
    assert.equal(untrackedWords(fileDoc({ ...base, tracked: false, ignored: false })).badge, 'Git does not know this file');
    assert.equal(untrackedWords(fileDoc({ ...base, tracked: false, ignored: true })).badge, 'Git ignores this file');
    const d = withEdits(fileDoc({ ...base, tracked: false, ignored: true }), { lines: [{ n: 1, edit: null, none: 'uncommitted', snapshots: false }], edits: {} });
    const panel = text(whyHtml(d, { from: 1, to: 1 }));
    assert.match(panel, /Git ignores this file\s*Its \.gitignore leaves it out/);
    assert.doesNotMatch(panel, /Git has no commit for these lines yet/);
});

/** A file of the program's git snapshots (schema 22): an agent's change by a command whose text writes the file (1–2),
 *  the person's by hand (3–4), a change between turns while two other sessions were at work (5), a commit naming a
 *  session not indexed yet (6), lines no edit wrote with and without snapshots (7, 8), an agent's change whose command
 *  only names the file, no other session at work, a subagent at work (9), a change in an agent's turns while another
 *  session was at work (10), an older program's change with a command that names the file, no more said (11). */
function snapshots() {
    const lines = Array.from({ length: 11 }, (_, i) => ({ n: i + 1, commit: i < 5 || i > 7 ? UNCOMMITTED : A, text: `x${i + 1}` }));
    const file = fileDoc({ file: 'src/pay.ts', root: 'F:/shop', lines, commits: { [UNCOMMITTED]: { short: '0000000', author: 'Not Committed Yet' }, [A]: { short: 'aaaaaaa', subject: 'Retries', author: 'Olga', author_time: '2026-11-20T10:00:00Z', agent_sessions: ['efaf2f8e-5c2e-4b03-a437-770a3507a228'] } } });
    const between = { from: '2026-11-29T09:00:00Z', to: '2026-11-29T09:20:00Z' };
    const one = (n, over) => ({ key: `k${n}`, session: 's1', agent: 'codex', title: 'Format the code', cursor: 60 + n, path: 'src/pay.ts', op: 'update', at: '2026-11-29T10:00:00Z', own: true, found_by: 'after_last_commit', basis: 'snapshot', by: 'agent', between,
        request: { cursor: 20, text: 'Format every file the way the repository says', from: 'person', prompt: 1 }, then: null, prompts: 2, said: null, additions: 1, deletions: 0, lines: 1,
        hunks: [{ header: `@@ -${n - 1},0 +${n},1 @@`, old_start: n - 1, new_start: n, at: n, lines: [`+x${n}`], places: [n] }], ...over });
    const edits = {
        cmd: { key: 'cmd', session: 's1', agent: 'codex', title: 'Format the code', cursor: 30, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:10:00Z', own: true, found_by: 'after_last_commit', basis: 'snapshot', by: 'agent', between, subagents: [],
            command: { cursor: 29, text: 'Bash {"command":"npx prettier --wri', command: 'npx prettier --write src/pay.ts', writes: 'writes' },
            request: { cursor: 20, text: 'Format every file the way the repository says', from: 'session', message: 3, by: 'Memory plan review', by_id: 'local_dec98603', by_session: 'b7e1-session', at: '2026-11-29T08:55:00Z' }, then: null, prompts: 2, said: null, additions: 2, deletions: 2, lines: 2,
            hunks: [{ header: '@@ -1,2 +1,2 @@', old_start: 1, new_start: 1, at: 1, lines: ['-x 1', '+x1', '-x 2', '+x2'], places: [null, 1, null, 2] }] },
        hand: { key: 'hand', session: 's1', agent: 'codex', title: 'Format the code', cursor: 40, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:30:00Z', by: 'person', between,
            request: { cursor: 40, text: 'Now the tests, please, all of them', from: 'person', prompt: 2, at: '2026-11-29T09:31:00Z' }, then: null, prompts: 2, said: null, additions: 2, deletions: 0, lines: 2,
            hunks: [{ header: '@@ -2,0 +3,2 @@', old_start: 2, new_start: 3, at: 3, lines: ['+x3', '+x4'], places: [3, 4] }] },
        hand2: { key: 'hand2', session: 's1', agent: 'codex', title: 'Format the code', cursor: 50, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:40:00Z', by: 'person', between, request: null, then: null, prompts: 2, said: null, additions: 1, deletions: 0, lines: 1,
            others: [{ id: 'o-sync', agent: 'claude-code', title: 'Sync the site’s renderer', names: 'path' }, { id: 'o-docs', agent: 'cursor', title: 'Docs <draft>', names: null }],
            hunks: [{ header: '@@ -4,0 +5,1 @@', old_start: 4, new_start: 5, at: 5, lines: ['+x5'], places: [5] }] },
        rd: one(9, { subagents: [{ id: 'ag1', name: 'Gateway tests' }], command: { cursor: 68, text: 'Bash {"command":"grep -n retry src/pay', command: 'grep -n retry src/pay.ts', writes: 'names' } }),
        dur: one(10, { others: [{ id: 'o-sync', agent: 'claude-code', title: 'Sync the site’s renderer', names: 'folder' }], command: null, subagents: [] }),
        old: one(11, { command: { cursor: 70, text: 'Bash {"command":"cat src/pay.ts"}' } }),
    };
    const lineEdits = [
        { n: 1, edit: 'cmd', match: 'text', hunk: 0 }, { n: 2, edit: 'cmd', match: 'text', hunk: 0 },
        { n: 3, edit: null, none: 'by_hand', hand: 'hand', match: 'text', hunk: 0 }, { n: 4, edit: null, none: 'by_hand', hand: 'hand', match: 'text', hunk: 0 },
        { n: 5, edit: null, none: 'between_turns', hand: 'hand2', match: 'text', hunk: 0 },
        { n: 6, edit: null, none: 'not_indexed_yet' },
        { n: 7, edit: null, none: 'not_in_edits', snapshots: true }, { n: 8, edit: null, none: 'not_in_edits', snapshots: false },
        { n: 9, edit: 'rd', match: 'text', hunk: 0 },
        { n: 10, edit: null, none: 'during_turns', hand: 'dur', match: 'text', hunk: 0 },
        { n: 11, edit: 'old', match: 'text', hunk: 0 },
    ];
    return withEdits(file, { lines: lineEdits, edits, kept_since: '2026-11-01T00:00:00Z', indexing: { status: 'running', done: 5, total: 9 } });
}

test('what the git snapshots saw: a change while a session worked (weaker than an edit call), the person’s by hand, a change between turns — each said as what it is', () => {
    const d = snapshots();
    const groups = groupsOf(d);
    // Lines no edit wrote, the snapshots taken (7) and none taken (8): a run each, each said as it is.
    assert.deepEqual(groups.map((g) => `${g.from}-${g.to}`), ['1-2', '3-4', '5-5', '6-6', '7-7', '8-8', '9-9', '10-10', '11-11']);
    assert.match(labelOf(d, groups[4]).cls, /snaps-yes/);
    assert.match(labelOf(d, groups[5]).cls, /snaps-no/);
    // A shell call's command shown as typed, from its call's text (cut short or not).
    assert.equal(commandOf('Bash {"command":"npx prettier --write src/pay.ts","description":"fmt"}'), 'npx prettier --write src/pay.ts');
    assert.equal(commandOf('Bash {"command":"cd /f/x; grep -E \\"^# (pass|fail)\\" a.log; php artisan te'), 'cd /f/x; grep -E "^# (pass|fail)" a.log; php artisan te…');
    const words = (i) => text(labelOf(d, groups[i]).t + ' | ' + labelOf(d, groups[i]).meta);
    // A change the snapshots saw is weaker than an edit call, and the gutter says so, as it says "not checked": "by a
    // command" only where the program says the command's text writes the file, else "no edit call".
    // Its request was another session's message: the gutter names the session (the same brief would head hundreds of
    // lines); the panel says who asked, and the message.
    assert.match(words(0), /^Format the code \| Codex · message 3 · not committed · by a command$/);
    assert.match(text(whyHtml(d, { from: 1, to: 1 })), /Memory plan review asked · message 3 · .*Format every file the way the repository says/s);
    assert.match(labelOf(d, groups[0]).cls, /\bweak\b/);
    assert.match(words(6), /\| Codex · prompt 1 of 2 · not committed · no edit call$/);
    assert.match(labelOf(d, groups[6]).cls, /\bweak\b/);
    assert.doesNotMatch(words(6) + labelOf(d, groups[6]).title + words(8) + labelOf(d, groups[8]).title, /by a command|writes the file/);
    // One word for one kind, the same in the gutter, the panel and the cards; short enough not to be cut in the gutter.
    assert.equal(words(1), 'You, by hand · not committed | not committed · no session at work');
    // Wording table: a change whose maker is not known for sure says so at once, its mark a word, not a lone "?".
    assert.match(labelOf(d, groups[2]).mark, />who\?</);
    assert.doesNotMatch(labelOf(d, groups[2]).mark + labelOf(d, groups[7]).mark, />\?</);
    // Between turns: by hand, or one of the sessions at work then, counted (the panel names them).
    assert.equal(words(2), 'By hand or another session | not committed · not sure who · 2 other sessions');
    const single = snapshots();
    single.edits.hand2.others = single.edits.hand2.others.slice(0, 1);
    assert.equal(text(labelOf(single, groupsOf(single)[2]).meta), 'not committed · not sure who · 1 other session');
    assert.match(words(3), /Session not indexed yet \| commit aaaaaaa · session efaf2f8e/);
    // In an agent's turns, no command of its writing the file, another session at work: the agent or it, never the agent.
    assert.equal(words(7), 'Codex or another session | not committed · not sure who · 1 other session');
    for (const [i, n] of [[1, 3], [2, 5], [7, 10]]) {
        const name = text(labelOf(d, groups[i]).t).split(' · ')[0];
        assert.match(text(whyHtml(d, { from: n, to: n })), new RegExp(`^Lines? ${n}\\s*(?:who[?]|you)?\\s*${name}`), `line ${n}: “${name}” in the panel too`);
    }
    assert.ok(summaryOf(d).some((s) => s.kind === 'between') && text(summaryHtml(d)).includes('By hand or another session'), 'and in the legend');
    assert.doesNotMatch(labelOf(d, groups[7]).cls, /\bag-codex\b/, 'not drawn as the agent’s');
    // A command whose text writes the file: said so, the command as typed (not the call's text cut short).
    const cmd = whyHtml(d, { from: 1, to: 2 });
    assert.match(text(cmd), /Changed in the working tree while this session worked\. The git snapshots saw it change between .*, up to turn 31; no edit call of the agent’s wrote it\./);
    assert.match(text(cmd), /A command of the agent’s, turn 30, writes the file by its text: npx prettier --write src\/pay\.ts\./);
    assert.doesNotMatch(text(cmd), /It may only read|No other session of this computer was at work/);
    assert.match(text(cmd), /How KeepPlain knows.*git snapshot of the working tree.*a command of its, at work then, writes the file by its text.*weaker than an edit call/s);
    assert.match(cmd, /data-action="bl-open-by" data-id="b7e1-session"/);
    assert.match(text(cmd), /Memory plan review asked · message 3 · /);
    assert.match(text(cmd), /Weaker than an edit call: this is what the git snapshots saw change in that time/);
    assert.deepEqual([...cmd.matchAll(/<span class="a here"><i>(\d*)<\/i>/g)].map((m) => m[1]), ['1', '2'], 'marked by places');
    // A command that only names the file: a hint, not the cause; put to the session because no other one was at work;
    // its subagents at work then named.
    const rd = text(whyHtml(d, { from: 9, to: 9 }));
    assert.match(rd, /No other session of this computer was at work then, so it is put to this one\./);
    assert.match(rd, /The command of that time that names the file, turn 69: grep -n retry src\/pay\.ts\. It only reads it, or names it in a text it writes elsewhere\. Its subagents at work then: Gateway tests\./);
    assert.match(rd, /it was at work then and no other session of this computer was/);
    assert.doesNotMatch(rd, /writes the file by its text/);
    // No command named the file at all: put to the session the same way, since no other one was at work.
    const bare = snapshots();
    bare.edits.rd.command = null;
    assert.match(text(whyHtml(bare, { from: 9, to: 9 })), /No other session of this computer was at work then, so it is put to this one\.\s*No command of that time names the file\./);
    const unknown = snapshots();
    unknown.edits.rd.command.writes = 'unknown';
    assert.match(text(whyHtml(unknown, { from: 9, to: 9 })), /grep -n retry src\/pay\.ts\. It may write it \(a script or a program\), or not: its text does not say\./);
    // Another session's snapshots saw a change put to this session's command: a way to that session.
    const seen = snapshots();
    seen.edits.cmd.seen_in = 'other-sess';
    const seenHtml = whyHtml(seen, { from: 1, to: 2 });
    assert.match(seenHtml, /data-action="bl-open-by" data-id="other-sess">Another session’s git snapshots<\/button> saw the change/);
    assert.match(text(seenHtml), /another session’s snapshots saw them change, and a command of this session’s/);
    // An older program's answer (no writes): only that the command names the file, and that it may only read it.
    assert.match(text(whyHtml(d, { from: 11, to: 11 })), /The last command of that time that names the file, turn 71: cat src\/pay\.ts\. It may only read the file\./);
    assert.doesNotMatch(text(whyHtml(d, { from: 11, to: 11 })), /No other session of this computer/);
    // By hand: said so, only when no session of this computer was at work; the lines marked, the prompt it led to.
    const hand = text(whyHtml(d, { from: 3, to: 4 }));
    assert.match(hand, /You, by hand/);
    assert.match(hand, /Changed by hand\. The git snapshots of your working tree saw these lines change between .*while no session of this computer, in any folder, was at work\./);
    assert.match(hand, /Then you asked · prompt 2 of 2 · /);
    // Between turns: the sessions at work then, each a way to it, what its turns named said.
    const btw = whyHtml(d, { from: 5, to: 5 });
    assert.match(text(btw), /Changed between turns\..*by hand, or by one of these sessions:\s*Sync the site’s renderer · Claude Code · its turns mention this file\s*Docs &lt;draft&gt; · Cursor/s);
    assert.deepEqual([...btw.matchAll(/data-action="bl-open-by" data-id="([^"]+)"/g)].map((m) => m[1]), ['o-sync', 'o-docs']);
    assert.doesNotMatch(text(btw), /does not say/);
    // During an agent's turns: its agent or the other session, which one not known; a way to that stretch and to it.
    const dur = whyHtml(d, { from: 10, to: 10 });
    assert.match(text(dur), /Codex or another session/);
    // 18 (finding 5): only what the answer says of the stretch's commands (none names the file here), never "no command writes it".
    assert.match(text(dur), /Changed while “Format the code” worked\..*No edit call of its wrote this line, and no command of its at that time names the file\. Other sessions of this computer were at work then: its agent, or this one:\s*Sync the site’s renderer · Claude Code · its turns mention this folder/s);
    assert.doesNotMatch(text(dur), /worked on this/);
    assert.doesNotMatch(text(dur), /command of its writes the file/);
    // A command of the stretch names the file: whether it only reads it, or may write it, as the answer says.
    const names = snapshots();
    names.edits.dur.command = { cursor: 3, text: 'cat src/pay.ts', command: 'cat src/pay.ts', writes: 'names' };
    assert.match(text(whyHtml(names, { from: 10, to: 10 })), /No edit call of its wrote this line, and a command of its names the file, but by its text only reads it or mentions it\./);
    const may = snapshots();
    may.edits.dur.command = { cursor: 3, text: 'python fix.py src/pay.ts', command: 'python fix.py src/pay.ts', writes: 'unknown' };
    const mayText = text(whyHtml(may, { from: 10, to: 10 }));
    assert.match(mayText, /a command of its names the file and may write it \(a script or a program\): its text does not tell\./);
    assert.match(labelOf(may, groupsOf(may).find((g) => g.from === 10)).title, /no edit call of its; a command of its names the file and may write it/);
    assert.match(text(dur), /Open the session at that time/);
    assert.match(text(dur), /You asked · prompt 1 of 2/);
    assert.match(dur, /data-action="bl-open-by" data-id="o-sync"/);
    assert.match(text(dur), /which of them changed it is not known/);
    // A line no edit wrote: snapshots taken and the line not in them (changed outside the sessions' turns), or none
    // taken (nothing to tell by); "by hand" never said as a fact without them.
    assert.match(text(whyHtml(d, { from: 7, to: 7 })), /git snapshots were taken, and this line is not in them: it changed outside the sessions’ turns/);
    assert.match(text(whyHtml(d, { from: 8, to: 8 })), /had no git snapshots: there is nothing to tell by/);
    assert.doesNotMatch(text(whyHtml(d, { from: 7, to: 8 }) + whyHtml(d, { from: 8, to: 8 })), /by hand(?!,? or)/);
    assert.match(text(whyHtml(d, { from: 6, to: 6 })), /it is on this computer, and the index has not read it yet/);
    // The bar: the person's lines apart from the agents' and from those no edit wrote.
    assert.deepEqual(summaryOf(d), [{ kind: 'codex', lines: 4 }, { kind: 'hand', lines: 2 }, { kind: 'between', lines: 1 }, { kind: 'during', lines: 1 }, { kind: 'none', lines: 3 }]);
    assert.deepEqual(d.indexing, { status: 'running', done: 5, total: 9 });
});

/** Step 5: a commit that names no session (C, as a sync script's), its lines found by the snapshots in its time: one
 *  changed between turns while another session worked (1), one an agent's command wrote (2), one no stretch holds (3);
 *  and a commit the snapshots saw nothing of (D, line 4). */
function step5() {
    const C = 'c'.repeat(40);
    const D = 'd'.repeat(40);
    const lines = [1, 2, 3, 4].map((n) => ({ n, commit: n < 4 ? C : D, text: `y${n}` }));
    const file = fileDoc({ file: 'src/lib/site/transcript-html.js', root: 'F:/app', lines, commits: { [C]: { short: '12b010f', subject: 'chore(sync)', author: 'shevt', author_time: '2026-11-29T10:51:59Z' }, [D]: { short: '1111111', subject: 'Old', author: 'Olga', author_time: '2026-11-01T10:00:00Z' } } });
    const between = { from: '2026-11-29T00:16:00Z', to: '2026-11-29T00:45:00Z' };
    const hunks = (n) => [{ header: `@@ -0,0 +${n},1 @@`, old_start: 0, new_start: n, at: n, lines: [`+y${n}`], places: [n] }];
    const edits = {
        h: { key: 'h', session: 's9', agent: 'claude-code', title: 'App fixes', cursor: 40, path: 'src/lib/site/transcript-html.js', op: 'update', at: '2026-11-29T00:46:00Z', by: 'person', between, found_by: 'snapshots_before',
            others: [{ id: 'orch', agent: 'claude-code', title: 'Memory plan review', names: 'path' }], request: { cursor: 40, text: 'Go on with the screen please, all of it', from: 'person', prompt: 4, at: '2026-11-29T00:46:00Z' }, then: null, prompts: 9, said: null, additions: 1, deletions: 0, lines: 1, hunks: hunks(1) },
        w: { key: 'w', session: 's8', agent: 'claude-code', title: 'Sync the site', cursor: 77, path: 'src/lib/site/transcript-html.js', op: 'update', at: '2026-11-29T10:40:00Z', basis: 'snapshot', by: 'agent', between, found_by: 'snapshots_before', subagents: [],
            command: { cursor: 76, text: 'Bash {…', command: 'cp ../site/transcript-html.js src/lib/site/transcript-html.js', writes: 'writes' }, request: null, then: null, prompts: 3, said: null, additions: 1, deletions: 0, lines: 1, hunks: hunks(2) },
    };
    const lineEdits = [
        { n: 1, edit: null, none: 'between_turns', hand: 'h', match: 'text', hunk: 0 },
        { n: 2, edit: 'w', match: 'text', hunk: 0 },
        { n: 3, edit: null, none: 'no_session' },
        { n: 4, edit: null, none: 'no_session' },
    ];
    return withEdits(file, { lines: lineEdits, edits, kept_since: '2026-10-01T00:00:00Z' });
}

test('a commit that names no session: its lines found by the git snapshots in its time are said so, apart from an agent’s edit; one they do not hold is not said to be by hand', () => {
    const d = step5();
    // Between turns, committed: by hand or the session named, and how it was found.
    const btw = text(whyHtml(d, { from: 1, to: 1 }));
    assert.match(btw, /Changed between turns\./);
    assert.match(btw, /Memory plan review/);
    assert.match(btw, /12b010f chore\(sync\)/);
    assert.match(btw, /This session was found by the git snapshots, not by an edit of an agent’s: they saw the file change while it was at work, after the commit before 12b010f \(within 7 days\), up to 12b010f\./);
    assert.doesNotMatch(btw, /[Nn]ot committed/);
    assert.match(btw, /Then you asked · prompt 4 of 9 · /);
    // The request after the change was another session's message, not the person's: said as that session's.
    const sent = step5();
    sent.edits.h.request = { cursor: 40, text: 'The step is accepted; a new task in the same tree', from: 'session', message: 7, by: 'Memory plan review', by_id: 'local_dec98603', by_session: 'orch', at: '2026-11-29T00:46:00Z' };
    const sentHtml = whyHtml(sent, { from: 1, to: 1 });
    assert.match(text(sentHtml), /Then Memory plan review asked · message 7 · /);
    assert.doesNotMatch(text(sentHtml), /Then you asked/);
    assert.match(sentHtml, /data-action="bl-open-by" data-id="orch"/);
    // An agent's command, committed by the script's commit: found by the snapshots, said apart from edits_before.
    const cmd = text(whyHtml(d, { from: 2, to: 2 }));
    assert.match(cmd, /This session was found by the git snapshots, not by an edit of an agent’s/);
    assert.doesNotMatch(cmd, /this session’s agent edited the file after the commit before it/);
    // A line of that commit no stretch holds: what is known, never "committed by hand".
    const left = text(whyHtml(d, { from: 3, to: 3 }));
    assert.match(left, /Commit 12b010f names no session\. The git snapshots saw other lines of this commit change while sessions were at work, but none holds this one/);
    assert.doesNotMatch(left, /committed by hand/);
    assert.match(left, /and the times in it when the git snapshots saw the file change\. None of them holds these lines\./);
    // A commit the snapshots saw nothing of: as before.
    assert.match(text(whyHtml(d, { from: 4, to: 4 })), /committed by hand, or by a session this computer never had/);
    assert.match(text(whyHtml(d, { from: 4, to: 4 })), /There are none\./);
});

/** Step 6: what the snapshots saw cleared on the Storage page (lines 1–3: not in the edits, not committed, a commit with
 *  no session); a commit no session made whose stretch the snapshots kept only in part (4); a change by a command whose
 *  session its commit names (5, found_by agent_session). */
function step6() {
    const C = 'c'.repeat(40);
    const E = 'e'.repeat(40);
    const lines = [1, 2, 3, 4, 5].map((n) => ({ n, commit: n === 2 ? UNCOMMITTED : n === 5 ? E : C, text: `z${n}` }));
    const file = fileDoc({ file: 'src/a.js', root: 'F:/app', lines, commits: { [C]: { short: '7f20fae', subject: 'feat: the Session screen', author: 'shevt', author_time: '2026-11-28T10:00:00Z' }, [E]: { short: 'eeeeeee', subject: 'Cookies', author: 'shevt', author_time: '2026-11-23T13:00:00Z', agent_sessions: ['b58250a0'] }, [UNCOMMITTED]: { short: '0000000', author: 'Not Committed Yet' } } });
    const between = { from: '2026-11-27T19:51:00Z', to: '2026-11-27T20:06:00Z' };
    const edits = {
        cutStretch: { key: 'cutStretch', session: '7f2840bb', agent: 'claude-code', title: 'L3: the Session screen', cursor: 109, path: 'src/a.js', op: 'update', at: '2026-11-27T20:06:00Z', basis: 'snapshot', by: 'agent', between, found_by: 'snapshots_before', truncated: true, subagents: [], command: null,
            request: null, then: null, prompts: 4, said: null, additions: 674, deletions: 0, lines: 0, hunks: [] },
        py: { key: 'py', session: 'b58250a0', agent: 'claude-code', title: 'Cookie banner', cursor: 43, path: 'src/a.js', op: 'update', at: '2026-11-23T12:34:00Z', basis: 'snapshot', by: 'agent', between: { from: '2026-11-23T12:32:00Z', to: '2026-11-23T12:34:00Z' }, found_by: 'agent_session', subagents: [],
            command: { cursor: 16, text: 'Bash {…', command: "cd /f/dev/coders.talk; python - <<'EOF'\np='src/a.js'\nopen(p,'w').write(s)\nEOF", writes: 'writes' },
            request: { cursor: 4, text: 'The cookie banner is missing on plain pages', from: 'person', prompt: 1 }, then: null, prompts: 3, said: null, additions: 1, deletions: 0, lines: 1,
            hunks: [{ header: '@@ -4,0 +5,1 @@', old_start: 4, new_start: 5, at: 5, lines: ['+z5'], places: [5] }] },
    };
    const lineEdits = [
        { n: 1, edit: null, none: 'not_in_edits', snapshots: 'cleared' },
        { n: 2, edit: null, none: 'uncommitted', snapshots: 'cleared' },
        { n: 3, edit: null, none: 'no_session', snapshots: 'cleared' },
        { n: 4, edit: null, none: 'cut', last: { edit: 'cutStretch' } },
        { n: 5, edit: 'py', match: 'text', hunk: 0 },
    ];
    return withEdits(file, { lines: lineEdits, edits, kept_since: '2026-10-01T00:00:00Z' });
}

test('what the snapshots saw, cleared on the Storage page, is said so: not “no snapshots”, not “they saw nothing”; a stretch kept in part is put to nobody; how a change’s session was found is said whatever found it', () => {
    const d = step6();
    const groups = groupsOf(d);
    const label = (i) => labelOf(d, groups[i]);
    // Lines whose sessions' snapshots were cleared: a run of their own, said so in the gutter and in the panel.
    assert.match(label(0).cls, /snaps-cleared/);
    assert.match(text(label(0).meta), /snapshots cleared/);
    assert.match(text(label(1).meta), /snapshots cleared/);
    for (const n of [1, 2, 3]) {
        const panel = text(whyHtml(d, { from: n, to: n }));
        // 19: the clear holds — no promise that it comes back by itself; where it is brought back, and for which sessions.
        assert.match(panel, /cleared on the Storage page \(for sessions of the last 14 days it can be brought back on the Storage page, while their snapshots are kept\)/, `line ${n}`);
        assert.doesNotMatch(panel, /comes back|reads them again/, `line ${n}`);
        assert.doesNotMatch(panel, /had no git snapshots|this line is not in them|committed by hand/, `line ${n}`);
    }
    assert.match(text(whyHtml(d, { from: 3, to: 3 })), /What the snapshots saw in that time was cleared on the Storage page\./);
    // Side by side in one commit, "cleared" and "no snapshots" are not one run: each is said as what it is.
    const pair = withEdits(fileDoc({ file: 'src/b.js', root: 'F:/app', lines: [{ n: 1, commit: A, text: 'a' }, { n: 2, commit: A, text: 'b' }], commits: { [A]: { short: 'aaaaaaa', author: 'Olga' } } }),
        { lines: [{ n: 1, edit: null, none: 'not_in_edits', snapshots: 'cleared' }, { n: 2, edit: null, none: 'not_in_edits', snapshots: false }], edits: {} });
    assert.deepEqual(groupsOf(pair).map((g) => `${g.from}-${g.to}`), ['1-1', '2-2']);
    // Nor with a line an older program said nothing of (no snapshots field).
    const older = withEdits(fileDoc({ file: 'src/b.js', root: 'F:/app', lines: [{ n: 1, commit: A, text: 'a' }, { n: 2, commit: A, text: 'b' }], commits: { [A]: { short: 'aaaaaaa', author: 'Olga' } } }),
        { lines: [{ n: 1, edit: null, none: 'not_in_edits', snapshots: 'cleared' }, { n: 2, edit: null, none: 'not_in_edits' }], edits: {} });
    assert.deepEqual(groupsOf(older).map((g) => `${g.from}-${g.to}`), ['1-1', '2-2']);
    // A commit no session made, its file changed in a stretch kept only in part: when, and who was at work; put to nobody.
    const cut = whyHtml(d, { from: 4, to: 4 });
    assert.match(text(cut), /the git snapshots saw the file change between .* while “L3: the Session screen” \(Claude Code\) was at work, but kept that change only in part .* whose it is cannot be told\./i);
    assert.doesNotMatch(text(cut), /The last agent edit here/);
    assert.match(text(cut), /Open the session at that time/);
    // Its panel names nobody either (seen live: the gutter said so, the panel's line under the author said "likely").
    assert.doesNotMatch(text(cut), /likely/);
    assert.match(text(label(3).meta), /its change kept only in part/);
    // Not "likely": a change the snapshots kept in part names nobody.
    assert.doesNotMatch(text(label(3).t), /likely/);
    // A change by a command, its session named by the commit: how it was found, said (found_by agent_session).
    const py = text(whyHtml(d, { from: 5, to: 5 }));
    assert.match(py, /A command of the agent’s, turn 17, writes the file by its text/);
    assert.match(py, /How KeepPlain knows.*Commit eeeeeee names this session in its Agent-Session line\./s);
});

/** blame.history's answer for lines 5–6 (the program's Version): the change not committed yet, two edits of one
 *  commit (steps), a commit that only removed lines, one under the file's old name and with no session, one whose
 *  content is not kept, one whose edit's diff is cut, one changed between turns. */
function history() {
    const commit = (sha, over = {}) => ({ sha: sha.repeat(40), short: sha.repeat(7), subject: `Commit ${sha}`, author: 'Olga', author_time: '2026-11-20T10:00:00Z', committed_at: '2026-11-20T10:00:00Z', path: 'src/pay.ts', agent_sessions: [], ...over });
    const edit = (key, over = {}) => ({ key, session: 's1', agent: 'claude-code', title: 'Idempotent retries', cursor: 13, path: 'src/pay.ts', op: 'update', at: '2026-11-19T10:00:00Z', own: true, found_by: 'commit',
        request: { cursor: 4, text: 'Payments go through twice: make the retry idempotent', from: 'person', prompt: 3 }, then: null, prompts: 6, said: null, additions: 1, deletions: 1, lines: 1,
        hunks: [{ header: '@@ -5,1 +5,1 @@', old_start: 5, new_start: 5, at: 5, lines: ['-a', '+b'], places: [null, 5] }], ...over });
    const between = { from: '2026-11-18T09:00:00Z', to: '2026-11-18T09:20:00Z' };
    return {
        head: { from: 5, to: 6 }, indexing: null, next: 'more-key', loading: false,
        versions: [
            { key: 'u', kind: 'uncommitted', commit: null, diff: { hunks: [{ header: null, old_start: 5, old_count: 1, new_start: 5, new_count: 1, lines: ['-    return null;', '+    return key;'] }] },
                lines: [{ n: 5, edit: 'e0', match: 'text', hunk: 0, text: '    return key;' }], edits: { e0: edit('e0', { cursor: 40, found_by: 'after_last_commit' }) } },
            { key: 's2', kind: 'step', step: { n: 2, of: 2 }, edit: 'e2', commit: commit('a', { diff: { hunks: [{ header: null, lines: ['-old', '+x', '+y'] }] } }),
                diff: { hunks: [{ header: '@@ -6,1 +6,1 @@', old_start: 6, new_start: 6, lines: ['-y0', '+y'] }] }, lines: [{ n: 6, edit: 'e2', match: 'text', hunk: 0, text: 'y' }], edits: { e2: edit('e2', { cursor: 20 }) } },
            { key: 's1', kind: 'step', step: { n: 1, of: 2 }, edit: 'e1', commit: commit('a', { diff: { hunks: [{ header: null, old_start: 5, old_count: 1, new_start: 5, new_count: 2, lines: ['-old', '+x', '+y'] }] } }),
                diff: { hunks: [{ header: '@@ -5,1 +5,2 @@', old_start: 5, new_start: 5, lines: ['-old', '+x', '+y'] }] }, lines: [], edits: { e1: edit('e1', { cursor: 10 }) } },
            { key: 'b', kind: 'commit', commit: commit('b'), diff: { hunks: [{ header: null, old_start: 7, old_count: 1, new_start: 6, new_count: 0, lines: ['-gone();'] }] }, lines: [], edits: {} },
            { key: 'c', kind: 'commit', commit: commit('c', { path: 'src/old/pay.ts', from_path: 'src/older/pay.ts', author_time: '2025-01-01T10:00:00Z' }), diff: { hunks: [{ header: null, old_start: 0, old_count: 0, new_start: 5, new_count: 1, lines: ['+old'] }] },
                lines: [{ n: 5, edit: null, none: 'no_session', text: 'old' }], edits: {} },
            { key: 'd', kind: 'commit', commit: commit('d'), diff: null, why: 'withheld', lines: [{ n: 5, edit: null, none: 'withheld', text: 'k' }], edits: {} },
            { key: 'f', kind: 'commit', commit: commit('f'), diff: { hunks: [{ header: '@@ -0,0 +1,400 @@', old_start: 0, new_start: 1, lines: Array.from({ length: 200 }, (_, i) => `+l${i}`) }], truncated: true },
                lines: [{ n: 5, edit: 'e3', match: 'past_cut', hunk: 0, text: 'l4' }], edits: { e3: edit('e3', { cursor: 3, truncated: true }) } },
            { key: 'g', kind: 'commit', commit: commit('9'), diff: { hunks: [{ header: null, old_start: 4, old_count: 0, new_start: 5, new_count: 1, lines: ['+z'] }] },
                lines: [{ n: 5, edit: null, none: 'between_turns', hand: 'h', match: 'text', hunk: 0, text: 'z' }],
                edits: { h: { key: 'h', session: 's2', agent: 'codex', title: 'Format', cursor: 50, path: 'src/pay.ts', op: 'update', at: '2026-11-18T09:20:00Z', by: 'person', between, found_by: 'snapshots_before', others: [{ id: 'o1', agent: 'claude-code', title: 'Sync', names: 'path' }], request: null, then: null, prompts: 2, said: null, additions: 1, deletions: 0, lines: 1, hunks: [] } } },
        ],
    };
}

test('15. Earlier versions while the index has not read the sessions through: said above them, and a version’s line not read says why', () => {
    const h = history();
    h.index = { complete: false, why: 'cleared', sessions: 0 };
    h.versions[4].lines = [{ n: 5, edit: null, none: 'not_read_yet', text: 'old' }];
    const t = text(versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }));
    assert.match(t, /The index was cleared on the Storage page and has not read your sessions back: a version may not name its session yet, and its lines say so rather than who wrote them\./);
    assert.match(t, /Not read by the index yet\s*not read yet\s*Not read yet\. The index was cleared on the Storage page/);
    assert.doesNotMatch(t, /Your sessions are being indexed/);
    // As the screen puts a version's body in (lazy): the same.
    assert.match(text(versionBodyHtml('F:/shop/src/pay.ts', h.versions[4], { index: h.index })), /Not read yet\. The index was cleared on the Storage page/);
    // A whole index: no such note.
    assert.doesNotMatch(text(versionsHtml('F:/shop/src/pay.ts', history(), { from: 5, to: 6 })), /has not read|being indexed/);
});

test('Earlier versions: newest first, the change not committed yet first, a commit’s edits as steps under it in the order of their turns, git’s own change a click away', () => {
    const h = history();
    const groups = versionGroups(h.versions);
    assert.deepEqual(groups.map((g) => g.steps ? `${g.key}[${g.steps.map((s) => s.key).join(',')}]` : g.key), ['u', `c:${'a'.repeat(40)}[s1,s2]`, 'b', 'c', 'd', 'f', 'g']);
    const html = versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { keptSince: '2024-01-01T00:00:00Z' });
    const t = text(html);
    // The change not committed yet first, said so, its removed line shown.
    assert.ok(t.indexOf('Not committed yet') < t.indexOf('2 changes of this place before one commit'));
    assert.match(html, /<ol class="vers"><li class="v uncommitted opened" data-v="u" tabindex="-1"><button class="v-row"[^>]*>[^]*?<span class="v-date nc">Not committed yet<\/span>/);
    // Said once (no commit line under it), its change named by the file as it is now.
    assert.doesNotMatch(html, /<li class="v uncommitted[^"]*"[^]*?Git has no commit for these lines yet[^]*?<li class="v-commit">/);
    assert.match(versionsHtml('F:\\shop\\src\\pay.ts', h, { from: 5, to: 6 }), /<li class="v uncommitted[^"]*"[^]*?<span class="p" title="pay\.ts">pay\.ts<\/span>/);
    assert.match(html, /<span class="d"><i>5<\/i><em>−<\/em>    return null;<\/span>/);
    // Two edits before one commit: one line for the commit, each edit its own change, in the order of their turns.
    assert.match(t, /2 changes of this place before one commit, in the order of the session’s turns\s*aaaaaaa Commit a/);
    assert.ok(t.indexOf('Change 1 of 2') < t.indexOf('Change 2 of 2'));
    // Which comes first is said: the list goes newest first, a commit's changes in the order of their turns.
    assert.match(t, /Change 1 of 2\s*the first, before commit aaaaaaa.*turn 11.*Change 2 of 2\s*the last before commit aaaaaaa.*turn 21/s);
    // The program gives a commit's edits newest first; here they read 1 then 2. The first one's lines were written over
    // by the second before the commit: said, its edit still named, never "only removed".
    assert.match(t, /Change 1 of 2\s*the first, before commit aaaaaaa.*A later change before the commit wrote over what it wrote here\..*turn 11/s);
    assert.doesNotMatch(t, /Change 1 of 2.{0,400}It only removed lines here/s);
    // git's own change of the commit: there, folded (not shown by default).
    assert.match(html, /<div class="v-commit-diff"><button class="link small" type="button" data-action="bl-commit-diff" data-id="cd:a{40}" aria-expanded="false">The commit’s own change here<\/button><\/div>/);
    const opened = versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { all: new Set([`cd:${'a'.repeat(40)}`]) });
    assert.match(opened, /aria-expanded="true">Hide the commit’s own change here<\/button><div class="chg">.*<span class="d"><i>5<\/i><em>−<\/em>old<\/span>/s);
    // The way to the session's turn of an edit, naming the version (its own edits).
    assert.match(html, /data-action="bl-open-session" data-key="e1" data-v="s1">Open the session at this turn/);
    // More: the next page is a click (or the end of the list in view) away.
    assert.match(html, /data-action="bl-hist-more"[^>]*>Older versions/);
});

test('Earlier versions say who and why in the words of the Why tab, and what is not known as such', () => {
    const h = history();
    const t = text(versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { keptSince: '2024-01-01T00:00:00Z' }));
    // The request and its prompt, as Why says it.
    assert.match(t, /You asked · prompt 3 of 6/);
    // Between turns: the same note as Why's, the session at work named.
    assert.match(t, /Changed between turns\. The git snapshots saw this line change between .*by hand, or by this session:\s*Sync · Claude Code · its turns mention this file/s);
    // No session: Why's sentence.
    assert.match(t, /No session found\. The index holds no session behind commit ccccccc, in all the time it covers: committed by hand, or by a session this computer never had\./);
    // Only removed lines: their diff, said so.
    assert.match(t, /bbbbbbb Commit b.*It only removed lines here: what it took out is in its change\./s);
    // The file's name then, and the rename.
    assert.match(t, /The file was called src\/old\/pay\.ts then\./);
    assert.match(t, /This commit renamed it from src\/older\/pay\.ts\./);
    // Content not kept; a diff kept in part, the lines past it not checked.
    assert.match(t, /ddddddd Commit d.*The file may hold secrets: KeepPlain keeps no content of its edits\./s);
    assert.match(t, /The diff is cut at 300 lines or 20,000 characters: lines past it are not checked\./);
    assert.match(t, /The lines are past the part of the diff kept: likely this edit’s, not checked\./);
    // Not a second set of words: a line no session wrote is said here exactly as the Why tab says it of a line now.
    const now = withEdits(fileDoc({ file: 'src/pay.ts', root: 'F:/shop', lines: [{ n: 1, commit: 'c'.repeat(40), text: 'old' }], commits: { ['c'.repeat(40)]: { short: 'ccccccc', author: 'Olga' } } }), { lines: [{ n: 1, edit: null, none: 'no_session' }], edits: {} });
    const said = text(whyHtml(now, { from: 1, to: 1 })).match(/The index holds no session behind commit ccccccc[^.]*\./)[0];
    assert.ok(t.includes(said));
});

test('Earlier versions: a long change is cut in the page with a way to the rest; new lines, an index being built, the end, all said', () => {
    const h = history();
    const html = versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 });
    // git's hunk of 200 lines is the block itself, all of it the place: BLOCK_SHOWN of them, the rest a click away.
    const shown = (s, mark = 'l0') => (s.match(/<pre class="diff">[\s\S]*?<\/pre>/g) ?? []).find((p) => p.includes(mark))?.match(/<span class="a"/g)?.length;
    assert.equal(shown(html), BLOCK_SHOWN);
    assert.ok(html.includes(`data-action="bl-hunk-all" data-id="v:f:0">Show the other ${200 - BLOCK_SHOWN} lines`));
    // A block's own hunk of fewer lines than that: whole, none of the place hidden.
    const block = (n) => ({ ...h, versions: [{ ...h.versions[5], key: 'f', diff: { hunks: [{ header: null, old_start: 0, old_count: 0, new_start: 1, new_count: n, lines: Array.from({ length: n }, (_, i) => `+l${i}`), focus: { from: 0, to: n - 1 } }] } }] });
    assert.equal(shown(versionsHtml('F:/shop/src/pay.ts', block(28), { from: 5, to: 6 })), 28);
    assert.doesNotMatch(versionsHtml('F:/shop/src/pay.ts', block(28), { from: 5, to: 6 }), /Show the other/);
    // A step's hunk with no place in it (past the part kept): HUNK_SHOWN, a page stays a few hundred nodes.
    assert.ok(HUNK_SHOWN <= 30, 'a page of versions stays a few hundred nodes');
    const step = { ...h, versions: [{ ...h.versions[1], key: 'w', diff: { hunks: [{ header: '@@ -0,0 +1,674 @@', old_start: 0, old_count: 0, new_start: 1, new_count: 674, lines: Array.from({ length: 200 }, (_, i) => `+w${i}`), focus: null }], truncated: true } }] };
    assert.equal(shown(versionsHtml('F:/shop/src/pay.ts', step, { from: 5, to: 6 }), 'w0'), HUNK_SHOWN);
    // Lazy: each version's body left out of the list for the screen to put in near the view, and it is the same body.
    const lazy = versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { lazy: true });
    assert.equal((lazy.match(/<div class="v-body" data-v="[^"]+"><\/div>/g) ?? []).length, h.versions.length);
    assert.doesNotMatch(lazy, /<pre class="diff">/);
    assert.ok(html.includes(`<div class="v-body">${versionBodyHtml('F:/shop/src/pay.ts', h.versions[0])}</div>`));
    assert.equal(shown(versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { all: new Set(['v:f:0']) })), 200);
    // Lines all new, not committed: no past in git. An index being built. The only version, and no more.
    assert.match(text(versionsHtml('F:/shop/src/pay.ts', { ...h, head: null, versions: h.versions.slice(0, 1), next: null }, { from: 5, to: 6 })), /These lines are all new, not committed yet: git has nothing older for them\./);
    assert.match(text(versionsHtml('F:/shop/src/pay.ts', { ...h, indexing: { status: 'running' } }, { from: 5, to: 6 })), /Your sessions are being indexed: a version may not name its session yet/);
    assert.match(text(versionsHtml('F:/shop/src/pay.ts', { ...h, versions: h.versions.slice(4, 5), next: null }, { from: 5, to: 6 })), /No earlier versions: git has nothing older for these lines than this commit\./);
    assert.match(text(versionsHtml('F:/shop/src/pay.ts', { versions: [], loading: true, next: null }, { from: 5, to: 6 })), /Reading the lines’ past from git/);
});

/** A version of the program's hunks with their numbers and place (focus: indices into the hunk's lines). */
function placed(kind, hunk, over = {}) {
    return { versions: [{ key: 'x', kind, step: kind === 'step' ? { n: 1, of: 2 } : undefined, edit: null, commit: kind === 'uncommitted' ? null : { sha: 'a'.repeat(40), short: 'aaaaaaa', path: 'src/pay.ts' }, diff: { hunks: [hunk] }, lines: [], edits: {}, ...over }], next: null, head: { from: 1, to: 1 } };
}
const marked = (html) => [...html.matchAll(/<span class="[adx] here"><i>(\d*)<\/i>/g)].map((m) => m[1]);
const drawn = (html) => [...html.matchAll(/<span class="[adx][^"]*"><i>(\d*)<\/i>/g)].map((m) => m[1]);

test('a version’s change is numbered as the program numbers it, not by reading its header; none where it gives none', () => {
    // The program's numbers, every hunk alike; git's header written from them.
    assert.deepEqual([versionHunk({ header: null, old_start: 7, old_count: 1, new_start: 6, new_count: 0, lines: [] })].map((h) => [h.header, h.old_start, h.new_start]), [['@@ -7,1 +6,0 @@', 7, 6]]);
    // An edit with no line numbers (a subagent's, Cursor's): null, nothing read from its header, no number drawn.
    assert.deepEqual([versionHunk({ header: '@@ -175,13 +175,52 @@', old_start: null, new_start: null, lines: [] })].map((h) => [h.old_start, h.new_start]), [[null, null]]);
    // Nor when they are not there at all (an older program's step): no number, never NaN.
    const bare = versionsHtml('F:/shop/src/pay.ts', placed('step', { header: '@@ -175,1 +175,2 @@', lines: [' a', '+b', '-c'], focus: { from: 0, to: 2 } }), { from: 1, to: 1 });
    assert.doesNotMatch(bare, /NaN/);
    assert.deepEqual(drawn(bare), ['', '', '']);
    const html = versionsHtml('F:/shop/src/pay.ts', placed('step', { header: '@@ -175,1 +175,2 @@', old_start: null, old_count: null, new_start: null, new_count: null, lines: [' a', '+b'], focus: { from: 0, to: 1 } }), { from: 1, to: 1 });
    assert.doesNotMatch(html, /NaN/);
    assert.deepEqual(drawn(html), ['', '']);
    assert.deepEqual(drawn(versionsHtml('F:/shop/src/pay.ts', placed('step', { header: '@@ -175,1 +175,2 @@', old_start: 175, old_count: 1, new_start: 175, new_count: 2, lines: [' a', '+b'], focus: { from: 0, to: 1 } }), { from: 1, to: 1 })), ['175', '176']);
});

test('a step’s hunk larger than the place asked about shows that place, marked, a few lines around it, the rest folded', () => {
    // SessionSlimmer.php 297–306, the first of 0fb54ec's two edits: a hunk of 53 lines, the place its lines 31–37.
    const lines = Array.from({ length: 53 }, (_, i) => (i % 9 === 4 ? `-old ${i}` : `+new ${i}`));
    const hunk = { header: '@@ -175,13 +175,52 @@', old_start: 175, old_count: 13, new_start: 175, new_count: 52, lines, focus: { from: 31, to: 37 } };
    const html = versionsHtml('F:/shop/src/pay.ts', placed('step', hunk), { from: 1, to: 1 });
    // The place, and PLACE_AROUND lines either side, drawn; numbered as in the whole hunk; the place marked as Why marks.
    assert.equal(drawn(html).length, 37 - 31 + 1 + 2 * PLACE_AROUND);
    const numbering = drawn(versionsHtml('F:/shop/src/pay.ts', placed('step', hunk), { from: 1, to: 1 }, { all: new Set(['v:x:0:above', 'v:x:0:below']) }));
    assert.equal(numbering.length, 53);
    assert.deepEqual(drawn(html), numbering.slice(31 - PLACE_AROUND, 38 + PLACE_AROUND));
    assert.deepEqual(marked(html), numbering.slice(31, 38));
    // The rest folded, a click away each.
    assert.ok(html.includes(`data-action="bl-hunk-all" data-id="v:x:0:above">Show the ${31 - PLACE_AROUND} lines above`));
    assert.ok(html.includes(`data-action="bl-hunk-all" data-id="v:x:0:below">Show the ${52 - 37 - PLACE_AROUND} lines below`));
    assert.doesNotMatch(versionsHtml('F:/shop/src/pay.ts', placed('step', hunk), { from: 1, to: 1 }, { all: new Set(['v:x:0:above', 'v:x:0:below']) }), /Show the \d+ lines? (above|below)/);
    // At the hunk's edge: nothing to fold on that side.
    const top = versionsHtml('F:/shop/src/pay.ts', placed('step', { ...hunk, focus: { from: 0, to: 2 } }), { from: 1, to: 1 });
    assert.doesNotMatch(top, /lines? above/);
    assert.deepEqual(marked(top), drawn(top).slice(0, 3));
});

test('git’s hunk and the change not committed are the block itself: shown from the start, nothing marked; a place past the part kept is said so', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `+l${i}`);
    for (const kind of ['commit', 'uncommitted']) {
        const html = versionsHtml('F:/shop/src/pay.ts', placed(kind, { header: null, old_start: 0, old_count: 0, new_start: 1, new_count: 10, lines, focus: { from: 0, to: 9 } }), { from: 1, to: 1 });
        assert.deepEqual(marked(html), [], kind);
        assert.equal(drawn(html).length, 10, kind);
    }
    // A step whose place is past the part of its diff kept (focus null): said, shown from its start, nothing marked.
    const past = versionsHtml('F:/shop/src/pay.ts', placed('step', { header: '@@ -0,0 +1,674 @@', old_start: 0, old_count: 0, new_start: 1, new_count: 674, lines: Array.from({ length: 299 }, (_, i) => `+w${i}`), focus: null }, { diff: { hunks: [{ header: '@@ -0,0 +1,674 @@', old_start: 0, old_count: 0, new_start: 1, new_count: 674, lines: Array.from({ length: 299 }, (_, i) => `+w${i}`), focus: null }], truncated: true } }), { from: 1, to: 1 });
    assert.match(text(past), /The lines asked about are past the part of this change that was kept: it is shown from its start\./);
    assert.deepEqual(drawn(past).slice(0, 2), ['1', '2']);
    assert.deepEqual(marked(past), []);
    // An older program's answer (no focus at all): shown as before, nothing said of a place.
    assert.doesNotMatch(text(versionsHtml('F:/shop/src/pay.ts', placed('step', { header: '@@ -1,1 +1,1 @@', old_start: 1, new_start: 1, lines: ['-a', '+b'] }), { from: 1, to: 1 })), /past the part/);
});

test('the screen: the ticket kept for Earlier versions, a ticket too old made again unseen, a page at a time, H and [ ] on the keys', () => {
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    // The ticket is no longer taken once: blame.edits does not drop it.
    assert.doesNotMatch(screen, /doc\.ticket = null/);
    // -32002: blame.file asked again and the page asked once more, no error shown for it.
    assert.match(screen, /if \(!r\.ok && r\.code === -32002 && b\.hist === h && \(await renewTicket\(\)\)\) r = await ask\(\);/);
    assert.match(screen, /if \(r\.code === -32002\) return;/);
    assert.match(screen, /serve\('blame\.history', \{ ticket: b\.doc\.ticket, from: b\.sel\.from, to: b\.sel\.to, limit: HISTORY_PAGE, \.\.\.\(more \? \{ before: h\.next \} : \{\}\) \}\)/);
    assert.match(screen, /\(k === 'h' \|\| k === 'H'\) && b\.sel/);
    assert.match(screen, /\(k === '\[' \|\| k === '\]'\) && b\.sel && b\.tab === 'history'/);
});

test('the full check’s findings on the screen: Shift + click a range on the code, one Tab stop in the gutter, the path’s crumbs, a file dropped anywhere, a file that is not there', () => {
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    // 4. Shift + a press on the code: no text selection to there, and the click picks the range even if the browser
    // picked text on the way.
    assert.match(screen, /if \(row && ev\.shiftKey && ev\.button === 0 && ev\.target\.closest\('\.c'\) && state\.blame\.anchor\) \{\s*ev\.preventDefault\(\);/);
    const click = screen.slice(screen.indexOf('function onCodeClick('), screen.indexOf('/* ---------- the file picker'));
    assert.ok(click.indexOf('if (ev.shiftKey && b.anchor) {') < click.indexOf("if (String(window.getSelection?.() ?? '').length) return;"), 'the range before the "text was picked" way out');
    // 15. The gutter's runs out of Tab but one: the run the keys are on, else the first drawn.
    assert.match(screen, /<button class="g" type="button" tabindex="-1" data-g=/);
    assert.match(screen, /for \(const x of runs\) x\.tabIndex = x === stop \? 0 : -1;/);
    // 18. A path outside the projects: no "/" before its first part.
    assert.match(screen, /parts\.map\(\(p, k\) => `\$\{k \|\| project \? '<span class="cs">\/<\/span>' : ''\}<span>/);
    // 18. Outside a repository, a file that is not there: the program says not_found itself now (plugin-blame-9), so the
    // app no longer asks the disk.
    assert.doesNotMatch(screen, /fileExists/);
    assert.doesNotMatch(readFileSync(new URL('../main.mjs', import.meta.url), 'utf8'), /fileExists/);
    // 18. A file dropped on the window on another screen: opened in Blame, not ignored.
    const shell = readFileSync(new URL('../src/renderer/shell.js', import.meta.url), 'utf8');
    assert.match(shell, /if \(screen\?\.drop\) return screen\.drop\(event\);\s*const file = event\.dataTransfer\?\.files\?\.\[0\];\s*const path = file \? window\.ct\.pathOf\?\.\(file\) : null;\s*if \(path\) openBlame\(path\);/);
    assert.match(shell, /else if \(isFiles\(event\)\) event\.preventDefault\(\);/);
});

test('16. an answer from while the index was being read says so while it goes, and that it is done once it is', () => {
    const doc = withEdits(fileDoc({ file: 'a.js', root: 'F:/x', lines: [{ n: 1, commit: A, text: 'a' }, { n: 2, commit: A, text: 'b' }], commits: { [A]: { short: 'aaaaaaa' } } }),
        { lines: [{ n: 1, edit: null, none: 'not_indexed_yet' }, { n: 2, edit: null, none: 'no_session' }], edits: {}, indexing: { status: 'running' } });
    assert.deepEqual(indexingNote(doc, true), { title: 'Your sessions are being indexed.', text: 'Sessions not read yet are missing from this answer: 1 line names one. Blame again once it is done.' });
    assert.deepEqual(indexingNote(doc, false), { title: 'Indexing is done.', text: 'This answer is from while it was going: 1 line named sessions it had not read then. Blame again for what it read.' });
    assert.equal(indexingNote({ ...doc, indexing: null }, false), null);
});

test('11, 17. the picker names another project’s file by its project, tells projects of one name apart, and says the list is not whole while the first indexing reads', () => {
    const recent = [
        { path: 'src/a.ts', file: 'F:/shop/src/a.ts', project: { name: 'shop' }, sessions: [], at: '2026-11-29T10:00:00Z' },
        { path: 'docs/plan.md', file: 'F:/dev/coders.talk/docs/plan.md', project: { name: 'coders.talk' }, sessions: [], at: '2026-11-29T09:00:00Z' },
        { path: 'scripts/local/blame-edits.mjs', file: null, project: { name: 'coders-talk-plugin' }, sessions: [], at: '2026-11-29T08:00:00Z' },
    ];
    const [lately] = pickSections({ recent, root: 'F:/shop' });
    assert.deepEqual(lately.items.map((x) => x.project), [null, 'coders.talk', 'coders-talk-plugin']);
    const rows = lately.items.map((x, i) => text(pickItemHtml(x, i, 0)));
    assert.match(rows[1], /coders\.talk docs\//);
    assert.doesNotMatch(rows[0], /shop src\//);
    // 1, 14: a file no longer on this computer (file null: in no folder where it was edited) says so in place of who
    // changed it, and is drawn so.
    assert.match(rows[2], /No longer on this computer · coders-talk-plugin/);
    assert.match(pickItemHtml(lately.items[2], 2, 0), /class="pal-item away"[^>]*aria-disabled="true"/);
    // Its name typed: found, said so, not "no file matches".
    const typed = pickSections({ query: 'blame-edits', recent, root: 'F:/shop', files: [] });
    assert.deepEqual(typed.map((s) => [s.title, s.items.map((x) => x.path)]), [['Changed by agents lately', ['scripts/local/blame-edits.mjs']]]);
    assert.equal(typed[0].hint, 'no longer on this computer');
    // 14: a file edited in another folder than its project's (a worktree's): found by its name where it was edited, and
    // opens (no "away"), its project named; the other project's own copy found apart.
    const wt = [...recent, { path: 'scripts/local/serve.mjs', file: 'F:/dev/coders-talk-plugin-local/scripts/local/serve.mjs', project: { name: 'coders-talk-plugin' }, sessions: [{ agent: 'claude-code', agent_name: 'Claude Code' }], at: '2026-11-29T07:00:00Z', additions: 3, deletions: 1 }];
    const plugin = { name: 'coders-talk-plugin', root: 'E:/dev/coders-talk-plugin', files: ['scripts/local/serve.mjs'] };
    const inWt = pickSections({ query: 'serve.mjs', recent: wt, root: 'F:/shop', files: [], others: [plugin] });
    assert.deepEqual(inWt.map((s) => [s.title, s.hint, s.items.map((x) => x.file)]), [
        ['coders-talk-plugin', '1 file · another project', ['E:/dev/coders-talk-plugin/scripts/local/serve.mjs']],
        ['Changed by agents lately', 'in other folders', ['F:/dev/coders-talk-plugin-local/scripts/local/serve.mjs']],
    ]);
    const wtRow = pickItemHtml(inWt[1].items[0], 0, 0);
    assert.doesNotMatch(wtRow, /away|aria-disabled/);
    assert.match(text(wtRow), /coders-talk-plugin scripts\/local\/.*Claude Code/);
    // The same file among the other project's found: listed once.
    const once = pickSections({ query: 'serve.mjs', recent: wt, root: 'F:/shop', files: [], others: [{ ...plugin, root: 'F:/dev/coders-talk-plugin-local' }] });
    assert.deepEqual(once.flatMap((s) => s.items.map((x) => x.file)), ['F:/dev/coders-talk-plugin-local/scripts/local/serve.mjs']);
    // 17. While the first indexing reads, the list says it is not whole.
    assert.match(pickSections({ recent, root: 'F:/shop', indexing: true })[0].hint, /the index is still reading your sessions: more come as it does/);
    assert.equal(pickSections({ recent, root: 'F:/shop' })[0].hint, 'newest first');
    // 11. Projects of one name: told apart by their folder, whole when that is shared too.
    const labels = placeLabels([{ name: 'project', root: 'F:/a/project' }, { name: 'project', root: 'F:/b/project' }, { name: 'shop', root: 'F:/shop' }, { name: 'x', root: 'F:/c/x' }, { name: 'x', root: 'F:/c/x/' }]).map((p) => p.label);
    assert.deepEqual(labels, ['project · F:/a', 'project · F:/b', 'shop', 'x · F:/c/x', 'x · F:/c/x/']);
});

test('a range over several edits lists each, to pick one', () => {
    const html = whyHtml(doc(), { from: 3, to: 11 });
    assert.match(text(html), /Lines 3–11 · 3 edits/);
    assert.equal((html.match(/class="edit-card/g) ?? []).length, 3);
    assert.match(text(html), /Lines 3–4, 9–10 · Claude Code · turn 14/, 'an edit’s lines as runs, those between others apart');
});

test('opened at an edit: its longest run; a session’s file at its latest edit that still wrote lines; none when it wrote none', () => {
    const d = doc();
    const groups = groupsOf(d);
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 13 }).from, 1);
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 40, subagent: 'ag1' }).from, 11);
    // From a change line in a subagent's block: its own turn says which of its edits.
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 40, subagent: 'ag1', subCursor: 7 }).from, 11);
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 40, subagent: 'ag1', subCursor: 8 }), null);
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 999 }), null, 'an edit that left no line: none');
    assert.equal(groupOfEdit(d, groups, { session: 's1', cursor: 999, loose: true }).from, 21, 'loose: the latest edit with lines');
    assert.equal(groupOfEdit(d, groups, { session: 's9', cursor: 13, loose: true }), null);
});

test('the bar counts each line by the edit behind it: its agent, none, or not committed with none', () => {
    assert.deepEqual(summaryOf(doc()), [{ kind: 'claude-code', lines: 11 }, { kind: 'none', lines: 18 }, { kind: 'uncommitted', lines: 1 }]);
    assert.deepEqual(summaryOf(fileDoc({ lines: [{ n: 1, commit: A, text: '' }], commits: {} })), [], 'before the second step: nothing counted');
});

test('the file picker: the name before its folders, the whole name before a longer one, no letters picked from all over the path', () => {
    const files = ['tests/Unit/SessionSlimmerTest.php', 'app/Services/Import/SessionSlimmer.php', 'resources/views/partials/navbar/menu-item-dropdown-user-menu.blade.php', 'src/renderer/screens/blame.js', 'src/renderer/blame.js'];
    const found = (q) => pickSections({ query: q, files, root: 'F:/shop' })[0].items.map((x) => x.path);
    assert.deepEqual(found('slimmer'), ['app/Services/Import/SessionSlimmer.php', 'tests/Unit/SessionSlimmerTest.php']);
    assert.deepEqual(found('blame.js'), ['src/renderer/blame.js', 'src/renderer/screens/blame.js']);
    assert.deepEqual(found('scrblame'), ['src/renderer/screens/blame.js'], 'parts’ starts');
    assert.equal(fuzzy('slimmer', 'resources/views/partials/navbar/menu-item-dropdown-user-menu.blade.php'), null);
    assert.equal(pickSections({ query: 'slim', files, root: 'F:/shop' })[0].items[0].file, 'F:/shop/app/Services/Import/SessionSlimmer.php');
    // Not in the project listed: the other projects of this computer that have it, a group each by its name.
    const elsewhere = pickSections({ query: 'checkout', files, root: 'F:/shop', others: [{ name: 'api', root: 'E:/api', files: ['src/orders/checkout.ts', 'README.md'] }, { name: 'docs', root: 'E:/docs', files: ['index.md'] }] });
    assert.deepEqual(elsewhere.map((s) => s.title), ['api']);
    assert.deepEqual(elsewhere[0].items.map((x) => x.file), ['E:/api/src/orders/checkout.ts']);
});

test('the file picker with nothing typed: the files agents changed lately, then those opened here, each once; one not on this computer said so', () => {
    const recent = [{ path: 'src/a.ts', file: 'F:/shop/src/a.ts', at: '2026-11-29T10:00:00Z', sessions: [{ agent: 'codex' }] }, { path: 'lib/far.ts', file: null, sessions: [] }];
    const sections = pickSections({ recent, opened: ['F:\\shop\\src\\a.ts', 'F:/shop/docs/b.md'], root: 'F:/shop' });
    assert.deepEqual(sections.map((s) => s.title), ['Changed by agents lately', 'Opened in Blame']);
    assert.deepEqual(sections[0].items.map((x) => [x.path, x.file]), [['src/a.ts', 'F:/shop/src/a.ts'], ['lib/far.ts', null]]);
    assert.deepEqual(sections[1].items.map((x) => x.path), ['docs/b.md'], 'a file in both lists once');
});

test('the wording table as accepted: what each label says is what is known, in the person’s words', () => {
    const d = doc();
    // The panel over an edit: how many lines of the file it wrote, said plainly beside the range, not in its caps.
    const html = whyHtml(d, { from: 2, to: 3 });
    assert.match(html, /<p class="eyebrow">Lines 2–3<\/p><p class="small muted bl-wrote">This edit wrote 6 lines of this file<\/p>/);
    assert.doesNotMatch(text(html), /lines here/);
    // The keys: J and K go by the gutter's groups of lines.
    assert.match(text(keysHtml()), /JK between groups of lines/);
    // The picker: "2 changes by its commands", not "2 by a command".
    const recent = [{ path: 'src/a.ts', file: 'F:/shop/src/a.ts', project: { name: 'shop' }, sessions: [{ agent: 'codex', agent_name: 'Codex' }], at: '2026-11-29T10:00:00Z', by_command: 2 }];
    const [lately] = pickSections({ recent, root: 'F:/shop' });
    assert.match(text(pickItemHtml(lately.items[0], 0, 0)), /Codex · .* ago · 2 changes by its commands/);
    assert.match(text(pickItemHtml({ ...lately.items[0], recent: { ...recent[0], by_command: 1 } }, 0, 0)), /· 1 change by its commands/);
    // "Who wrote": the change whose maker is not known for sure has the word, not a lone "?".
    const s = snapshots();
    assert.match(ownersHtml(s), /<span class="am person who" aria-hidden="true">who\?<\/span><span class="ot">By hand or another session/);
    // A line past an edit's diff kept (cut, its last edit an agent's call): "likely, not checked".
    const cutDoc = doc();
    cutDoc.lineEdits[12] = { n: 13, edit: null, none: 'cut', last: { edit: 'e3' } };
    assert.match(text(labelOf(cutDoc, groupsOf(cutDoc).find((g) => g.from === 13)).t), /^Olga · likely, not checked$/);
    // "no session found" in the gutter and the panel alike; the panel's sentence still says what that means.
    const ns = text(whyHtml(d, { from: 14, to: 14 }));
    assert.match(ns, /no session found\s*No session found\. The index holds no session behind commit bbbbbbb, in all the time it covers: committed by hand, or by a session this computer never had\./);
});

test('“stretch” is said nowhere on the screen: every panel, card and version speaks of “that time”', () => {
    const all = [];
    for (const d of [doc(), snapshots(), step6()]) {
        for (const g of groupsOf(d)) {
            const l = labelOf(d, g);
            all.push(l.t, l.meta, l.title, whyHtml(d, { from: g.from, to: g.to }));
        }
        all.push(whyHtml(d, { from: d.lines[0].n, to: d.lines.at(-1).n }), ownersHtml(d), summaryHtml(d));
    }
    const h = history();
    all.push(versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 }, { all: new Set(h.versions.map((v) => v.key)) }));
    for (const v of h.versions) all.push(versionBodyHtml('F:/shop/src/pay.ts', v));
    // What a person reads: the text, and the titles shown on hover (not the attributes that carry the program's keys).
    const seen = all.map((h) => `${text(h)} ${[...String(h).matchAll(/ (?:title|aria-label)="([^"]*)"/g)].map((m) => m[1]).join(' ')}`).join('\n');
    assert.doesNotMatch(seen, /stretch/i);
    assert.match(seen, /Open the session at that time/);
});

test('decision 1: a change not known for sure, its second gutter line short enough beside the panel; the whole in its title', () => {
    const d = snapshots();
    const g = groupsOf(d).find((x) => x.from === 5);
    const l = labelOf(d, g);
    assert.equal(text(l.meta), 'not committed · not sure who · 2 other sessions');
    assert.doesNotMatch(text(l.meta), /at work/);
    assert.match(l.title, /while other sessions were at work/);
});

test('16. the file changed on the disk: said above the code with Blame again; shown again, said once', () => {
    const d = { ...doc(), changed: true };
    assert.deepEqual(diskNote(d), { kind: 'warn', text: 'The file changed on the disk since Blame read it: what is shown is the file as it was then.', action: { name: 'bl-again', label: 'Blame again' } });
    assert.equal(withEdits(fileDoc({ file: 'a', root: 'F:/x', lines: [], commits: {} }), { lines: [], edits: {}, changed: true }).changed, true);
    assert.equal(withEdits(fileDoc({ file: 'a', root: 'F:/x', lines: [], commits: {} }), { lines: [], edits: {} }).changed, false);
    assert.deepEqual(diskNote(doc(), true), { kind: 'info', text: 'The file changed on the disk: it is shown again as it is now.', action: null });
    assert.equal(diskNote(doc(), false), null);
    // The screen: Earlier versions of a file changed since (-32007) blames it again at the same lines, the tab kept;
    // a part past the file's end (-32602 with lines) opens the part that holds its last line, or the whole file.
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /if \(!r\.ok && r\.code === -32007\) return blameAgain\(\);/);
    assert.match(screen, /openBlame\(b\.file, \{ back: b\.back, part: b\.part, editor: b\.editor, goto: b\.sel \? \{ \.\.\.b\.sel \} : null, again: texts\?\.length \? \{ \.\.\.b\.sel, texts \} : true \}\);/);
    assert.match(screen, /if \(part && r\.code === -32602 && Number\.isInteger\(has\) && has > 0\) \{\s*return openBlame\(file, \{ back, goto, editor, again, part: has > MAX_LINES \? partAt\(Math\.min\(part\.from, has\), has, PART\) : null \}\);/);
    // Noticed while it is shown: blame.edits asked again with the ticket on the window's focus and on a line picked
    // (at most every few seconds), its changed said.
    const check = screen.slice(screen.indexOf('async function checkChanged('), screen.indexOf('function select('));
    assert.match(check, /const r = await serve\('blame\.edits', \{ ticket: d\.ticket \}\);\s*if \(b\.doc !== d \|\| !r\.ok \|\| r\.result\?\.changed !== true\) return;\s*d\.changed = true;/);
    assert.match(check, /window\.addEventListener\('focus', \(\) => checkChanged\(\)\);/);
    assert.match(screen, /function select\(from, to, [^)]*\) \{\s*const b = state\.blame;\s*if \(!b\.doc\) return;\s*checkChanged\(\);/);
    // 17: a binary file has its own card.
    assert.match(screen, /binary: \['This is a binary file', 'Blame shows text files/);
});

test('a file a session changed outside any git repository: no way into Blame, said so (sessions.files repository false)', () => {
    assert.equal(blameWay({ file: 'F:/x/a.ts', repository: true }), 'blame');
    assert.equal(blameWay({ file: 'C:/notes/plan.md', repository: false }), 'not_git');
    assert.equal(blameWay({ file: null, repository: null }), 'away');
    assert.equal(blameWay({ file: 'F:/x/gone.ts', repository: null }), 'away', 'null: not on this disk, whatever path it had');
    assert.equal(blameWay({ file: 'F:/x/a.ts' }), 'blame', 'an older program: no field, as before');
    const session = readFileSync(new URL('../src/renderer/screens/session.js', import.meta.url), 'utf8');
    assert.match(session, /way === 'not_git' \? '<span class="away" title="Blame tells of files in a git repository">not in a git repository<\/span>'/);
    assert.match(session, /const files = sv\.files\.filter\(\(f\) => blameWay\(f\) === 'blame'\);/);
});

test('recheck H1: "Files this session changed" stays inside the window, and says of a command only what is known', () => {
    // by_command: the snapshots saw the agent change the file by a command, beside its edit calls or with none.
    assert.equal(commandBadge({ by_command: false, edits: 3 }), '');
    assert.match(commandBadge({ by_command: true, edits: 27 }), />also by a command<\/span>$/);
    assert.match(commandBadge({ by_command: true, edits: 27 }), /title="Besides its edit calls, the git snapshots saw the agent change this file by a command/);
    assert.match(commandBadge({ by_command: true, edits: 0 }), />by a command<\/span>$/);
    // The list hangs from its link's right edge when from its left one it would pass the page's right edge; the side
    // kept with the session (a page drawn again keeps it).
    const session = readFileSync(new URL('../src/renderer/screens/session.js', import.meta.url), 'utf8');
    assert.match(session, /const side = link\.left \+ pop\.offsetWidth > right \? 'right' : 'left';/);
    assert.match(session, /<div class="sv-files-pop\$\{sv\.filesSide === 'right' \? ' to-right' : ''\}"/);
    assert.match(session, /sv\.filesOpen = !sv\.filesOpen;\s*render\(\);\s*requestAnimationFrame\(placeFilesPop\);/);
    const css = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    assert.match(css, /\.sv-files-pop\.to-right \{\s*left: auto;\s*right: 0;\s*\}/);
});

test('recheck H4: one word for a commit with no session; the snapshot diff’s foot as the edit’s', () => {
    const d = doc();
    const ns = text(whyHtml(d, { from: 14, to: 14 }));
    assert.match(ns, /No session found\. The index holds no session behind commit bbbbbbb, in all the time it covers: committed by hand, or by a session this computer never had\./);
    assert.match(labelOf(d, groupsOf(d).find((g) => g.from === 14)).title, /: the index holds no session behind commit bbbbbbb/);
    assert.doesNotMatch(ns + labelOf(d, groupsOf(d).find((g) => g.from === 14)).title, /no agent session is behind/i);
    const s = snapshots();
    const btw = text(whyHtml(s, { from: 5, to: 5 }));
    assert.match(btw, /What the snapshots saw change then\. Numbers are as the file was after it; your line is line 5 now\. The line you picked is marked\./);
    assert.doesNotMatch(btw, /holds them/);
});

test('recheck H5: shown again after a change on the disk, the lines picked are found by their text, or it says the same numbers', () => {
    const lines = ['// new', 'a', 'function мир() {', 'b'].map((text, i) => ({ n: i + 1, text }));
    // Picked line 2 ("function мир() {"); a line was put at the top: it is line 3 now.
    assert.deepEqual(followLines({ from: 2, to: 2, texts: ['function мир() {'] }, lines), { from: 3, to: 3, found: true });
    // Several lines in a row, moved up.
    assert.deepEqual(followLines({ from: 4, to: 5, texts: ['a', 'function мир() {'] }, lines), { from: 2, to: 3, found: true });
    // Not there as they were: the same numbers, said not found.
    assert.deepEqual(followLines({ from: 2, to: 2, texts: ['gone'] }, lines), { from: 2, to: 2, found: false });
    // The nearest of two alike; at the same distance, the one below (lines put above push it down).
    const twice = ['x', 'y', 'x', 'z', 'z'].map((text, i) => ({ n: i + 1, text }));
    assert.equal(followLines({ from: 2, to: 2, texts: ['x'] }, twice).from, 3);
    assert.equal(followLines({ from: 1, to: 1, texts: ['z'] }, twice).from, 4);
    // The bar says which it was.
    assert.match(diskNote(doc(), { found: true, moved: true, from: 3 }).text, /with the lines you picked, now at line 3\./);
    assert.match(diskNote(doc(), { found: true, moved: false, from: 3 }).text, /with the lines you picked\.$/);
    assert.match(diskNote(doc(), { found: false, from: 2 }).text, /at the same line numbers\. The lines you picked are not there as they were\./);
    assert.equal(diskNote(doc(), true).text, 'The file changed on the disk: it is shown again as it is now.');
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /const found = followLines\(again, b\.doc\.lines\);\s*b\.goto = found\.from \? \{ from: found\.from, to: found\.to \} : goto;/);
    assert.match(screen, /again: texts\?\.length \? \{ \.\.\.b\.sel, texts \} : true/);
});

test('step 11: a line likely written by a command of the agent’s (match script) is said as that — not checked, never as an edit — with its command and the turns to it', () => {
    const A = 'a'.repeat(40);
    const lines = [{ n: 1, commit: A, text: 'void run();' }, { n: 2, commit: A, text: '    run(a, b);' }, { n: 3, commit: A, text: '}' }];
    const file = fileDoc({ file: 'src/L0.cpp', root: 'F:/scrr', lines, commits: { [A]: { short: 'aaaaaaa', author: 'Olga', author_time: '2026-11-20T10:00:00Z' } } });
    const e1 = { key: 'e1', session: 's1', agent: 'claude-code', title: 'Runner', cursor: 9, at: '2026-11-20T09:00:00Z', found_by: 'commit', hunks: [{ header: '@@ -1,1 +1,1 @@', old_start: 1, new_start: 1, lines: ['+void run();'], places: [1] }], request: null };
    // The edit's turn is not the command's: the way in goes to the command's own (command.cursor).
    const sc = { key: 'sc', session: 'bb961d1d', agent: 'claude-code', title: 'Patch the runner', cursor: 305, at: '2026-11-20T09:30:00Z', basis: 'command', found_by: 'commit', hunks: [], request: { cursor: 290, text: 'Patch the arrival calls in the runner please', from: 'person', prompt: 4 }, prompts: 9,
        command: { cursor: 301, text: 'python patch_calls.py', command: 'python F:/tmp/patch_calls.py src/L0.cpp', writes: 'unknown', script: 288 } };
    const d = withEdits(file, { lines: [{ n: 1, edit: 'e1', match: 'text', hunk: 0 }, { n: 2, edit: 'sc', match: 'script' }, { n: 3, edit: null, none: 'not_in_edits' }], edits: { e1, sc } });
    // The gutter: weak, "likely by its command, not checked", the command in the title.
    const l = labelOf(d, groupsOf(d).find((g) => g.from === 2));
    assert.match(l.cls, /\bweak\b.*\bscript\b/);
    assert.match(text(l.meta), /Claude Code · prompt 4 of 9 · aaaaaaa · likely by its command, not checked$/);
    assert.match(l.title, /likely written by a command of its, not checked: no edit call holds this line, and its text is word for word in: python F:\/tmp\/patch_calls\.py src\/L0\.cpp/);
    // The bar: a kind of its own, not counted with the agent's edits.
    assert.deepEqual(summaryOf(d).map((p) => [p.kind, p.lines]), [['claude-code', 1], ['script', 1], ['none', 1]]);
    assert.match(text(summaryHtml(d)), /Likely an agent’s command, not checked/);
    // "Who wrote": the session's commands apart from its edits.
    const owners = text(ownersHtml(d));
    assert.match(owners, /Patch the runner.*Claude Code · likely by its commands, not checked · 1 command/s);
    // The panel: what it is, the command as typed, the turn it ran at and the turn that wrote the script; no diff.
    const panel = whyHtml(d, { from: 2, to: 2 });
    assert.match(text(panel), /Likely written by a command of the agent’s — not checked\. No edit call holds this text, but a shell command of the session holds it word for word, a script the session wrote and then ran, at turn 302: python F:\/tmp\/patch_calls\.py src\/L0\.cpp\. It may hold the text only to find it, so this is not checked\./);
    assert.match(panel, /data-action="bl-open-session" data-key="sc" data-turn="301">Open the session at the command \(turn 302\)/);
    assert.match(panel, /data-action="bl-open-session" data-key="sc" data-turn="288">Open the turn that wrote the script \(turn 289\)/);
    assert.match(text(panel), /You asked · prompt 4 of 9/);
    assert.doesNotMatch(panel, /class="chg"|This edit wrote/);
    // A command with no script written: no second way.
    const plain = withEdits(file, { lines: [{ n: 2, edit: 'sc', match: 'script' }], edits: { sc: { ...sc, command: { ...sc.command, script: null } } } });
    assert.doesNotMatch(whyHtml(plain, { from: 2, to: 2 }), /wrote the script/);
    // A range over it: its card says it too.
    assert.match(text(whyHtml(d, { from: 1, to: 3 })), /Line 2 · Claude Code · turn 306 · .* ago · likely by its command, not checked/);
    // Earlier versions: the same words, its ways in.
    const v = { key: 'c', kind: 'commit', commit: { sha: A, short: 'aaaaaaa', subject: 'x', author: 'Olga', author_time: '2026-11-20T10:00:00Z', path: 'src/L0.cpp' }, diff: { hunks: [{ header: null, old_start: 1, old_count: 0, new_start: 2, new_count: 1, lines: ['+    run(a, b);'] }] }, lines: [{ n: 2, edit: 'sc', match: 'script', text: '    run(a, b);' }], edits: { sc } };
    assert.match(text(versionBodyHtml('F:/scrr/src/L0.cpp', v)), /Likely written by a command of the agent’s — not checked\./);
    // The screen opens the session at the turn the way names.
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    // The head's count of lines not committed, with its thousands (seen live: "1892 lines not committed").
    assert.match(screen, /\$\{unc\.toLocaleString\('en-US'\)\} \$\{unc === 1 \? 'line' : 'lines'\} not committed/);
    assert.match(screen, /const cursor = el\.dataset\.turn !== undefined && el\.dataset\.turn !== '' \? Number\(el\.dataset\.turn\) : e\.cursor;/);
});

test('step 11: a step of Earlier versions is timed by began_at — a snapshot’s change by its interval — so the steps do not look out of order', () => {
    const call = { key: 's1', kind: 'step', step: { n: 1, of: 2, began_at: '2026-11-22T15:40:00Z' }, edit: 'e', edits: { e: { at: '2026-11-22T15:40:00Z' } } };
    assert.equal(stepTime(call), when('2026-11-22T15:40:00Z'));
    const snap = { key: 's2', kind: 'step', step: { n: 2, of: 2, began_at: '2026-11-22T15:36:00Z' }, edit: 'h', edits: { h: { at: '2026-11-22T15:51:00Z', basis: 'snapshot' } } };
    // The owner's word: an interval of one day ends with its time only, so the line fits; of two days, both whole.
    const end = new Date('2026-11-22T15:51:00Z').toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    assert.equal(stepTime(snap), `${when('2026-11-22T15:36:00Z')} – ${end}`);
    assert.doesNotMatch(stepTime(snap), /2026.*2026/);
    const late = { ...snap, edits: { h: { at: '2026-11-24T08:00:00Z', basis: 'snapshot' } } };
    assert.equal(stepTime(late), `${when('2026-11-22T15:36:00Z')} – ${when('2026-11-24T08:00:00Z')}`);
    assert.equal(stepTime({ ...call, step: { n: 1, of: 2 } }), when('2026-11-22T15:40:00Z'), 'an older program: the edit’s time');
    const h = history();
    h.versions[1].step.began_at = '2026-11-19T09:00:00Z';
    assert.match(text(versionsHtml('F:/shop/src/pay.ts', h, { from: 5, to: 6 })), new RegExp(`Change 2 of 2the last before commit aaaaaaa · ${when('2026-11-19T09:00:00Z').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
});

test('the owner’s word: the gutter as narrow as a mark and a time, the time at one edge in every row', () => {
    const css = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    const px = (re) => Number(css.match(re)?.[1]);
    const widths = [...css.matchAll(/--gw: (\d+)px;/g)].map((m) => Number(m[1]));
    assert.ok(widths.every((w) => w <= 80), `no wider than 80 px: ${widths}`);
    // The widest mark ("who?", 30 px), the gap, the widest time ("11 mo", about 28 px) and the padding fit in it.
    const who = px(/\.bl-page \.g > \.am\.who \{\s*width: (\d+)px;/);
    const [gap, right, left] = css.match(/\.bl-page \.g \{[^}]*gap: (\d+)px;\s*padding: 0 (\d+)px 0 (\d+)px;/).slice(1).map(Number);
    assert.ok(left + who + gap + 28 + right <= Math.max(...widths), 'the widest row fits');
    assert.match(css, /\.bl-page \.g \.when \{\s*flex: none;\s*margin-left: auto;/);
});

test('the owner’s word: one scrollbar beside the code — no map of the file, its column, frame, clicks or words', () => {
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    const model = readFileSync(new URL('../src/renderer/blame.js', import.meta.url), 'utf8');
    assert.doesNotMatch(screen, /class="map"|querySelector\('\.map|paintMap|MAP_MARKS|map at the right/);
    assert.doesNotMatch(css, /\.bl-body \.map\b/);
    assert.doesNotMatch(model, /export function mapOf/);
    // The code card holds the code and the gutter's context line only.
    assert.match(screen, /<div class="codecard">\s*<div class="bl-code"[^>]*>.*?<\/div>\s*<div class="ctx"[^>]*><\/div>\s*<\/div>/s);
});

test('the owner’s word: out of a file, back to Blame’s lists — the crumb, Blame in the sidebar again, Esc with nothing picked', () => {
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /<p class="crumbs"><button class="link bl-home" type="button" data-action="bl-home" title="Back to the file lists \(Esc\)">Blame<\/button>/);
    assert.match(screen, /'bl-home': \(\) => closeFile\(\),/);
    assert.match(screen, /again: \(\) => closeFile\(\),/);
    // Esc: the selection first, then the legend's light, then the focus, then out — one step each.
    assert.match(screen, /\} else if \(b\.focus >= 0\) \{\s*b\.focus = -1;\s*paintRows\(\);\s*document\.activeElement\?\.blur\?\.\(\);\s*\} else closeFile\(\);/);
    // Out of the file: its state dropped, Opened in Blame untouched, the empty page drawn with its lists.
    const close = screen.slice(screen.indexOf('function closeFile('), screen.indexOf('}', screen.indexOf('go(\'blame\');', screen.indexOf('function closeFile('))));
    assert.match(close, /Object\.assign\(b, \{ file: null, doc: null, phase: 'empty'/);
    assert.doesNotMatch(close, /opened/);
    assert.match(close, /go\('blame'\);/);
    const shell = readFileSync(new URL('../src/renderer/shell.js', import.meta.url), 'utf8');
    assert.match(shell, /go: \(el\) => \(el\.dataset\.view === state\.view && current\(\)\?\.again \? current\(\)\.again\(\) : go\(el\.dataset\.view\)\),/);
    assert.match(text(keysHtml()), /EscClose, then back to the files|Esc close, then back to the files/);
});

test('the owner’s word: what rises into view rises once — the index line’s details and toasts are not drawn rising again by a run’s progress', () => {
    const shell = readFileSync(new URL('../src/renderer/shell.js', import.meta.url), 'utf8');
    assert.match(shell, /const shown = new Set\(\[\.\.\.root\.querySelectorAll\('\[data-enter\]'\)\]\.map\(\(el\) => el\.dataset\.enter\)\);/);
    assert.match(shell, /for \(const el of root\.querySelectorAll\('\[data-enter\]'\)\) if \(shown\.has\(el\.dataset\.enter\)\) el\.classList\.add\('entered'\);/);
    assert.match(shell, /<div class="toast \$\{t\.kind\}" data-enter="toast:/);
    assert.match(readFileSync(new URL('../src/renderer/parts/local-index.js', import.meta.url), 'utf8'), /<div class="ix-pop" data-enter="ix-pop"/);
    assert.match(readFileSync(new URL('../src/renderer/style.css', import.meta.url), 'utf8'), /\.entered \{\s*animation: none !important;\s*\}/);
});

test('the owner’s word: the project chosen in the picker is what its lists show first — its own recent files, the others under their title, nothing of another shown as its', () => {
    const recent = [
        { path: 'motigen/a.ts', file: 'F:/motigen/a.ts', project: { name: 'motigen' }, sessions: [], at: '2026-11-29T10:00:00Z' },
        { path: 'app/b.php', file: 'C:/mpa/app/b.php', project: { name: 'mpa' }, sessions: [], at: '2026-11-29T09:00:00Z' },
    ];
    const own = [{ path: 'app/b.php', file: 'C:/mpa/app/b.php', project: { name: 'mpa' }, sessions: [], at: '2026-11-29T09:00:00Z' }, { path: 'app/c.php', file: 'C:/mpa/app/c.php', project: { name: 'mpa' }, sessions: [], at: '2026-11-20T09:00:00Z' }];
    const s = pickSections({ recent, root: 'C:/mpa', opened: ['C:/mpa/app/c.php', 'F:/x/d.ts'], here: { name: 'mpa', files: own } });
    assert.deepEqual(s.map((x) => [x.title, x.items.map((i) => i.file)]), [
        ['Changed by agents lately · in mpa', ['C:/mpa/app/b.php', 'C:/mpa/app/c.php']],
        ['In other projects', ['F:/motigen/a.ts']],
        ['Opened in Blame', ['F:/x/d.ts']],
    ]);
    // A file of the chosen project edited in a worktree outside its folder: in its own list, not again under "other projects".
    const wt = { path: 'app/w.php', file: 'F:/wt/mpa/app/w.php', project: { name: 'mpa' }, sessions: [], at: '2026-11-29T07:00:00Z' };
    const inWorktree = pickSections({ recent: [...recent, wt], root: 'C:/mpa', here: { name: 'mpa', files: [...own, wt] } });
    assert.deepEqual(inWorktree.find((x) => x.title === 'In other projects').items.map((i) => i.file), ['F:/motigen/a.ts']);
    // A file of the chosen project the general list holds and its own list does not (yet): not under "other projects".
    const stale = pickSections({ recent: [...recent, { path: 'app/z.php', file: 'C:/mpa/app/z.php', project: { name: 'mpa' }, sessions: [], at: '2026-11-29T08:00:00Z' }], root: 'C:/mpa', here: { name: 'mpa', files: [] } });
    assert.deepEqual(stale.find((x) => x.title === 'In other projects').items.map((i) => i.file), ['F:/motigen/a.ts']);
    // Asked, not come yet; nothing read of it yet while the index reads; nothing changed in it: said, not another's files.
    assert.equal(pickSections({ recent, root: 'C:/mpa', here: { name: 'mpa', files: null } })[0].empty, 'Reading what agents changed in mpa…');
    assert.equal(pickSections({ recent, root: 'C:/mpa', indexing: true, here: { name: 'mpa', files: [] } })[0].empty, 'The index has not read mpa’s sessions yet: nothing changed in it is known so far.');
    const none = pickSections({ recent, root: 'C:/mpa', here: { name: 'mpa', files: [] } });
    assert.equal(none[0].empty, 'No file of mpa was changed by an agent lately.');
    assert.deepEqual(none[0].items, []);
    // The screen asks the chosen project's own list as it is chosen, and draws an empty section's words.
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /picker\.project = choose\.value;[\s\S]{0,400}const asked = loadRecentOf\(picker\.project\);[\s\S]{0,120}loadPicker\(\{ fresh: true \}\)/);
    assert.match(screen, /const r = await serve\('changes\.recent', \{ project, limit: 30 \}\);/);
    assert.match(screen, /const here = p \? \{ name: p\.name, files: picker\.recentOf\.has\(p\.key\) \? picker\.recentOf\.get\(p\.key\) : null \} : null;/);
    assert.match(screen, /s\.empty \? `<div class="pal-empty pal-sec-empty">\$\{esc\(s\.empty\)\}<\/div>`/);
});

test('recheck H6 and H7: "who?" readable in an oval; the empty Blame says it is reading', () => {
    const css = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    const who = css.slice(css.indexOf('.am.who {'), css.indexOf('}', css.indexOf('.am.who {')));
    assert.match(who, /width: auto;/);
    const size = Number(who.match(/font: 600 (\d+)px/)?.[1]);
    assert.ok(size >= 10, `readable at 100 %: ${size}px`);
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /picker\.loading = true;\s*\/\/[^\n]*\n\s*drawPicker\(\);/);
    assert.match(screen, /picker\.projects === null \? '<option>Reading the projects…<\/option>'/);
    // Finding 18: "Opened in Blame" is the list the main process checked on the disk, each time Blame or its picker opens
    // (seen live: a removed file stayed, the page kept its own list once it had one).
    assert.match(screen, /async function loadOpened\(\) \{\s*const kept = await call\('blameOpened'\);\s*if \(Array\.isArray\(kept\)\) state\.blame\.opened = kept;/);
    assert.match(screen, /loadPicker\(\{ fresh: true \}\);\s*\/\/[^\n]*\n\s*loadOpened\(\)\.then\(drawPicker\);/);
    // The empty page's picker is aimed at once, not after its lists came (seen live: empty for seconds).
    assert.match(screen, /if \(!state\.blame\.file\) \{\s*requestAnimationFrame\(aim\);\s*loadPicker\(\)\.then\(\(\) => aim\(\)\?\.focus\(\)\);/);
    assert.match(screen, /Reading the files agents changed lately…/);
});

test('Blame’s workspace: the gutter keeps the mark and the time; the request, the prompt and the commit are the title’s; lines no edit wrote keep a short word', () => {
    const d = doc();
    const groups = groupsOf(d);
    const first = labelOf(d, groups[0], { now: NOW });
    assert.equal(first.word, undefined, 'an edit’s run: its mark and its time, no word');
    assert.match(first.mark, /class="am ag-claude-code"/);
    assert.equal(first.when, '5 d');
    assert.match(first.title, /prompt 3 of 6: Payments go through twice <b>: make the retry idempotent · commit aaaaaaa/);
    const none = labelOf(d, groups[1], { now: NOW });
    assert.match(none.mark, /class="am person"[^>]*>O</, 'lines no edit wrote: the author’s initials as their mark');
    assert.match(none.title, /Olga, commit /);
    // Its word (no agent edit, before KeepPlain…) is the title’s, before the rest; the same edit again, said there too.
    assert.match(gutterTitle(none, groups[1]), new RegExp(`^${none.word}\\. Olga, commit `));
    assert.match(gutterTitle(first, groups[0]), /^Claude Code/);
    assert.match(gutterTitle(first, { again: 1 }), /^The same edit as line 1\. Claude Code/);
    // git's gutter: a mark too (the author's initials), not only a colour.
    assert.match(labelOf(d, groupsOf(d, 'git')[0], { mode: 'git' }).mark, /class="am person"/);
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    // The first line of a run: its mark and its time, nothing else ("↑ line N" and the words: the title's).
    assert.match(screen, /title="\$\{esc\(title\)\}" aria-label="[^"]*">\$\{lb\.mark\}<span class="when">\$\{lb\.ago \?\? lb\.when\}<\/span><\/button>`;/);
    assert.doesNotMatch(screen, /class="again"|lb\.short/);
    assert.match(screen, /const title = gutterTitle\(lb, g, mode\);/);
    // The run's other lines say nothing more.
    assert.match(screen, /else gut = `<span class="g" aria-hidden="true">\$\{repeatedMark\(k\)\}<\/span>`;/);
});

test('Blame’s workspace: Earlier versions is a short list, one line a version, only the newest open at first; what the person opened stays open as more come', () => {
    const h = history();
    const html = versionsList('F:/shop/src/pay.ts', h, { from: 5, to: 6 });
    const rows = [...html.matchAll(/<button class="v-row"[^>]*data-v="([^"]+)" aria-expanded="(true|false)"[^>]*>([^]*?)<\/button>/g)];
    assert.equal(rows.length, h.versions.length, 'every version a line');
    assert.deepEqual(rows.filter((r) => r[2] === 'true').map((r) => r[1]), [h.versions[0].key], 'only the newest open');
    assert.equal((html.match(/class="v-in"/g) ?? []).length, 1);
    // A line: when, who (the agent, or no agent edit), the commit, the lines it added and removed.
    const line = (key) => text(rows.find((r) => r[1] === key)[3]);
    assert.match(line('b'), /No agent edit\s*bbbbbbb\+0 −1$/);
    assert.match(line('b'), /^20 Nov 2026/);
    assert.match(line('s2'), /Claude Code\s*aaaaaaa\+1 −1$/);
    // The owner's word: nothing past the panel's edge — the who, the commit and the counts one group with gaps between,
    // under the date when the line is short of room.
    assert.match(html, /<span class="v-date">[^<]*<\/span><span class="v-tail">/);
    const vcss = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    assert.match(vcss, /\.bl-page \.v-row \{[^}]*flex-wrap: wrap;/);
    assert.match(vcss, /\.bl-page \.v-row \.v-tail \{[^}]*gap: var\(--s2\);/);
    assert.doesNotMatch(vcss, /\.v-row \.am \{\s*margin-right: -4px;/);
    // Opened by the person: kept on the list itself, as more pages come.
    h.open = new Set(['c']);
    h.versions.push({ key: 'z', kind: 'commit', commit: { sha: 'e'.repeat(40), short: 'eeeeeee', author: 'Olga', committed_at: '2025-01-01T00:00:00Z' }, diff: null, lines: [], edits: {} });
    assert.equal(versionsOpen(h), h.open);
    const more = versionsList('F:/shop/src/pay.ts', h, { from: 5, to: 6 });
    assert.deepEqual([...more.matchAll(/<li class="v [^"]*opened[^"]*" data-v="([^"]+)"/g)].map((m) => m[1]), ['c']);
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    assert.match(screen, /const open = new Set\(versionsOpen\(h\)\);[^]*?h\.open = open;/);
});

test('Blame’s workspace: a session opened from Blame says where it came from, each part a way back; back lands on the same lines', () => {
    const html = blameTrailHtml({ file: 'F:\\shop\\src\\pay.ts', from: 5, to: 7 }, 'Idempotent retries');
    assert.equal(text(html), 'Blame›pay.ts›lines 5–7›Idempotent retries');
    assert.deepEqual([...html.matchAll(/data-action="bl-trail" data-to="(\w+)"/g)].map((m) => m[1]), ['home', 'file', 'lines']);
    assert.match(html, /data-to="lines" data-file="F:\\shop\\src\\pay\.ts" data-from="5" data-to-line="7"/);
    assert.match(html, /<span class="here" aria-current="page"/, 'the session itself is not a way');
    assert.match(text(blameTrailHtml({ file: '/a/b.js', from: 9, to: 9 }, 'X')), /b\.js›line 9›X/);
    const screen = readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8');
    // Leaving for the session keeps the panel's place; the lines, their tab and the code's place are state.blame's.
    assert.match(screen, /openSession\(e\.session, \{ cursor, back: 'blame', blame: leaveForSession\(\)/);
    assert.match(screen, /if \(b\.returning\) \{[^]*?body\.scrollTop = b\.whyAt;/);
    const session = readFileSync(new URL('../src/renderer/screens/session.js', import.meta.url), 'utf8');
    assert.doesNotMatch(session, /back === 'blame' \? 'blame'/, 'the menu does not light Blame for a session');
    assert.match(session, /event\.altKey && !event\.ctrlKey && !event\.metaKey && event\.key === 'ArrowLeft'\) \{\s*event\.preventDefault\(\);\s*return back\(\);/);
});

test('Blame’s workspace: the request shows its start with “Show full prompt”, no scroll of its own; the answer before what shows it', () => {
    const d = doc();
    const html = whyHtml(d, { from: 2, to: 3 }, { now: NOW });
    assert.match(html, /<figure class="ask" data-ask="e1">[^]*?<blockquote>[^<]*<\/blockquote><button class="link ask-more" type="button" data-action="bl-ask-full" data-ask="e1" hidden>Show full prompt<\/button>/);
    const css = readFileSync(new URL('../src/renderer/screens/blame.css', import.meta.url), 'utf8');
    const quote = css.match(/\.bl-page \.ask blockquote \{[^}]*\}/)[0];
    assert.match(quote, /max-height: calc\(1\.55em \* 5\);\s*overflow: hidden;/);
    assert.doesNotMatch(quote, /overflow-y: auto/);
    const at = (re) => html.search(re);
    const order = [/class="who-line/, /class="ask"/, /class="said/, /class="chg"/, /class="commit"/, /data-action="bl-open-session"/].map(at);
    assert.ok(order.every((p) => p >= 0), String(order));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'who, the request, then what the agent said, the diff, the commit, the way to the session');
    // A long diff: the lines picked and a few round them, the rest folded; no scroll of its own up and down.
    const long = doc();
    const h = long.edits.e1.hunks[0];
    h.lines = [...Array.from({ length: 40 }, (_, i) => ` pad ${i}`), ...h.lines];
    // The lines picked apart in the hunk (2 and 3 at its 42nd and 45th line): those two marked, not the lines between.
    h.places = Array(h.lines.length).fill(null);
    h.places[41] = 2;
    h.places[44] = 3;
    const folded = whyHtml(long, { from: 2, to: 3 }, { now: NOW });
    assert.match(folded, /data-action="bl-hunk-all" data-id="w:e1:0:above">Show the 38 lines above</);
    assert.equal((folded.match(/<span class="a here">/g) ?? []).length, 2);
    assert.ok((folded.match(/<span class="x"><i>/g) ?? []).length < 10, 'not the 40 lines before');
    assert.match(whyHtml(long, { from: 2, to: 3 }, { now: NOW, all: new Set(['w:e1:0:above']) }), /pad 0/);
    assert.match(css, /\.bl-page \.why \.diff \{\s*max-height: none;\s*\}/);
    // What the person unfolded stays unfolded as the panel is drawn again.
    assert.match(readFileSync(new URL('../src/renderer/screens/blame.js', import.meta.url), 'utf8'), /: whyHtml\(b\.doc, b\.sel, \{ now: view\.now, all: b\.histAll \}\);/);
});
