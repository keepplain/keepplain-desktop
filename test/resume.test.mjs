// A session continued in its own agent (src/main/resume.mjs), as the owner asked: "из программы открывалась нужная
// сессия codex или claude code". This program, these arguments, in this folder; no way where it cannot work, and why;
// nothing but a UUID reaches a command.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commandLine, isAppLink, launchPlan, resumeWay } from '../src/main/resume.mjs';
import { resumeFirst, setResumeFirst } from '../src/main/prefs.mjs';

const ID = '676ab013-9b51-4ebc-9ad1-76da5beab226';
const FOLDER = 'C:\\work\\shop-site';
const CLAUDE = 'C:\\Users\\dana\\.local\\bin\\claude.exe';
const CODEX = 'C:\\Users\\dana\\.codex\\plugins\\.plugin-appserver\\codex.exe';
const AGENTS = [{ id: 'claude-code', cli: CLAUDE }, { id: 'codex', cli: CODEX }, { id: 'cursor', cli: 'C:\\bin\\cursor-agent.exe' }];
const here = (...folders) => ({ isDir: (p) => folders.includes(p), platform: 'win32' });
const session = (more = {}) => ({ id: ID, agent: 'claude-code', cwd: FOLDER, started_by: null, ...more });

test('Claude Code: its program as keepplain found it, --resume and the id, started in the session’s folder', () => {
    const way = resumeWay(session(), AGENTS, here(FOLDER));
    assert.equal(way.open, true);
    assert.equal(way.why, null);
    const plan = launchPlan(way, { platform: 'win32', env: { A: '1', SystemRoot: 'C:\\Windows' } });
    // Windows' start opens the console: the agent's stdin, stdout and stderr are that console (resume.mjs says why;
    // the run below shows it). cmd.exe by its full path reads a line of checked values only.
    assert.equal(plan.file, 'C:\\Windows\\System32\\cmd.exe');
    assert.deepEqual(plan.args, ['/d', '/v:off', '/s', '/c', `"start "" /D "${FOLDER}" "${CLAUDE}" --resume ${ID}"`]);
    assert.equal(plan.options.windowsVerbatimArguments, true);
    assert.equal(plan.options.cwd, FOLDER);
    assert.equal(plan.options.shell, undefined);
    assert.deepEqual(plan.options.env, { A: '1', SystemRoot: 'C:\\Windows' });
    // Done when start is: its exit code says whether the window opened.
    assert.equal(plan.wait, true);
});

