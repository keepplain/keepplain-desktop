/**
 * A session of the index continued in its own agent: a terminal in the session's folder that runs the agent's resume
 * command, or the command to copy for a terminal of the person's own. No Electron here: the tests drive it.
 *
 * Only where the way is known (notes: app-resume.md, with the sources):
 *   - Claude Code: `claude --resume <id>` (its --help; code.claude.com/docs/en/sessions: it finds the session from any
 *     folder, but works in the folder it is started in, so it is started in the session's own);
 *   - Codex: `codex resume <id>` (`codex resume --help` of codex-cli 0.171: "Session id (UUID) or session name"; it asks
 *     which folder when the session's differs from the current one, so it is started in the session's own).
 * Cursor, Pi, Antigravity: no confirmed way, no button.
 *
 * Nothing goes through a shell line built of the session's words: the id is a UUID or nothing, the folder is the spawn's
 * cwd, the program is the path keepplain found it at (status: agents[].cli), each argument apart. Where a system has
 * no other way to open a terminal the agent can talk in (Windows' start, macOS's Terminal: launchPlan says why), the
 * line is built of those checked values, each quoted for it, and refused where quoting could not hold.
 */
import { delimiter, join } from 'node:path';

/** The agents with a confirmed way, and that way's arguments. */
export const RESUME = {
    'claude-code': { name: 'Claude Code', command: 'claude', args: (id) => ['--resume', id] },
    codex: { name: 'Codex', command: 'codex', args: (id) => ['resume', id] },
};

/** Both agents name their sessions by a UUID; anything else never reaches a command. */
export const SESSION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A path from the root: C:\…, \\server\…, or /…. */
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;

/** PowerShell's literal string: '' for each '. */
const psQuote = (text) => `'${text.replace(/'/g, "''")}'`;
/** A POSIX shell's literal string: '\'' for each '. */
const shQuote = (text) => `'${text.replace(/'/g, `'\\''`)}'`;

/**
 * The line a person pastes into a terminal of their own: into the folder, then the agent. The program by its path when
 * keepplain found it (it may not be in that terminal's PATH: the Codex app's own copy), else by its name.
 */
export function commandLine({ folder, program, command, args }, platform = process.platform) {
    if (platform === 'win32') return `Set-Location -LiteralPath ${psQuote(folder)}; ${program ? `& ${psQuote(program)}` : command} ${args.join(' ')}`;

    return `cd ${shQuote(folder)} && ${program ? shQuote(program) : command} ${args.join(' ')}`;
}

/** A conversation of the Claude app: local_ and a UUID (its records, app_sessions; claude://…/epitaxy/local_…). */
export const CLAUDE_CONVERSATION = /^local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The agents' own apps, and the link that opens a session's conversation in one. Only where it is confirmed:
 *   - the Claude app: claude://claude.ai/epitaxy/<local_…>, the link the app's own list of sessions gives each one, "opens
 *     the session in this app from outside it"; for a Claude Code session the app ran (sessions.get app_conversation;
 *     null or absent: begun in a terminal, no link);
 *   - the Codex app: codex://threads/<uuid> (its app.asar: the deep link kind localConversation, host threads, a UUID;
 *     its manifest registers codex:; the index's session id is the thread's uuid); only for a thread begun in the app
 *     (sessions.get started_in "app", from the rollout's originator): what the app does with one begun in the IDE, the
 *     CLI or exec is not confirmed.
 * scheme: the protocol the system must have an app for (the app is installed).
 */
export const APPS = {
    'claude-code': { name: 'Claude', scheme: 'claude:', link: (s) => (typeof s.app_conversation === 'string' && CLAUDE_CONVERSATION.test(s.app_conversation) ? `claude://claude.ai/epitaxy/${s.app_conversation}` : null) },
    codex: { name: 'Codex', scheme: 'codex:', link: (s) => (s.started_in === 'app' && SESSION_UUID.test(s.id) ? `codex://threads/${s.id}` : null) },
};

