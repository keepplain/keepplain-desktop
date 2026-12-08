/**
 * What the window may ask for, one method a screen needs, each one keepplain command (or a few in a row). The window
 * never passes arguments of its own: each method checks what it is given and builds the command itself. No Electron
 * here: the tests drive this with a stand-in for runCli.
 *
 * The rule of the plugin holds here too: nothing is sent unless the person saw what goes and said yes. send runs only
 * for a session this app previewed (the confirmation screen shows that preview), within the half hour keepplain keeps
 * a preview, and only once.
 */
export const AGENTS = ['claude-code', 'codex', 'cursor', 'pi', 'antigravity'];
const SESSION_ID = /^[A-Za-z0-9-]{8,100}$/;
const TEAM = /^[a-z0-9-]{1,40}$/;
const AUTO = ['off', 'on', 'team'];
/** `keepplain limits` measures Claude Code by default and Codex with --agent=codex; anything else is Claude Code. */
const limitsAgent = (agent) => (agent === 'codex' ? ['--agent=codex'] : []);
/** A path from the root: C:\…, \\server\…, or /…. */
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|\\\\[^\\]|\/)/;
/** As long as keepplain keeps a preview (lib/prepared.mjs, PREPARED_TTL_MS). */
export const PREVIEW_TTL_MS = 30 * 60_000;

const refuse = (error) => ({ ok: false, result: null, events: [], error, details: null });

/**
 * The done events of one enable per agent (connect), told as one enable tells them: installed and failed of every one,
 * their notes once each, auto when every one says the same (else null, as a program from 0.20.1 says it), auto_by_agent
 * where the program gives it; the last one's sign-in and past import. $failures: agents whose enable stopped without one.
 */
export function joinDone(dones, failures = []) {
    const last = dones.at(-1) ?? {};
    const autos = [...new Set(dones.map((d) => d.auto ?? null))];
    const byAgent = Object.assign({}, ...dones.map((d) => d.auto_by_agent ?? {}));

    return {
        ...last,
        event: 'done',
        installed: dones.flatMap((d) => d.installed ?? []),
        failed: [...dones.flatMap((d) => d.failed ?? []), ...failures.map(({ agent, message, details }) => ({ agent, name: null, message, details }))],
        notes: [...new Set(dones.flatMap((d) => d.notes ?? []))],
        auto: autos.length === 1 ? autos[0] : null,
        ...(Object.keys(byAgent).length ? { auto_by_agent: byAgent } : {}),
    };
}

/**
 * The methods of `keepplain serve` (src/main/serve.mjs) the window may call, each with its time to answer: one line per
 * method, added with the screen that needs it. Anything else is refused here, before the program hears of it. The
 * program checks the params of each method itself; here they only have to be plain JSON of a sane size. The methods
 * and what they answer are listed at the top of the plugin's scripts/local/serve.mjs.
 */
