// Home, run as the window runs it (test/dom/app.mjs): what it shows from the program's answers, what a click on it
// asks for, and that it is the same after going elsewhere and back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';
import { RECENT } from '../../src/renderer/home-view.js';
import { bestTitle } from '../../src/renderer/sessions-view.js';

/** Home as reached from another screen (the way in that reads what it shows). */
async function home(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('settings');
    await app.go('home');
    return app;
}

const recentTitles = (app) => app.$$('[data-action="home-open"] .home-title').map((e) => e.textContent);

test('Home shows the recent sessions in the program’s order, the figures it gave, and what waits', async () => {
    const app = await home();
    const sessions = result('sessions.list').sessions.slice(0, RECENT);
    assert.deepEqual(app.calls('sessions.list').at(-1), { limit: RECENT }, 'the flat list, newest first: no tree, no filters');
    assert.deepEqual(recentTitles(app), sessions.map((x) => bestTitle(x).text));
    const tiles = app.$$('.home-tiles .tile-main').map((t) => app.text(t));
    const ix = result('index.status');
    assert.equal(tiles[0], `${ix.sessions.toLocaleString('en-US')} sessions`);
    assert.equal(tiles[1], `${result('sessions.projects').projects.length} projects`);
    assert.ok(tiles.some((t) => t === `${ix.tasks.toLocaleString('en-US')} tasks`), tiles.join(' | '));
    const waiting = app.$$('[data-action="home-wait"]').map((r) => app.text(r));
    assert.deepEqual(waiting, [`${result('memory.counts').waiting} memory records to decide on`, `${ix.doubts} questions about tasks`]);
    app.close();
});

test('Home with nothing yet: no block of what waits, one line of what to do instead of sessions', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = { sessions: [], total: 0, found: 0 };
    answers['memory.counts'] = { waiting: 0, site_waiting: 0, active: 0, flagged: 0, archive_requests: 0, skipped: 0 };
    answers['index.status'] = { ...result('index.status'), doubts: 0 };
    answers['tasks.doubts'] = { doubts: [], total: 0 };
    const app = await home(answers);
    assert.equal(app.has('[data-action="home-wait"]'), false);
    assert.doesNotMatch(app.text(), /Waiting for you/);
    assert.match(app.text('.home'), /No sessions yet: work with a connected agent, and each session shows up here as it ends\./);
    assert.equal(app.has('[data-action="home-open"]'), false);
    app.close();
});

test('Home when the program fails: the failure in words with Try again, which asks again', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = fail('The index could not be opened.');
    const app = await home(answers);
    assert.match(app.text('.home'), /Could not read your sessions: The index could not be opened\. Try again/);
    answers['sessions.list'] = typicalAnswers()['sessions.list'];
    const before = app.calls('sessions.list').length;
    await app.click('[data-action="home-reload"]');
    assert.equal(app.calls('sessions.list').length, before + 1);
    assert.equal(recentTitles(app).length, RECENT);
    app.close();
});

test('Home without the index built: the recent sessions say to turn it on, nothing breaks', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = fail('The index is not built yet.', -32005);
    answers['sessions.projects'] = fail('The index is not built yet.', -32005);
    const app = await home(answers);
    assert.match(app.text('.home'), /Nothing is indexed yet/);
    app.close();
});

test('a recent session opens that session; a waiting line opens where it is decided; a tile its screen', async () => {
    const app = await home();
    const second = result('sessions.list').sessions[1];
    app.clearLog();
    await app.click(app.$$('[data-action="home-open"]')[1]);
    assert.equal(app.screen(), 'sessions', 'a session lights Sessions');
    assert.deepEqual(app.calls('sessions.get')[0], { id: second.id });
    await app.go('home');
    await app.click('[data-action="home-wait"][data-wait="memory"]');
    assert.equal(app.screen(), 'memory');
    assert.ok(app.calls('memory.inbox').length > 0, 'the inbox read');
    await app.go('home');
    await app.click('[data-action="home-wait"][data-wait="doubts"]');
    assert.equal(app.screen(), 'tasks');
    assert.ok(app.has('[aria-selected="true"][data-tab="doubts"], .on[data-tab="doubts"], [aria-current][data-tab="doubts"]') || /questions/i.test(app.text('.main')), 'the questions open');
    // Each tile to its own screen.
    for (const tile of app.$$('.tile-main').map((t) => t.dataset.view)) {
        await app.go('home');
        await app.click(`.tile-main[data-view="${tile}"]`);
        assert.equal(app.screen(), tile, `the ${tile} tile`);
    }
    await app.go('home');
    await app.click('.tile-main[data-view="memory"]');
    assert.equal(app.screen(), 'memory', 'the memory records in force open Memory');
    app.close();
});

test('no agent connected and no session: the one line says to connect an agent below', async () => {
    const answers = typicalAnswers();
    answers.status = { ...answers.status, agents: answers.status.agents.map((a) => ({ ...a, connected: false })) };
    answers['sessions.list'] = { sessions: [], total: 0, found: 0 };
    const app = await home(answers);
    assert.match(app.text('.home'), /No sessions yet: connect an agent below, and each session shows up here as it ends\./);
    app.close();
});

test('the memory tile’s “N wait for you” opens the Memory inbox, not the questions of Tasks', async () => {
    const app = await home();
    const waiting = app.$('[data-action="home-inbox"]');
    assert.match(app.text(waiting), /^\d+ wait for you$/);
    app.clearLog();
    await app.click(waiting);
    assert.equal(app.screen(), 'memory');
    assert.ok(app.calls('memory.inbox').length > 0, 'the inbox read');
    assert.equal(app.calls('tasks.doubts').length, 0, 'not the questions about tasks');
    app.close();
});

test('an import of past sessions going on: how far, how many shared with a team, and Stop', async () => {
    const answers = typicalAnswers();
    answers.status = { ...answers.status, past_import: { status: 'running', total: 40, sent: 12, skipped: 2, failed: 1, shared: 5, left: 25, active: true } };
    const app = await home(answers);
    assert.match(app.text('.home'), /Importing your past sessions: 15 of 40 12 imported, 5 of them shared with a team\. Oldest first, one every 15 seconds/);
    assert.ok(app.has('[data-action="past-stop"]'));
    app.close();
});

test('back on Home after another screen: read again, and the same rows', async () => {
    const app = await home();
    const first = recentTitles(app);
    const asked = app.calls('sessions.list').length;
    await app.go('stats');
    await app.go('home');
    assert.equal(app.calls('sessions.list').length, asked + 1, 'read again on the way in');
    assert.deepEqual(recentTitles(app), first);
    app.close();
});
