// The Sessions screen, run as the window runs it (test/dom/app.mjs): the program's list drawn as it came, each filter
// sent to the program (sessions.list), the words of an empty list and of a failure, and the filters kept when the
// person comes back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { paged, recordedAt, result, severalAgents, typicalAnswers } from '../dom/answers.mjs';
import { bestTitle, periodRange } from '../../src/renderer/sessions-view.js';

const NOW = recordedAt();

async function sessions(answers = typicalAnswers(), options = {}) {
    const app = await openApp({ answers, now: NOW, ...options });
    await app.go('sessions');
    return app;
}

/** The names of the rows drawn, in order. */
const names = (app) => app.$$('.ix-row .what').map((e) => e.textContent);
/** What the last ask of this screen's list sent (its trees: Home asks the flat list), without the page's own size. */
const lastAsk = (app) => {
    const { limit, offset, ...rest } = app.calls('sessions.list').filter((p) => p.tree).at(-1);
    return rest;
};

test('Sessions draws the program’s trees in their order, each named as bestTitle names it, with its files and tokens', async () => {
    const app = await sessions();
    const trees = result('sessions.list:tree').sessions;
    assert.deepEqual(lastAsk(app), { tree: true }, 'no filter: every session, each under the one that started it');
    const shown = names(app);
    assert.ok(shown.length >= 10, `rows drawn: ${shown.length}`);
    assert.deepEqual(shown.slice(0, 5), trees.slice(0, 5).map((x) => bestTitle(x).text));
    const first = app.text(app.$$('.ix-row')[0]);
    const files = Number(trees[0].files_changed ?? 0) + Number(trees[0].files_outside ?? 0);
    if (files) assert.match(first, new RegExp(`${files.toLocaleString('en-US')} files? changed`));
    if (trees[0].tokens) assert.match(first, / tokens/);
    app.close();
});

test('a later page with no session but those already here: the reading stops, not asked again for ever', async () => {
    const answers = typicalAnswers();
    const tree = result('sessions.list:tree');
    const first = tree.sessions.slice(0, 3);
    // A program whose total says more, and whose next page brings back the same sessions.
    answers['sessions.list'] = (p) => ({ ...tree, total: first.length + 5, sessions: p.offset ? first.slice(0, 2) : first });
    const app = await sessions(answers);
    const asked = app.calls('sessions.list').filter((p) => p.tree);
    assert.ok(asked.length <= 3, `asked ${asked.length} times`);
    assert.deepEqual(names(app), first.map((x) => bestTitle(x).text));
    app.close();
});

test('a session with no name of its own is named by its first prompt, not shown blank or as its placeholder', async () => {
    const answers = typicalAnswers();
    const tree = structuredClone(result('sessions.list:tree'));
    Object.assign(tree.sessions[0], { title: '[Request interrupted by user]', title_from: 'agent', first_prompt_title: 'Fix the login form', task: null });
    answers['sessions.list'] = paged(tree, 'sessions');
    const app = await sessions(answers);
    assert.equal(names(app)[0], 'Fix the login form');
    app.close();
});

test('each filter goes to the program: project, agent, period, order, words; Clear filters drops them all', async () => {
    const app = await sessions(severalAgents(typicalAnswers()));
    const project = result('sessions.projects').projects[1];
    await app.choose('[data-action="ix-project"]', project.key);
    assert.deepEqual(lastAsk(app), { project: project.key, tree: true });
    await app.choose('[data-action="ix-agent"]', 'cursor');
    assert.deepEqual(lastAsk(app), { project: project.key, agent: 'cursor', tree: true });
    await app.choose('[data-action="ix-period"]', '7d');
    const since = periodRange({ period: '7d' }, new Date(NOW)).since;
    assert.deepEqual(lastAsk(app), { project: project.key, agent: 'cursor', since, tree: true });
    await app.choose('[data-action="ix-sort"]', 'prompts');
    assert.equal(lastAsk(app).sort, 'prompts');
    const asked = app.calls('sessions.list').length;
    await app.type('#search', 'login', { wait: 400 });
    assert.equal(lastAsk(app).query, 'login', 'the words go to the program once the typing stops');
    assert.ok(app.calls('sessions.list').length > asked);
    await app.click('[data-action="clear-search"]');
    const after = lastAsk(app);
    assert.deepEqual({ ...after, sort: undefined }, { tree: true, sort: undefined }, 'the filters dropped (the order is not a filter)');
    app.close();
});

test('a chosen period of dates: from and to as days, the last day whole', async () => {
    const app = await sessions();
    await app.choose('[data-action="ix-period"]', 'range');
    await app.choose('[data-action="ix-from"]', '2026-11-02');
    await app.choose('[data-action="ix-to"]', '2026-11-03');
    const range = periodRange({ period: 'range', from: '2026-11-02', to: '2026-11-03' });
    assert.equal(lastAsk(app).since, range.since);
    assert.equal(lastAsk(app).until, range.until);
    app.close();
});