export const SERVE_METHODS = {
    /** The program's version, protocol, methods, and whether it takes the person's decisions (call it first). */
    'serve.hello': { timeoutMs: 15_000 },

    // Memory (screens/memory.js). Reads:
    /** What waits for the person in every project: agents' proposals, the site's rules, "check" marks, archive requests. */
    'memory.inbox': {},
    /** The records of the memory, or of one project, by status. */
    'memory.list': {},
    /** One record with its anchors, evidence and history. */
    'memory.get': {},
    /** How many wait, are in force, are flagged, did not fit a session's budget: the sidebar's number. */
    'memory.counts': { timeoutMs: 15_000 },
    /** The projects the memory knows, each with its counts. */
    'memory.projects': {},
    /** Whether a `keep N` typed in an agent's chat decides; with {chat}, turns it on or off (a decision). */
    'memory.settings': {},
    // The person's decisions, each named with the version of the record the screen showed:
    'memory.accept': {},
    'memory.reject': {},
    'memory.defer': {},
    'memory.acceptSite': {},
    'memory.takeBack': {},
    /** The Undo of an Accept: back in the inbox as it was (memory.takeBack archives instead). */
    'memory.unaccept': {},
    /** The person's own text for a record, at the version shown. */
    'memory.edit': {},
    /** Who gets a record: every session of its project (null), or only work on a part of it ({label, keywords, paths}). */
    'memory.triggers': {},
    'memory.archive': {},
    'memory.declineArchive': {},
    /** A record out of the archive, back to what it was (the Undo of Reject, Archive and Take back). */
    'memory.restore': {},
    'memory.clearCheck': {},
    'memory.pin': {},
    'memory.add': {},

    // Search (screens/search.js), asked as the person types. -32005 until the first index run is done.
    /** The person's tasks found by their words, best first, with the sessions and the turns the words are in. */
    'search.query': { timeoutMs: 15_000 },
    /** One task with all its sessions and the doubts it is in (Tasks; Search opens the latest one of a task). */
    'tasks.get': {},

    // Tasks (screens/tasks.js). -32005 until the first index run is done.
    /** Every task (of a project), the last active first, a page at a time, each with its three newest sessions. */
    'tasks.list': {},
    /** The sessions the grouping was unsure of, each with the task it may belong to. */
    'tasks.doubts': {},
    /** The person's answer to a doubt: the same task or not (a decision: refused in an agent's environment). It groups
     *  every session again before it answers (about half a second on 2000 sessions). */
    'tasks.decide': {},
    /** The person's answer taken back (Undo): forgotten, grouped again as if never given, the doubt waiting again. */
    'tasks.withdraw': {},

    // The sessions of the index (screens/sessions.js, screens/session.js). -32005 until the first index run is done.
    /** The projects the index has sessions of, the last active first. */
    'sessions.projects': {},
    /** The sessions of the index (of a project), newest first, a page at a time. */
    'sessions.list': {},
    /** One session's head: its numbers, what the privacy check replaced, its prompts to jump by, how many turns. */
    'sessions.get': {},
    /** A part of a session's turns, from a turn on or before one. */
    'sessions.turns': {},
    /** A part of one subagent's conversation (a block opened on the Session screen). */
    'sessions.subagent': {},

    // The index of this computer's sessions, the welcome's step (parts/local-index.js). Each answers at once: a count
    // and a run go on in processes of their own and are told by notifications (index.counted, index.progress,
    // index.finished; index.refreshed after index.enable).
    /** Whether it is on and built, its sessions and tasks, and the last or running run. */
    'index.status': { timeoutMs: 15_000 },
    /** Counts what a run would read, by agent. */
    'index.count': { timeoutMs: 15_000 },
    /** Starts a run of every session (it outlives the app). */
    'index.run': { timeoutMs: 15_000 },
    /** The person's decision: the agents keep the index up to date (and their KeepPlain tools search it). */
    'index.enable': { timeoutMs: 15_000 },

    // Storage (screens/storage.js): the space KeepPlain takes on this computer, clearing its copies, the keeping time.
    /** The bytes of each part (index, memory, snapshots, readers, other), with agents and projects: about 120 ms. */
    'storage.usage': { timeoutMs: 15_000 },
    /** The person's decision: clear parts of KeepPlain's copies. The index takes seconds (3.5 s for 480 MB) and is answered when done. */
    'storage.clear': { timeoutMs: 5 * 60_000 },
    /**
     * The person's decision: bring back what the snapshots saw of the cleared sessions whose snapshots are still there.
     * It reads their snapshots under the index's lock (74 s for 229 sessions), then starts a run: answered when read.
     */
    'storage.restore': { timeoutMs: 15 * 60_000 },
    /** How long the index keeps sessions, and what each choice takes out now; with {days}, the person's decision. */
    'storage.keep': {},

    // The daily usage report (usage.js): only with the person's consent; the program sends it, not the app.
    /** Whether the reports are on, for which account, when the next send is. */
    'usage.status': {},
    /** One screen shown or one action taken here (nothing is counted without the consent). */
    'usage.count': {},
    /** What goes next, today's so far, the last week's, and a note for each key (a few seconds the first time). */
    'usage.preview': { timeoutMs: 20_000 },
    /** What became of the last week's reports. */
    'usage.sent': {},
    /** The person's decision: the reports on or off. */
    'usage.consent': {},
    /** The person's decision: off, and the site asked to delete what this computer sent. */
    'usage.forget': { timeoutMs: 20_000 },

    // What became of the sessions sent (parts/sent.js): SessionItem.sent carries each one's Build.
    /** Whether the site could be asked, and when it last was. */
    'builds.status': {},
    /** The site asked now (at most once a minute): answered by the builds.changed notification. */
    'builds.refresh': {},

    // Statistics (screens/stats.js). -32005 until the first index run is done.
    /** The tokens and their cost at list prices for a period, by day, model, agent and project at once (≈0.1 s). */
    'stats.usage': { timeoutMs: 15_000 },
    /** Where the price table is from; {refresh} asks the site now (answered by the stats.prices notification);
     *  {online} whether the program may ask it at all (the person's decision). */
    'stats.prices': { timeoutMs: 15_000 },

    // Blame (screens/blame.js): two steps, so the code shows at once. -32005 without an index (the second step).
    /** git blame of a file: its lines and commits, and a ticket for the second step (about a fifth of a second). */
    'blame.file': { timeoutMs: 60_000 },
    /** The ticket's second step: the agent's edit behind each line, the request before it, the sessions. */
    'blame.edits': { timeoutMs: 60_000 },
    /** Earlier versions of a block of the ticket's lines, a page of commits at a time (git log -L; about 0.4 s). */
    'blame.history': { timeoutMs: 60_000 },
    /** The files agents edited lately, the latest first (the file picker's first list). */
    'changes.recent': {},
    /** The files one session changed (the Session screen's "N files changed", each with Blame). */
    'sessions.files': {},
    // A session's own views (screens/session.js; new 1.12.2026): its words found, its tool calls, its changes in order.
    /** The session's turns that hold the words, a page at a time, each with where the words are. */
    'sessions.find': { timeoutMs: 15_000 },
    /** The agent's tool calls with their results' heads, the failed ones alone if asked; a page at a time. */
    'sessions.calls': { timeoutMs: 15_000 },
    /** Every change of a file in its order, each with its diff as the index keeps it; a page at a time. */
    'sessions.changes': { timeoutMs: 30_000 },

    // Settings (screens/settings.js; new 1.12.2026): both read this computer only, nothing is written or sent.
    /** A text as the privacy check leaves it, and what it found by kind (never a value). */
    'privacy.check': { timeoutMs: 15_000 },
    /** The rules the site gave for this computer's repositories, as the last fetch kept them, and when it was. */
    'rules.status': {},

    // Rules (screens/rules.js): the person's rules by stack. A waiting one is accepted with memory.accept, a removed one
    // put back with memory.restore.
    /** The rules in force and waiting, the stacks a rule may be for, and where the sync with the site stands (no network). */
    'rules.list': {},
    // The person's decisions; an edit and a removal name the version of the rule the screen showed. With the sync on,
    // an edit and a removal try the site at once, so they may take as long as the site does.
    'rules.add': {},
    'rules.edit': { timeoutMs: 60_000 },
    'rules.remove': { timeoutMs: 60_000 },
    /** One pass with the site, answered as rules.list; a site not reached is said in its sync.error, never thrown. */
    'rules.sync': { timeoutMs: 60_000 },
};
const SERVE_TIMEOUT_MS = 30_000;
/** The longest a command that names no time of its own may take (`auto`, `rules`, `logout`…: each well under a second). */
export const COMMAND_TIMEOUT_MS = 60_000;
const SERVE_PARAMS_MAX = 1_000_000;
/** The most files of one repository Blame's picker is given (a monorepo's more are said, not listed). */
export const PROJECT_FILES_MAX = 50_000;

