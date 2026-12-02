// The local side of the app (docs/local-app-plan.md on the site, stage L3), as words and HTML from what `keepplain status`
// and `keepplain serve`'s index.* methods answer (Run and Count as the plugin's scripts/local/serve.mjs describes them):
// where the window opens, what starts by itself, the index's progress in words, and the cloud question with its honest
// comparison. No DOM and no calls: test/setup-view.test.mjs checks it as it is. The calls are parts/local-index.js and
// parts/cloud.js; the screens screens/welcome.js and screens/home.js, and the sidebar (shell.js).
import { agentName, esc, icon } from './lib/html.js';

/**
 * The welcome's steps (Дополнение 15; the account optional, решение №2 of 02.12): each one's words are what its page
 * shows — the agents on this computer looked for, connected, and the last page: for a person signed in, whether the
 * sessions also go to the cloud (the cloud needs the account); for everyone else, their sessions indexed here. No step
 * signs in: that is asked where the site is needed.
 */
export const welcomeStepNames = ({ signedIn = false } = {}) => ['Find your agents', 'Connect agents', signedIn ? 'Cloud sync' : 'Your sessions'];

/**
 * Each step of the welcome at $phase: done, current, failed or pending. No agent found (error, back on the first page) is
 * shown on the first step; none connected (done) on the second.
 */
export function welcomeSteps({ phase, error = null }) {
    const at = { idle: 0, connect: 1, done: 1, cloud: 2, ready: 2 }[phase] ?? 0;
    const failed = phase === 'done' || (phase === 'idle' && error) ? at : -1;

    return [0, 1, 2].map((i) => (i === failed ? 'failed' : i < at ? 'done' : i === at ? 'current' : 'pending'));
}

/**
 * The line under the first step's button: nothing while the agents are still being looked for (searching), what
 * Get started does once some are found, and that one needs installing only once the search found none.
 */
export function welcomePromise({ searching, found = [], statusError = null }) {
    if (searching || (statusError && !found.length)) return null;
    if (!found.length) return 'Install a coding agent first: Claude Code, Codex, Cursor, Pi or Antigravity.';

    return null;
}

/** A run still at work: started by a server that has not seen it write yet, listing the agents' folders, or reading. */
export const runGoing = (run) => ['starting', 'listing', 'running'].includes(run?.status);

/**
 * Whether the index is being read again after an update of the program changed its schema (index.status upgrade: it
 * was emptied, and a run reads every session back; Run.upgrade on that run): the lists hold only what is read so far.
 */
export const rebuilding = (st) => Boolean(st?.upgrade) || Boolean(st?.run?.upgrade && runGoing(st.run));

/**
 * The rebuild in words, for every place that says how the index is ({text, short, value, max}): how far its run is, or,
 * in the first moments before it counted (or while a hook's run is the last one), without a number.
 */
export function rebuildProgress(st) {
    const run = st?.run?.upgrade || st?.run?.scope === 'all' ? st.run : null;
    const total = Number(run?.total ?? 0);
    const done = Number(run?.done ?? 0);
    const counted = run && total && ['running', 'done', 'stopped', 'failed'].includes(run.status);
    const n = (v) => Number(v).toLocaleString('en-US');

    return counted
        ? { text: `KeepPlain was updated, and the index is being read again: ${n(done)} of ${n(total)} sessions so far`, short: `Rebuilding ${n(done)} of ${n(total)}`, value: done, max: total }
        : { text: 'KeepPlain was updated, and the index is being read again', short: 'Rebuilding the index…', value: null, max: null };
}

/** The last run that read every session: a hook's run of one session (scope sessions) says nothing of the first one. */
const fullRun = (st) => (st?.run && st.run.scope !== 'sessions' ? st.run : null);

/**
 * What the index step has to show, from index.status:
 *   going    a run reads the sessions (it outlives the app: after a restart it is still going, or done)
 *   off      the agents do not keep an index: turning it on is the person's decision
 *   none     on, and nothing was ever read
 *   stopped / failed / busy   the last run of every session did not finish (its process ended, it failed, another held
 *            the index); a run again goes on where it stopped
 *   ready    on and read
 */
