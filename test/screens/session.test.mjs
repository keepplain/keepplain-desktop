// A session's screen, run as the window runs it (test/dom/app.mjs): opened from the list, read from the program by its
// id; its ways to look at it (tool calls, changes, prompts) each asking the program; find in it; back; a failure.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, missing, openApp } from '../dom/app.mjs';
import { paged, result, typicalAnswers } from '../dom/answers.mjs';
import { bestTitle } from '../../src/renderer/sessions-view.js';

/** The recorded session (sessions.get and its parts are of it), first in the list of Sessions. */
function sessionAnswers() {
    const answers = typicalAnswers();
    const got = result('sessions.get');
    const tree = structuredClone(result('sessions.list:tree'));
    tree.sessions = [{ ...got.session, nested: [] }, ...tree.sessions.filter((x) => x.id !== got.session.id)];
    answers['sessions.list'] = paged(tree, 'sessions');
    return answers;
}

const ID = () => result('sessions.get').session.id;

async function session(answers = sessionAnswers()) {
    const app = await openApp({ answers });
    await app.go('sessions');
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    return app;
}

const mode = (app, id) => app.click(`[data-action="sv-mode"][data-mode="${id}"]`);

test('one count of files: its row in Sessions and its head say the same number, in its folders and outside (finding 5)', async () => {
    const answers = sessionAnswers();
    const { files, outside } = result('sessions.files');
    // The program's row (schema 24): files_changed in its folders, files_outside outside them, as sessions.files lists them.
    const tree = structuredClone(result('sessions.list:tree'));
    tree.sessions = [{ ...result('sessions.get').session, files_changed: files.length, files_outside: outside.length, nested: [] }, ...tree.sessions.filter((x) => x.id !== ID())];
    answers['sessions.list'] = paged(tree, 'sessions');
    const all = files.length + outside.length;
    const title = `${all} files changed — ${files.length} in its folders, ${outside.length} outside`;
    const app = await openApp({ answers });
    await app.go('sessions');
    const cell = app.$$(`.ix-row[data-id="${ID()}"] .meta > span`).find((e) => /files? changed/.test(e.textContent));
    assert.equal(cell.textContent, `${all} files changed`);
    assert.match(cell.title, new RegExp(`^${title}`));
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    const head = app.$('.sv-files-btn');
    assert.match(app.text(head), new RegExp(`^${all} files changed`));
    assert.equal(head.title, title);
    app.close();
});

