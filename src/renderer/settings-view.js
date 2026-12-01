// Settings' words (Дополнение 19), checked against the program's code (the plugin's scripts: auto.mjs, enable.mjs,
// rules.mjs, usage-metrics.mjs, pricing.mjs, build-state.mjs, mcp.mjs, update.mjs) and the app's (main.mjs,
// src/main/updater.mjs): the page's places, what goes over the network with each setting and without one, when each
// setting applies, the words to hide typed several at once, and what disconnecting does and does not do. No DOM:
// test/settings-view.test.mjs.

/**
 * The places of the page (Дополнение 22: no menu of them; a link elsewhere in the app scrolls to one: openSettingsAt):
 * each an element id set-<id>. Its quiet group headings are the page's only division.
 */
export const SECTIONS = [
    { id: 'sending', title: 'Sending sessions' },
    { id: 'in-sessions', title: 'In your sessions' },
    { id: 'words', title: 'Hidden words' },
    { id: 'usage', title: 'Usage reports' },
    { id: 'prices', title: 'Prices of tokens' },
    { id: 'storage', title: 'Storage' },
    { id: 'network', title: 'Also over the network' },
    { id: 'about', title: 'About and updates' },
    { id: 'disconnect', title: 'Disconnect' },
];

/** When a setting takes effect, as the program reads it (each hook rereads its file; the server checks each time). */
export const APPLIES = {
    auto: 'Applies at once, to sessions running now too.',
    rules: 'Applies from the next session’s start.',
    nudge: 'Applies at once.',
    words: 'Applies to what is sent from now on; nothing sent before changes.',
    usage: 'Applies at once.',
    limits: 'Applies at once.',
    prices: 'Applies at once.',
};

/**
 * What goes over the network with a setting on, said once, in that setting's own description (Дополнение 22: no second
 * list of the same settings). site: the site's host.
 */
export const goesWith = {
    sessions: (site) => `Goes to your private drafts on ${site}, or your team’s space for a team’s repository: the session with secrets and your hidden words replaced first, its git changes and token counts.`,
    rules: (site) => `To get them, the program sends ${site} the kinds of project (stacks) and the repository’s GitHub owner. No code.`,
    usage: (site) => `Goes to ${site} once a day: which screens you opened and how often, the versions you run, your system, and when something broke. Never your sessions, code, file names or what you search for.`,
};

/**
 * "Also over the network": what goes and has no setting above it, a line each, no state and no switch. The plan limits'
 * numbers have their switch on Plan limits only. facts: {site, signedIn}.
 */
export function networkLines({ site = 'keepplain.com', signedIn = true } = {}) {
    return [
        { id: 'account', what: 'Your account', text: signedIn ? `Your sign-in goes to ${site} with each request that needs it; while the app runs, also the ids of the sessions you sent, to show what became of them (every six hours).` : `You are signed out: nothing that needs your account goes to ${site}.` },
        { id: 'updates', what: 'Checking for updates', text: 'GitHub is asked for the app’s and the program’s releases, with only the app’s version: every six hours while the app runs; the program checks itself only when you run it in a terminal.' },
        { id: 'limits', what: 'Your plan limits’ numbers', text: `Once a day to ${site}, only if you turn it on in Plan limits: your plan, dollars per percent and the weights, with their dates. Never a session.`, link: { view: 'limits', label: 'Plan limits' } },
        { id: 'library', what: 'The library tools', text: `When your agent searches sessions other developers published: a short description of the task and the stack go to ${site}.` },
        { id: 'terminal', what: 'Commands you run yourself', text: 'keepplain share, use and blame (blame only with the index off) send what each says, when you run them.' },
    ];
}

/** Words to hide, typed several at once: split at commas and line ends, trimmed, each once, none already there. */
export function splitWords(text, have = []) {
    const seen = new Set(have.map((w) => w.toLowerCase()));
    const out = [];
    for (const raw of String(text ?? '').split(/[,\n]/)) {
        const w = raw.trim();
        if (!w || seen.has(w.toLowerCase())) continue;
        seen.add(w.toLowerCase());
        out.push(w.slice(0, 200));
    }

    return out;
}

/**
 * What the person reads before disconnecting (the app's own window, Cancel first): what happens, and what stays, as
 * `keepplain disable --yes` (enable.mjs: every agent's plugin, hooks and tools, the git hooks it put in) and
 * `keepplain logout` (this computer's sign-in only) do it.
 */
export function disconnectWords(site = 'keepplain.com') {
    return {
        title: 'Disconnect this computer from KeepPlain?',
        happens: [
            'KeepPlain is taken out of every agent: its plugin, hooks and tools, and the git hooks it put in your repositories.',
            `You are signed out on this computer. The sign-in stays valid on ${site} until you remove it there (Settings → Agent plugins).`,
        ],
        stays: [
            'On this computer: the index of your sessions, the memory, the snapshots, your settings and the plan limits’ recording. Connecting again uses them as they are.',
            `On ${site}: your drafts and Builds.`,
            'Your agents’ own session files.',
        ],
        yes: 'Disconnect',
    };
}

/**
 * What the last fetch of the site's rules brought (rules.status, new 1.12.2026), in one line: how many rules came for how
 * many repositories, and when the site was last asked. ago: how a time is said ("2 hours ago").
 */
export function rulesLine(rs, ago) {
    if (!rs) return '';
    if (!rs.on) return rs.off_by === 'environment' ? 'Off by KEEPPLAIN_RULES=0 in the environment: the site is not asked.' : '';
    const repos = Array.isArray(rs.repositories) ? rs.repositories : [];
    if (!rs.checked_at) return 'Not checked yet: the site is asked when a session starts, at most once an hour.';
    const withRules = repos.filter((r) => Number(r.rules) > 0);
    const rules = withRules.reduce((s, r) => s + Number(r.rules), 0);
    const off = repos.some((r) => r.off_on_site) ? ' Rules are turned off for your account on the site.' : '';
    const when = `checked ${ago(rs.checked_at)}`;
    if (!rules) return `No rules came for this computer’s repositories; ${when}.${off}`;

    return `${rules.toLocaleString('en-US')} ${rules === 1 ? 'rule' : 'rules'} for ${withRules.length.toLocaleString('en-US')} ${withRules.length === 1 ? 'repository' : 'repositories'}; ${when}.${off}`;
}

/**
 * What the privacy check found in a text tried (privacy.check), a line each: a kind's places and different values (never
 * a value), those kept as the person chose, the home folders shortened; none: that it found nothing.
 */
export function trialLines(result) {
    if (!result) return [];
    const lines = (result.found ?? []).map((f) => {
        const places = Number(f.count ?? 0);
        const kept = Number(f.kept ?? 0);
        return `${f.label || f.type}: ${places.toLocaleString('en-US')} ${places === 1 ? 'place' : 'places'}${Number(f.values) > 1 ? `, ${Number(f.values).toLocaleString('en-US')} different` : ''}${kept ? `, ${kept.toLocaleString('en-US')} kept as you chose` : ''}`;
    });
    if (Number(result.paths)) lines.push(`Home folders shortened to ~: ${Number(result.paths).toLocaleString('en-US')}`);

    return lines.length ? lines : ['Nothing found to hide in this text.'];
}