/** A run going on whose progress has not come for this long is asked after (index.status). */
export const PROGRESS_QUIET_MS = 10_000;

/** How often Sessions reads its list again while an index run goes and it is shown (as Statistics and Storage do). */
export const GOING_REFRESH_MS = 10_000;
/**
 * Whether the list is read again on an index run's progress: one is shown, none is being read, and the last such read
 * was GOING_REFRESH_MS ago or more.
 */
export function followRun({ list, loading, going, at }, now = Date.now()) {
    return list !== null && !loading && !going && now - at >= GOING_REFRESH_MS;
}

/** How often index.status is asked while the window is in view, whoever runs the index (an agent's hook, the terminal). */
export const LOCAL_CHECK_MS = 30_000;

/**
 * What of index.status the sidebar, Home, Storage and Blame's note say: a run's state and end, the index's state, how
 * many sessions; two answers with the same key draw the same (the page is not drawn again for nothing).
 */
export const statusKey = (st) => JSON.stringify([st?.enabled ?? null, st?.built ?? null, st?.sessions ?? null, st?.run?.status ?? null, st?.run?.pid ?? null, st?.run?.done ?? null, st?.run?.finished_at ?? null, st?.index ?? null]);

/**
 * Whether to ask index.status again: a run is going, and nothing was heard of it (index.progress, index.finished, an
 * index.status read) for PROGRESS_QUIET_MS. The serve that started it may have stopped: the one started again does not
 * tell of a run it did not start, which goes on all the same.
 */
export const askAgain = (status, heard, now = Date.now()) => indexState(status) === 'going' && now - heard >= PROGRESS_QUIET_MS;

export function indexState(st) {
    if (!st) return null;
    const run = fullRun(st);
    // Read again after an update changed the index's schema: going until all of it is read, however its run is (one
    // stopped half way is started again by the program itself).
    if (rebuilding(st) || runGoing(run)) return 'going';
    if (!st.enabled) return 'off';
    if (['stopped', 'failed', 'busy'].includes(run?.status)) return run.status;
    if (!st.built) return 'none';

    return 'ready';
}

/**
 * Where the window opens: the app (Home) for a person with an agent connected, or who went on without one (the
 * welcome's "Go on without them": the index of this computer's sessions turned on, indexOn); the welcome for everyone
 * else. Signed in or not makes no difference: the account is optional. Indexing never has a step of its own: it goes
 * on in the background (launchAction says when it starts).
 */
export function firstScreen({ connected, indexOn = false }) {
    return connected || indexOn ? 'home' : 'welcome';
}

const upperFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * What became of each agent enable was asked to connect: its step when it had one (added, or why it failed); else what
 * the program said of it. An agent it cannot add from here (its command is not in PATH) gets no step at all: enable says
 * so only in the closing notes of its done event, in one that starts with the agent's name ("Claude Code: its command
 * is not in PATH. Inside Claude Code: …"), and status has a note of its own (statusAgents, status's agents). ids: the
 * agents asked; steps: their step events as onAgentEvent keeps them. [{agent, name, status: done|failed|running|skipped,
 * message, details, note}]: skipped, no step; note, what was said of it (null when nothing was).
 */
export function agentOutcomes(ids, steps = [], done = null, statusAgents = []) {
    return ids.map((id) => {
        const name = agentName(id);
        const step = steps.find((s) => s.agent === id);
        if (step) return { name, note: null, ...step };
        const said = (done?.notes ?? []).find((n) => n.startsWith(`${name}: `));
        const note = said ? upperFirst(said.slice(name.length + 2)) : (statusAgents.find((a) => a.id === id)?.notes?.[0] ?? null);

        return { agent: id, name, status: 'skipped', message: null, details: null, note };
    });
}

