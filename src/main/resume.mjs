/**
 * A session of the index continued in its own agent: a terminal in the session's folder that runs the agent's resume
 * command, or the command to copy for a terminal of the person's own. No Electron here: the tests drive it.
 *
 * The command is keepplain's (status: agents[].resume, from step 22: which program of the agent can hold a conversation
 * in a terminal, and how; Codex's own copy from its app needs --no-daemon). Only for the agents with a known way
 * (notes: app-resume.md, with the sources), each started in the session's own folder, where it works:
 *   - Claude Code (`claude --resume <id>`; code.claude.com/docs/en/sessions);
 *   - Codex (`codex resume <id>`; it asks which folder when the session's differs from the current one);
 *   - Pi (`pi --session <uuid>`: its sessions of the current folder first; one of another folder it offers to fork
 *     there, an unknown id ends with 1; notes: app-resume-others.md).
 * Cursor, Antigravity: no confirmed way (app-resume-others.md), no button and no words.
 *
 * Nothing goes through a shell line built of the session's words: the id is a UUID or nothing, the folder is the spawn's
 * cwd, the program is the path keepplain gave (checked: toldCommand), each argument apart. Where a system has
 * no other way to open a terminal the agent can talk in (Windows' start, macOS's Terminal: launchPlan says why), the
 * line is built of those checked values, each quoted for it, and refused where quoting could not hold.
 */
import { delimiter, join, win32 } from 'node:path';

/**
 * The agents with a confirmed way. The command itself is the program's (status: agents[].resume, step 22); command and
 * args here only for a program before it (legacyWay). Pi has none: before step 22 there was no way for Pi at all.
 */
export const RESUME = {
    'claude-code': { name: 'Claude Code', command: 'claude', args: (id) => ['--resume', id] },
    codex: { name: 'Codex', command: 'codex', args: (id) => ['resume', id] },
    pi: { name: 'Pi' },
};

/** These agents name their sessions by a UUID; anything else never reaches a command. */
export const SESSION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A path from the root: C:\…, \\server\…, or /…. */
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;

/**
 * PowerShell's literal string: each quote doubled. PowerShell reads ' and the typographic ‘ ’ ‚ ‛ alike as a single
 * quote (its tokenizer: SpecialChars.IsSingleQuote), so a folder named with ’ would end the string too.
 */
const psQuote = (text) => `'${text.replace(/['\u2018\u2019\u201A\u201B]/g, '$&$&')}'`;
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
 * {id, resume}; {id, cli} from a program before step 22), what is on this computer (isDir; hasHandler(scheme): an app opens that protocol) and where the person
 * went on last with this agent (first: {agent: 'app' | 'terminal'}). Null when there is no way to speak of (an agent
 * without one, an id that is not a UUID): no button and no words. Else
 * {agent, name, folder, program, args, line, open, why, app, first}:
 *   - app: {name, url} where its conversation opens in the agent's app (installed, the session known to it), else null;
 *   - line: the command to copy, null when it could not work anywhere (no folder, no file, a subagent, no program of
 *     the agent for a terminal, no command keepplain gave);
 *   - open: whether the app can open a terminal with it (keepplain gave the agent's command);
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
    const base = { agent: session.agent, name: way.name, folder: null, program: null, args: [], line: null, open: false };
    const no = (why, app = true) => ({ ...base, why, ...(app ? {} : { app: false }) });
    // A Codex subagent is a thread of its own, but its parent thread runs it: on its own it would go on without it.
    if (session.started_by?.kind === 'subagent') return no('It is a subagent’s session: it goes on only within the session that started it.', false);
    // Absent with a program from before the field: the agent itself says so if the file is gone. The agent's app reads
    // that file too.
    if (session.source_present === false) return no(`Its file is no longer on this computer (${way.name} removed it), so it cannot go on.`, false);
    const folder = typeof session.cwd === 'string' && ABSOLUTE.test(session.cwd) ? session.cwd : null;
    if (!folder) return no('KeepPlain does not know which folder it ran in, so it cannot go on from here.');
    if (!isDir(folder)) return no(`Its folder is no longer on this computer: ${folder}`);
    const found = agents.find((a) => a?.id === session.agent);
    // A program before step 22 tells no command (no resume field): its cli and RESUME's arguments, as before then;
    // an agent with no arguments here (Pi) has no command then, as with null below.
    if (found && !('resume' in found) && way.args) return legacyWay({ ...base, args: way.args(session.id) }, folder, found.cli, way, platform);
    const told = toldCommand(found?.resume, session.id);
    if (told === false) return no(`No program of ${way.name} on this computer can continue it in a terminal.`);
    // null (the program does not know), no word of the agent, or a command this app does not take: no terminal and no
    // command, never one guessed (Codex's own copy ends at once on the resume a guess would give).
    if (!told) return no(`KeepPlain does not know how to continue it in a terminal on this computer.`);
    const line = commandLine({ folder, program: told.program, args: told.args }, platform);

    return { ...base, folder, program: told.program, args: told.args, line, open: true, why: null };
}

