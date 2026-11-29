// The Search screen's parts without a window (src/renderer/search-view.js), from what the screen must do: an answer to an
// older query never lands over a newer one, and keys typed fast do not queue a request each; a found session opens at
// the turn of its excerpt; a project without the words offers to search every project; the best results missing a word
// say so; the typed words are marked in an excerpt, which stays escaped; a turn the person did not write says whose.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedGroups, createSearcher, markedHtml, openAt, outcome, pathParams, queryParams, whoseTurn } from '../src/renderer/search-view.js';

/** A stand-in for serve('search.query'): each request waits until the test answers it. */
function program() {
    const asked = [];
    const send = (params) => new Promise((resolve) => asked.push({ params, answer: (result) => resolve({ ok: true, result }) }));
    return { asked, send };
}

const tick = () => new Promise((r) => setImmediate(r));

test('an answer to an older query does not overwrite the newer one, and fast keys do not queue a request each', async () => {
    const p = program();
    const searcher = createSearcher(p.send);
    const a = searcher.ask({ query: 'm' });
    const ab = searcher.ask({ query: 'ma' });
    const abc = searcher.ask({ query: 'mat' });
    // One request out; the newest waits in place of the one before it, which is never sent.
    assert.deepEqual(p.asked.map((x) => x.params.query), ['m']);
    assert.equal(await ab, null);
    p.asked[0].answer({ tasks: ['for m'] });
    assert.equal(await a, null, 'the answer to "m" came after "mat" was typed: not drawn');
    await tick();
    assert.deepEqual(p.asked.map((x) => x.params.query), ['m', 'mat']);
    assert.equal(searcher.busy(), true);
    p.asked[1].answer({ tasks: ['for mat'] });
    assert.deepEqual(await abc, { ok: true, result: { tasks: ['for mat'] } });
    assert.equal(searcher.busy(), false);

    // The field emptied while a query is out: its answer is not drawn either.
    const late = searcher.ask({ query: 'x' });
    searcher.drop();
    p.asked[2].answer({ tasks: ['for x'] });
    assert.equal(await late, null);
});

test('a found session opens at the turn of its excerpt, or of the change it made', () => {
    assert.deepEqual(openAt({ session_id: 's1', in: 'text', excerpt: { cursor: 254, text_offset: 42, role: 'tool', text: '…' } }), { id: 's1', cursor: 254 });
    assert.deepEqual(openAt({ session_id: 's1', in: 'title', excerpt: { cursor: 0, text_offset: 0, role: 'user', text: '…' } }), { id: 's1', cursor: 0 });
    assert.deepEqual(openAt({ session_id: 's2', in: 'change', change: { path: 'a.js', cursor: 17, own: true } }), { id: 's2', cursor: 17 });
    assert.deepEqual(openAt({ session_id: 's3', in: 'title' }), { id: 's3', cursor: null });
});

test('the project chosen is searched alone; nothing there offers to search every project', () => {
    assert.deepEqual(queryParams({ query: 'matcher', project: 'k1' }), { query: 'matcher', project: 'k1', scope: 'project', limit: 10 });
    assert.deepEqual(queryParams({ query: 'matcher', project: null }), { query: 'matcher', scope: 'all', limit: 10 });
    // No words: a project's latest tasks; all projects without words is not a question.
    assert.deepEqual(queryParams({ query: '  ', project: 'k1' }), { query: '  ', project: 'k1', scope: 'project', limit: 10 });
    assert.equal(queryParams({ query: '  ', project: null }), null);
    assert.equal(queryParams({ query: 'matcher', project: null, cursor: 10 }).cursor, 10);

    const params = queryParams({ query: 'багбаунти', project: 'k1' });
    assert.deepEqual(outcome({ status: 'not_found_in_project', tasks: [], words_matched: 'all', next_cursor: null, scope: 'project' }, params), { kind: 'none_here' });
    assert.deepEqual(outcome({ status: 'not_found', tasks: [], words_matched: 'all', next_cursor: null, scope: 'all' }, queryParams({ query: 'qqzzxx' })), { kind: 'none' });
});