/**
 * What starts by itself, from index.status, with no step to wait on:
 *   connecting  the person just connected their agents on the welcome (its button says the sessions are indexed here):
 *               the index is turned on whatever it was, and read unless it is read already or a run goes on
 *   otherwise   the app starts for a person set up before: an index never turned on and never built is turned on and
 *               read (KeepPlain now works on this computer); one turned on and never read is read. One built and turned
 *               off since (in the terminal) is the person's decision, left off; a run that stopped, failed or found the
 *               index busy is explained with its own button, never started again unasked.
 * 'enable' (turn on, then read), 'run', or null.
 */
export function launchAction(st, { connecting = false } = {}) {
    // A newer version's index (built false, newer): nothing to build or read here — the update is the way.
    if (st?.newer) return null;
    const s = indexState(st);
    if (s === null || s === 'going') return null;
    if (connecting) {
        if (!st.enabled) return 'enable';
        return s === 'ready' ? null : 'run';
    }
    if (s === 'off') return st.built ? null : 'enable';

    return s === 'none' ? 'run' : null;
}

/**
 * Whether Home shows its one card that says KeepPlain works on this computer now and asks about the cloud: for a
 * signed-in person with an agent connected who never answered it here (the welcome's own question counts). saved: the
 * answer the app keeps for this account (main.mjs, settings.json), null when there is none, undefined while it is read.
 */
export function cloudQuestionNeeded({ signedIn, connected, saved }) {
    return Boolean(signedIn && connected && saved === null);
}

/** The answers the app keeps: no, yes, the person's own earlier choice kept, or the card closed to decide later. */
export const CLOUD_ANSWERS = ['off', 'on', 'keep', 'later'];

/** Auto mode as `keepplain status` gives it for the connected agents → the cloud answer shown picked. */
const SENDS = { on: 'on', off: 'off' };
/**
 * The cloud question's answer picked at first: no, unless every connected agent already sends every session (the person
 * said yes before: shown as it is); keep, when they chose something in between (team repositories only, on push, or one
 * mode per agent), which only Settings shows in full.
 */
export function cloudChoice(agents = []) {
    const modes = [...new Set(agents.map((a) => a.auto ?? 'off'))];
    if (!modes.length) return 'off';

    return modes.length === 1 && SENDS[modes[0]] ? SENDS[modes[0]] : 'keep';
}

/**
 * Whether an answer of the cloud question is what the person has now, said on it ("What you have now"): the yes picked
 * because every connected agent already sends every session — their own earlier setting, not the app's push. Not said
 * of no (the default, and what a new person has: nothing changes for them).
 */
export const cloudNow = (value, agents = []) => value === 'on' && cloudChoice(agents) === 'on';

/** What auto mode does now, in words, for the "keep" answer. */
export function sendingNow(agents = []) {
    const modes = [...new Set(agents.map((a) => a.auto ?? 'off'))];
    if (modes.length > 1) return 'it differs per agent';

    return { team: 'only sessions in your teams’ repositories go, to the team', push: 'a session goes when you push its commits', on: 'every session goes', off: 'nothing goes' }[modes[0]] ?? 'nothing goes';
}

const n = (value) => Number(value ?? 0).toLocaleString('en-US');
const sessions = (value) => `${n(value)} session${Number(value) === 1 ? '' : 's'}`;

/**
 * What a run would read (Count): how many, and of which agents, most first. found 0: nothing on this computer yet.
 * {total, agents: [{id, name, n}], text}.
 */
export function countParts(count) {
    if (!count) return null;
    const agents = Object.entries(count.agents ?? {})
        .filter(([, v]) => Number(v) > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([id, v]) => ({ id, name: agentName(id), n: Number(v) }));
    const waiting = Number(count.waiting ?? 0);
    let text;
    if (!Number(count.found)) text = 'No sessions on this computer yet: your agents add each one as it ends.';
    else if (!waiting) text = `All ${sessions(count.found)} on this computer are indexed already.`;
    else if (Number(count.indexed)) text = `${sessions(waiting)} to read: ${n(count.new)} new, ${n(count.changed)} changed since they were read.`;
    else text = `${sessions(waiting)} to read.`;

    return { total: waiting, agents, text };
}

