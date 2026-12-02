// The program's data on the screens (Дополнение 21), from the requirements: a session's name by one rule everywhere;
// the list's order and words through the program; a session's find, tool calls, changes and files; an older program
// leaves each screen as it was.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SORTS, bestTitle, listFresh, listParams, titleHint } from '../src/renderer/sessions-view.js';
import { SESSION_MODES, callSummary, changeNotes, filesFigure, findCounter, findStep, headFigures, modesFor } from '../src/renderer/session-view.js';
import { SERVE_METHODS } from '../src/main/api.mjs';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');

test('a name that says nothing: the first prompt’s line, else the task’s, else its own; the hint says where it is from', () => {
    const x = { title: 'Отображение', title_from: 'prompt', first_prompt_title: 'отображение нужно поправить', task: { title: 'Отображение' } };
    const name = bestTitle(x);
    assert.deepEqual(name, { text: 'отображение нужно поправить', from: 'first_prompt', own: 'Отображение' });
    assert.equal(titleHint(name), 'Named after its first prompt; the session’s own name is “Отображение”');
    assert.deepEqual(bestTitle({ title: '[image]', first_prompt_title: null, task: { title: 'Login page layout' } }), { text: 'Login page layout', from: 'task', own: '[image]' });
    assert.equal(bestTitle({ title: 'Fix the login', title_from: 'agent', first_prompt_title: 'something else here' }).text, 'Fix the login', 'a name that says something stays');
    // A program from before gives no first_prompt_title: the session's head passes its first prompt.
    assert.equal(bestTitle({ title: '[image]' }, 'Line one of it\nline two').text, 'Line one of it');
    assert.equal(titleHint(bestTitle({ title: 'Fix the login' })), '');
    // Started not by a person (step 18): no name of its own, none from a prompt, its task's the program's placeholder:
    // who started it names it, never "Untitled session"; the program's null is not filled from the prompt.
    const run = { title: null, first_prompt_title: null, task: { title: 'Untitled session' }, started_by: { kind: 'program', id: 'p-1', title: 'Nightly checks' } };
    assert.deepEqual(bestTitle(run, 'say ok'), { text: 'Program run of “Nightly checks”', from: 'started_by', own: null });
    assert.equal(titleHint(bestTitle(run)), 'It has no name of its own: named after what started it');
    assert.equal(bestTitle({ ...run, task: { title: 'Check the nightly build' } }).text, 'Check the nightly build', 'a task that says something comes first');
    // The same rule in the list, on Home and in a session's head, run: test/screens/{sessions,home,session}.test.mjs.
});

test('the list’s order and words are the program’s, the order kept; an older program: by activity, the words matched here', () => {
    assert.deepEqual(SORTS.map((s) => s.id), ['active', 'started', 'prompts']);
    assert.equal(listFresh([{ id: 'a', files_changed: 0 }]), true);
    assert.equal(listFresh([{ id: 'a' }]), false, 'a program from before');
    const screen = read('screens/sessions.js');
    // The order and the words sent, the order kept across restarts: test/screens/sessions.test.mjs. Not run there yet:
    // an older program's list matched here, and the matches as the program gives them.
    assert.match(screen, /if \(!ix\.fresh\) return render\(\);/);
    assert.match(screen, /if \(ix\.fresh\) return pruneTrees\(ix\.list\);/);
    // By prompts the list has no days and is drawn in parts.
    assert.match(screen, /by === 'prompts' && groups\.at\(-1\)\.trees\.length >= CHUNK/);
});

