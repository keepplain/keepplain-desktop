// Tasks, run as the window runs it (test/dom/app.mjs): the program's tasks drawn in its order, a task opening with its
// sessions, a question about a task answered with the session and the task it names, and a failure in words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { paged, result, typicalAnswers } from '../dom/answers.mjs';
import { taskName } from '../../src/renderer/tasks-view.js';

/**
 * The answers with tasks.decide as the program's (the session as it is now, the task it went into, regrouped), and
 * tasks.doubts no longer listing a session answered.
 */
function decidingAnswers() {
    const answers = typicalAnswers();
    const doubts = result('tasks.doubts');
    const answered = new Set();
    answers['tasks.doubts'] = ({ offset = 0, limit = 50 } = {}) => {
        const left = doubts.doubts.filter((d) => !answered.has(d.session.id));
        return { ...doubts, doubts: left.slice(offset, offset + limit), total: left.length };
    };
    answers['tasks.decide'] = ({ session, task, same }) => {
        answered.add(session);
        const d = doubts.doubts.find((x) => x.session.id === session);
        return { session: d.session, task: same ? d.candidate : null, regrouped: true };
    };
    return answers;
}

async function tasks(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('tasks');
    return app;
}

test('the tasks as the program listed them, each by its name', async () => {
    const app = await tasks();
    const list = result('tasks.list').tasks;
    const rows = app.$$('.tk-row').map((r) => r.getAttribute('title'));
    assert.ok(rows.length >= 10, `rows: ${rows.length}`);
    assert.deepEqual(rows.slice(0, 5), list.slice(0, 5).map(taskName));
    app.close();
});

test('a task opens with its sessions, read by its id', async () => {
    const app = await tasks();
    const row = app.$$('.tk-row')[0];
    await app.click(row);
    assert.deepEqual(app.calls('tasks.get').at(-1), { id: row.dataset.id });
    assert.ok(app.$$('[data-action="tk-open-session"]').length > 0, 'its sessions');
    app.close();
});

test('a question: “The same task” sends the session and the task it names, and the question leaves', async () => {
    const answers = decidingAnswers();
    const app = await tasks(answers);
    await app.click('[data-action="tk-tab"][data-tab="doubts"]');
    const d = result('tasks.doubts').doubts[0];
    await app.click(`[data-action="tk-same"][data-sid="${d.session.id}"]`);
    assert.deepEqual(app.calls('tasks.decide'), [{ session: d.session.id, task: d.candidate.id, same: true }]);
    assert.equal(app.has(`[data-action="tk-same"][data-sid="${d.session.id}"]`), false);
    app.close();
});

test('“No, separate” sends same: false', async () => {
    const answers = decidingAnswers();
    const app = await tasks(answers);
    await app.click('[data-action="tk-tab"][data-tab="doubts"]');
    const d = result('tasks.doubts').doubts[0];
    await app.click(`[data-action="tk-apart"][data-sid="${d.session.id}"]`);
    assert.deepEqual(app.calls('tasks.decide'), [{ session: d.session.id, task: d.candidate.id, same: false }]);
    app.close();
});

test('the program fails: its words and Try again', async () => {
    const answers = typicalAnswers();
    answers['tasks.list'] = fail('The index is busy.');
    const app = await tasks(answers);
    assert.match(app.text('.main'), /The index is busy\./);
    answers['tasks.list'] = typicalAnswers()['tasks.list'];
    // Try again beside the failure itself, not the screen's own refresh.
    const again = app.$$('[data-action="tk-reload"]').find((b) => /Could not read your tasks/.test(app.text(b.parentElement)));
    assert.ok(again, 'Try again beside the words of the failure');
    await app.click(again);
    assert.ok(app.$$('.tk-row').length > 0);
    app.close();
});

test('no tasks: says so', async () => {
    const answers = typicalAnswers();
    answers['tasks.list'] = { tasks: [], total: 0 };
    answers['tasks.doubts'] = { doubts: [], total: 0 };
    answers['index.status'] = { ...result('index.status'), tasks: 0, doubts: 0 };
    const app = await tasks(answers);
    assert.equal(app.$$('.tk-row').length, 0);
    assert.match(app.text('.main'), /No tasks|nothing/i);
    app.close();
});

