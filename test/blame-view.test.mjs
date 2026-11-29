// The Blame screen's parts that need no window (src/renderer/blame.js), from what `keepplain serve` gives in its two
// steps (blame.file, blame.edits: the plugin's scripts/local/serve.mjs, "Blame"): the runs the gutter labels, the "why"
// panel, opening at an edit, the bar, and the file picker's match.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNCOMMITTED, commandOf, fileDoc, fuzzy, groupOfEdit, groupsOf, highlight, labelOf, pickSections, summaryOf, whyHtml, withEdits } from '../src/renderer/blame.js';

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
    assert.match(text(first.meta), /Claude Code · turn 14 · aaaaaaa/);
    assert.equal(first.when, '5 d');
    // The same edit 4 lines below: not its request again.
    assert.equal(groups[2].again, 1);
    // A subagent's edit says it is one; lines past the diff kept are their own run, "not checked".
    assert.match(text(labelOf(d, groups[3], { now: NOW }).meta), /Subagent · Gateway tests · turn 8/);
    assert.match(labelOf(d, groups[3]).cls, /\bsub\b/);
    assert.doesNotMatch(labelOf(d, groups[4]).cls, /\bweak\b/, 'the lines of the same edit its diff holds: checked');
    const cut = labelOf(d, groups[5], { now: NOW });
    assert.match(cut.cls, /\bweak\b/);
    assert.match(text(cut.meta), /not checked/);
    // Not committed: dashed (unc), a single line a dot; its commit "not committed".
    const unc = labelOf(d, groups[7], { now: NOW });
    assert.match(unc.cls, /\bunc\b/);
    assert.match(text(unc.meta), /not committed/);
});

test('lines no agent edit wrote say why, by their commit’s author, and never “by hand”', () => {
    const d = doc();
    const groups = groupsOf(d);
    const words = (i) => text(labelOf(d, groups[i], { now: NOW }).t);
    assert.equal(words(1), 'Olga · not an agent edit');
    assert.equal(words(6), 'Omar Haddad · no session');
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
    assert.match(text(repeated), /the line you picked is line 4 now\. None of them is marked/);
    assert.doesNotMatch(repeated, / here"/);
    assert.match(text(html), /the lines you picked are lines 2–3 now\. Marked: where the diff holds them\./);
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
    assert.match(words(0), /Format every file.*\| Codex · turn 31 · not committed · by a command$/);
    assert.match(labelOf(d, groups[0]).cls, /\bweak\b/);
    assert.match(words(6), /\| Codex · turn 70 · not committed · no edit call$/);
    assert.match(labelOf(d, groups[6]).cls, /\bweak\b/);
    assert.doesNotMatch(words(6) + labelOf(d, groups[6]).title + words(8) + labelOf(d, groups[8]).title, /by a command|writes the file/);
    assert.equal(words(1), 'You · by hand, not committed | not committed · no session at work');
    // Between turns: by hand, or one of the sessions at work then, named when there is one, counted when several.
    assert.equal(words(2), 'You or a session · between turns | not committed · by hand, or one of 2 sessions');
    const single = snapshots();
    single.edits.hand2.others = single.edits.hand2.others.slice(0, 1);
    assert.equal(text(labelOf(single, groupsOf(single)[2]).meta), 'not committed · by hand, or “Sync the site’s renderer”');
    assert.match(words(3), /Session not indexed yet \| commit aaaaaaa · session efaf2f8e/);
    // In an agent's turns, no command of its writing the file, another session at work: the agent or it, never the agent.
    assert.equal(words(7), 'Codex or another session · while it worked | not committed · no edit call · 1 other session at work');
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
    assert.match(rd, /The command of that stretch that names the file, turn 69: grep -n retry src\/pay\.ts\. It only reads it, or names it in a text it writes elsewhere\. Its subagents at work then: Gateway tests\./);
    assert.match(rd, /it was at work then and no other session of this computer was/);
    assert.doesNotMatch(rd, /writes the file by its text/);
    // No command named the file at all: put to the session the same way, since no other one was at work.
    const bare = snapshots();
    bare.edits.rd.command = null;
    assert.match(text(whyHtml(bare, { from: 9, to: 9 })), /No other session of this computer was at work then, so it is put to this one\.\s*No command of that stretch names the file\./);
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
    assert.match(text(whyHtml(d, { from: 11, to: 11 })), /The last command of that stretch that names the file, turn 71: cat src\/pay\.ts\. It may only read the file\./);
    assert.doesNotMatch(text(whyHtml(d, { from: 11, to: 11 })), /No other session of this computer/);
    // By hand: said so, only when no session of this computer was at work; the lines marked, the prompt it led to.
    const hand = text(whyHtml(d, { from: 3, to: 4 }));
    assert.match(hand, /You, by hand/);
    assert.match(hand, /Changed by hand\. The git snapshots of your working tree saw these lines change between .*while no session of this computer, in any folder, was at work\./);
    assert.match(hand, /Then you asked · prompt 2 of 2 · /);
    // Between turns: the sessions at work then, each a way to it, what its turns named said.
    const btw = whyHtml(d, { from: 5, to: 5 });
    assert.match(text(btw), /Changed between turns\..*by hand, or by one of these sessions:\s*Sync the site’s renderer · Claude Code · its turns name this file\s*Docs &lt;draft&gt; · Cursor/s);
    assert.deepEqual([...btw.matchAll(/data-action="bl-open-by" data-id="([^"]+)"/g)].map((m) => m[1]), ['o-sync', 'o-docs']);
    assert.doesNotMatch(text(btw), /does not say/);
    // During an agent's turns: its agent or the other session, which one not known; a way to that stretch and to it.
    const dur = whyHtml(d, { from: 10, to: 10 });
    assert.match(text(dur), /Codex or another session/);
    assert.match(text(dur), /Changed while “Format the code” worked\..*no edit call or command of its writes the file\. Other sessions of this computer were at work then: its agent, or this one:\s*Sync the site’s renderer · Claude Code · its turns name this folder/s);
    assert.match(text(dur), /Open the session at that stretch/);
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
    assert.match(btw, /This session was found by the git snapshots, not by an edit of an agent’s: they saw the file change in its stretch after the commit before 12b010f \(within 7 days\), up to 12b010f\./);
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
    assert.match(left, /Commit 12b010f names no session\. The git snapshots saw other lines of this commit change in sessions’ stretches, but none holds this one/);
    assert.doesNotMatch(left, /committed by hand/);
    assert.match(left, /and the stretches in that time in which the git snapshots saw the file change\. None of them holds these lines\./);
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
        assert.match(panel, /cleared on the Storage page \(for sessions of the last 14 days it comes back when the index reads them again\)/, `line ${n}`);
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
    assert.match(text(cut), /Open the session at that stretch/);
    assert.match(text(label(3).meta), /the change seen is cut/);
    // A change by a command, its session named by the commit: how it was found, said (found_by agent_session).
    const py = text(whyHtml(d, { from: 5, to: 5 }));
    assert.match(py, /A command of the agent’s, turn 17, writes the file by its text/);
    assert.match(py, /How KeepPlain knows.*Commit eeeeeee names this session in its Agent-Session line\./s);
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
