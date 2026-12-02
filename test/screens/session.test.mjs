// A session's screen, run as the window runs it (test/dom/app.mjs): opened from the list, read from the program by its
// id; its ways to look at it (tool calls, changes, prompts) each asking the program; find in it; back; a failure.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, missing, openApp, raw } from '../dom/app.mjs';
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

test('a session a program started, with no name (step 18): its row and its head say what started it, never blank', async () => {
    const answers = sessionAnswers();
    const nameless = { title: null, title_from: null, first_prompt_title: null, task: { id: 't-1', title: 'Untitled session' }, started_by: { kind: 'program', id: 'p-1', title: 'Nightly checks', cursor: null } };
    const tree = structuredClone(result('sessions.list:tree'));
    tree.sessions = [{ ...result('sessions.get').session, ...nameless, nested: [] }, ...tree.sessions.filter((x) => x.id !== ID())];
    answers['sessions.list'] = paged(tree, 'sessions');
    const get = answers['sessions.get'];
    answers['sessions.get'] = (p) => {
        const r = typeof get === 'function' ? get(p) : get;
        return r?.session ? { ...r, session: { ...r.session, ...nameless } } : r;
    };
    const words = 'Program run of “Nightly checks”';
    const list = await openApp({ answers });
    await list.go('sessions');
    assert.equal(list.text(`.ix-row[data-id="${ID()}"] .what`), words);
    await list.click(`.ix-row[data-id="${ID()}"] .ix-open`);
    assert.equal(list.text('.main h1'), words);
    assert.match(list.$('.main h1').title, /It has no name of its own: named after what started it/);
    list.close();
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

test('Changes of more than a page: Show more brings the next ones after them, each once', async () => {
    const answers = sessionAnswers();
    const one = result('sessions.changes').changes[0];
    const all = Array.from({ length: 150 }, (_, i) => ({ ...one, cursor: i, path: `src/file-${i + 1}.js`, diff: `@@ -1 +1 @@\n-old ${i + 1}\n+new ${i + 1}` }));
    const changes = paged({ session_id: ID(), changes: all }, 'changes');
    answers['sessions.changes'] = (p) => {
        const page = changes(p);
        const end = (p.offset ?? 0) + (page.changes?.length ?? 0);
        return page.changes ? { ...page, next_offset: end < all.length ? end : null } : page;
    };
    const app = await session(answers);
    await mode(app, 'changes');
    const paths = () => app.$$('.sv-changes-whole .p').map((e) => e.textContent).filter((t) => /^src\/file-\d+\.js$/.test(t));
    assert.equal(new Set(paths()).size, 100, 'the first page');
    await app.click('[data-action="sv-changes-more"]');
    const shown = paths();
    assert.equal(new Set(shown).size, 150, 'all of them');
    assert.equal(shown.length, new Set(shown).size, 'none twice');
    assert.equal(app.has('[data-action="sv-changes-more"]'), false, 'nothing more to show');
    app.close();
});

test('Changes the program cannot read: its words in the tab, the rest of the session as it was', async () => {
    const answers = sessionAnswers();
    answers['sessions.changes'] = fail('The index is busy.');
    const app = await session(answers);
    await mode(app, 'changes');
    assert.match(app.text('.sv-mode-panel'), /The index is busy\./);
    await mode(app, 'conversation');
    assert.ok(app.has('[data-action="sv-back"]'));
    app.close();
});

test('back from the confirmation of a send: the list of prompts scrolled where it was', async () => {
    const answers = sessionAnswers();
    // A preview as `keepplain preview --json` gives it (as confirm.test.mjs has it).
    answers.preview = ({ id }) => ({
        session_id: id, agent: 'claude-code', site: 'http://127.0.0.1:9', project: 'project-a', folders: [], repositories: [], prompts: 4, tool_calls: 40, duration: '1 h',
        size: { session: '2.1 MB', trimmed: '900 KB', compressed: '210 KB' }, git: [], code: null, tokens: null, subagents: null, library: null, title: 'A session', fork: null, includes: [], continues: null,
        goes_to: { text: 'your private Builds: only you see the draft', space: 'personal', team: null, keep_private: null, choices: null }, draft_url: null, privacy: { findings: [], paths: 0, words_file: 'privacy.json' }, connected: true,
    });
    answers.discard = {};
    // Prompts enough for the list of them beside the turns.
    const got = answers['sessions.get'];
    answers['sessions.get'] = { ...got, prompts: [0, 5, 10, 15].map((cursor, i) => ({ kind: 'prompt', cursor, n: i + 1, text: `Prompt number ${i + 1}` })) };
    const app = await session(answers);
    const toc = app.$('.sv-toc');
    toc.scrollTop = 260;
    await app.click('[data-action="sv-send"]');
    assert.ok(app.has('[data-action="cancel-confirm"]'), 'the confirmation');
    await app.click('[data-action="cancel-confirm"]');
    assert.ok(app.has('[data-action="sv-back"]'), 'the session again');
    assert.equal(app.$('.sv-toc').scrollTop, 260);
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

test('a session that holds fewer turns than when it was opened: read once to its end, said, Open it again', async () => {
    // sessions.get says 217 turns (as when it was opened); the session read now holds the recorded 40.
    const answers = sessionAnswers();
    answers['sessions.get'] = { ...answers['sessions.get'], total: 217 };
    const app = await session(answers);
    await app.settle(50);
    const reads = app.calls('sessions.turns').length;
    assert.ok(reads <= 2, `the parts asked for: ${reads}, not again and again`);
    assert.match(app.text('.main'), /This session changed since you opened it: it holds fewer turns now\./);
    const opened = app.calls('sessions.get').length;
    await app.click('[data-action="sv-reload"]');
    assert.ok(app.calls('sessions.get').length > opened, 'opened again');
    app.close();
});

/** A subagent its first turn's call started, as the program gives its head (serve.mjs SubagentHead). */
function withSubagent(answers) {
    const got = answers['sessions.get'];
    const turnsOf = answers['sessions.turns'];
    const at = got.session.started ?? 0;
    const head = { id: 'agent-1', parent: null, run: null, label: 'Look around', phase: '', description: 'Look around the code', agentType: 'Explore', model: 'claude-haiku-5-5', background: false, started: at, ended: at + 60_000, status: 'done', task: 'Look around the code', report: 'Found the file', stats: { calls: 2, files: 0, lines: 0 }, usage: null, omitted: null, cut: { task: false, report: false }, cursor: 1, unplaced: false, turn_count: 2, files_outside: 0, report_cursor: null, report_at: null, turns: 3, usd: null };
    answers['sessions.get'] = { ...got, subagents: { subagents: [head], workflows: [] } };
    // Its call: the first tool turn, an Agent call that names it.
    answers['sessions.turns'] = (p, app) => {
        const r = structuredClone(turnsOf(p, app));
        for (const t of r.turns) if (t.cursor === 1) Object.assign(t, { call: 'Agent', text: 'Agent {"description":"Look around the code"}', sub: head.id });
        return r;
    };
    answers['sessions.subagent'] = (p) => ({ session_id: got.session.id, agent: head.id, cursor: 1, task: head.task, report: head.report, from: p.cursor ?? 0, to: 3, total: 3, turns: [{ cursor: 0, role: 'user', text: 'Look around the code', at, flags: [] }, { cursor: 1, role: 'assistant', text: 'The subagent says where the file is', at: at + 1000, flags: [] }, { cursor: 2, role: 'assistant', text: 'Found the file', at: at + 2000, flags: [] }], next_cursor: null, before: null });
    return answers;
}

test('a subagent’s block opened: its conversation asked from its start, and drawn in the block', async () => {
    const app = await session(withSubagent(sessionAnswers()));
    await app.settle(50);
    const block = app.$('details.kt-sa');
    assert.ok(block, 'its block at the call that started it');
    await app.click(block.querySelector('summary'));
    await app.settle(50);
    assert.deepEqual(app.calls('sessions.subagent')[0], { id: ID(), agent: 'agent-1', cursor: 0, limit: app.calls('sessions.subagent')[0].limit });
    assert.match(app.text('details.kt-sa'), /The subagent says where the file is/);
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

/* The owner: "из программы открывалась нужная сессия codex или claude code" — "делай кнопку". */

const LINE = (id) => `Set-Location -LiteralPath 'C:\\work\\shop-site'; & 'C:\\bin\\claude.exe' --resume ${id}`;

test('Continue in Claude Code: the app is asked by the session’s id alone, and opens it; Copy command gives the line', async () => {
    const answers = sessionAnswers();
    answers.resumeWay = raw({ agent: 'claude-code', name: 'Claude Code', folder: 'C:\\work\\shop-site', program: 'C:\\bin\\claude.exe', args: ['--resume', ID()], line: LINE(ID()), open: true, why: null, app: null, first: 'terminal' });
    answers.resume = raw({ ok: true });
    const app = await session(answers);
    // Only the id goes to the app: the program, the folder and the arguments are its own to find.
    assert.deepEqual(app.calls('resumeWay'), [{ id: ID() }]);
    assert.equal(app.text('[data-action="sv-resume"]'), 'Continue in Claude Code');
    assert.match(app.$('[data-action="sv-resume"]').title, /Opens a terminal in C:\\work\\shop-site and runs: /);
    assert.equal(app.$$('.sv-resume-why').length, 0);
    await app.click('[data-action="sv-resume"]');
    assert.deepEqual(app.calls('resume'), [{ id: ID() }]);
    assert.match(app.text('.toasts, .toast, body'), /A terminal opened in C:\\work\\shop-site with Claude Code’s command\. What it says stays in that window\./);
    await app.click('[data-action="sv-resume-copy"]');
    assert.deepEqual(app.clipboard, [LINE(ID())]);
    app.close();
});

test('a session that cannot go on (a subagent’s): no button, no command, and why in words; no way at all: nothing', async () => {
    const answers = sessionAnswers();
    answers.resumeWay = raw({ agent: 'codex', name: 'Codex', folder: null, program: null, args: ['resume', ID()], line: null, open: false, why: 'It is a subagent’s session: it goes on only within the session that started it.', app: null, first: 'terminal' });
    const app = await session(answers);
    assert.equal(app.$$('[data-action="sv-resume"]').length, 0);
    assert.equal(app.$$('[data-action="sv-resume-copy"]').length, 0);
    assert.equal(app.text('.sv-resume-why'), 'It is a subagent’s session: it goes on only within the session that started it.');
    app.close();

    const none = await session();
    assert.equal(none.$$('.sv-resume').length, 0);
    none.close();
});

test('the agent not found here: the command to copy and why; a terminal that would not open is said, not hidden', async () => {
    const answers = sessionAnswers();
    answers.resumeWay = raw({ agent: 'claude-code', name: 'Claude Code', folder: 'C:\\work\\shop-site', program: null, args: ['--resume', ID()], line: LINE(ID()), open: false, why: 'Claude Code was not found on this computer: copy the command to run it where it is.', app: null, first: 'terminal' });
    const app = await session(answers);
    assert.equal(app.$$('[data-action="sv-resume"]').length, 0);
    assert.ok(app.$('[data-action="sv-resume-copy"]'));
    assert.match(app.text('.sv-resume-why'), /Claude Code was not found on this computer/);
    app.close();

    const failing = sessionAnswers();
    failing.resumeWay = raw({ agent: 'claude-code', name: 'Claude Code', folder: 'C:\\work\\shop-site', program: 'C:\\bin\\claude.exe', args: ['--resume', ID()], line: LINE(ID()), open: true, why: null, app: null, first: 'terminal' });
    failing.resume = raw({ ok: false, error: 'spawn EACCES' });
    const other = await session(failing);
    await other.click('[data-action="sv-resume"]');
    assert.match(other.text('.toasts, .toast, body'), /Could not open a terminal: spawn EACCES\. Copy the command instead\./);
    other.close();
});

/* The owner: "Я ждал что откроется нужная сессия в приложении а не в терминале"; "если приложения нет - в терминале";
   the place chosen last: "запоминать". */

const CONVERSATION = 'local_0f3c2a8e-7d1b-4c55-9a7e-2b6f1d9c4e10';

/** A way with the app's conversation and a terminal, its order as main keeps it: $kept.first, changed by each press. */
function bothWays(answers, kept) {
    answers.resumeWay = () => raw({ agent: 'claude-code', name: 'Claude Code', folder: 'C:\\work\\shop-site', program: 'C:\\bin\\claude.exe', args: ['--resume', ID()], line: LINE(ID()), open: true, why: null, app: { name: 'Claude', url: `claude://claude.ai/epitaxy/${CONVERSATION}` }, first: kept.first });
    answers.resumeInApp = () => ((kept.first = 'app'), raw({ ok: true }));
    answers.resume = () => ((kept.first = 'terminal'), raw({ ok: true }));
}
const order = (app) => app.$$('.sv-resume-row button').map((b) => `${b.textContent.trim()}${b.classList.contains('ghost') ? '' : ' (main)'}`);

test('a conversation of the Claude app: Open in Claude first, the terminal beside it, quieter, and why both would write', async () => {
    const answers = sessionAnswers();
    const kept = { first: 'app' };
    bothWays(answers, kept);
    const app = await session(answers);
    assert.deepEqual(order(app), ['Open in Claude (main)', 'In a terminal', 'Copy command']);
    assert.match(app.$('[data-action="sv-resume"]').title, /If it is still open in the Claude app, both would write to it\./);
    await app.click('[data-action="sv-resume-app"]');
    // Only the id goes to the app: the link is made there, of its own checked parts.
    assert.deepEqual(app.calls('resumeInApp'), [{ id: ID() }]);
    assert.match(app.text('.toasts, .toast, body'), /Sent to the Claude app: it shows the conversation, or says why it cannot\./);
    app.close();
});

test('the place used last goes first: the terminal pressed beside the app, it leads; the app pressed again, it leads', async () => {
    const answers = sessionAnswers();
    const kept = { first: 'app' };
    bothWays(answers, kept);
    const app = await session(answers);
    await app.click('[data-action="sv-resume"]');
    await app.settle();
    // The way asked again after the press: main keeps the choice, the head shows it.
    assert.equal(app.calls('resumeWay').length, 2);
    assert.deepEqual(order(app), ['In a terminal (main)', 'Open in Claude', 'Copy command']);
    await app.click('[data-action="sv-resume-app"]');
    await app.settle();
    assert.deepEqual(order(app), ['Open in Claude (main)', 'In a terminal', 'Copy command']);
    app.close();
});

test('no app (not installed, or no conversation in it): the terminal is the one way, said as before', async () => {
    const answers = sessionAnswers();
    answers.resumeWay = raw({ agent: 'claude-code', name: 'Claude Code', folder: 'C:\\work\\shop-site', program: 'C:\\bin\\claude.exe', args: ['--resume', ID()], line: LINE(ID()), open: true, why: null, app: null, first: 'terminal' });
    const app = await session(answers);
    assert.deepEqual(order(app), ['Continue in Claude Code (main)', 'Copy command']);
    assert.equal(app.$$('[data-action="sv-resume-app"]').length, 0);
    assert.doesNotMatch(app.$('[data-action="sv-resume"]').title, /both would write/);
    app.close();
});