/** A run as it goes, in words: {text, value, max} (value and max for the bar; null while there is no total yet). */
export function runProgress(run) {
    if (!run) return null;
    const total = Number(run.total ?? 0);
    const done = Number(run.done ?? 0);
    const failed = Number(run.failed ?? 0) ? `, ${n(run.failed)} could not be read` : '';
    // Its state could not be written at some moment (a full disk): the count told may be behind; its end is told all
    // the same (index.finished), so it is not shown as a count that stands.
    if (run.state_unwritten && (run.status === 'running' || run.status === 'listing' || run.status === 'starting')) {
        return { text: `Indexing goes on, but how far it is could not be written${run.state_unwritten === 'disk_full' ? ' (the disk is full)' : ''}: the count may be behind. Its end is told all the same`, value: null, max: null };
    }
    switch (run.status) {
        case 'starting':
            return { text: 'Starting… if an agent is indexing a session right now, this waits for it.', value: null, max: null };
        case 'listing':
            return { text: 'Looking through your agents’ folders…', value: null, max: null };
        case 'running':
            // Read: new or changed since the last run (the first run reads every one it looks at: said once).
            return { text: `${n(done)} of ${sessions(total)} looked at${Number(run.indexed) && Number(run.indexed) !== done ? `, ${n(run.indexed)} of them new or changed` : ''}${failed}`, value: done, max: total || null };
        default:
            return { text: `${n(done)} of ${sessions(total)} looked at${failed}`, value: done, max: total || null };
    }
}

/**
 * The one place that says an index not read through (IndexState: index.status index, index.finished index, blame.edits
 * index), the same words in the sidebar, Home, Storage and Blame: {why, title, text, short, action: [name, label] |
 * null, detail}, or null when it is read through (or there is no IndexState: an older program). By why: new, cleared,
 * rebuild, upgrade, stopped; and the sessions a run could not write, by kind (failed: disk_full, locked, other), whatever
 * why is. error: the last run's error text, only shown as it is (detail) for the "other" kind, never read for its kind.
 */
export function indexStateWords(index, { error = null, newer = null } = {}) {
    // The index on this computer was written by a newer version of KeepPlain (index.status newer, -32008): this program
    // leaves it as it is; nothing to read, clear or bring back here — the app's update is the way.
    if (newer) return newerIndexWords(newer);
    if (!index || index.complete !== false) return null;
    const why = index.why ?? null;
    const held = Number(index.sessions ?? 0);
    const failed = index.failed ?? null;
    const were = (count) => `${sessions(count)} ${Number(count) === 1 ? 'was' : 'were'}`;
    // The sessions a run could not write, by kind: each its fact and what to do; the full disk first.
    const kinds = [];
    if (Number(failed?.disk_full)) kinds.push({ fact: `There is no space left on the disk: ${were(failed.disk_full)} not read.`, advice: 'Free some space, then continue indexing.', short: `Disk full: ${n(failed.disk_full)} not read`, label: 'Continue indexing' });
    if (Number(failed?.locked)) kinds.push({ fact: `${sessions(failed.locked)} could not be read while another program held the index.`, advice: 'Continue indexing to read them.', short: `${sessions(failed.locked)} not read`, label: 'Continue indexing' });
    if (Number(failed?.other)) kinds.push({ fact: `${sessions(failed.other)} could not be read.`, advice: 'Continue indexing to read them.', short: `${sessions(failed.other)} not read`, label: 'Continue indexing', detail: true });
    const detail = kinds.some((k) => k.detail) && error ? String(error) : null;
    const facts = (list) => list.map((k) => k.fact).join(' ');
    const base = {
        new: { title: 'The first indexing of your sessions stopped before the end.', text: 'Continue it.', short: 'Indexing stopped', action: ['ix-run', 'Continue indexing'] },
        cleared: { title: held ? `The index was cleared: it holds only the ${n(held)} ${held === 1 ? 'session' : 'sessions'} added since.` : 'The index is empty: it was cleared.', text: 'Read your sessions back.', short: held ? 'Index cleared' : 'Index is empty', action: ['ix-run', 'Read my sessions back'] },
        rebuild: { title: 'Reading every session again stopped before the end.', text: 'Continue it.', short: 'Indexing stopped', action: ['ix-run', 'Continue indexing'] },
        upgrade: { title: 'The index is being updated: it reads your sessions again after an update of KeepPlain.', text: 'It goes on by itself.', short: 'Index updating', action: ['ix-toggle', 'See how far it is'] },
        stopped: { title: 'Indexing stopped before the end.', text: 'Continue it.', short: 'Indexing stopped', action: ['ix-run', 'Continue indexing'] },
    }[why];
    if (base) return { why, ...base, text: kinds.length ? `${facts(kinds)} ${base.text}` : base.text, detail };
    if (kinds.length) {
        const [first, ...rest] = kinds;
        return { why: why ?? 'failed', title: first.fact, text: `${rest.length ? `${facts(rest)} ` : ''}${first.advice}`, short: first.short, action: ['ix-run', first.label], detail };
    }

    return { why, title: 'The index has not read all your sessions yet.', text: 'Continue indexing to read them.', short: 'Index not read through', action: ['ix-run', 'Continue indexing'], detail };
}

