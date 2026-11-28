// The Tasks screen (src/renderer/tasks-view.js and screens/tasks.js), from what `keepplain serve`'s tasks.* methods
// answer (shapes as the plugin's scripts/local/serve.mjs gives them; the texts made up). What is checked is what the
// screen must do: an answered doubt leaves at once and the count with it, a failed one comes back where it was, Undo
// names the pair to forget and is never the other answer in disguise (its call waits for the program), an answer kept for
// later is not a failure, each refusal said for what it is, and the long list read a page at a time without blinking.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SERVE_METHODS } from '../src/main/api.mjs';
import { UNDO_METHOD, createDoubts, createPages, decideOutcome, likeness, sureness, withdrawOutcome } from '../src/renderer/tasks-view.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROJECT = { key: 'a1b2', name: 'shop-api', root: 'f:/work/shop-api', here: true };
const session = (id, over = {}) => ({
    id, agent: 'claude-code', agent_name: 'Claude Code', title: `Session ${id}`, title_from: 'agent', project: PROJECT, cwd: 'f:/work/shop-api',
    started_at: '2026-11-20T10:00:00.000Z', ended_at: '2026-11-20T11:00:00.000Z', at: '2026-11-20T11:00:00.000Z', turns: 40, prompts: 3, messages: 0,
    task: { id: `t-${id}`, title: `Session ${id}` }, task_link: 'new', doubt: null, ...over,
});
const task = (id, over = {}) => ({ id, title: `Task ${id}`, project: PROJECT, created_at: '2026-11-19T09:00:00.000Z', updated_at: '2026-11-19T09:00:00.000Z', sessions: 2, agents: ['claude-code'], doubts: 0, ...over });
const doubt = (sid, cand, score = 0.45) => ({
    session: session(sid, { doubt: { task: cand, title: `Task ${cand}`, score } }),
    task: task(`t-${sid}`, { sessions: 1, doubts: 1 }),
    candidate: { ...task(cand), recent: [session(`${cand}-s2`, { at: '2026-11-20T08:00:00.000Z', task: { id: cand, title: `Task ${cand}` } })] },
    score,
});

test('an answered doubt leaves at once and the count goes down; a failed answer puts it back where it was', () => {
    const d = createDoubts();
    d.set([doubt('s1', 't-a'), doubt('s2', 't-b'), doubt('s3', 't-c')], 3);
    const taken = d.take('s2');
    assert.deepEqual(d.items.map((x) => x.session.id), ['s1', 's3']);
    assert.equal(d.total, 2);
    // A page read while the answer is out does not bring it back.
    d.set([doubt('s1', 't-a'), doubt('s2', 't-b'), doubt('s3', 't-c')], 3);
    assert.deepEqual(d.items.map((x) => x.session.id), ['s1', 's3']);
    assert.equal(d.total, 2);
    // The answer failed: it is back in its place, counted again.
    d.putBack(taken);
    assert.deepEqual(d.items.map((x) => x.session.id), ['s1', 's2', 's3']);
    assert.equal(d.total, 3);
    // The answer went through: a list read again without it stays without it.
    d.take('s1');
    d.settle('s1');
    d.set([doubt('s2', 't-b'), doubt('s3', 't-c')], 2);
    assert.deepEqual(d.items.map((x) => x.session.id), ['s2', 's3']);
    assert.equal(d.total, 2);
});

test('an answer kept for later stays out of the waiting list until the run that applies it has ended', () => {
    const d = createDoubts();
    d.set([doubt('s1', 't-a'), doubt('s2', 't-b')], 2);
    d.take('s1');
    // regrouped false: the index still asks about s1 until the run groups again; read meanwhile, it is not waiting.
    d.set([doubt('s1', 't-a'), doubt('s2', 't-b')], 2);
    assert.deepEqual(d.items.map((x) => x.session.id), ['s2']);
    assert.equal(d.total, 1);
    // The run ended (index.finished): what the index asks now is what waits.
    d.out.clear();
    d.set([doubt('s2', 't-b')], 1);
    assert.deepEqual(d.items.map((x) => x.session.id), ['s2']);
});

