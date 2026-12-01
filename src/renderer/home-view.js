// Home's words and what it shows, from what `keepplain serve` and `keepplain status` give (Дополнение 16): the one line
// on where sessions go, an agent's line of two facts, the figures as tiles, and what waits for the person. No DOM:
// test/home-view.test.mjs.

/** How many recent sessions Home lists. */
export const RECENT = 6;

/**
 * The line under Home's title: where the sessions are and whether any leave, by the connected agents' auto mode (as
 * sendingNow in setup.js reads it). {mode, text}: mode off, on, team, push or mixed.
 */
export function sendingLine(agents = [], host = 'keepplain.com') {
    const modes = [...new Set(agents.map((a) => a.auto ?? 'off'))];
    const mode = modes.length > 1 ? 'mixed' : (modes[0] ?? 'off');
    const text = {
        off: 'Sessions stay on this computer',
        on: `Every session also goes to ${host}`,
        team: 'Only your teams’ sessions go',
        push: 'A session goes when you push its commits',
        mixed: 'It differs per agent',
    }[mode] ?? 'Sessions stay on this computer';

    return { mode: text === 'Sessions stay on this computer' ? 'off' : mode, text };
}

/** What an agent's auto mode sends, after "Connected · ". */
const SENDS = { off: 'sessions stay here', on: 'sends every session', team: 'sends team sessions', push: 'sends on push' };

/**
 * An agent's line on Home: two facts apart, whether it is connected to KeepPlain and whether its sessions leave this
 * computer. {text, on}: on, the switch's side.
 */
export function agentLine(a) {
    if (!a.present) return { text: 'Not installed', on: false };
    if (!a.connected) return { text: a.can_install === false ? 'Not connected · needs a step by hand' : 'Not connected', on: false };

    return { text: `Connected · ${SENDS[a.auto ?? 'off'] ?? SENDS.off}`, on: true };
}

const count = (value) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));

/**
 * Home's tiles, each to its screen: sessions in the index, projects, memory records in force (with how many wait, a
 * link to the inbox) and tasks. A figure the program did not give is no tile. growing: the index is being read, so
 * the index's figures are what is read so far.
 */
export function homeTiles({ sessions, projects, active, waiting = 0, tasks, growing = false } = {}) {
    const tiles = [
        { id: 'sessions', value: count(sessions), label: 'sessions', one: 'session', view: 'sessions', grows: growing },
        { id: 'projects', value: count(projects), label: 'projects', one: 'project', view: 'sessions', grows: growing },
        { id: 'memory', value: count(active), label: 'memory records in force', one: 'memory record in force', view: 'memory', waiting: count(waiting) ?? 0 },
        { id: 'tasks', value: count(tasks), label: 'tasks', one: 'task', view: 'tasks', grows: growing },
    ];

    return tiles.filter((t) => t.value !== null).map(({ one, ...t }) => (t.value === 1 ? { ...t, label: one } : t));
}

/**
 * What waits for the person, a line each with its count and where it opens: records the agents proposed or flagged
 * (Memory's inbox), the rules from the site, and tasks whose sessions ask whether they belong. Empty when nothing waits.
 */
export function waitingRows({ counts = null, doubts = 0 } = {}, host = 'keepplain.com') {
    const records = (count(counts?.waiting) ?? 0) + (count(counts?.flagged) ?? 0) + (count(counts?.archive_requests) ?? 0);
    const site = count(counts?.site_waiting) ?? 0;
    const asked = count(doubts) ?? 0;
    const s = (n) => (n === 1 ? '' : 's');

    return [
        { id: 'memory', n: records, text: `memory record${s(records)} to decide on`, view: 'memory' },
        { id: 'site', n: site, text: `rule${s(site)} from ${host} to review`, view: 'memory' },
        { id: 'doubts', n: asked, text: `question${s(asked)} about tasks`, view: 'tasks' },
    ].filter((r) => r.n > 0);
}