/**
 * @param {{run: (args: string[], options?: object) => Promise<object>, serve?: (method: string, params: object, options: object) => Promise<any>, git?: (args: string[], options: {cwd: string, timeoutMs: number}) => Promise<{ok: boolean, stdout?: string, error?: string}>, serveMethods?: object, now?: () => number}} deps
 *        run: runCli bound to the program and its environment; serve: a request to `keepplain serve` (createServeClient);
 *        git: runs git with these arguments in a folder (Blame's list of a project's files)
 */
export function createApi({ run: runCommand, serve = null, git = null, serveMethods = SERVE_METHODS, now = Date.now }) {
    // Every command has an end: one that names no time of its own is stopped after COMMAND_TIMEOUT_MS (a setting, sign
    // out), and its failure says so (code timeout), so no control waits on it for ever.
    const run = (args, options = {}) => runCommand(args, { ...options, timeoutMs: options.timeoutMs ?? COMMAND_TIMEOUT_MS });
    /** Sessions the confirmation screen shows: id → {agent, folder, at}. */
    const previewed = new Map();
    let login = null;

    const agentArg = (agent) => `--agent=${agent}`;
    const checkSession = ({ id, agent }) => (typeof id === 'string' && SESSION_ID.test(id) && AGENTS.includes(agent) ? null : 'That is not a session of this computer.');

    return {
        /**
         * One method of `keepplain serve`: {ok, result} or {ok: false, error, code, details}. code says what kind of
         * failure (old_program, timeout, stopped, unavailable, refused, or the program's JSON-RPC error code).
         */
        async serve({ method, params = {} } = {}) {
            if (typeof method !== 'string' || !Object.hasOwn(serveMethods, method)) return { ...refuse(`Unknown request ${String(method)}.`), code: 'refused' };
            let json;
            try {
                json = JSON.stringify(params ?? {});
            } catch {
                json = null;
            }
            if (!json || json.length > SERVE_PARAMS_MAX || !/^[[{]/.test(json)) return { ...refuse('That request is not one the app makes.'), code: 'refused' };
            if (!serve) return { ...refuse('KeepPlain is not started yet.'), code: 'unavailable' };
            try {
                const result = await serve(method, JSON.parse(json), { timeoutMs: serveMethods[method]?.timeoutMs ?? SERVE_TIMEOUT_MS });
                return { ok: true, result, events: [], error: null, details: null };
            } catch (e) {
                return { ok: false, result: null, events: [], error: e.message, details: e.details ?? null, code: e.code ?? 'error' };
            }
        },

        status: () => run(['status'], { timeoutMs: 120_000 }),
        whoami: () => run(['whoami'], { timeoutMs: 20_000 }),

        /** The browser sign-in, waiting for Connect; cancelLogin stops waiting (the code stays valid until it expires). */
        async login(_params, onEvent) {
            login?.abort();
            login = new AbortController();
            try {
                // As long as the code the browser shows is good for, and Cancel stops it before.
                return await run(['login', '--client=desktop'], { onEvent, signal: login.signal, timeoutMs: 20 * 60_000 });
            } finally {
                login = null;
            }
        },
        cancelLogin() {
            login?.abort();
            return { ok: true };
        },
        /** Settings' Sign out: this computer's sign-in forgotten; the agents stay connected, everything here stays. */
        signOut: () => run(['logout']),

        /**
         * enable for these agents, each step as an event. importPast: the person left the welcome's tick on, so their
         * past sessions go to their private drafts in the background (keepplain import-past); only a true says yes.
         */
        async connect({ agents, importPast = false } = {}, onEvent) {
            const chosen = Array.isArray(agents) ? agents.filter((a) => AGENTS.includes(a)) : [];
            if (!chosen.length) return refuse('No agent to connect.');
            // One enable per agent: a program before 0.20.1 given several agents at once sets every one's auto mode to the
            // first one's, so agents whose modes differ would lose theirs. Their done events are told as one, as a single
            // enable tells it (installed, failed, notes; auto when all agree, else null; auto_by_agent where the program
            // says it). The past is asked for once, with the last.
            const dones = [];
            const failures = [];
            for (const [i, agent] of chosen.entries()) {
                const last = i === chosen.length - 1;
                const r = await run(['enable', '--yes', agentArg(agent), ...(importPast === true && last ? ['--import-past'] : [])], {
                    onEvent: (e) => (e?.event === 'done' ? null : onEvent?.(e)),
                    timeoutMs: 10 * 60_000,
                });
                const done = (r.events ?? []).findLast((e) => e?.event === 'done');
                if (done) dones.push(done);
                else if (!r.ok) {
                    // The program stopped before it said how the agent went: its step says so, as a failed step would.
                    failures.push({ agent, message: r.error, details: r.details ?? null, code: r.code ?? null });
                    onEvent?.({ event: 'step', agent, status: 'failed', text: 'add KeepPlain', message: r.error, details: r.details ?? null });
                }
            }
            const done = joinDone(dones, failures);
            onEvent?.(done);
            if (failures.length === chosen.length) return { ok: false, result: null, events: [done], error: failures[0].message, code: failures[0].code, details: failures[0].details };

            return { ok: true, result: null, events: [done], error: null, details: null };
        },
        /** The past sessions the import would take, by project: nothing is sent. */
        pastFound: () => run(['import-past'], { timeoutMs: 120_000 }),
        pastStop: () => run(['import-past', 'stop']),
        /** The import's sessions in each team's repositories, and whether sharing them is the default. */
        pastTeams: () => run(['import-past', 'teams'], { timeoutMs: 120_000 }),
        /** The person's ticks for one team: these sessions go to it, the team's others stay private ([] keeps all). */
        pastShare({ team, sessions } = {}) {
            if (!(typeof team === 'string' && TEAM.test(team))) return refuse('That is not one of your teams.');
            if (!Array.isArray(sessions) || sessions.length > 5000 || sessions.some((id) => typeof id !== 'string' || !SESSION_ID.test(id))) return refuse('Those are not sessions of this computer.');

            return run(['import-past', 'share', `--team=${team}`, '--stdin'], { input: JSON.stringify(sessions), timeoutMs: 120_000 });
        },
        setAgent({ agent, on } = {}, onEvent) {
            if (!AGENTS.includes(agent)) return refuse('Unknown agent.');

            return run([on ? 'enable' : 'disable', '--yes', agentArg(agent)], { onEvent, timeoutMs: 10 * 60_000 });
        },

        /** The recent sessions of every project, or of one folder. */
        sessions({ folder = null } = {}) {
            if (folder !== null && (typeof folder !== 'string' || !folder)) return refuse('That is not a folder.');

            return folder ? run(['sessions', '--limit=60'], { cwd: folder, timeoutMs: 120_000 }) : run(['sessions', '--all', '--limit=60'], { timeoutMs: 120_000 });
        },

        /** What would go, and where: the confirmation screen. space: 'personal', a team's slug, or null for the site's rule. */
        async preview({ id, agent, folder, space = null } = {}) {
            const wrong = checkSession({ id, agent });
            if (wrong) return refuse(wrong);
            if (space !== null && space !== 'personal' && !(typeof space === 'string' && TEAM.test(space))) return refuse('That is not one of your teams.');
            previewed.delete(id);
            const where = space === 'personal' ? ['--private'] : space ? [`--team=${space}`] : [];
            const r = await run(['preview', id, '--whole', agentArg(agent), ...where], { cwd: folder || undefined, timeoutMs: 5 * 60_000 });
            if (r.ok && r.result?.session_id === id) previewed.set(id, { agent, folder, at: now() });

            return r;
        },

        /** The person pressed Send on the confirmation screen of this very session. */
        send({ id } = {}, onEvent) {
            const seen = typeof id === 'string' ? previewed.get(id) : null;
            if (!seen || now() - seen.at > PREVIEW_TTL_MS) {
                previewed.delete(id);
                return refuse('Nothing is sent without its confirmation screen. Open the session again and check what goes.');
            }
            previewed.delete(id);

            return run(['send', id, agentArg(seen.agent)], { cwd: seen.folder || undefined, onEvent, timeoutMs: 10 * 60_000 });
        },
        /** Cancel on the confirmation screen: the prepared file goes now. */
        discard({ id, agent } = {}) {
            const wrong = checkSession({ id, agent });
            if (wrong) return refuse(wrong);
            previewed.delete(id);

            return run(['discard', id, agentArg(agent)]);
        },

        /**
         * Auto mode for each of these agents: off (nothing is sent by itself: a session goes only when the person sends it;
         * nothing asks at a session's end), on (each session goes as it grows), team (only team repositories).
         */
        async setAuto({ mode, agents } = {}) {
            if (!AUTO.includes(mode)) return refuse('Unknown auto mode.');
            const chosen = Array.isArray(agents) ? agents.filter((a) => AGENTS.includes(a)) : [];
            // One agent at a time (the program takes one), every one tried: a failure for one does not keep the mode from
            // the others, and the answer says which took it (applied) and which did not (failed, each with why).
            const applied = [];
            const failed = [];
            for (const agent of chosen) {
                const r = await run(['auto', mode, agentArg(agent)], { timeoutMs: 30_000 });
                if (r.ok) applied.push(agent);
                else failed.push({ agent, error: r.error, code: r.code ?? null });
            }
            const result = { mode, applied, failed };
            if (!failed.length) return { ok: true, result, events: [], error: null, details: null };

            return { ok: false, result, events: [], error: failed[0].error, code: failed[0].code, details: null };
        },
        /**
         * The files of a project's repository, for Blame's file picker: `git ls-files` in its folder on this computer
         * (the index's project root), as paths from the repository's root. Only read; nothing leaves the computer. At most
         * PROJECT_FILES_MAX: more says how many were left out.
         */
        async projectFiles({ root } = {}) {
            if (typeof root !== 'string' || root.length > 1000 || !ABSOLUTE.test(root)) return refuse('That is not a folder on this computer.');
            if (!git) return refuse('git is not reachable from the app.');
            const r = await git(['-c', 'core.quotepath=off', 'ls-files', '-z'], { cwd: root, timeoutMs: 20_000 });
            if (!r.ok) return refuse(r.error || 'git could not list the files.');
            const all = r.stdout.split('\0').filter(Boolean);

            return { ok: true, result: { files: all.slice(0, PROJECT_FILES_MAX), more: Math.max(0, all.length - PROJECT_FILES_MAX) }, events: [], error: null, details: null };
        },
        /** keepplain limits: what has been recorded, the fit of it (reads the transcripts), recording on, sending on or off. */
        limitsStatus: ({ agent } = {}) => run(['limits', 'status', ...limitsAgent(agent)]),
        limitsFit: ({ agent } = {}) => run(['limits', 'fit', ...limitsAgent(agent)], { timeoutMs: 180_000 }),
        limitsInstall: () => run(['limits', 'install']),
        limitsShare: ({ on } = {}) => run(['limits', 'share', on ? 'on' : 'off'], { timeoutMs: 180_000 }),
        setRules: ({ on } = {}) => run(['rules', on ? 'on' : 'off']),
        setNudge: ({ on } = {}) => run(['nudge', on ? 'on' : 'off']),
        // Team blame: whether Blame asks the site about teammates' commits in a team's repository (the program's
        // lib/blame-team.mjs).
        setBlameTeam: ({ on } = {}) => run(['blame', 'team', on ? 'on' : 'off']),
        setWords({ words } = {}) {
            if (!Array.isArray(words) || words.some((w) => typeof w !== 'string') || words.length > 500) return refuse('The words are a list of text.');

            return run(['privacy', 'set'], { input: JSON.stringify(words.map((w) => w.slice(0, 200))) });
        },

        /** Disconnect: the plugin out of every agent, then the sign-in forgotten. */
        async disconnect(_params, onEvent) {
            const off = await run(['disable', '--yes'], { onEvent, timeoutMs: 10 * 60_000 });
            if (!off.ok || off.events.at(-1)?.failed?.length) return off.ok ? { ...off, ok: false, error: 'Some agents could not be disconnected; you are still signed in.' } : off;
            const out = await run(['logout']);

            return out.ok ? { ...out, events: off.events } : out;
        },
    };
}
