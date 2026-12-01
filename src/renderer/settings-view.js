// Settings' words (Дополнение 19), checked against the program's code (the plugin's scripts: auto.mjs, enable.mjs,
// rules.mjs, usage-metrics.mjs, pricing.mjs, build-state.mjs, mcp.mjs, update.mjs) and the app's (main.mjs,
// src/main/updater.mjs): the page's sections, everything that goes over the network from this computer, when each
// setting applies, the words to hide typed several at once, and what disconnecting does and does not do. No DOM:
// test/settings-view.test.mjs.
import { modeOf, sendWords } from './send-words.js';

/** The page's sections, in order: each an anchor in the page's own list. */
export const SECTIONS = [
    { id: 'sending', title: 'Sending sessions' },
    { id: 'in-sessions', title: 'In your sessions' },
    { id: 'outgoing', title: 'What leaves this computer' },
    { id: 'words', title: 'Hidden words' },
    { id: 'prices', title: 'Prices of tokens' },
    { id: 'storage', title: 'Storage' },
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
 * Everything that leaves this computer, a row each: what it is, whether it goes now (in words), where to, what it
 * carries, and where it is changed: a section of this page (section), its own switch shown here and on its screen
 * (switch: the same state, one source), or nothing to change but the agents being connected (none). show: where the
 * program can show what goes. Some come in rather than go out (incoming): what goes out to get them is said.
 * facts: {agents (connected, with auto), site, signedIn, user, usage (true|false|null), limitsShare (true|false|null),
 * pricesOnline (true|false|null), updates ('on'|'off'), rules (true|false)}.
 */
export const OUTGOING_IDS = ['sessions', 'usage', 'limits', 'prices', 'updates', 'account', 'rules', 'library', 'terminal'];
export function outgoingRows(f = {}) {
    const site = f.site ?? 'keepplain.com';
    const mode = modeOf(f.agents ?? []);
    const onOff = (v) => (v === null || v === undefined ? 'Not known' : v ? 'On' : 'Off');
    const signedOut = !f.signedIn;

    return [
        {
            id: 'sessions', what: 'Your agents’ sessions', state: f.agents?.length ? sendWords(mode).short : 'Off',
            to: `your private drafts on ${site}, or your team’s space for a team’s repository`,
            carries: 'The session with secrets and your hidden words replaced first, its git changes and token counts. A session you send yourself goes only after you saw what goes.',
            control: { kind: 'section', section: 'sending', label: 'Change' }, show: { kind: 'go', view: 'sessions', label: 'Sessions: Send… shows what goes' },
        },
        {
            id: 'usage', what: 'Daily usage report', state: onOff(f.usage),
            to: site, carries: 'Counts of screens and actions, versions, your system. Never your sessions, code, file names or what you search for.',
            control: { kind: 'below', label: 'Its switch is below' }, show: { kind: 'usage', label: 'Show what is sent' },
        },
        {
            id: 'limits', what: 'Your plan limits’ numbers, for everyone’s medians', state: onOff(f.limitsShare),
            to: site, carries: 'Only the fitted numbers: your plan, dollars per percent and the weights, with their dates. Never a session.',
            control: { kind: 'switch', action: 'limits-share', label: 'Send my numbers once a day' }, show: { kind: 'go', view: 'limits', label: 'Plan limits shows them' },
        },
        {
            id: 'prices', what: 'Asking for the price table', state: onOff(f.pricesOnline),
            to: site, carries: 'A plain request with no sign-in and nothing about you: the site sees only your computer’s address. Every three hours while the app runs, also when signed out.',
            control: { kind: 'section', section: 'prices', label: 'Change' }, show: null,
        },
        {
            id: 'updates', what: 'Checking for updates', state: f.updates === 'off' ? 'Off' : 'On',
            to: 'GitHub (the app’s and the program’s releases)', carries: 'Only the app’s version. The app checks every six hours; the program checks itself only when you run it in a terminal.',
            control: { kind: 'section', section: 'about', label: 'Check now' }, show: null,
        },
        {
            id: 'account', what: signedOut ? 'Your account' : `Your account${f.user ? ` (@${f.user})` : ''}`, state: signedOut ? 'Signed out' : 'Signed in',
            to: site, carries: signedOut ? 'Nothing: signed out, nothing that needs your account goes.' : 'Your sign-in with each request that needs it; and, while the app runs, the ids of the sessions you sent, to show what became of them (every six hours).',
            control: { kind: 'section', section: 'disconnect', label: signedOut ? 'Sign in on Home' : 'Sign out: Disconnect' }, show: null,
        },
        {
            id: 'rules', what: 'Your rules from the site (they come in)', state: f.rules ? 'On' : 'Off', incoming: true,
            to: site, carries: 'To get them: the kinds of project (stacks) and the repository’s GitHub owner. No code.',
            control: { kind: 'section', section: 'in-sessions', label: 'Change' }, show: { kind: 'go', view: 'memory', label: 'Memory shows them' },
        },
        {
            id: 'library', what: 'The library tools your agent calls', state: 'When your agent asks',
            to: site, carries: 'A short description of the task and the stack, when your agent searches sessions other developers published.',
            control: { kind: 'none', label: 'Ends when the agent is disconnected' }, show: null,
        },
        {
            id: 'terminal', what: 'Commands you run yourself', state: 'Only when you run them',
            to: site, carries: 'keepplain share, use and blame (blame only with the index off) send what each says, when you run it.',
            control: { kind: 'none', label: '' }, show: null,
        },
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
