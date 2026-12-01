// The words for where sessions go, one dictionary for every screen that says it (Дополнение 19): Home's line, the cloud
// card on Home and the welcome, Settings' choices and its list of what leaves this computer. The modes are the
// program's `keepplain auto` per agent: off, on, team, push. No DOM: test/settings-view.test.mjs.

/**
 * Each mode: title (a choice in Settings and the cloud card), short (the list of what leaves: "Every session"),
 * line (Home's line under its title; {site} is the site's host).
 */
export const SEND_MODES = {
    off: { title: 'Keep them on this computer', short: 'Off', line: 'Sessions stay on this computer' },
    on: { title: 'Send every session', short: 'Every session', line: 'Every session also goes to {site}' },
    team: { title: 'Only your teams’ sessions', short: 'Only your teams’', line: 'Only your teams’ sessions go' },
    push: { title: 'When you push', short: 'On push', line: 'A session goes when you push its commits' },
    mixed: { title: 'Differs per agent', short: 'Differs per agent', line: 'It differs per agent' },
};

/** The mode of these agents together: one of SEND_MODES' keys, mixed when they differ, off with none. */
export function modeOf(agents = []) {
    const modes = [...new Set(agents.map((a) => a.auto ?? 'off'))];
    if (modes.length > 1) return 'mixed';

    return SEND_MODES[modes[0]] ? modes[0] : 'off';
}

/** A mode's words: title, short and line (the site's host put in). */
export function sendWords(mode, site = 'keepplain.com') {
    const m = SEND_MODES[mode] ?? SEND_MODES.off;

    return { ...m, line: m.line.replace('{site}', site) };
}