test('a session opens from the list: read by its id, its name and its turns', async () => {
    const app = await session();
    assert.deepEqual(app.calls('sessions.get')[0], { id: ID() });
    assert.ok(app.calls('sessions.turns').some((p) => p.id === ID()), 'its turns read');
    assert.match(app.text('.main'), new RegExp(bestTitle(result('sessions.get').session).text.slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(app.screen(), 'sessions');
    app.close();
});

test('Tool calls: asked of the program for this session, each drawn; Only failed asks for the failed ones', async () => {
    const app = await session();
    await mode(app, 'calls');
    const ask = app.calls('sessions.calls').at(-1);
    assert.equal(ask.id, ID());
    assert.equal(ask.failed, undefined);
    assert.ok(app.$$('.main [class*="call"]').length > 0, 'calls drawn');
    await app.choose('[data-action="sv-calls-failed"]', true);
    assert.equal(app.calls('sessions.calls').at(-1).failed, true);
    app.close();
});

test('Changes and Prompts: each from the program, for this session', async () => {
    const app = await session();
    await mode(app, 'changes');
    assert.equal(app.calls('sessions.changes').at(-1).id, ID());
    await mode(app, 'prompts');
    const prompts = app.calls('sessions.turns').at(-1);
    assert.equal(prompts.id, ID());
    assert.equal(prompts.kind, 'prompt');
    app.close();
});

test('Find: Ctrl+F to the field, the words to the program, Enter to the first match', async () => {
    const app = await session();
    await app.key('f', { ctrl: true });
    assert.equal(app.document.activeElement?.id, 'sv-find');
    await app.type('#sv-find', 'test', { wait: 400 });
    const ask = app.calls('sessions.find').at(-1);
    assert.equal(ask.id, ID());
    assert.equal(ask.query, 'test');
    await app.key('Enter', { target: '#sv-find' });
    const total = typicalAnswers()['sessions.find'].total;
    assert.match(app.text('.main'), new RegExp(`1 of ${total}`));
    // Shift+Enter from the first goes round to the last.
    await app.key('Enter', { target: '#sv-find', shift: true });
    assert.match(app.text('.main'), new RegExp(`${total} of ${total}`));
    app.close();
});

test('Go to turn takes a number only, and Enter goes there (finding 14)', async () => {
    const app = await session();
    await app.type('#sv-goto', 'jkg?12x');
    assert.equal(app.$('#sv-goto').value, '12');
    app.clearLog();
    await app.key('Enter', { target: '#sv-goto' });
    assert.equal(app.$('#sv-goto').value, '', 'taken: the field empties');
    app.close();
});

test('Back, and Escape, return to the list', async () => {
    const app = await session();
    await app.click('[data-action="sv-back"]');
    assert.ok(app.has('.ix-row'), 'the list of Sessions');
    await app.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    await app.key('Escape', { target: app.document.body });
    assert.ok(app.has('.ix-row'));
    app.close();
});

test('a session the index does not have: said, nothing breaks; a failure: its words', async () => {
    const answers = sessionAnswers();
    answers['sessions.get'] = fail('No such session.', -32002);
    const app = await session(answers);
    assert.match(app.text('.main'), /not in|no longer|not found|isn’t/i);
    app.close();
    const failing = sessionAnswers();
    failing['sessions.get'] = fail('The index could not be read.');
    const app2 = await session(failing);
    assert.match(app2.text('.main'), /The index could not be read\./);
    app2.close();
});

test('an older program: no Tool calls to look at, the rest as before', async () => {
    const answers = sessionAnswers();
    const hello = result('serve.hello');
    answers['serve.hello'] = { ...hello, methods: hello.methods.filter((m) => !['sessions.calls', 'sessions.find', 'sessions.changes'].includes(m)) };
    answers['sessions.calls'] = missing();
    const app = await session(answers);
    assert.equal(app.has('[data-action="sv-mode"][data-mode="calls"]'), false);
    assert.ok(app.has('[data-action="sv-mode"][data-mode="conversation"]'));
    app.close();
});

test('tool calls with subagents: the head and the tab say the same two numbers, each where it belongs (finding 7)', async () => {
    const answers = sessionAnswers();
    const got = answers['sessions.get'];
    answers['sessions.get'] = { ...got, stats: { ...got.stats, calls: 920, subagent_calls: 7, subagents: 2 } };
    answers['sessions.calls'] = { ...result('sessions.calls'), calls: 913, failed: 9, next_cursor: null };
    const app = await session(answers);
    const head = app.text(app.$$('.sv-fig').find((f) => /tool call/.test(f.textContent)));
    assert.equal(head, '920 tool calls (913 of its own, 7 by subagents)');
    await mode(app, 'calls');
    assert.match(app.text('.sv-mode-head'), /^913 tool calls of its own, 9 failed\. 7 more by its subagents, in their blocks in the conversation\./);
    app.close();
});

test('tool calls without subagents: one number, no note', async () => {
    const answers = sessionAnswers();
    const got = answers['sessions.get'];
    answers['sessions.get'] = { ...got, stats: { ...got.stats, calls: 913, subagent_calls: 0 } };
    answers['sessions.calls'] = { ...result('sessions.calls'), calls: 913, failed: 9, next_cursor: null };
    const app = await session(answers);
    assert.equal(app.text(app.$$('.sv-fig').find((f) => /tool call/.test(f.textContent))), '913 tool calls');
    await mode(app, 'calls');
    assert.match(app.text('.sv-mode-head'), /^913 tool calls, 9 failed\. Open one/);
    app.close();
});