/**
 * The program's command for a session (status: agents[].resume): an argv with '{session}' where the id goes. Taken
 * only as this app would make it: the program by its full path first, then arguments of [A-Za-z0-9-] only, the id's
 * place exactly once. {program, args} with the id put in, false where the program says there is none, null otherwise.
 */
export function toldCommand(resume, id) {
    if (resume === false) return false;
    if (!Array.isArray(resume) || resume.length < 2 || !SESSION_UUID.test(String(id))) return null;
    const [program, ...rest] = resume;
    if (typeof program !== 'string' || !ABSOLUTE.test(program)) return null;
    if (rest.filter((a) => a === '{session}').length !== 1) return null;
    if (!rest.every((a) => a === '{session}' || (typeof a === 'string' && /^[A-Za-z0-9-]+$/.test(a)))) return null;

    return { program, args: rest.map((a) => (a === '{session}' ? id : a)) };
}

/**
 * Until the program of step 22 (agents[].resume) is the oldest the app works with: the program keepplain found (cli)
 * with RESUME's arguments; not found, the command by the agent's name to copy. Remove with RESUME's args and command.
 */
function legacyWay(base, folder, cli, way, platform) {
    const program = typeof cli === 'string' && ABSOLUTE.test(cli) ? cli : null;
    const line = commandLine({ folder, program, command: way.command, args: base.args }, platform);
    if (!program) return { ...base, folder, line, why: `${way.name} was not found on this computer: copy the command to run it where it is.` };

    return { ...base, folder, program, line, open: true, why: null };
}

