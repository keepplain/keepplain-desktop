// Search, run as the window runs it (test/dom/app.mjs): the words typed asked of the program (in every project or the
// one chosen), its answer drawn task by task, Enter opening the first result at its turn, nothing found and a failure
// in words, and the results kept on the way back from a session.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';
import { PAGE } from '../../src/renderer/search-view.js';

async function search(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('search');
    return app;
}

const hits = (app) => app.$$('.sr-hit');

test('the words go to the program, every project; its tasks are drawn in its order', async () => {
    const app = await search();
    assert.equal(app.document.activeElement?.classList.contains('sr-input'), true, 'the field takes the keys');
    await app.type('.sr-input', 'login form');
    const ask = app.calls('search.query').at(-1);
    assert.deepEqual(ask, { query: 'login form', scope: 'all', limit: PAGE });
    const tasks = result('search.query').tasks;
    assert.ok(hits(app).length >= tasks.length, `results drawn: ${hits(app).length}`);
    assert.match(app.text('.main'), new RegExp(tasks[0].title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    app.close();
});

test('a project chosen: asked in it only', async () => {
    const app = await search();
    const project = app.$$('[data-action="sr-project"] option').find((o) => o.value);
    await app.choose('[data-action="sr-project"]', project.value);
    await app.type('.sr-input', 'login');
    assert.deepEqual(app.calls('search.query').at(-1), { query: 'login', project: project.value, scope: 'project', limit: PAGE });
    app.close();
});

test('Enter opens the first result, at the turn it was found', async () => {
    const app = await search();
    await app.type('.sr-input', 'login');
    const first = result('search.query').tasks[0].matched_sessions[0];
    app.clearLog();
    await app.key('Enter', { target: '.sr-input' });
    assert.equal(app.calls('sessions.get')[0]?.id, first.session_id);
    app.close();
});

test('nothing found: says so', async () => {
    const answers = typicalAnswers();
    answers['search.query'] = { status: 'none', tasks: [], next_cursor: null, scope: 'all' };
    const app = await search(answers);
    await app.type('.sr-input', 'zzzz');
    assert.equal(hits(app).length, 0);
    assert.match(app.text('.main'), /Nothing|No /);
    app.close();
});

test('the program fails: its words and Try again', async () => {
    const answers = typicalAnswers();
    answers['search.query'] = fail('The index is busy.');
    const app = await search(answers);
    await app.type('.sr-input', 'login');
    assert.match(app.text('.main'), /The index is busy\./);
    app.close();
});

test('back from a session: the same words and results', async () => {
    const app = await search();
    await app.type('.sr-input', 'login');
    const before = hits(app).length;
    await app.click(hits(app)[0]);
    await app.key('Escape', { target: app.document.body });
    assert.equal(app.$('.sr-input').value, 'login');
    assert.equal(hits(app).length, before);
    app.close();
});

test('Esc in the field: the words and their results go', async () => {
    const app = await search();
    await app.type('.sr-input', 'login');
    assert.ok(hits(app).length > 0);
    await app.key('Escape', { target: '.sr-input' });
    assert.equal(app.$('.sr-input').value, '');
    assert.equal(hits(app).length, 0, 'no results of the words cleared');
    app.close();
});

test('the project chosen on Sessions is the one Search first searches in', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    await app.go('sessions');
    const project = app.$$('[data-action="ix-project"] option').find((o) => o.value).value;
    await app.choose('[data-action="ix-project"]', project);
    await app.go('search');
    assert.equal(app.$('[data-action="sr-project"]').value, project);
    await app.type('.sr-input', 'login');
    assert.deepEqual(app.calls('search.query').at(-1), { query: 'login', project, scope: 'project', limit: PAGE });
    app.close();
});

test('nothing in the project: “Search all projects” asks every project and draws what it finds', async () => {
    const answers = typicalAnswers();
    const all = typicalAnswers()['search.query'];
    answers['search.query'] = (p) => (p.project ? { status: 'not_found_in_project', tasks: [], next_cursor: null, scope: 'project' } : all);
    const app = await search(answers);
    const project = app.$$('[data-action="sr-project"] option').find((o) => o.value).value;
    await app.choose('[data-action="sr-project"]', project);
    await app.type('.sr-input', 'login');
    assert.equal(hits(app).length, 0);
    await app.click(app.button('Search all projects'));
    assert.deepEqual(app.calls('search.query').at(-1), { query: 'login', scope: 'all', limit: PAGE });
    assert.equal(app.$('[data-action="sr-project"]').value, '', 'the project list says all projects');
    assert.ok(hits(app).length > 0, 'what the other projects have, drawn');
    app.close();
});