/**
 * A store written by a newer version of KeepPlain than this program (index.status newer, -32008 {store, schema, reads}):
 * the same words everywhere, and the update as the only way (no reading, clearing or bringing back).
 */
export function newerIndexWords(newer) {
    if (!newer) return null;

    return { why: 'newer', title: 'The index on this computer was written by a newer version of KeepPlain.', text: 'Update the app to use it.', short: 'Update the app', action: ['ix-update', 'Check for updates'], detail: null };
}

/** Whether an answer of serve said the index is a newer version's (-32008). */
export const isNewer = (r) => r?.code === -32008;

/**
 * The sidebar's line for an index that is not read through while no run goes (index.status: it says no more than this):
 * {kind, text, action: [name, label], body} or null. Empty (built, no session: cleared on the Storage page) — the way
 * to Storage, where it is read back; the last run of every session left sessions unread (it failed on them: a full
 * disk, a locked file) — read them again.
 */
export function idleIndexLine(st) {
    // A newer version's index: said whatever the run's state (none of this program's runs touches it).
    if (st?.newer) {
        const w = newerIndexWords(st.newer);
        return { kind: 'warn', text: w.short, action: w.action, body: `${w.title} ${w.text}`, detail: null };
    }
    const s = indexState(st);
    if (s === null || s === 'going' || s === 'off') return null;
    // The program says it (index.status index, plugin-blame-10): its words, no guess from the run.
    if ('index' in st) {
        const w = indexStateWords(st.index, { error: st.run?.error ?? null });
        return w ? { kind: 'warn', text: w.short, action: w.action, body: `${w.title} ${w.text}`, detail: w.detail } : null;
    }
    // An older program, without IndexState: what index.status shows of it.
    if (s !== 'ready') return null;
    if (st.built && !Number(st.sessions ?? 0)) {
        return { kind: 'warn', text: 'Index is empty', action: ['ix-storage', 'Open Storage'], body: 'The index holds no session: it was cleared. Sessions, Search, Tasks and Blame show only the sessions your agents add as they end until it is read back, on the Storage page.' };
    }
    const run = st.run;
    const failed = Number(run?.failed ?? 0);
    if (run?.scope === 'all' && run.status === 'done' && failed > 0) {
        return { kind: 'warn', text: `${n(failed)} ${failed === 1 ? 'session' : 'sessions'} not read`, action: ['ix-run', 'Continue indexing'], body: `The last indexing could not read ${sessions(failed)}${run.error ? `: ${String(run.error).replace(/\.?$/, '.')}` : '.'} Until they are read, Blame and Search do not know of them. Reading again picks them up; the Storage page shows what the index holds.` };
    }

    return null;
}

