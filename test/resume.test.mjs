// A session continued in its own agent (src/main/resume.mjs), as the owner asked: "из программы открывалась нужная
// сессия codex или claude code". This program, these arguments, in this folder; no way where it cannot work, and why;
// nothing but a UUID reaches a command.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commandLine, isAppLink, launchPlan, resumeWay, toldCommand } from '../src/main/resume.mjs';
import { resumeFirst, setResumeFirst } from '../src/main/prefs.mjs';

const ID = '676ab013-9b51-4ebc-9ad1-76da5beab226';
const FOLDER = 'C:\\work\\shop-site';
const CLAUDE = 'C:\\Users\\dana\\.local\\bin\\claude.exe';
const CODEX = 'C:\\Users\\dana\\.codex\\plugins\\.plugin-appserver\\codex.exe';
const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
// As keepplain's status gives them from step 22: cli the program for plugins, resume the command for a terminal
// (Codex's own copy from its app: --no-daemon).
const AGENTS = [
    { id: 'claude-code', cli: CLAUDE, resume: [CLAUDE, '--resume', '{session}'] },
    { id: 'codex', cli: CODEX, resume: [CODEX, 'resume', '--no-daemon', '{session}'] },
    { id: 'cursor', cli: 'C:\\bin\\cursor-agent.exe', resume: null },
];
const here = (...folders) => ({ isDir: (p) => folders.includes(p), platform: 'win32' });
const session = (more = {}) => ({ id: ID, agent: 'claude-code', cwd: FOLDER, started_by: null, ...more });

test('Claude Code: its program as keepplain found it, --resume and the id, started in the session’s folder', () => {
    const way = resumeWay(session(), AGENTS, here(FOLDER));
    assert.equal(way.open, true);
    assert.equal(way.why, null);
    const plan = launchPlan(way, { platform: 'win32', env: { A: '1', SystemRoot: 'C:\\Windows' } });
    // Windows' start opens the console: the agent's stdin, stdout and stderr are that console (resume.mjs says why;
    // the run below shows it). What start opens is PowerShell that stays (-NoExit), running the line Copy command
    // gives: the window outlives the agent. cmd.exe by its full path reads a line of checked values only.
    assert.equal(plan.file, 'C:\\Windows\\System32\\cmd.exe');
    assert.deepEqual(plan.args, ['/d', '/v:off', '/s', '/c', `"start "" /D "${FOLDER}" "${PS}" -NoLogo -NoExit -Command "${way.line}""`]);
    assert.equal(way.line, `Set-Location -LiteralPath '${FOLDER}'; & '${CLAUDE}' --resume ${ID}`);
    assert.equal(plan.options.windowsVerbatimArguments, true);
    assert.equal(plan.options.cwd, FOLDER);
    assert.equal(plan.options.shell, undefined);
    assert.deepEqual(plan.options.env, { A: '1', SystemRoot: 'C:\\Windows' });
    // Done when start is: its exit code says whether the window opened.
    assert.equal(plan.wait, true);
});

