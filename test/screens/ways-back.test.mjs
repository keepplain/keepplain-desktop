// The ways back between screens, run as the window runs them (test/dom/app.mjs): written before the one history
// (Дополнение 23, finding 6) on what the window does now and must keep, and then the steps the history adds. Each
// back — the screen's button, Escape, Alt+← — returns to where the person was: the same file and lines of Blame, the
// same filters and row of Sessions, the same words of Search, the same task, Home.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp, raw } from '../dom/app.mjs';
import { paged, result, severalAgents, typicalAnswers } from '../dom/answers.mjs';

/** The recorded session first in Sessions (sessions.get and its parts are of it). */
function answers() {
    const a = severalAgents(typicalAnswers());
    const got = result('sessions.get');
    const tree = structuredClone(result('sessions.list:tree'));
    tree.sessions = [{ ...got.session, nested: [] }, ...tree.sessions.filter((x) => x.id !== got.session.id)];
    a['sessions.list'] = (p) => (p.tree ? paged(tree, 'sessions')(p) : typicalAnswers()['sessions.list'](p));
    return a;
}
const ID = () => result('sessions.get').session.id;
const back = (app) => app.click('[data-action="sv-back"]');
const altLeft = (app) => app.key('ArrowLeft', { alt: true, target: app.document.body });
const altRight = (app) => app.key('ArrowRight', { alt: true, target: app.document.body });

test('Sessions → a session → back: the same filters, the same rows, the place, the row opened takes the keys', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('sessions');
    await app.choose('[data-action="ix-agent"]', 'claude-code');
    const rows = app.$$('.ix-row').map((r) => r.dataset.id);
    // Scrolled down the list before opening (jsdom keeps the place as set: whether the rows there are in view, it
    // cannot tell; the live window can).
    app.$('.main').scrollTop = 640;
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    await back(app);
    assert.equal(app.$('[data-action="ix-agent"]').value, 'claude-code');
    assert.deepEqual(app.$$('.ix-row').map((r) => r.dataset.id), rows);
    assert.equal(app.$('.main').scrollTop, 640, 'the place in the list is put back');
    assert.equal(app.document.activeElement?.closest('.ix-row')?.dataset.id, ID(), 'the row opened has the keys');
    app.close();
});

test('a session on its Changes tab → Statistics → Alt+←: the session again, on Changes (finding 6 of the recheck)', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('sessions');
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    await app.click('[data-action="sv-mode"][data-mode="changes"]');
    assert.equal(app.$('[data-action="sv-mode"][aria-selected="true"]').dataset.mode, 'changes');
    await app.go('stats');
    await altLeft(app);
    assert.equal(app.screen(), 'sessions');
    assert.equal(app.$('[data-action="sv-mode"][aria-selected="true"]').dataset.mode, 'changes', 'the tab it was left on');
    assert.ok(app.has('.sv-mode-panel[aria-label="Changes"]'), 'its panel shown');
    // And forward and back once more: still Changes.
    await altRight(app);
    await altLeft(app);
    assert.equal(app.$('[data-action="sv-mode"][aria-selected="true"]').dataset.mode, 'changes');
    app.close();
});

test('Home → a session: “Back to Home”, and back is Home', async () => {
    const app = await openApp({ answers: answers() });
    await app.click(app.$$('[data-action="home-open"]')[0]);
    assert.match(app.text('[data-action="sv-back"]'), /Home/);
    await back(app);
    assert.equal(app.screen(), 'home');
    app.close();
});

test('Search → a session → Escape: the same words and results', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('search');
    await app.type('.sr-input', 'login');
    await app.click(app.$$('.sr-hit')[0]);
    await app.key('Escape', { target: app.document.body });
    assert.equal(app.screen(), 'search');
    assert.equal(app.$('.sr-input').value, 'login');
    app.close();
});

test('Tasks → a task → a session → back, back: the task, then Tasks', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('tasks');
    const task = app.$$('.tk-row')[0].dataset.id;
    await app.click(app.$$('.tk-row')[0]);
    await app.click(app.$$('[data-action="tk-open-session"]')[0]);
    await back(app);
    assert.equal(app.calls('tasks.get').at(-1).id, task, 'the same task');
    assert.ok(app.has('[data-action="tk-open-session"]'));
    await app.key('Escape', { target: app.document.body });
    assert.ok(app.has('.tk-row'), 'Tasks');
    app.close();
});

test('Blame → a session → back: the same file, its lines picked and the tab of the panel', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('blame');
    await app.settle(50);
    await app.key('Enter', { target: '#bl-pick' });
    const file = app.calls('blame.file').at(-1).file;
    const row = app.$$('.bl-code .r[data-n]')[2];
    await app.click(row.querySelector('.c'));
    await app.click('[data-action="bl-tab"][data-tab="history"]');
    await app.click('[data-action="bl-tab"][data-tab="why"]');
    const by = app.$$('[data-action="bl-open-by"], [data-action="bl-open-session"]')[0];
    assert.ok(by, 'the recorded lines have an edit of a session');
    await app.click(by);
    await back(app);
    assert.equal(app.screen(), 'blame');
    assert.equal(app.calls('blame.file').at(-1).file, file);
    assert.ok(app.has('.bl-code .r.sel, .bl-code .r[aria-selected="true"]'), 'the lines still picked');
    assert.equal(app.$('[data-action="bl-tab"][aria-selected="true"]')?.dataset.tab, 'why', 'the panel on its tab');
    assert.match(app.text('.sv-trail, .main'), /Blame/);
    app.close();
});