/** A run in a few words for the sidebar: {text, value, max}; the bar only once the total is known. */
export function runShort(run) {
    if (!run) return null;
    const total = Number(run.total ?? 0);
    if (run.status === 'starting' || run.status === 'listing' || !total || run.state_unwritten) return { text: 'Indexing…', full: 'Indexing sessions…', value: null, max: null };

    // Short enough for the menu that the count is always whole; the whole words in its tooltip (and with the menu folded).
    return { text: `Indexing · ${n(run.done)} of ${n(total)}`, full: `Indexing sessions · ${n(run.done)} of ${n(total)}`, value: Number(run.done ?? 0), max: total };
}

/** Why a run ended without finishing, in words a person can act on. */
export function runEndText(run) {
    const where = Number(run?.total) ? ` at ${n(run.done)} of ${n(run.total)}` : '';
    switch (run?.status) {
        case 'stopped':
            return `Indexing stopped before it finished${where}: its process ended half way (the computer may have restarted). Indexing again goes on where it stopped.`;
        case 'failed':
            return `Indexing failed${where}: ${run.error ? String(run.error).replace(/\.?$/, '.') : 'KeepPlain did not say why.'}`;
        case 'busy':
            return 'Another indexing run, started by an agent, held the index for over a minute, so this one did not start. Try again in a moment.';
        default:
            return '';
    }
}

/**
 * The honest comparison the cloud question shows (the plan, section 3, "On this computer or in the cloud"): what leaves
 * and where it is kept first, then what gets better; only what is there, no numbers. Rows of [what, here, cloud]. The
 * memory row is the plan's "Rule suggestions" as the memory works now (memory-plan.md, 27.11): without the cloud the
 * agent proposes records as it works and the person accepts them. "Other computers" and "Works offline" wait for the
 * cloud to sync back into this computer's index (L5/L6), so they are not shown.
 */
export const COMPARISON = [
    ['Where sessions are', 'Only on this computer. None is sent','Also a slimmed copy with secrets hidden, in your private space on keepplain.com until you delete it'],
    ['Finding past work', 'By the words in your sessions and the names your agents gave them', 'Also by titles and summaries a model writes for each session, so other words find it too'],
    ['Tasks', 'Grouped by git, branch and shared files; unsure cases are asked', 'Unsure cases decided with each session’s summary'],
    ['Memory', 'Your agent proposes what to remember as it works. Nothing reaches a new session until you accept it', 'Also rules our model suggests from mistakes you corrected twice, at no cost to you. They wait for you too'],
    ['Readable sessions', 'The full session, turn by turn', 'Also a short summary: the prompts, interventions and fails that mattered'],
    ['Share and publish', 'Send one session you pick, when you pick it', 'Publish a session, put “How this change was built” in a pull request'],
];

/** The comparison as a table: the default column marked, what leaves first, each row one line where it fits. */
export function comparisonHtml() {
    return `<table class="compare"><thead><tr><th scope="col"><span class="sr">What</span></th>
            <th scope="col" class="here">${icon('lock', 'sm')}On this computer <span class="faint">(default)</span><small>Your sessions never leave it</small></th>
            <th scope="col">${icon('cloud', 'sm')}With cloud sync<small>Sent as your agents work</small></th></tr></thead>
        <tbody>${COMPARISON.map(([what, here, cloud]) => `<tr><th scope="row">${esc(what)}</th><td class="here">${esc(here)}</td><td>${esc(cloud)}</td></tr>`).join('')}</tbody></table>`;
}

/**
 * Why an index run asked for did not start, in words, or null when it did (Дополнение 23, finding 9: the program said
 * {started: true, run: null} and the window said nothing, its menu "Indexing stopped" for ever). Any answer that is not
 * a run going is said: the program's refusal, a run with no process, a run that ended at once with its error.
 */
export function runStartError(r) {
    if (!r?.ok) return `Could not start indexing: ${r?.error || 'KeepPlain did not answer.'}`;
    const run = r.result?.run ?? null;
    if (run?.error) return `Indexing did not start: ${run.error}`;
    if (run?.status === 'failed') return 'Indexing did not start: it stopped at once, and KeepPlain gave no reason.';
    if (!run) return r.result?.started === false ? 'Indexing did not start: KeepPlain gave no reason.' : 'Indexing did not start: the program gave no process for it.';
    return null;
}