/** Whether $url is one APPS makes, and nothing else: the only links the app opens for this. */
export function isAppLink(url) {
    if (typeof url !== 'string') return false;
    const local = /^claude:\/\/claude\.ai\/epitaxy\/(local_[^/?#]+)$/.exec(url);
    if (local) return CLAUDE_CONVERSATION.test(local[1]);
    const thread = /^codex:\/\/threads\/([^/?#]+)$/.exec(url);

    return Boolean(thread) && SESSION_UUID.test(thread[1]);
}

/**
 * How this session can go on, from its head (sessions.get's session), the agents keepplain found (status: agents, each
 * {id, cli}), what is on this computer (isDir; hasHandler(scheme): an app opens that protocol) and where the person
 * went on last with this agent (first: {agent: 'app' | 'terminal'}). Null when there is no way to speak of (an agent
 * without one, an id that is not a UUID): no button and no words. Else
 * {agent, name, folder, program, args, line, open, why, app, first}:
 *   - app: {name, url} where its conversation opens in the agent's app (installed, the session known to it), else null;
 *   - line: the command to copy, null when it could not work anywhere (no folder, no file, a subagent);
 *   - open: whether the app can open a terminal with it (the agent's program was found);
 *   - why: what the person is told when there is neither the app nor a terminal to open, in words;
 *   - first: which goes first, 'app' or 'terminal': the one kept for the agent where the session has both, else the one
 *     it has (the app's before a copy only).
 */
export function resumeWay(session, agents = [], { isDir = () => false, platform = process.platform, hasHandler = () => false, first = {} } = {}) {
    const terminal = terminalWay(session, agents, { isDir, platform });
    if (!terminal) return null;
    const known = APPS[session.agent];
    const url = known && terminal.app !== false ? known.link(session) : null;
    const app = url && hasHandler(known.scheme) ? { name: known.name, url } : null;
    const place = app && terminal.open ? (first[session.agent] === 'terminal' ? 'terminal' : 'app') : app ? 'app' : 'terminal';
    const { app: _cannot, ...way } = terminal;

    return { ...way, why: app ? null : way.why, app, first: place };
}

/** The terminal's part of resumeWay; app false where the app could not open it either (a subagent, a removed file). */
function terminalWay(session, agents, { isDir, platform }) {
    const way = RESUME[session?.agent];
    if (!way || typeof session.id !== 'string' || !SESSION_UUID.test(session.id)) return null;
    const base = { agent: session.agent, name: way.name, folder: null, program: null, args: way.args(session.id), line: null, open: false };
    const no = (why, app = true) => ({ ...base, why, ...(app ? {} : { app: false }) });
    // A Codex subagent is a thread of its own, but its parent thread runs it: on its own it would go on without it.
    if (session.started_by?.kind === 'subagent') return no('It is a subagent’s session: it goes on only within the session that started it.', false);
    // Absent with a program from before the field: the agent itself says so if the file is gone. The agent's app reads
    // that file too.
    if (session.source_present === false) return no(`Its file is no longer on this computer (${way.name} removed it), so it cannot go on.`, false);
    const folder = typeof session.cwd === 'string' && ABSOLUTE.test(session.cwd) ? session.cwd : null;
    if (!folder) return no('KeepPlain does not know which folder it ran in, so it cannot go on from here.');
    if (!isDir(folder)) return no(`Its folder is no longer on this computer: ${folder}`);
    const cli = agents.find((a) => a?.id === session.agent)?.cli;
    const program = typeof cli === 'string' && ABSOLUTE.test(cli) ? cli : null;
    const line = commandLine({ folder, program, command: way.command, args: base.args }, platform);
    if (!program) return { ...base, folder, line, why: `${way.name} was not found on this computer: copy the command to run it where it is.` };

    return { ...base, folder, program, line, open: true, why: null };
}

/** Where Windows keeps cmd.exe: by its full path, never a cmd.exe of the current folder. */
const comspec = (env) => join(env.SystemRoot || env.windir || 'C:\\Windows', 'System32', 'cmd.exe');

/** The terminals tried on Linux, in order, each with how it is told to run a program with its arguments. */
export const LINUX_TERMINALS = [['x-terminal-emulator', ['-e']], ['gnome-terminal', ['--']], ['konsole', ['-e']], ['xterm', ['-e']]];

/**
 * How to start the terminal for a way that can open ({program, args, folder}): {file, args, options} for spawn, or
 * {error}. find(name) is a program's full path in PATH or null (Linux's terminals).
 *   - Windows (run): cmd.exe's `start` opens the console. Node cannot do it itself: libuv always gives a child its
 *     standard handles (STARTF_USESTDHANDLES; with stdio 'ignore' they are NUL), and a process given handles keeps
 *     them even in a console of its own, so the agent would read and write nothing there. `start` creates the program
 *     with a new console and no handles of its own to give, and Windows then makes the new console's input and screen
 *     buffers the program's stdin, stdout and stderr (CreateProcess, "Creation of a Console"). The line cmd.exe reads is
 *     made of checked values only: the program's path and the folder each in quotes, refused if either holds what
 *     cmd.exe reads inside quotes (" % ^ ! or a line break), the arguments [A-Za-z0-9-]. /v:off keeps ! literal, /d
 *     skips AutoRun. cmd.exe itself runs hidden and ends as soon as start did: its exit code says whether it could.
 *     An npm .cmd goes the same way (start opens it in a console window of its own).
 *   - macOS (not run): Terminal through osascript, one line of checked, quoted values; Terminal runs it in its own
 *     tty, so osascript's own stdio (ignored) does not reach the agent.
 *   - Linux (not run): the first terminal found, given the program and its arguments apart, in the folder; the terminal
 *     gives the agent its own pty, whatever its own stdio is.
 * wait: whether the start is over when that process ends (its exit code then says whether it worked), rather than once
 * it started (a Linux terminal runs as long as its window is open).
 */
export function launchPlan({ program, args, folder }, { platform = process.platform, env = process.env, find = () => null } = {}) {
    if (!program || !ABSOLUTE.test(program) || !folder || !ABSOLUTE.test(folder)) return { error: 'Nothing to start.' };
    if (!args.every((a) => /^[A-Za-z0-9-]+$/.test(a))) return { error: 'That is not a session’s id.' };
    const options = { cwd: folder, env, stdio: 'ignore' };
    if (platform === 'win32') {
        if (!/\.(exe|com|cmd|bat)$/i.test(program)) return { error: `Cannot start ${program}: not a program Windows starts.` };
        const unsafe = [program, folder].find((p) => /["%^!\r\n]/.test(p));
        if (unsafe) return { error: `Cannot start it safely: ${unsafe} holds characters cmd.exe reads.` };
        const line = `"start "" /D "${folder}" "${program}" ${args.join(' ')}"`;
        return { file: comspec(env), args: ['/d', '/v:off', '/s', '/c', line], options: { ...options, windowsHide: true, windowsVerbatimArguments: true }, wait: true };
    }
    if (platform === 'darwin') {
        const line = `cd ${shQuote(folder)} && ${shQuote(program)} ${args.join(' ')}`;
        const script = `tell application "Terminal" to do script "${line.replace(/[\\"]/g, '\\$&')}"\ntell application "Terminal" to activate`;
        return { file: '/usr/bin/osascript', args: ['-e', script], options, wait: true };
    }
    for (const [name, flags] of LINUX_TERMINALS) {
        const terminal = find(name);
        if (terminal) return { file: terminal, args: [...flags, program, ...args], options: { ...options, detached: true }, wait: false };
    }

    return { error: 'No terminal was found on this computer: copy the command instead.' };
}

/** A program's full path in PATH (absolute folders only), for Linux's terminals. */
export function findInPath(name, env = process.env, isFile = () => false) {
    for (const dir of (env.PATH ?? '').split(delimiter)) {
        if (!dir.startsWith('/')) continue;
        const path = join(dir, name);
        if (isFile(path)) return path;
    }

    return null;
}