test('Codex: the command keepplain gives, the id in its place (its app’s own copy: resume --no-daemon), in the session’s folder', () => {
    const way = resumeWay(session({ agent: 'codex' }), AGENTS, here(FOLDER));
    assert.deepEqual([way.program, ...way.args], [CODEX, 'resume', '--no-daemon', ID]);
    assert.equal(way.line, `Set-Location -LiteralPath '${FOLDER}'; & '${CODEX}' resume --no-daemon ${ID}`);
    const plan = launchPlan(way, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(plan.args.at(-1), `"start "" /D "${FOLDER}" "${PS}" -NoLogo -NoExit -Command "Set-Location -LiteralPath '${FOLDER}'; & '${CODEX}' resume --no-daemon ${ID}""`);
    assert.equal(way.name, 'Codex');
    // The command is keepplain's, not cli (the program for plugins): a Codex in PATH, without the flag.
    const inPath = resumeWay(session({ agent: 'codex' }), [{ id: 'codex', cli: CODEX, resume: ['C:\\tools\\codex.exe', 'resume', '{session}'] }], here(FOLDER));
    assert.deepEqual([inPath.program, ...inPath.args], ['C:\\tools\\codex.exe', 'resume', ID]);
});

test('no program of the agent for a terminal (false), or keepplain does not know (null, not said): no terminal, no command; the app still', () => {
    const none = resumeWay(session({ agent: 'codex', started_in: 'app' }), [{ id: 'codex', cli: CODEX, resume: false }], { ...here(FOLDER), hasHandler: (s) => s === 'codex:' });
    assert.equal(none.open, false);
    assert.equal(none.line, null);
    assert.equal(none.program, null);
    assert.deepEqual(none.app, { name: 'Codex', url: `codex://threads/${ID}` });
    assert.equal(none.first, 'app');
    const noneAlone = resumeWay(session({ agent: 'codex' }), [{ id: 'codex', cli: CODEX, resume: false }], here(FOLDER));
    assert.equal(noneAlone.why, 'No program of Codex on this computer can continue it in a terminal.');
    for (const agents of [[{ id: 'claude-code', cli: CLAUDE, resume: null }], [{ id: 'codex', cli: CODEX, resume: null }], []]) {
        const way = resumeWay(session({ agent: agents[0]?.id ?? 'claude-code' }), agents, here(FOLDER));
        assert.equal(way.open, false, JSON.stringify(agents));
        assert.equal(way.line, null);
        assert.equal(way.why, 'KeepPlain does not know how to continue it in a terminal on this computer.');
    }
});

test('a command keepplain gives is taken only as this app would make it: else no terminal and no command', () => {
    for (const resume of [
        ['claude.exe', '--resume', '{session}'], // not by its full path
        [CLAUDE, '--resume'], // no place for the id
        [CLAUDE, '{session}', '{session}'], // two
        [CLAUDE, '--resume', '{session}', '--x=1'], // an argument of another kind
        [CLAUDE, '--resume', '{session}', 'a b'],
        [CLAUDE, '--resume', '{session}', '&calc'],
        [CLAUDE, '--resume', 7, '{session}'],
        [CLAUDE],
        `${CLAUDE} --resume {session}`,
        { 0: CLAUDE },
        true,
    ]) {
        const way = resumeWay(session(), [{ id: 'claude-code', cli: CLAUDE, resume }], here(FOLDER));
        assert.equal(way.open, false, JSON.stringify(resume));
        assert.equal(way.line, null, JSON.stringify(resume));
        assert.equal(toldCommand(resume, ID), null, JSON.stringify(resume));
    }
    assert.equal(toldCommand([CLAUDE, '--resume', '{session}'], 'not-a-uuid'), null);
    assert.equal(toldCommand(false, ID), false);
});

test('a program before step 22 (no resume field): its cli and the arguments the app knows, as before', () => {
    const way = resumeWay(session({ agent: 'codex' }), [{ id: 'codex', cli: CODEX }], here(FOLDER));
    assert.deepEqual([way.program, ...way.args], [CODEX, 'resume', ID]);
    assert.equal(way.open, true);
    // Not found by it: the command by the agent's name, to copy.
    const notFound = resumeWay(session(), [{ id: 'claude-code', cli: null }], here(FOLDER));
    assert.equal(notFound.open, false);
    assert.equal(notFound.line, `Set-Location -LiteralPath '${FOLDER}'; claude --resume ${ID}`);
    assert.match(notFound.why, /Claude Code was not found on this computer/);
});

// The agent in a terminal it can talk in, and the window still there when it has ended: a console program stands in
// for it, writes whether its stdin, stdout and stderr are a console, prints a line and ends with 1 (an agent that
// could not go on). The window shows on the screen for a few seconds and is then closed by pid (the shell holding it,
// and any terminal host started for it), so it runs only when asked (KEEPPLAIN_TEST_CONSOLE=1, on Windows, with the
// stand-in built: scratchpad fake-console, KEEPPLAIN_TEST_CONSOLE_AGENT its path).
test('Windows: the agent has a console for its stdin, stdout and stderr, and the window stays after it ended with 1', { skip: !(process.platform === 'win32' && process.env.KEEPPLAIN_TEST_CONSOLE === '1' && process.env.KEEPPLAIN_TEST_CONSOLE_AGENT) && 'opens a console window: KEEPPLAIN_TEST_CONSOLE=1' }, async () => {
    const { execFileSync, spawn } = await import('node:child_process');
    const { existsSync, readFileSync, rmSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const ps = (script, env = {}) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `${script}; exit 0`], { encoding: 'utf8', env: { ...process.env, ...env } }).trim().split(/\r?\n/).filter(Boolean);
    const hosts = () => new Set(ps("Get-Process WindowsTerminal,OpenConsole -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }"));
    const agent = process.env.KEEPPLAIN_TEST_CONSOLE_AGENT;
    const log = join(dirname(agent), 'started.txt');
    rmSync(log, { force: true });
    const folder = dirname(agent);
    const before = hosts();
    const plan = launchPlan({ program: agent, folder, args: ['--resume', ID] }, { platform: 'win32', env: process.env });
    const code = await new Promise((resolve, reject) => spawn(plan.file, plan.args, plan.options).once('error', reject).once('exit', resolve));
    let holders = [];
    try {
        assert.equal(code, 0);
        for (let i = 0; i < 150 && !existsSync(log); i++) await new Promise((r) => setTimeout(r, 100));
        // The agent has ended (with 1); seconds later the shell that ran it still holds the window (found first, so a
        // failing check below still closes it).
        await new Promise((r) => setTimeout(r, 2500));
        holders = ps("Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -like '*-NoExit*' -and $_.CommandLine.Contains($env:NEEDLE) } | ForEach-Object { $_.ProcessId }", { NEEDLE: agent.replace(/'/g, "''") });
        const line = readFileSync(log, 'utf8');
        assert.match(line, new RegExp(`args=\\[--resume\\|${ID}\\]`));
        assert.match(line, /stdin=console\tstdout=console\tstderr=console/);
        assert.ok(line.includes(`cwd=${folder}`), line);
        assert.equal(holders.length, 1, 'the shell holding the window');
        assert.ok(line.includes(`parent=${holders[0]}`), `the agent ran in that shell: ${line}`);
    } finally {
        // Closed by pid; a host that ended with the shell in the meantime is already closed.
        const close = (pid, tree) => {
            try {
                execFileSync('taskkill', ['/pid', pid, ...(tree ? ['/t'] : []), '/f'], { stdio: 'ignore' });
            } catch {}
        };
        for (const pid of holders) close(pid, true);
        await new Promise((r) => setTimeout(r, 800));
        for (const pid of hosts()) if (!before.has(pid)) close(pid, false);
    }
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

test('Cursor, Antigravity (no confirmed way): no button and no words, whatever keepplain says of them', () => {
    // Not even "KeepPlain does not know how…": that is for agents that can have a way; here it would stand under
    // every session of theirs.
    for (const agent of ['cursor', 'antigravity']) {
        for (const resume of [null, false, undefined, ['C:\\bin\\agent.exe', '--resume', '{session}']]) {
            const agents = [{ id: agent, cli: 'C:\\bin\\agent.exe', ...(resume === undefined ? {} : { resume }) }];
            assert.equal(resumeWay(session({ agent }), agents, { ...here(FOLDER), hasHandler: () => true }), null, `${agent} ${JSON.stringify(resume)}`);
        }
        assert.equal(resumeWay(session({ agent }), [], here(FOLDER)), null);
    }
});

// Pi: `pi --session <uuid>` in the session's folder (app-resume-others.md: its help, resolveSessionPath, a run in a
// sandbox). The command is keepplain's alone; from another folder Pi asks whether to fork the session there.
const PI = 'C:\\nvm4w\\nodejs\\pi.cmd';
const PI_AGENT = { id: 'pi', cli: PI, resume: [PI, '--session', '{session}'] };

test('Pi: keepplain’s command, the id in its place, started in the session’s folder; no app', () => {
    const way = resumeWay(session({ agent: 'pi' }), [PI_AGENT], { ...here(FOLDER), hasHandler: () => true });
    assert.equal(way.name, 'Pi');
    assert.deepEqual([way.program, ...way.args], [PI, '--session', ID]);
    assert.equal(way.open, true);
    assert.equal(way.app, null);
    assert.equal(way.first, 'terminal');
    assert.equal(way.line, `Set-Location -LiteralPath '${FOLDER}'; & '${PI}' --session ${ID}`);
    const plan = launchPlan(way, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(plan.options.cwd, FOLDER);
    assert.equal(plan.args.at(-1), `"start "" /D "${FOLDER}" "${PS}" -NoLogo -NoExit -Command "${way.line}""`);
});

test('Pi without its folder (unknown, not a full path, gone): no button and no command', () => {
    for (const [cwd, dirs] of [[null, [FOLDER]], [undefined, [FOLDER]], ['shop-site', ['shop-site']], [FOLDER, []]]) {
        const way = resumeWay(session({ agent: 'pi', cwd }), [PI_AGENT], here(...dirs));
        assert.equal(way.open, false, String(cwd));
        assert.equal(way.line, null, String(cwd));
        assert.equal(way.program, null);
        assert.ok(launchPlan(way, { platform: 'win32' }).error);
    }
});

test('Pi with no command from keepplain (none on this computer, not known, a program before step 22): no button and no command', () => {
    const none = resumeWay(session({ agent: 'pi' }), [{ id: 'pi', cli: PI, resume: false }], here(FOLDER));
    assert.equal(none.why, 'No program of Pi on this computer can continue it in a terminal.');
    // Before step 22 there was no way for Pi: its cli is not taken for one.
    for (const agents of [[{ id: 'pi', cli: PI, resume: null }], [{ id: 'pi', cli: PI }], []]) {
        const way = resumeWay(session({ agent: 'pi' }), agents, here(FOLDER));
        assert.equal(way.open, false, JSON.stringify(agents));
        assert.equal(way.line, null, JSON.stringify(agents));
        assert.equal(way.program, null);
        assert.equal(way.why, 'KeepPlain does not know how to continue it in a terminal on this computer.');
    }
    assert.equal(none.open, false);
    assert.equal(none.line, null);
});

test('an id with anything more than a UUID never reaches a command', () => {
    for (const id of [`${ID}" & calc`, `${ID};calc`, `--resume=${ID}`, `${ID}\n`, 'not-a-uuid-at-all', '']) {
        assert.equal(resumeWay(session({ id }), AGENTS, here(FOLDER)), null, JSON.stringify(id));
    }
    // And the launcher refuses arguments it did not make, whoever gives them.
    assert.ok(launchPlan({ program: CLAUDE, folder: FOLDER, args: ['--resume', `${ID}&calc`] }, { platform: 'win32' }).error);
});

test('an agent from npm (.cmd): the same PowerShell that stays; " % or a line break in a program or folder is refused, the rest is read as itself', () => {
    const cmd = 'C:\\Users\\dana\\AppData\\Roaming\\npm\\codex.cmd';
    const plan = launchPlan({ program: cmd, folder: FOLDER, args: ['resume', ID] }, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(plan.file, 'C:\\Windows\\System32\\cmd.exe');
    assert.deepEqual(plan.args, ['/d', '/v:off', '/s', '/c', `"start "" /D "${FOLDER}" "${PS}" -NoLogo -NoExit -Command "Set-Location -LiteralPath '${FOLDER}'; & '${cmd}' resume ${ID}""`]);
    assert.equal(plan.options.windowsVerbatimArguments, true);
    // cmd.exe reads " and % even inside quotes: refused.
    for (const [program, folder] of [['C:\\x%PATH%\\codex.cmd', FOLDER], ['C:\\a"b\\claude.exe', FOLDER], [CLAUDE, 'C:\\work\\100%done'], [CLAUDE, 'C:\\work\\a"&calc&"'], [CLAUDE, 'C:\\work\\a\r\nb']]) {
        assert.ok(launchPlan({ program, folder, args: ['resume', ID] }, { platform: 'win32' }).error, `${program} in ${folder}`);
    }
    assert.ok(launchPlan({ program: 'C:\\tools\\codex.ps1', folder: FOLDER, args: ['resume', ID] }, { platform: 'win32' }).error);
    // Inside its quotes (and with /v:off) cmd.exe reads ! ^ & ( ) as themselves; in PowerShell's literal strings each
    // quote, ' or ’, is doubled (run: a folder "odd (x86) & ^co! it's" started the stand-in there).
    const odd = launchPlan({ program: 'C:\\Program Files (x86)\\a&b\\claude.exe', folder: 'C:\\work\\dana’s ^site! $(x)', args: ['--resume', ID] }, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } });
    assert.equal(odd.args.at(-1), `"start "" /D "C:\\work\\dana’s ^site! $(x)" "${PS}" -NoLogo -NoExit -Command "Set-Location -LiteralPath 'C:\\work\\dana’’s ^site! $(x)'; & 'C:\\Program Files (x86)\\a&b\\claude.exe' --resume ${ID}""`);
});

test('macOS and Linux (by the code, not run there): Terminal with the quoted line; the first terminal found, a shell that runs the agent and stays', () => {
    const mac = launchPlan({ program: '/usr/local/bin/claude', folder: '/Users/dana/shop "site"', args: ['--resume', ID] }, { platform: 'darwin' });
    assert.equal(mac.file, '/usr/bin/osascript');
    assert.match(mac.args[1], new RegExp(`do script "cd '/Users/dana/shop \\\\"site\\\\"' && '/usr/local/bin/claude' --resume ${ID}"`));
    // A terminal given a program closes with it: the program given is /bin/sh, which runs the agent and then the
    // person's shell; the folder, the program and the id are its arguments, never words of its script.
    const linux = launchPlan({ program: "/home/dana/bin/it's codex", folder: '/home/dana/site; rm -rf x', args: ['resume', ID] }, { platform: 'linux', find: (n) => (n === 'konsole' ? '/usr/bin/konsole' : null) });
    assert.deepEqual([linux.file, ...linux.args], ['/usr/bin/konsole', '-e', '/bin/sh', '-c', 'cd -- "$1" && shift && "$@"; exec "${SHELL:-/bin/sh}"', 'sh', '/home/dana/site; rm -rf x', "/home/dana/bin/it's codex", 'resume', ID]);
    assert.equal(launchPlan({ program: '/usr/bin/codex', folder: '/home/dana/site', args: ['resume', ID] }, { platform: 'linux', find: (n) => (n === 'gnome-terminal' ? '/usr/bin/gnome-terminal' : null) }).args.slice(0, 3).join(' '), '-- /bin/sh -c');
    assert.equal(linux.options.cwd, '/home/dana/site; rm -rf x');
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
