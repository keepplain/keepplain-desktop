// The Search screen's parts without a window (src/renderer/search-view.js), from what the screen must do: an answer to an
// older query never lands over a newer one, and keys typed fast do not queue a request each; a found session opens at
// the turn of its excerpt; a project without the words offers to search every project; the best results missing a word
// say so; the typed words are marked in an excerpt, which stays escaped; a turn the person did not write says whose.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSearcher, markedHtml, openAt, outcome, queryParams, whoseTurn } from '../src/renderer/search-view.js';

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

test('an excerpt from a turn the person did not write says whose it is', () => {
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'session', name: 'UUID support' }, text: '…' }), { label: 'Message from a session · UUID support', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'subagent' }, text: '…' }), { label: 'Subagent’s report', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', from: { kind: 'scheduled', name: 'daily-news' }, text: '…' }), { label: 'Scheduled run · daily-news', other: true });
    assert.deepEqual(whoseTurn({ role: 'user', text: '…' }), { label: 'Your prompt', other: false });
    assert.equal(whoseTurn({ role: 'tool', text: '…' }).other, false);
});
