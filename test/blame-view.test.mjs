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

/** A file of the program's git snapshots (schema 21): an agent's change by a command (1–2), the person's by hand (3–4),
 *  a change between turns while another session went on (5), a commit naming a session not indexed yet (6), lines no
 *  edit wrote with and without snapshots (7, 8). */
function snapshots() {
    const lines = Array.from({ length: 8 }, (_, i) => ({ n: i + 1, commit: i < 5 ? UNCOMMITTED : A, text: `x${i + 1}` }));
    const file = fileDoc({ file: 'src/pay.ts', root: 'F:/shop', lines, commits: { [UNCOMMITTED]: { short: '0000000', author: 'Not Committed Yet' }, [A]: { short: 'aaaaaaa', subject: 'Retries', author: 'Olga', author_time: '2026-11-20T10:00:00Z', agent_sessions: ['efaf2f8e-5c2e-4b03-a437-770a3507a228'] } } });
    const between = { from: '2026-11-29T09:00:00Z', to: '2026-11-29T09:20:00Z' };
    const edits = {
        cmd: { key: 'cmd', session: 's1', agent: 'codex', title: 'Format the code', cursor: 30, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:10:00Z', own: true, found_by: 'after_last_commit', basis: 'snapshot', by: 'agent', between, command: { cursor: 29, text: 'npx prettier --write src/pay.ts' },
            request: { cursor: 20, text: 'Format every file the way the repository says', from: 'session', message: 3, by: 'Memory plan review', by_id: 'local_dec98603', by_session: 'b7e1-session', at: '2026-11-29T08:55:00Z' }, then: null, prompts: 2, said: null, additions: 2, deletions: 2, lines: 2,
            hunks: [{ header: '@@ -1,2 +1,2 @@', old_start: 1, new_start: 1, at: 1, lines: ['-x 1', '+x1', '-x 2', '+x2'], places: [null, 1, null, 2] }] },
        hand: { key: 'hand', session: 's1', agent: 'codex', title: 'Format the code', cursor: 40, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:30:00Z', by: 'person', between,
            request: { cursor: 40, text: 'Now the tests, please, all of them', from: 'person', prompt: 2, at: '2026-11-29T09:31:00Z' }, then: null, prompts: 2, said: null, additions: 2, deletions: 0, lines: 2,
            hunks: [{ header: '@@ -2,0 +3,2 @@', old_start: 2, new_start: 3, at: 3, lines: ['+x3', '+x4'], places: [3, 4] }] },
        hand2: { key: 'hand2', session: 's1', agent: 'codex', title: 'Format the code', cursor: 50, path: 'src/pay.ts', op: 'update', at: '2026-11-29T09:40:00Z', by: 'person', between, request: null, then: null, prompts: 2, said: null, additions: 1, deletions: 0, lines: 1,
            hunks: [{ header: '@@ -4,0 +5,1 @@', old_start: 4, new_start: 5, at: 5, lines: ['+x5'], places: [5] }] },
    };
    const lineEdits = [
        { n: 1, edit: 'cmd', match: 'text', hunk: 0 }, { n: 2, edit: 'cmd', match: 'text', hunk: 0 },
        { n: 3, edit: null, none: 'by_hand', hand: 'hand', match: 'text', hunk: 0 }, { n: 4, edit: null, none: 'by_hand', hand: 'hand', match: 'text', hunk: 0 },
        { n: 5, edit: null, none: 'between_turns', hand: 'hand2', match: 'text', hunk: 0 },
        { n: 6, edit: null, none: 'not_indexed_yet' },
        { n: 7, edit: null, none: 'not_in_edits', snapshots: true }, { n: 8, edit: null, none: 'not_in_edits', snapshots: false },
    ];
    return withEdits(file, { lines: lineEdits, edits, kept_since: '2026-11-01T00:00:00Z', indexing: { status: 'running', done: 5, total: 9 } });
}

