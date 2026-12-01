// Tasks, run as the window runs it (test/dom/app.mjs): the program's tasks drawn in its order, a task opening with its
// sessions, a question about a task answered with the session and the task it names, and a failure in words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';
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

test('back from a task: the same tab and the same list', async () => {
    const app = await tasks();
    const first = app.$$('.tk-row').map((r) => r.dataset.id);
    await app.click(app.$$('.tk-row')[0]);
    await app.key('Escape', { target: app.document.body });
    assert.equal(app.screen(), 'tasks');
    assert.deepEqual(app.$$('.tk-row').map((r) => r.dataset.id), first);
    app.close();
});