/** A list of $n tasks, made of the recorded ones with ids of their own (task-0 …), paged as the program pages them. */
function manyTasks(n) {
    const recorded = result('tasks.list');
    const tasks = Array.from({ length: n }, (_, i) => ({ ...recorded.tasks[i % recorded.tasks.length], id: `task-${i}`, title: `Task number ${i}` }));
    return paged({ ...recorded, tasks }, 'tasks');
}

test('scrolled down the list: the rows there are the tasks at those places, read a page further on', async () => {
    const answers = typicalAnswers();
    answers['tasks.list'] = manyTasks(260);
    const app = await tasks(answers);
    const main = app.$('.main');
    // jsdom has no layout: the list's box is put where a scroll moves it (up by what the main area scrolled), so the
    // list's own sum of what is in view runs as in the window.
    const box = app.$('[data-vlist="tasks"]');
    const rect = box.getBoundingClientRect.bind(box);
    box.getBoundingClientRect = () => ({ ...rect(), top: -main.scrollTop, y: -main.scrollTop });
    // The first rows drawn measure 40 px here, the rest are at the 65 the list reckons: about the 150th row.
    main.scrollTop = 43 * 40 + (150 - 43) * 65;
    main.dispatchEvent(new app.window.Event('scroll'));
    await app.settle(30);
    const pages = app.calls('tasks.list').map((p) => p.offset);
    assert.ok(pages.includes(100), `the second page from the 101st task: ${pages}`);
    const rows = app.$$('.tk-row').filter((r) => Number(r.dataset.i) >= 100);
    assert.ok(rows.length > 0, 'rows of the second page drawn');
    for (const r of rows) assert.equal(r.dataset.id, `task-${r.dataset.i}`, 'each row is the task of its place');
    app.close();
});

test('a project chosen: what waits for you is that project’s questions only', async () => {
    const app = await tasks();
    const doubts = result('tasks.doubts').doubts;
    const key = doubts[0].session.project.key;
    await app.choose('[data-action="tk-project"]', key);
    await app.click('[data-action="tk-tab"][data-tab="doubts"]');
    const shown = app.$$('[data-action="tk-same"]').map((b) => b.dataset.sid);
    const of = doubts.filter((d) => d.session.project?.key === key).map((d) => d.session.id);
    assert.ok(of.length < doubts.length, 'the recorded questions are of more than one project');
    assert.deepEqual(shown.sort(), of.sort());
    app.close();
});

test('a project with no tasks: says so, and “All projects” shows every project’s tasks again', async () => {
    const answers = typicalAnswers();
    const all = answers['tasks.list'];
    answers['tasks.list'] = (p) => (p.project ? { tasks: [], total: 0 } : all(p));
    const app = await tasks(answers);
    const key = result('tasks.doubts').doubts[0].session.project.key;
    await app.choose('[data-action="tk-project"]', key);
    assert.equal(app.$$('.tk-row').length, 0);
    assert.match(app.text('.main'), /No tasks in /);
    await app.click('[data-action="tk-all-projects"]');
    assert.equal(app.calls('tasks.list').at(-1).project, undefined, 'asked of every project');
    assert.equal(app.$('[data-action="tk-project"]').value, '', 'the picker on all projects');
    assert.ok(app.$$('.tk-row').length >= 10, 'the tasks again');
    app.close();
});

test('back from a session of a task: the task’s page at the place it was', async () => {
    const app = await tasks();
    await app.click(app.$$('.tk-row')[0]);
    const main = app.$('.main');
    main.scrollTop = 420;
    await app.click(app.$$('.tk-sopen')[0]);
    assert.ok(app.has('[data-action="sv-back"]'), 'the session open');
    await app.key('Escape', { target: app.document.body });
    assert.ok(app.has('.tk-page'), 'the task’s page again');
    assert.equal(app.$('.main').scrollTop, 420);
    app.close();
});

test('back from a task: the same tab and the same list', async () => {
    const app = await tasks();
    const first = app.$$('.tk-row').map((r) => r.dataset.id);
    await app.click(app.$$('.tk-row')[0]);
    await app.key('Escape', { target: app.document.body });
    assert.equal(app.screen(), 'tasks');
    assert.deepEqual(app.$$('.tk-row').map((r) => r.dataset.id), first);
    app.close();
});