test('either answer can be undone: Undo names the pair to forget, never the other answer in its place', () => {
    const same = decideOutcome({ ok: true, result: { session: session('s1', { task: { id: 't-a', title: 'Task t-a' }, task_link: 'person' }), task: task('t-a', { sessions: 3 }), regrouped: true } }, { session: session('s1'), candidate: task('t-a'), same: true });
    assert.equal(same.kind, 'ok');
    assert.equal(same.reload, true);
    assert.deepEqual(same.undo, { session: 's1', task: 't-a' });
    assert.match(same.text, /“Session s1” is part of “Task t-a” now \(3 sessions\)/);
    const asked = { session: session('s1'), candidate: task('t-a'), same: false };
    const o = decideOutcome({ ok: true, result: { session: session('s1'), task: task('t-s1', { sessions: 1 }), regrouped: true } }, asked);
    assert.deepEqual(o.undo, { session: 's1', task: 't-a' });
    assert.ok(!('same' in o.undo), 'an undo is not an answer the other way');
    assert.match(o.text, /stays a task of its own\. KeepPlain will not ask about “Task t-a” for it again\.$/);
    // Kept out of that task, the program may ask about another one: said, so the session showing up again is no surprise.
    const next = decideOutcome({ ok: true, result: { session: session('s1', { doubt: { task: 't-b', title: 'Task t-b', score: 0.4 } }), task: task('t-s1'), regrouped: true } }, asked);
    assert.match(next.text, /may be part of “Task t-b” instead/);
});

test('Undo takes the answer back (tasks.withdraw), never answers the other way; the doubt is back in its place', () => {
    assert.equal(UNDO_METHOD, 'tasks.withdraw');
    assert.ok(SERVE_METHODS[UNDO_METHOD], 'let through to the program');
    const src = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'tasks.js'), 'utf8');
    const withdraw = src.slice(src.indexOf('async function withdraw('), src.indexOf('/** The list and the page drawn after'));
    assert.match(withdraw, /serve\(UNDO_METHOD, \{ session: u\.session, task: u\.task \}\)/);
    assert.doesNotMatch(src, /same: !|same: u\.same|tasks\.decide', \{ session: s\.id, task: open\.id/, 'no undo by answering the other way');
    // For either answer: the program asks again about the pair, the doubt goes back where it was, counted again.
    for (const same of [true, false]) {
        const asked = { session: session('s2'), candidate: task('t-b'), same };
        const o = withdrawOutcome({ ok: true, result: { session: session('s2', { doubt: { task: 't-b', title: 'Task t-b', score: 0.45 } }), task: task('t-s2'), regrouped: true } }, asked);
        assert.equal(o.kind, 'ok');
        assert.equal(o.back, true);
        assert.match(o.text, /Taken back: “Session s2” is grouped as before your answer, and the question about “Task t-b” waits again\./);
        const d = createDoubts();
        d.set([doubt('s1', 't-a'), doubt('s2', 't-b'), doubt('s3', 't-c')], 3);
        const taken = d.take('s2');
        d.settle('s2');
        d.putBack(taken);
        assert.deepEqual(d.items.map((x) => x.session.id), ['s1', 's2', 's3']);
        assert.equal(d.total, 3);
    }
});

test('taking back: already taken back elsewhere (not_answered), kept while indexing runs, a rebuild not done reading', () => {
    const asked = { session: session('s1'), candidate: task('t-a'), same: true };
    const gone = withdrawOutcome({ ok: false, code: -32004, error: 'Session s1 has no answer about task t-a to take back.', data: { why: 'not_answered' } }, asked);
    assert.equal(gone.kind, 'gone');
    assert.match(gone.text, /no answer about “Session s1” and “Task t-a” to take back any more.*read again/);
    assert.equal(gone.keep, false);
    const later = withdrawOutcome({ ok: true, result: { session: session('s1'), task: task('t-a'), regrouped: false } }, asked);
    assert.equal(later.kind, 'later');
    assert.doesNotMatch(later.text, /fail|error|could not/i);
    const reading = withdrawOutcome({ ok: false, code: -32002, error: 'There is no session s1 in the index.' }, asked, { indexing: true });
    assert.equal(reading.keep, true, 'Undo stays to try again once the session is read back');
    // The grouping moved on meanwhile: taken back, but nothing to ask any more — said so, not put back.
    const moved = withdrawOutcome({ ok: true, result: { session: session('s1'), task: task('t-s1'), regrouped: true } }, asked);
    assert.equal(moved.back, false);
});

