// While the index reads every session again for a new version (finding 7 of the recheck: 44 minutes for 1,800
// sessions), Home says that the sessions are being read, not to connect an agent; Search's "Where" list grows with the
// run, on screen and on the way back, and the results it shows stay where they were.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** The index being read again: emptied, its run reading (index.status upgrade, run.upgrade, as serve.mjs says it). */
function rebuilding() {
    const answers = typicalAnswers();
    const st = result('index.status');
    answers['index.status'] = { ...st, sessions: 3, upgrade: { from: 23, to: 24 }, run: { ...st.run, status: 'running', finished_at: null, total: 1802, done: 3, upgrade: { from: 23, to: 24 } } };
    return answers;
}

test('Home while every session is read again: the recent list says it is being read, not to connect an agent', async () => {
    const answers = rebuilding();
    answers['sessions.list'] = { sessions: [], total: 0, found: 0 };
    const app = await openApp({ answers });
    const recent = app.text(app.$('.home-empty'));
    assert.match(recent, /Your sessions are being read again for this version of KeepPlain: they show up here as they are read\. On a few thousand sessions that can take an hour or more\./);
    assert.doesNotMatch(recent, /connect an agent/);
    app.close();
});

test('Search while the index is read again: the projects it offers are read again as the run goes', async () => {
    const answers = rebuilding();
    const all = result('sessions.projects').projects;
    let have = 2;
    answers['sessions.projects'] = () => ({ projects: all.slice(0, have) });
    const app = await openApp({ answers });
    await app.go('search');
    const asked = app.calls('sessions.projects').length;
    have = 5;
    await app.notify('index.progress', { run: { status: 'running', done: 400, total: 1802, upgrade: { from: 23, to: 24 } } });
    assert.equal(app.calls('sessions.projects').length, asked + 1, 'read again on the run’s progress');
    // Away and back: read again on the way in, the results not asked again.
    have = 9;
    await app.go('sessions');
    await app.notify('index.progress', { run: { status: 'running', done: 900, total: 1802, upgrade: { from: 23, to: 24 } } });
    const queries = app.calls('search.query').length;
    const before = app.calls('sessions.projects').length;
    await app.go('search');
    assert.ok(app.calls('sessions.projects').length > before, 'the list read again on the way back');
    assert.equal(app.calls('search.query').length, queries, 'the results stay as they were');
    app.close();
});