test('Codex: codex resume and the id, in the session’s folder (the Codex app’s own copy when that is what was found)', () => {
    const way = resumeWay(session({ agent: 'codex' }), AGENTS, here(FOLDER));
    const plan = launchPlan(way, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(plan.args.at(-1), `"start "" /D "${FOLDER}" "${CODEX}" resume ${ID}"`);
    assert.equal(way.name, 'Codex');
});

// The agent in a terminal it can talk in: a console program stands in for it and writes whether its stdin, stdout and
// stderr are a console. It opens a console window for a moment, so it runs only when asked (KEEPPLAIN_TEST_CONSOLE=1,
// on Windows, with the stand-in built: scratchpad fake-agent, KEEPPLAIN_TEST_CONSOLE_AGENT its path).
test('Windows: the agent started this way has a console for its stdin, stdout and stderr', { skip: !(process.platform === 'win32' && process.env.KEEPPLAIN_TEST_CONSOLE === '1' && process.env.KEEPPLAIN_TEST_CONSOLE_AGENT) && 'opens a console window: KEEPPLAIN_TEST_CONSOLE=1' }, async () => {
    const { spawn } = await import('node:child_process');
    const { existsSync, readFileSync, rmSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const agent = process.env.KEEPPLAIN_TEST_CONSOLE_AGENT;
    const log = join(dirname(agent), 'started.txt');
    rmSync(log, { force: true });
    const folder = dirname(agent);
    const plan = launchPlan({ program: agent, folder, args: ['--resume', ID] }, { platform: 'win32', env: process.env });
    const code = await new Promise((resolve, reject) => spawn(plan.file, plan.args, plan.options).once('error', reject).once('exit', resolve));
    assert.equal(code, 0);
    for (let i = 0; i < 100 && !existsSync(log); i++) await new Promise((r) => setTimeout(r, 100));
    const line = readFileSync(log, 'utf8');
    assert.match(line, new RegExp(`args=\\[--resume\\|${ID}\\]`));
    assert.match(line, /stdin=console\tstdout=console\tstderr=console/);
    assert.ok(line.includes(`cwd=${folder}`), line);
});

test('the command to copy: into the folder, then the program by its path; a quote in the folder stays the folder’s', () => {
    const way = resumeWay(session({ cwd: "C:\\work\\dana's site" }), AGENTS, here("C:\\work\\dana's site"));
    assert.equal(way.line, `Set-Location -LiteralPath 'C:\\work\\dana''s site'; & '${CLAUDE}' --resume ${ID}`);
    assert.equal(commandLine({ folder: "/home/dana/it's", program: null, command: 'codex', args: ['resume', ID] }, 'linux'), `cd '/home/dana/it'\\''s' && codex resume ${ID}`);
});

test('a subagent’s session, a file the agent removed, a folder that is gone: no button and no command, and why', () => {
    const sub = resumeWay(session({ agent: 'codex', started_by: { kind: 'subagent', id: 'x' } }), AGENTS, here(FOLDER));
    assert.equal(sub.open, false);
    assert.equal(sub.line, null);
    assert.match(sub.why, /subagent/);

    const gone = resumeWay(session({ source_present: false }), AGENTS, here(FOLDER));
    assert.equal(gone.open, false);
    assert.equal(gone.line, null);
    assert.match(gone.why, /file is no longer on this computer \(Claude Code removed it\)/);

    const moved = resumeWay(session(), AGENTS, here());
    assert.equal(moved.open, false);
    assert.equal(moved.line, null);
    assert.equal(moved.why, `Its folder is no longer on this computer: ${FOLDER}`);

    const nowhere = resumeWay(session({ cwd: null }), AGENTS, here(FOLDER));
    assert.equal(nowhere.line, null);
    assert.match(nowhere.why, /does not know which folder/);
    // None of them can be started.
    for (const way of [sub, gone, moved, nowhere]) assert.ok(launchPlan(way, { platform: 'win32' }).error);
});

test('whether its file is there, unknown to the program (null) or not said (a program before the field): the button stays', () => {
    for (const source_present of [null, undefined, true]) {
        const way = resumeWay(session({ source_present }), AGENTS, here(FOLDER));
        assert.equal(way.open, true, String(source_present));
        assert.equal(way.why, null);
    }
});

test('the agent not found on this computer: no terminal to open, the command to copy, and that said', () => {
    const way = resumeWay(session(), [{ id: 'claude-code', cli: null }], here(FOLDER));
    assert.equal(way.open, false);
    assert.equal(way.line, `Set-Location -LiteralPath '${FOLDER}'; claude --resume ${ID}`);
    assert.match(way.why, /Claude Code was not found on this computer/);
});

test('an agent with no confirmed way (Cursor, Pi, Antigravity): no way at all, no words', () => {
    for (const agent of ['cursor', 'pi', 'antigravity']) assert.equal(resumeWay(session({ agent }), AGENTS, here(FOLDER)), null);
});

test('an id with anything more than a UUID never reaches a command', () => {
    for (const id of [`${ID}" & calc`, `${ID};calc`, `--resume=${ID}`, `${ID}\n`, 'not-a-uuid-at-all', '']) {
        assert.equal(resumeWay(session({ id }), AGENTS, here(FOLDER)), null, JSON.stringify(id));
    }
    // And the launcher refuses arguments it did not make, whoever gives them.
    assert.ok(launchPlan({ program: CLAUDE, folder: FOLDER, args: ['--resume', `${ID}&calc`] }, { platform: 'win32' }).error);
});

test('an agent from npm (.cmd): the same start, in a console of its own; a program or folder cmd.exe would read is refused', () => {
    const cmd = 'C:\\Users\\dana\\AppData\\Roaming\\npm\\codex.cmd';
    const plan = launchPlan({ program: cmd, folder: FOLDER, args: ['resume', ID] }, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(plan.file, 'C:\\Windows\\System32\\cmd.exe');
    assert.deepEqual(plan.args, ['/d', '/v:off', '/s', '/c', `"start "" /D "${FOLDER}" "${cmd}" resume ${ID}"`]);
    assert.equal(plan.options.windowsVerbatimArguments, true);
    for (const [program, folder] of [['C:\\x%PATH%\\codex.cmd', FOLDER], ['C:\\a"b\\claude.exe', FOLDER], [CLAUDE, 'C:\\work\\100%done'], [CLAUDE, 'C:\\work\\a"&calc&"'], [CLAUDE, 'C:\\work\\wow!']]) {
        assert.ok(launchPlan({ program, folder, args: ['resume', ID] }, { platform: 'win32' }).error, `${program} in ${folder}`);
    }
    assert.ok(launchPlan({ program: 'C:\\tools\\codex.ps1', folder: FOLDER, args: ['resume', ID] }, { platform: 'win32' }).error);
});

test('macOS and Linux (by the code, not run there): Terminal with the quoted line; the first terminal found, given each argument apart', () => {
    const mac = launchPlan({ program: '/usr/local/bin/claude', folder: '/Users/dana/shop "site"', args: ['--resume', ID] }, { platform: 'darwin' });
    assert.equal(mac.file, '/usr/bin/osascript');
    assert.match(mac.args[1], new RegExp(`do script "cd '/Users/dana/shop \\\\"site\\\\"' && '/usr/local/bin/claude' --resume ${ID}"`));
    const linux = launchPlan({ program: '/usr/bin/codex', folder: '/home/dana/site', args: ['resume', ID] }, { platform: 'linux', find: (n) => (n === 'konsole' ? '/usr/bin/konsole' : null) });
    assert.deepEqual([linux.file, ...linux.args], ['/usr/bin/konsole', '-e', '/usr/bin/codex', 'resume', ID]);
    assert.equal(linux.options.cwd, '/home/dana/site');
    assert.match(launchPlan({ program: '/usr/bin/codex', folder: '/home/dana/site', args: ['resume', ID] }, { platform: 'linux' }).error, /No terminal/);
});

/* In the agent's own app (the owner: "Я ждал что откроется нужная сессия в приложении"), the terminal beside it. */

const CONVERSATION = 'local_0f3c2a8e-7d1b-4c55-9a7e-2b6f1d9c4e10';
const apps = (...schemes) => ({ ...here(FOLDER), hasHandler: (s) => schemes.includes(s) });

test('the Claude app: its conversation’s link, first; the terminal still there', () => {
    const way = resumeWay(session({ app_conversation: CONVERSATION }), AGENTS, apps('claude:'));
    assert.deepEqual(way.app, { name: 'Claude', url: `claude://claude.ai/epitaxy/${CONVERSATION}` });
    assert.equal(way.first, 'app');
    assert.equal(way.open, true);
    assert.ok(isAppLink(way.app.url));
});

test('the Codex app: codex://threads/<id>, only for a thread begun in the app', () => {
    const way = resumeWay(session({ agent: 'codex', started_in: 'app' }), AGENTS, apps('codex:'));
    assert.deepEqual(way.app, { name: 'Codex', url: `codex://threads/${ID}` });
    assert.equal(way.first, 'app');
    for (const started_in of ['ide', 'cli', 'exec', null, undefined, 'App']) assert.equal(resumeWay(session({ agent: 'codex', started_in }), AGENTS, apps('codex:')).app, null, String(started_in));
    // A Codex subagent carries its parent's "app": not in the app, nor in a terminal.
    const sub = resumeWay(session({ agent: 'codex', started_in: 'app', started_by: { kind: 'subagent' } }), AGENTS, apps('codex:'));
    assert.equal(sub.app, null);
    assert.equal(sub.open, false);
});

test('no app link: the app not installed, no conversation in it, or a conversation id of another kind; the terminal leads', () => {
    assert.equal(resumeWay(session({ app_conversation: CONVERSATION }), AGENTS, apps()).app, null);
    // The other agent's app does not count.
    assert.equal(resumeWay(session({ app_conversation: CONVERSATION }), AGENTS, apps('codex:')).app, null);
    for (const app_conversation of [undefined, null, '', 'local_x', `${CONVERSATION}/../settings`, `${CONVERSATION}?x=1`, `task_${CONVERSATION.slice(6)}`, CONVERSATION.slice(6), `local_${ID}&x`]) {
        const way = resumeWay(session({ app_conversation }), AGENTS, apps('claude:', 'codex:'));
        assert.equal(way.app, null, String(app_conversation));
        assert.equal(way.first, 'terminal');
    }
});

test('a subagent’s session or a removed file: not in the app either', () => {
    for (const more of [{ started_by: { kind: 'subagent' } }, { source_present: false }]) {
        const way = resumeWay(session({ app_conversation: CONVERSATION, ...more }), AGENTS, apps('claude:'));
        assert.equal(way.app, null);
        assert.ok(way.why);
    }
    // A folder gone: the conversation is still the app's to show; the terminal has nowhere to start.
    const moved = resumeWay(session({ app_conversation: CONVERSATION }), AGENTS, { isDir: () => false, hasHandler: () => true, platform: 'win32' });
    assert.equal(moved.open, false);
    assert.equal(moved.first, 'app');
    assert.equal(moved.why, null);
});

test('the place kept for the agent goes first where it has both; a kept place it does not have offers nothing of it', () => {
    const both = { app_conversation: CONVERSATION };
    assert.equal(resumeWay(session(both), AGENTS, { ...apps('claude:'), first: { 'claude-code': 'terminal' } }).first, 'terminal');
    // Kept per agent: Codex's does not move Claude Code's.
    assert.equal(resumeWay(session(both), AGENTS, { ...apps('claude:'), first: { codex: 'terminal' } }).first, 'app');
    // The terminal kept, but no program to open it with: the app leads, nothing for a terminal is offered.
    const noProgram = resumeWay(session(both), [], { ...apps('claude:'), first: { 'claude-code': 'terminal' } });
    assert.equal(noProgram.first, 'app');
    assert.equal(noProgram.open, false);
    // The app kept, but no app: the terminal, and no app's button.
    const noApp = resumeWay(session(both), AGENTS, { ...apps(), first: { 'claude-code': 'app' } });
    assert.equal(noApp.first, 'terminal');
    assert.equal(noApp.app, null);
});

test('what is kept: by agent, across the app’s runs (settings.json read again), only app or terminal', () => {
    let file = {};
    const store = { read: () => structuredClone(file), write: (patch) => (file = { ...file, ...patch }) };
    assert.deepEqual(resumeFirst(store.read), {});
    setResumeFirst('claude-code', 'terminal', store);
    setResumeFirst('codex', 'app', store);
    // A new run reads the file as written.
    const again = JSON.parse(JSON.stringify(file));
    assert.deepEqual(resumeFirst(() => again), { 'claude-code': 'terminal', codex: 'app' });
    assert.equal(setResumeFirst('claude-code', 'browser', store), null);
    assert.equal(setResumeFirst('../x', 'app', store), null);
    assert.deepEqual(resumeFirst(() => ({ resumeFirst: { 'claude-code': 'browser', codex: 'terminal' } })), { codex: 'terminal' });
});

test('the only links opened for this: those two forms, a strict id; any other scheme, path or extra character, none', () => {
    assert.ok(isAppLink(`claude://claude.ai/epitaxy/${CONVERSATION}`));
    assert.ok(isAppLink(`codex://threads/${ID}`));
    for (const url of [
        `https://claude.ai/epitaxy/${CONVERSATION}`, `claude://evil.example/epitaxy/${CONVERSATION}`, `claude://claude.ai/epitaxy/${CONVERSATION}?prompt=x`,
        `claude://claude.ai/epitaxy/${CONVERSATION}/x`, `claude://claude.ai/settings`, `codex://threads/${ID}?prompt=x`, `codex://threads/new`,
        `codex://settings`, `file:///C:/Windows/System32/calc.exe`, `codex://threads/${ID}#x`, null, '',
    ]) assert.equal(isAppLink(url), false, String(url));
});