test('find in this session: “3 of 47”, Enter and Shift+Enter round the ends, Ctrl+F to the field', () => {
    assert.equal(findCounter({ query: 'docker', total: 272, i: 2 }), '3 of 272');
    assert.equal(findCounter({ query: 'docker', total: 272, i: -1 }), '272 matches');
    assert.equal(findCounter({ query: 'zzz', total: 0 }), 'No match');
    assert.equal(findCounter({ query: '  ', total: 5, i: 1 }), '');
    assert.equal(findStep(-1, 1, 5), 0);
    assert.equal(findStep(-1, -1, 5), 4);
    assert.equal(findStep(4, 1, 5), 0);
    assert.equal(findStep(0, -1, 5), 4);
    assert.equal(findStep(0, 1, 0), -1);
    // Ctrl+F, the words to the program, Enter to the first: test/screens/session.test.mjs.
    const screen = read('screens/session.js');
    assert.match(screen, /return findGo\(sv, event\.shiftKey \? -1 : 1\);/);
    // The place shown as a search hit is: its excerpt and the words marked in the turn.
    assert.match(screen, /sv\.find = \{ cursor: item\.cursor, text: String\(item\.excerpt \?\? ''\)\.replace\(\/\^…\|…\$\/g, ''\), query: fd\.query\.trim\(\) \};/);
});

test('tool calls: a summary the program hides is said as it is, quietly; failed ones alone on a switch', () => {
    assert.deepEqual(callSummary('[content not shown, the file may hold secrets]'), { text: '[content not shown, the file may hold secrets]', quiet: true });
    assert.deepEqual(callSummary('git status'), { text: 'git status', quiet: false });
    const screen = read('screens/session.js');
    assert.match(screen, /\$\{sum\.quiet \? `<span class="faint">\$\{esc\(sum\.text\)\}<\/span>` : `<code class="sv-call-sum">/);
    // "Only failed" sent to the program: test/screens/session.test.mjs.
});

test('changes say in words why a diff is missing or cut and where it came from; “N files changed” is one answer’s two lists', () => {
    assert.deepEqual(changeNotes({ diff: null, withheld: 'sensitive' }), ['No diff kept: the file may hold secrets']);
    assert.deepEqual(changeNotes({ diff: null, withheld: 'generated' }), ['No diff kept: a generated file']);
    assert.deepEqual(changeNotes({ diff: null, withheld: 'limit' }), ['No diff kept: too large to keep']);
    assert.deepEqual(changeNotes({ diff: '@@', truncated: true, outside: true, subagent: 'a1', by_command: true }), ['Only part of the diff is kept', 'Outside the session’s folders', 'By a subagent', 'Written by a command: the git snapshots saw it, no edit call shows it']);
    assert.deepEqual(changeNotes({ diff: '@@' }), []);
    const f = filesFigure({ files: [{}, {}], outside: [{}] });
    assert.deepEqual(f, [{ id: 'files', value: '3', word: 'files changed', title: '3 files changed — 2 in its folders, 1 outside' }]);
    assert.deepEqual(headFigures({ prompts: 1, calls: 1, files: 9 }, null, 1, undefined, { files: [{}], outside: [] }).find((x) => x.id === 'files').value, '1', 'not stats.files');
});

test('an older program: the screens as they were — no order, no Tool calls, the lists from before; the app lets the new methods through', () => {
    const none = () => false;
    assert.deepEqual(modesFor(none).map((m) => m.id), ['conversation', 'prompts', 'changes']);
    assert.deepEqual(modesFor(() => true).map((m) => m.id), SESSION_MODES.map((m) => m.id));
    assert.deepEqual(listParams({ query: 'x', sort: 'started', project: null, agent: 'all', period: 'any' }, new Date(), { fresh: false }), { tree: true });
    const screen = read('screens/session.js');
    assert.match(screen, /if \(!serves\('sessions\.find'\) \|\| !sv\.store\.total\) return '';/);
    assert.match(screen, /if \(r\.result\.turns\.length && !\('prompt' in r\.result\.turns\[0\]\)\) \{\s*pr\.old = true;/);
    for (const m of ['sessions.find', 'sessions.calls', 'sessions.changes', 'privacy.check', 'rules.status']) assert.ok(SERVE_METHODS[m], m);
});