test('the best results missing one of the words say so; no words list the latest tasks', () => {
    const task = { id: 't-1', title: 'A task', matched_sessions: [] };
    assert.deepEqual(outcome({ status: 'found', tasks: [task], words_matched: 'all_but_one' }, queryParams({ query: 'виртуальный список zzqqx' })), { kind: 'results', partial: true });
    assert.deepEqual(outcome({ status: 'found', tasks: [task], words_matched: 'all' }, queryParams({ query: 'matcher' })), { kind: 'results', partial: false });
    assert.deepEqual(outcome({ status: 'found', tasks: [task] }, queryParams({ query: '', project: 'k1' })), { kind: 'recent' });
    assert.deepEqual(outcome({ status: 'found', tasks: [task], words_matched: 'none' }, queryParams({ query: 'the' })), { kind: 'common' });
});

test('the typed words are marked in the excerpt, inside identifiers and in another form of a word, and the rest is escaped', () => {
    assert.equal(markedHtml('app/Services/Grouping/TaskMatcher.php', 'matcher'), 'app/Services/Grouping/Task<mark>Matcher</mark>.php');
    assert.equal(markedHtml('Записи памяти лежат в memory.db', 'память'), 'Записи <mark>памяти</mark> лежат в memory.db');
    assert.equal(markedHtml('<b>login</b> & Login', 'login'), '&lt;b&gt;<mark>login</mark>&lt;/b&gt; &amp; <mark>Login</mark>');
    // A short word only where a word starts; nothing typed marks nothing.
    assert.equal(markedHtml('format map', 'ma'), 'format <mark>map</mark>');
    assert.equal(markedHtml('<i>x</i>', ''), '&lt;i&gt;x&lt;/i&gt;');
});

test('a word of several tokens (hyphens, dots, underscores, a path) is marked where the program found it: whole, or token by token', () => {
    // The program finds such a word through its tokens, each anywhere in the passage: the full check (finding 8) opened
    // "Content Security Policy" for "Content-Security-Policy" with nothing marked.
    assert.equal(markedHtml('violates the following Content Security Policy directive', 'Content-Security-Policy'), 'violates the following <mark>Content</mark> <mark>Security</mark> <mark>Policy</mark> directive');
    assert.equal(markedHtml('<meta http-equiv="Content-Security-Policy">', 'Content-Security-Policy'), '&lt;meta http-equiv=&quot;<mark>Content-Security-Policy</mark>&quot;&gt;');
    assert.match(markedHtml('edit src\\renderer\\app.js and then app.css', 'src/renderer/app.js'), /<mark>src<\/mark>\\<mark>renderer<\/mark>\\<mark>app<\/mark>\.<mark>js<\/mark>/);
    assert.match(markedHtml('released 0.1.19 today', 'v0.1.19'), /<mark>19<\/mark>/);
    assert.equal(markedHtml('docs/local-app-plan.md', 'local-app-plan'), 'docs/<mark>local-app-plan</mark>.md');
    // A token of two letters only where a word starts: "js" is not marked inside "rejson".
    assert.doesNotMatch(markedHtml('rejson', 'app.js'), /<mark>/);
});

test('an excerpt from a turn the person did not write says whose it is', () => {
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'session', name: 'UUID support' }, text: '…' }), { label: 'Message from a session · UUID support', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'subagent' }, text: '…' }), { label: 'Subagent’s report', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'scheduled', name: 'daily-news' }, text: '…' }), { label: 'Scheduled run · daily-news', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', text: '…' }), { label: 'Your prompt', other: false });
    assert.equal(whoseTurn({ role: 'tool', text: '…' }).other, false);
});

