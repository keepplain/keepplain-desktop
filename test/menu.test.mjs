// Дополнение 15, items 5 and 6: the sidebar's groups (src/renderer/menu.js) and its one line of an index run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { menuOf } from '../src/renderer/menu.js';
import { runShort } from '../src/renderer/setup.js';

const read = (path) => readFileSync(new URL(`../src/renderer/${path}`, import.meta.url), 'utf8');

test('the sidebar: Home; Workspace; Insights; Settings at the bottom with the account', () => {
    // In the order the screens register (screens/index.js), with one the groups do not name.
    const ids = ['home', 'memory', 'rules', 'sessions', 'tasks', 'search', 'stats', 'blame', 'limits', 'settings', 'other'];
    assert.deepEqual(menuOf(ids), {
        groups: [
            { title: null, ids: ['home'] },
            { title: 'Workspace', ids: ['memory', 'rules', 'sessions', 'tasks', 'search', 'blame'] },
            { title: 'Insights', ids: ['stats', 'limits', 'other'] },
        ],
        bottom: ['settings'],
    });
    assert.deepEqual(menuOf(['home', 'settings']).groups, [{ title: null, ids: ['home'] }], 'an empty group is not drawn');
    const shell = read('shell.js');
    assert.match(shell, /const \{ groups, bottom \} = menuOf\(tabs\.map\(\(s\) => s\.id\)\);/);
    assert.match(shell, /\$\{g\.title \? `<p class="nav-title" aria-hidden="true">\$\{g\.title\}<\/p>` : ''\}/);
    // The bottom: Settings, the fold, the index's line, the update, the account, in that order.
    const bottom = shell.slice(shell.indexOf('<div class="side-bottom">'));
    const at = (s) => bottom.indexOf(s);
    assert.ok(at('bottom.map(button)') < at('side-fold') && at('side-fold') < at('sideStatus()') && at('sideStatus()') < at('updateBadge()') && at('updateBadge()') < at('side-foot'));
    // Folded (Ctrl+B): no titles, a line between the groups.
    const css = read('style.css');
    assert.match(css, /\.shell\.mini \.nav-title \{\s*display: none;/);
    assert.match(css, /\.shell\.mini \.nav-group \+ \.nav-group \{[^}]*border-top: 1px solid var\(--line\);/);
});

test('an index run: one line at the bottom of the sidebar, with a thin bar; its window on a click; screens say only what it changes', () => {
    assert.deepEqual(runShort({ status: 'running', done: 1357, total: 2027 }), { text: 'Indexing · 1,357 of 2,027', full: 'Indexing sessions · 1,357 of 2,027', value: 1357, max: 2027 });
    const ix = read('parts/local-index.js');
    assert.match(ix, /<button class="ix-line \$\{line\.kind\}" data-action="ix-toggle"[^`]*<progress class="progress"|const bar = going && line\.max \? `<progress class="progress"/);
    assert.match(ix, /export function indexNote\(what\) \{[^}]*note-line info/);
    // Only the screens whose figures a run changes say so; the others, nothing.
    for (const f of ['screens/search.js', 'screens/tasks.js', 'screens/session.js', 'screens/memory.js']) assert.doesNotMatch(read(f), /indexNote\(/, f);
    // Statistics says it in its one quiet line by the figures (Дополнение 18), no plaque.
    assert.match(read('screens/stats.js'), /const quiet = quietLine\(t, \{ going: indexState\(state\.local\.status\) === 'going' \}\);/);
    assert.doesNotMatch(read('screens/stats.js'), /indexNote\(/);
    assert.match(read('screens/storage.js'), /indexNote\('Sizes change while indexing; clearing opens once it is done\.'\)/);
    assert.match(read('screens/sessions.js'), /indexNote\('The list fills in as indexing reads your sessions\.'\)/);
});
