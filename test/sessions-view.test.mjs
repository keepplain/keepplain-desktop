// The Sessions list (Дополнение 17), from its requirements: the program's own filters (project, agent, period) go to
// sessions.list; the filters stay as they were when a session is opened and closed; a name that says nothing is
// replaced by the best the program gives, never made up.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NO_FILTERS, PERIODS, bestTitle, filtersOn, listParams, periodRange, saysNothing } from '../src/renderer/sessions-view.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
const NOW = new Date(2026, 11, 1, 15, 30);
const day = (y, m, d) => new Date(y, m - 1, d).toISOString();

test('the period is sessions.list’s since and until, whole days here, today one of them', () => {
    assert.deepEqual(PERIODS.map((p) => p.label), ['Any time', 'Today', 'Last 7 days', 'Last 30 days', 'Dates…']);
    assert.deepEqual(periodRange({ period: 'any' }, NOW), {});
    assert.deepEqual(periodRange({ period: 'today' }, NOW), { since: day(2026, 12, 1) });
    assert.deepEqual(periodRange({ period: '7d' }, NOW), { since: day(2026, 11, 25) });
    assert.deepEqual(periodRange({ period: '30d' }, NOW), { since: day(2026, 11, 2) });
    assert.deepEqual(periodRange({ period: 'range', from: '2026-11-10', to: '2026-11-12' }, NOW), { since: day(2026, 11, 10), until: day(2026, 11, 13) }, 'the last day whole');
    assert.deepEqual(periodRange({ period: 'range', from: '', to: '2026-11-30' }, NOW), { until: day(2026, 12, 1) }, 'open at the start');
    assert.deepEqual(periodRange({ period: 'range', from: '', to: '' }, NOW), {}, 'no dates yet: every session');
    assert.deepEqual(periodRange({ period: 'range', from: 'soon' }, NOW), {});
});

test('the program’s filters go to sessions.list; with a program of 1.12.2026 its order and the words too', () => {
    assert.deepEqual(listParams(NO_FILTERS, NOW), { tree: true });
    assert.deepEqual(listParams({ ...NO_FILTERS, query: 'blame', project: 'p1', agent: 'codex', period: 'today', sort: 'prompts' }, NOW), { project: 'p1', agent: 'codex', since: day(2026, 12, 1), tree: true }, 'a program from before: the words stay the screen’s, no order sent');
    assert.deepEqual(listParams({ ...NO_FILTERS, query: ' blame ', sort: 'prompts' }, NOW, { fresh: true }), { sort: 'prompts', query: 'blame', tree: true });
    assert.deepEqual(listParams({ ...NO_FILTERS, sort: 'active' }, NOW, { fresh: true }), { tree: true }, 'the default order is not asked for');
    assert.deepEqual(listParams({ ...NO_FILTERS, sort: 'size' }, NOW, { fresh: true }), { tree: true }, 'an order the program has not is not sent');
    assert.equal(filtersOn(NO_FILTERS), false);
    for (const on of [{ query: 'x' }, { project: 'p1' }, { agent: 'pi' }, { period: '7d' }, { period: 'range', from: '2026-11-01' }]) assert.equal(filtersOn({ ...NO_FILTERS, ...on }), true, JSON.stringify(on));
    assert.equal(filtersOn({ ...NO_FILTERS, query: '   ' }), false);
    assert.equal(filtersOn({ ...NO_FILTERS, period: 'range' }), false, '"Dates…" with none chosen filters nothing');
    const screen = read('screens/sessions.js');
    assert.match(screen, /const params = listParams\(ix, new Date\(\), \{ fresh: ix\.fresh \}\);/);
    assert.doesNotMatch(screen, /x\.agent !== ix\.agent/, 'no agent filter of its own over the list held');
});

test('the filters stay when a session is opened and closed; one button clears them all', () => {
    const screen = read('screens/sessions.js');
    // They live in state.indexed, which entering and leaving the screen do not reset (only the scroll and the row).
    const hooks = screen.slice(screen.indexOf("    enter() {\n        // Back from a session"), screen.indexOf('    keydown,\n    actions'));
    assert.ok(hooks.length > 100);
    assert.doesNotMatch(hooks, /NO_FILTERS|query: ''|agent: 'all'|period: 'any'|ix\.project = /);
    assert.match(screen, /'clear-search': \(\) => \{\s*const server = ix\.project \|\| ix\.agent !== 'all' \|\| ix\.period !== 'any' \|\| \(ix\.fresh && ix\.query\.trim\(\)\);\s*Object\.assign\(ix, NO_FILTERS\);/);
    assert.deepEqual({ ...NO_FILTERS }, { query: '', project: null, agent: 'all', period: 'any', from: '', to: '' });
});

test('a name that says nothing is replaced by its task’s name when that says something else; else it stays as it is', () => {
    for (const t of [null, '', '  ', '[image]', '[Request interrupted by user]', 'https://example.com/a/b', 'Ошибка', '/reload-plugins', 'Untitled session']) assert.equal(saysNothing(t), true, String(t));
    assert.deepEqual(bestTitle({ title: null, task: { title: 'Untitled session' } }), { text: 'Untitled session', from: null, own: null }, 'the program’s task with no name is not a name');
    for (const t of ['Fix the login', 'Ошибка при сборке', 'Look at https://example.com please']) assert.equal(saysNothing(t), false, t);
    assert.deepEqual(bestTitle({ title: 'Fix the login', title_from: 'agent', task: { title: 'Auth' } }), { text: 'Fix the login', from: 'agent', own: null });
    assert.deepEqual(bestTitle({ title: '[image]', title_from: 'prompt', task: { title: 'Login page layout' } }), { text: 'Login page layout', from: 'task', own: '[image]' });
    assert.deepEqual(bestTitle({ title: null, title_from: null, task: { title: 'Login page layout' } }), { text: 'Login page layout', from: 'task', own: null });
    // Nothing better: the session's own, never one made up.
    assert.deepEqual(bestTitle({ title: 'Привет', title_from: 'prompt', task: { title: 'Привет' } }), { text: 'Привет', from: 'prompt', own: null });
    assert.deepEqual(bestTitle({ title: '[image]', title_from: 'prompt', task: { title: 'Untitled' } }), { text: '[image]', from: 'prompt', own: null });
    assert.deepEqual(bestTitle({ title: null, task: null }), { text: 'Untitled session', from: null, own: null });
    assert.deepEqual(bestTitle({ title: '', task: { title: '[image]' } }), { text: 'Untitled session', from: null, own: null }, 'a task’s name that says nothing is not taken either');
    assert.match(read('screens/sessions.js'), /const name = bestTitle\(x\);/);
});

test('opening is the row’s own action; Send… is in its menu, the sent mark stays in the row', () => {
    const screen = read('screens/sessions.js');
    const row = screen.slice(screen.indexOf('function rowHtml('), screen.indexOf('function fallbackHtml('));
    assert.match(row, /data-action="ix-row" data-id=/);
    assert.match(screen, /'ix-row': \(el\) => openSession\(el\.dataset\.id, \{ back: 'sessions' \}\)/, 'a click anywhere on the row opens it');
    assert.doesNotMatch(row, /class="btn sm ghost" data-action="ix-send"/, 'no Send… button on the row');
    assert.match(row, /<div class="ix-menu" role="menu">.*data-action="ix-send"/);
    assert.match(row, /\$\{x\.sent \? sentHtml\(x\.sent, \{ place: 'row' \}\) : ''\}/);
});