test('a query that names a file is asked also as its path, for the sessions that changed it; words are not', () => {
    // A separator of a path, or a file's extension: the program's "why did this change" (search.query paths).
    assert.deepEqual(pathParams({ query: 'tools/blender/props_street.py' }), { paths: ['tools/blender/props_street.py'], scope: 'all', limit: 10 });
    assert.deepEqual(pathParams({ query: ' scenes_a.py ', project: 'p1' }), { paths: ['scenes_a.py'], project: 'p1', scope: 'project', limit: 10 });
    assert.deepEqual(pathParams({ query: 'src\\app\\Http\\Kernel.php' }).paths, ['src/app/Http/Kernel.php'], 'a Windows separator as the index keeps paths');
    assert.deepEqual(pathParams({ query: 'resources/views' }).paths, ['resources/views']);
    // Words, a sentence with a file in it, a version: words alone.
    for (const q of ['payment retry', 'why did scenes_a.py change', 'v1.2', '1.2.3', '', '   ']) assert.equal(pathParams({ query: q }), null, q);
});

test('a file name that names files in different places shows each apart, with every session that changed it', () => {
    const [f1, f2, f3] = ['topics/03/scenes_a.py', 'topics/04/scenes_a.py', 'topics/05/scenes_a.py'];
    const row = (id, more) => ({ session_id: id, title: `Session ${id}`, agent: 'claude-code', agent_name: 'Claude Code', at: '2026-11-26T01:00:00Z', started_by: null, ...more });
    // On a card: a session that changed two files of the name (change.files), the second by a subagent.
    const card = { session_id: 'a', title: 'Session a', in: 'change', change: { path: f2, cursor: 9, op: 'update', subagent: 'sub1', files: [{ path: f1, op: 'add', cursor: 4, own: true }, { path: f2, op: 'update', cursor: 9, own: true, subagent: 'sub1', subagent_description: 'Swap RU→EN', basis: 'call' }] } };
    const answer = {
        tasks: [{ id: 't1', title: 'Episodes', matched_sessions: [card] }],
        next_cursor: 10,
        paths: [{
            given: 'scenes_a.py',
            found: [f1, f2, f3],
            files: [
                // b is on no card (the tasks page on): it is the file's all the same, with its title.
                { path: f1, sessions: [row('b', { task: 't9', cursor: 30, op: 'update', own: true }), row('a', { task: 't1', cursor: 4, op: 'add', own: true })], more: 17 },
                { path: f2, sessions: [row('a', { task: 't1', cursor: 9, op: 'update', own: true, subagent: 'sub1', subagent_description: 'Swap RU→EN' })], more: 0 },
                { path: f3, sessions: [], more: 0 },
            ],
        }],
    };
    const { found, groups, rest } = changedGroups(answer, 'scenes_a.py');
    assert.equal(found.length, 3);
    assert.deepEqual(groups.map((g) => [g.path, g.more, g.tasks.flatMap((t) => t.matched_sessions.map((s) => `${s.session_id}@${s.change.cursor}`))]), [
        [f1, 17, ['b@30', 'a@4']],
        [f2, 0, ['a@9']],
    ]);
    assert.deepEqual(rest, [f3], 'a file found that no session changed is said, not dropped');
    const [b, a1] = groups[0].tasks[0].matched_sessions;
    assert.deepEqual([b.title, b.agent, b.task], ['Session b', 'claude-code', { id: 't9', title: null }]);
    assert.equal(a1.task.title, 'Episodes', 'a card adds its task’s title');
    // Each at its own edit of the file: under the first, the session's add there (not its last change, the second
    // file's by a subagent), and the other file of the name it changed.
    assert.deepEqual([a1.change.path, a1.change.op, a1.change.subagent, a1.change.also], [f1, 'add', null, [f2]]);
    const a2 = groups[1].tasks[0].matched_sessions[0];
    assert.deepEqual([a2.change.subagent, a2.change.subagent_description, a2.change.basis, a2.change.also], ['sub1', 'Swap RU→EN', 'call', [f1]]);
    assert.deepEqual(openAt(a2), { id: 'a', cursor: 9 });
    // Nothing found: no group.
    assert.deepEqual(changedGroups({ tasks: [], paths: [{ given: 'a.py', found: [], files: [] }] }, 'a.py'), { found: [], groups: [], rest: [] });
});