/** Where Windows keeps cmd.exe and Windows PowerShell: by their full paths, never a copy in the current folder. */
const systemRoot = (env) => env.SystemRoot || env.windir || 'C:\\Windows';
const comspec = (env) => win32.join(systemRoot(env), 'System32', 'cmd.exe');
const powershell = (env) => win32.join(systemRoot(env), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** The terminals tried on Linux, in order, each with how it is told to run a program with its arguments. */
export const LINUX_TERMINALS = [['x-terminal-emulator', ['-e']], ['gnome-terminal', ['--']], ['konsole', ['-e']], ['xterm', ['-e']]];

/**
 * Linux: what the terminal runs, a constant; the folder, the program and its arguments come after it as the shell's own
 * arguments ($1, then "$@"), never as words of a line. Into the folder, the agent, then the person's shell in that
 * window, whatever the agent ended with.
 */
const STAY_SH = 'cd -- "$1" && shift && "$@"; exec "${SHELL:-/bin/sh}"';

/**
 * How to start the terminal for a way that can open ({program, args, folder}): {file, args, options} for spawn, or
 * {error}. find(name) is a program's full path in PATH or null (Linux's terminals).
 *   - Windows (run): cmd.exe's `start` opens the console. Node cannot do it itself: libuv always gives a child its
 *     standard handles (STARTF_USESTDHANDLES; with stdio 'ignore' they are NUL), and a process given handles keeps
 *     them even in a console of its own, so the agent would read and write nothing there. `start` creates the program
 *     with a new console and no handles of its own to give, and Windows then makes the new console's input and screen
 *     buffers the program's stdin, stdout and stderr (CreateProcess, "Creation of a Console").
 *     The window outlives the agent: a console lives as long as a process is attached to it, so the program start
 *     opens is Windows PowerShell with -NoExit, and it runs the line Copy command gives (into the folder, then the
 *     agent by its path). The agent is PowerShell's child in that console and writes to it directly (stdin, stdout and
 *     stderr the console's); when it ends, with whatever code, PowerShell stays, holds the console, and the window
 *     keeps what the agent printed and a prompt in the session's folder, as if the person had typed the line. An npm
 *     .cmd is the same: PowerShell runs it through cmd.exe /c in that console and stays when it ends (start alone kept
 *     a .cmd's window through cmd /k, but an .exe's closed with it). PowerShell loads the person's profile, as in a
 *     terminal of their own; the line sets the folder after it.
 *     What is read, and where: cmd.exe /s /c reads `start "" /D "<folder>" "<powershell>" -NoLogo -NoExit -Command
 *     "<line>"`, the folder and the line each inside quotes, where cmd.exe still reads " and % (and ! with delayed
 *     expansion: /v:off); then PowerShell takes the quoted line as one argument and reads it as PowerShell, where the
 *     folder and program are literal strings (psQuote). So a program or folder holding " % or a line break is refused;
 *     ! ^ & ( ) ; $ ' ’ are each read as themselves. The arguments are [A-Za-z0-9-]. /d skips AutoRun. cmd.exe itself
 *     runs hidden and ends as soon as start did: its exit code says whether it could.
 *   - macOS (not run): Terminal through osascript, one line of checked, quoted values. `do script` types it into a new
 *     window's shell, so the shell is still there when the agent ends and the window stays, whatever the profile's
 *     "When the shell exits" says (that applies once the shell itself ends). Terminal runs it in its own tty, so
 *     osascript's own stdio (ignored) does not reach the agent.
 *   - Linux (not run): the first terminal found runs /bin/sh with STAY_SH and the folder, the program and its arguments
 *     as that shell's arguments: a terminal given a program (-e, --) closes when the program ends, so the program it
 *     is given is the shell that runs the agent and then the person's own $SHELL in its place. The terminal gives them
 *     a pty of its own, whatever its own stdio is.
 * wait: whether the start is over when that process ends (its exit code then says whether it worked), rather than once
 * it started (a Linux terminal runs as long as its window is open).
 */
export function launchPlan({ program, args, folder }, { platform = process.platform, env = process.env, find = () => null } = {}) {
    if (!program || !ABSOLUTE.test(program) || !folder || !ABSOLUTE.test(folder)) return { error: 'Nothing to start.' };
    if (!args.every((a) => /^[A-Za-z0-9-]+$/.test(a))) return { error: 'That is not a session’s id.' };
    const options = { cwd: folder, env, stdio: 'ignore' };
    if (platform === 'win32') {
        if (!/\.(exe|com|cmd|bat)$/i.test(program)) return { error: `Cannot start ${program}: not a program Windows starts.` };
        const unsafe = [program, folder].find((p) => /["%\r\n]/.test(p));
        if (unsafe) return { error: `Cannot start it safely: ${unsafe} holds characters cmd.exe reads.` };
        const line = `"start "" /D "${folder}" "${powershell(env)}" -NoLogo -NoExit -Command "${commandLine({ folder, program, args }, 'win32')}""`;
        return { file: comspec(env), args: ['/d', '/v:off', '/s', '/c', line], options: { ...options, windowsHide: true, windowsVerbatimArguments: true }, wait: true };
    }
    if (platform === 'darwin') {
        const line = `cd ${shQuote(folder)} && ${shQuote(program)} ${args.join(' ')}`;
        const script = `tell application "Terminal" to do script "${line.replace(/[\\"]/g, '\\$&')}"\ntell application "Terminal" to activate`;
        return { file: '/usr/bin/osascript', args: ['-e', script], options, wait: true };
    }
    for (const [name, flags] of LINUX_TERMINALS) {
        const terminal = find(name);
        if (terminal) return { file: terminal, args: [...flags, '/bin/sh', '-c', STAY_SH, 'sh', folder, program, ...args], options: { ...options, detached: true }, wait: false };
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