test('an answer kept while indexing runs (regrouped false) is not a failure: saved, applied when the run ends, undoable', () => {
    const asked = { session: session('s1'), candidate: task('t-a'), same: true };
    const o = decideOutcome({ ok: true, result: { session: session('s1'), task: task('t-s1'), regrouped: false } }, asked);
    assert.equal(o.kind, 'later');
    assert.match(o.text, /saved.*Indexing is running.*when it is done/);
    assert.doesNotMatch(o.text, /fail|error|could not/i);
    assert.deepEqual(o.undo, { session: 's1', task: 't-a' });
});

test('refusals in words: not asked any more (-32004), no such session (-32002), an agent\'s window (-32001), a failure', () => {
    const asked = { session: session('s1'), candidate: task('t-a'), same: true };
    const notAsked = decideOutcome({ ok: false, code: -32004, error: 'Session s1 is not asked about task t-a.' }, asked);
    assert.equal(notAsked.kind, 'gone');
    assert.equal(notAsked.reload, true);
    assert.match(notAsked.text, /no longer asks whether “Session s1” belongs to “Task t-a”.*read again/);
    assert.equal(notAsked.undo, undefined);
    assert.equal(decideOutcome({ ok: false, code: -32002, error: 'There is no session s1 in the index.' }, asked).kind, 'gone');
    // A rebuild empties the index first: a session not read back yet is not "gone", and the answer was not kept.
    const reading = decideOutcome({ ok: false, code: -32002, error: 'There is no session s1 in the index.' }, asked, { indexing: true });
    assert.match(reading.text, /not back in the index yet.*not saved/);
    assert.doesNotMatch(reading.text, /no longer/);
    const refused = decideOutcome({ ok: false, code: -32001, error: "This keepplain serve was started from an agent's environment (CLAUDECODE)." }, asked);
    assert.equal(refused.kind, 'refused');
    assert.equal(refused.reload, false);
    const failed = decideOutcome({ ok: false, code: -32603, error: 'database is locked' }, asked);
    assert.equal(failed.kind, 'failed');
    assert.match(failed.text, /did not go through: database is locked Nothing changed\./);
});

test('the long list a page at a time: only unread pages in view are asked for, and a changed list is shown until read again', () => {
    const p = createPages(100);
    assert.deepEqual(p.missing(0, 30), [], 'nothing before the total is known');
    p.set(0, Array.from({ length: 100 }, (_, i) => task(`t-${i}`)), 1314);
    assert.deepEqual(p.missing(0, 60), []);
    assert.deepEqual(p.missing(180, 420), [1, 2, 3, 4]);
    p.asking.add(2);
    assert.deepEqual(p.missing(180, 420), [1, 3, 4], 'a page being read is not asked twice');
    assert.equal(p.at(250), null, 'a row of a page not read: a skeleton');
    assert.deepEqual(p.missing(1300, 1400), [13], 'nothing past the end');
    // An answer changed the grouping: the rows stay as they were until their page comes again.
    p.refresh();
    assert.equal(p.at(5).id, 't-5');
    assert.deepEqual(p.missing(0, 60), [0]);
});

test('what it takes to answer: how sure the grouping was, and what the two sides visibly share', () => {
    assert.equal(sureness(0.58).near, 'join');
    assert.equal(sureness(0.31).near, 'apart');
    assert.equal(sureness(0.45).near, null);
    const facts = likeness(doubt('s1', 't-a')).map((f) => f.text);
    assert.deepEqual(facts, ['the same folder as its sessions', 'started 2 hours after its latest session ended']);
});

test('every method the Tasks screen calls is let through to the program', () => {
    const src = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'tasks.js'), 'utf8');
    const called = new Set([...src.matchAll(/serve\('([a-z]+\.[A-Za-z]+)'/g)].map((m) => m[1]));
    for (const m of ['tasks.list', 'tasks.get', 'tasks.doubts', 'tasks.decide', 'sessions.projects', 'serve.hello']) assert.ok(called.has(m), `${m} is called`);
    for (const m of called) assert.ok(SERVE_METHODS[m], `${m} is let through`);
});