test('what the git snapshots saw: a change while a session worked (weaker than an edit call), the person’s by hand, a change between turns — each said as what it is', () => {
    const d = snapshots();
    const groups = groupsOf(d);
    // Lines no edit wrote, the snapshots taken (7) and none taken (8): a run each, each said as it is.
    assert.deepEqual(groups.map((g) => `${g.from}-${g.to}`), ['1-2', '3-4', '5-5', '6-6', '7-7', '8-8']);
    assert.match(labelOf(d, groups[4]).cls, /snaps-yes/);
    assert.match(labelOf(d, groups[5]).cls, /snaps-no/);
    // A shell call's command shown as typed, from its call's text (cut short or not).
    assert.equal(commandOf('Bash {"command":"npx prettier --write src/pay.ts","description":"fmt"}'), 'npx prettier --write src/pay.ts');
    assert.equal(commandOf('Bash {"command":"cd /f/x; grep -E \\"^# (pass|fail)\\" a.log; php artisan te'), 'cd /f/x; grep -E "^# (pass|fail)" a.log; php artisan te…');
    const words = (i) => text(labelOf(d, groups[i]).t + ' | ' + labelOf(d, groups[i]).meta);
    // A change the snapshots saw is weaker than an edit call, and the gutter says so, as it says "not checked"; never
    // that a command wrote it.
    assert.match(words(0), /Format every file.*\| Codex · turn 31 · not committed · no edit call$/);
    assert.match(labelOf(d, groups[0]).cls, /\bweak\b/);
    assert.doesNotMatch(words(0) + labelOf(d, groups[0]).title, /by a command/);
    assert.equal(words(1), 'You · by hand, not committed | not committed · no session');
    assert.match(words(2), /^You or a session · between turns \| not committed · by hand, or a session working then$/);
    assert.match(words(3), /Session not indexed yet \| commit aaaaaaa · session efaf2f8e/);
    // What is known: changed in the working tree while the session worked; the command that names the file apart, as a
    // hint that may only have read it. The request's time, the session that sent it with a way to it.
    const cmd = whyHtml(d, { from: 1, to: 2 });
    assert.match(text(cmd), /Changed in the working tree while this session worked\. The git snapshots saw it change between .*, up to turn 31; no edit call of the agent’s wrote it\./);
    assert.match(text(cmd), /The last command of that stretch that names the file, turn 30: npx prettier --write src\/pay\.ts\. It may only read the file\./);
    assert.doesNotMatch(text(cmd), /Changed by a command|command (wrote|changed)/i);
    assert.match(text(cmd), /How KeepPlain knows.*git snapshot of the working tree.*weaker than an edit call/s);
    assert.match(cmd, /data-action="bl-open-by" data-id="b7e1-session"/);
    assert.match(text(cmd), /Memory plan review asked · message 3 · /);
    assert.match(text(cmd), /Weaker than an edit call: this is what the git snapshots saw change in that time/);
    assert.deepEqual([...cmd.matchAll(/<span class="a here"><i>(\d*)<\/i>/g)].map((m) => m[1]), ['1', '2'], 'marked by places');
    // By hand: said so, the lines marked in what the snapshots saw change, the prompt it led to, its time.
    const hand = text(whyHtml(d, { from: 3, to: 4 }));
    assert.match(hand, /You, by hand/);
    assert.match(hand, /Changed by hand\. The git snapshots of your working tree saw these lines change between/);
    assert.match(hand, /Then you asked · prompt 2 of 2 · /);
    assert.match(text(whyHtml(d, { from: 5, to: 5 })), /Changed between turns\..*by hand, or by one of the sessions working then/);
    // A line no edit wrote: snapshots taken and the line not in them (changed outside the sessions' turns), or none
    // taken (nothing to tell by); "by hand" never said as a fact without them.
    assert.match(text(whyHtml(d, { from: 7, to: 7 })), /git snapshots were taken, and this line is not in them: it changed outside the sessions’ turns/);
    assert.match(text(whyHtml(d, { from: 8, to: 8 })), /had no git snapshots: there is nothing to tell by/);
    assert.doesNotMatch(text(whyHtml(d, { from: 7, to: 8 }) + whyHtml(d, { from: 8, to: 8 })), /by hand(?!,? or)/);
    assert.match(text(whyHtml(d, { from: 6, to: 6 })), /it is on this computer, and the index has not read it yet/);
    // The bar: the person's lines apart from the agents' and from those no edit wrote.
    assert.deepEqual(summaryOf(d), [{ kind: 'codex', lines: 2 }, { kind: 'hand', lines: 2 }, { kind: 'between', lines: 1 }, { kind: 'none', lines: 3 }]);
    assert.deepEqual(d.indexing, { status: 'running', done: 5, total: 9 });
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