test('a cold start from an editor’s address (keepplain://blame): Blame at its line; back is Blame’s own lists', async () => {
    const a = answers();
    const file = result('changes.recent').files.find((f) => f.file).file;
    a.linkReady = raw({ file, line: 3, to: 3 });
    const app = await openApp({ answers: a });
    assert.equal(app.screen(), 'blame');
    assert.equal(app.calls('blame.file').at(-1)?.file, file);
    // Escape lets go of what is picked first (the lines, the agent lit, the keys' focus), then leaves the file.
    for (let i = 0; i < 5 && !app.has('#bl-pick'); i++) await app.key('Escape', { target: app.document.activeElement ?? app.document.body });
    assert.ok(app.has('#bl-pick'), 'nothing before it: the parent, Blame’s file lists');
    app.close();
});

test('the history: Statistics → Sessions → a session → back ×2 lands on Statistics with no dead press; forward again', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('stats');
    await app.go('sessions');
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    await back(app);
    assert.ok(app.has('.ix-row'), 'Sessions');
    await altLeft(app);
    assert.equal(app.screen(), 'stats', 'one press, one step: no Sessions twice');
    await altRight(app);
    assert.ok(app.has('.ix-row'), 'forward: Sessions');
    await altRight(app);
    assert.ok(app.has('[data-action="sv-back"]'), 'forward: the session again');
    app.close();
});

test('a new step after back drops what was ahead', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('stats');
    await app.go('memory');
    await altLeft(app);
    await app.go('tasks');
    await altRight(app);
    assert.ok(app.has('.tk-row'), 'nothing ahead of Tasks');
    app.close();
});

test('Escape closes what is open over the session first, then steps back', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('sessions');
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    await app.click('[data-action="sv-privacy"]');
    assert.ok(app.has('#sv-privacy-more'));
    await app.key('Escape', { target: app.document.body });
    assert.equal(app.has('#sv-privacy-more'), false, 'closed');
    assert.ok(app.has('[data-action="sv-back"]'), 'still the session');
    await app.key('Escape', { target: app.document.body });
    assert.ok(app.has('.ix-row'), 'then back');
    app.close();
});

const mouse = async (app, button) => {
    app.document.body.dispatchEvent(new app.window.MouseEvent('mouseup', { bubbles: true, cancelable: true, button }));
    await app.settle();
};

test('the mouse’s back and forward buttons: the same steps as Alt+← and Alt+→', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('stats');
    await app.go('memory');
    await mouse(app, 3);
    assert.equal(app.screen(), 'stats');
    await mouse(app, 4);
    assert.equal(app.screen(), 'memory');
    app.close();
});

test('Blame → a session: its crumbs step back to the lines, to the file without them, to Blame’s lists', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('blame');
    await app.settle(50);
    await app.key('Enter', { target: '#bl-pick' });
    await app.click(app.$$('.bl-code .r[data-n]')[2].querySelector('.c'));
    const open = () => app.click(app.$$('[data-action="bl-open-by"], [data-action="bl-open-session"]')[0]);
    await open();
    await app.click('.sv-trail [data-action="bl-trail"][data-to="file"]');
    assert.equal(app.screen(), 'blame');
    assert.equal(app.has('.bl-code .r.sel'), false, 'the file, no lines picked');
    await app.click(app.$$('.bl-code .r[data-n]')[2].querySelector('.c'));
    await open();
    await app.click('.sv-trail [data-action="bl-trail"][data-to="home"]');
    assert.ok(app.has('#bl-pick'), 'Blame’s lists');
    app.close();
});

test('the confirmation is no step: Cancel returns to Sessions, and back from there goes where Sessions came from', async () => {
    const a = answers();
    a.preview = () => ({ prompts: 1, duration: '1 min', connected: true, privacy: { findings: [], paths: 0 }, goes_to: { text: 'your private Builds: only you see the draft', space: 'personal', team: null, keep_private: null, choices: null }, folders: [], git: [], includes: [], size: {}, tool_calls: 0 });
    a.discard = {};
    const app = await openApp({ answers: a });
    await app.go('stats');
    await app.go('sessions');
    const row = app.$$('.ix-row').find((r) => r.querySelector('[data-action="ix-menu"]'));
    await app.click(row.querySelector('[data-action="ix-menu"]'));
    await app.click('[data-action="ix-send"]');
    await app.key('Escape', { target: app.document.body });
    assert.ok(app.has('.ix-row'), 'Sessions');
    await altLeft(app);
    assert.equal(app.screen(), 'stats');
    await altRight(app);
    assert.ok(app.has('.ix-row'), 'forward is Sessions, never the confirmation');
    app.close();
});

test('a Memory record: back is the inbox, forward the record again', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('memory');
    const id = result('memory.inbox').candidates[0].id;
    await app.click(app.$(`.mm-item[data-key="c${id}"] [data-action="mm-open"]`));
    assert.deepEqual(app.calls('memory.get').at(-1), { id });
    await app.click('[data-action="mm-back"]');
    assert.ok(app.has('.mm-item'), 'the inbox');
    await altRight(app);
    assert.deepEqual(app.calls('memory.get').at(-1), { id }, 'forward: the record again');
    app.close();
});

test('the same screen gone to again is one step, not two', async () => {
    const app = await openApp({ answers: answers() });
    await app.go('stats');
    await app.go('sessions');
    await app.go('sessions');
    await app.go('sessions');
    await altLeft(app);
    assert.equal(app.screen(), 'stats', 'one press back');
    app.close();
});