test('nothing found for the filters: says so, and Clear filters is there', async () => {
    const answers = severalAgents(typicalAnswers());
    const app = await sessions(answers);
    answers['sessions.list'] = { sessions: [], total: 0, found: 0 };
    await app.choose('[data-action="ix-agent"]', 'pi');
    assert.match(app.text('.main'), /No sessions match/);
    assert.ok(app.has('[data-action="clear-search"]'));
    app.close();
});

test('no session at all: “No sessions yet”', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = { sessions: [], total: 0, found: 0 };
    const app = await sessions(answers);
    assert.match(app.text('.main'), /No sessions yet/);
    app.close();
});

test('the program fails: its words, and Refresh asks again', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = fail('The index is locked by another program.');
    const app = await sessions(answers);
    assert.match(app.text('.main'), /The index is locked by another program\./);
    answers['sessions.list'] = typicalAnswers()['sessions.list'];
    await app.click('[data-action="refresh-sessions"]');
    assert.ok(names(app).length > 0);
    app.close();
});

test('the index not built yet: says so and offers to turn it on', async () => {
    const answers = typicalAnswers();
    answers['sessions.list'] = fail('The index is not built yet.', -32005);
    answers['sessions.projects'] = fail('The index is not built yet.', -32005);
    answers.sessions = { sessions: [] };
    const app = await sessions(answers);
    assert.match(app.text('.main'), /Your sessions are not indexed yet/);
    app.close();
});

test('a row opens its session; back on Sessions, the filters and the order are as they were', async () => {
    const app = await sessions();
    const project = result('sessions.projects').projects[1];
    await app.choose('[data-action="ix-project"]', project.key);
    const shown = names(app);
    const id = app.$$('.ix-row')[0].dataset.id;
    app.clearLog();
    await app.click(app.$$('.ix-row .ix-open')[0]);
    assert.deepEqual(app.calls('sessions.get')[0], { id });
    await app.go('home');
    await app.go('sessions');
    assert.equal(app.$('[data-action="ix-project"]').value, project.key);
    for (const p of app.calls('sessions.list').filter((x) => x.tree)) assert.equal(p.project, project.key, 'read again, it is with the same project');
    assert.deepEqual(names(app), shown);
    app.close();
});

test('a list longer than a page: every session the program has comes, each once, scrolled through to the end', async () => {
    const answers = typicalAnswers();
    const tree = result('sessions.list:tree');
    const one = { ...tree.sessions[0], nested: [], children: 0 };
    const hex = (i) => i.toString(16).padStart(12, '0');
    const all = Array.from({ length: 1100 }, (_, i) => ({ ...one, id: `00000000-0000-4000-8000-${hex(i)}`, title: `Session number ${i + 1}`, first_prompt_title: null, task: null }));
    answers['sessions.list'] = paged({ ...tree, sessions: all }, 'sessions');
    const app = await sessions(answers);
    const main = app.$('.main');
    const seen = new Set();
    for (let top = 0; top <= all.length * 40 + 900; top += 800) {
        main.scrollTop = top;
        main.dispatchEvent(new app.window.Event('scroll'));
        await app.settle();
        for (const r of app.$$('.ix-row')) seen.add(r.dataset.id);
    }
    assert.equal(seen.size, all.length, 'none missing between the pages');
    assert.ok(app.$$('.ix-row').some((r) => r.dataset.id === all.at(-1).id), 'the last one at the end');
    app.close();
});

test('back from a session opened from the list: the list where it was scrolled, the row opened takes the keys', async () => {
    const app = await sessions();
    const main = app.$('.main');
    main.scrollTop = 120;
    main.dispatchEvent(new app.window.Event('scroll'));
    await app.settle();
    const open = app.$$('.ix-row .ix-open')[4];
    const id = open.closest('.ix-row').dataset.id;
    app.clearLog();
    await app.click(open);
    assert.deepEqual(app.calls('sessions.get')[0], { id });
    await app.click('[data-action="sv-back"]');
    assert.equal(app.$('.main').scrollTop, 120, 'the place kept');
    assert.equal(app.document.activeElement?.closest('.ix-row')?.dataset.id, id, 'the row it was opened from has the focus');
    app.close();
});

test('the order is kept for the next start of the window', async () => {
    const app = await sessions();
    await app.choose('[data-action="ix-sort"]', 'started');
    assert.equal(app.window.localStorage.getItem('kp.sessions.sort'), 'started');
    app.close();
    const again = await sessions(typicalAnswers(), { storage: { 'kp.sessions.sort': 'started' } });
    assert.equal(lastAsk(again).sort, 'started');
    again.close();
});
