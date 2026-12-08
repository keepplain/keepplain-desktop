// Settings' words (Дополнение 19), checked against the program's code (the plugin's scripts: auto.mjs, enable.mjs,
// rules.mjs, usage-metrics.mjs, pricing.mjs, build-state.mjs, mcp.mjs, update.mjs) and the app's (main.mjs,
// src/main/updater.mjs): the page's places, what goes over the network with each setting and without one, when each
// setting applies, the words to hide typed several at once, and what disconnecting does and does not do. No DOM:
// test/settings-view.test.mjs.
import { USAGE_GOES } from './usage-view.js';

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
    blameTeam: 'Applies from the next Blame.',
    words: 'Applies to what is sent from now on; nothing sent before changes.',
    usage: 'Applies at once.',
    limits: 'Applies at once.',
    prices: 'Applies at once.',
    theme: 'Applies at once.',
};

/** The app's theme (Дополнение 26): its nativeTheme.themeSource, kept by the app (src/main/prefs.mjs THEMES). */
export const THEME_CHOICES = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
];

/**
 * What goes over the network with a setting on, said once, in that setting's own description (Дополнение 22: no second
 * list of the same settings). site: the site's host. Дополнение 24 (finding 2): each line is the program's table of what
 * leaves (its step 15, by its code: what, when, where, what it carries, what turns it off), nothing it does not confirm;
 * where the program's behaviour is in question and not changed yet, the words say it as it is.
 */
export const goesWith = {
    sessions: (site) => `With your sign-in, to your private drafts on ${site}, or your team’s space for a team’s repository: the session itself, with secrets and your hidden words replaced first; its title, the project’s folder name, its git details (remote, branch, commits with their subjects, how much changed), its token counts, the privacy check’s summary, and the task and earlier sessions it goes with.`,
    // "Only your teams' sessions" (the program's step 17, its table's row 7): decided on this computer from the teams'
    // list (lib/teams.mjs), GET /api/v1/me with no repository, at most hourly; a team waiting for consent gets nothing.
    team: (site) => `Which repository is a team’s is decided on this computer, from the list of your teams: the program asks ${site} for that list with your sign-in, at most once an hour, and sends nothing about a repository. A session of no team’s repository does not leave this computer, nor does anything about it. A team waiting for your consent gets nothing until you agree.`,
    // Rows 2 and 1: the site's rules (only in a repository or a folder of a known kind) and a team's rules; rules off stops both.
    rules: (site) => `To get them: at a session’s start, only in a git repository or a folder of a known kind of project, at most once an hour for each folder (sooner when what is asked about changes) and an hour after a failure, the program asks ${site}, with your sign-in, the kinds of project (stacks), the repository’s GitHub owner and the names of the team rule blocks in its .keepplain/uses.json. No code.`,
    teamRules: (site) => `In a repository whose .keepplain/uses.json names a team’s rules, a session’s start also asks ${site} for them, with your sign-in, the team and the kind of project, at most every six hours and an hour after a failed check. This switch stops that too: off, a team’s block in the repository’s files works as written, and you are not told when the team changes it.`,
    // The usage report: its words are usage-view.js USAGE_GOES, one source with Home’s question.
    usage: USAGE_GOES.full,
};

/**
 * Дополнение 25: each of them in one short line first, what goes and where in general words, and the whole of it (goesWith
 * and the rest) a click away ("What exactly goes"). A short line never promises less than the whole: what no switch
 * stops, or what is always asked, is in it, not behind the click.
 */
export const goesShort = {
    sessions: (site) => `Each session that goes, with secrets and your hidden words replaced, its git details and token counts, to your drafts or your team’s space on ${site}.`,
    team: (site) => `Decided on this computer: the list of your teams is asked of ${site} at most once an hour, and nothing about a repository of no team’s leaves.`,
    rules: (site) => `Your stacks, the repository’s owner and its team rule blocks, to ${site} at a session’s start. Off, nothing asks the site for rules by itself.`,
    usage: USAGE_GOES.short,
    prices: (site) => `A request for the price table, with no account, every few hours while the app runs, to ${site}.`,
    limits: (site) => `Your plan and its fitted numbers, with your account, once a day, to ${site}; never a session.`,
};

/**
 * A short line and "What exactly goes" beside it, opening the whole in place (a button: the keyboard opens it too).
 * id: the one open or not (state.exactOpen); full: the whole, already HTML-safe paragraphs or a list.
 */
export function exactHtml({ id, short, full, open = false, inline = false, esc = (s) => s }) {
    const tag = inline ? 'span' : 'p';
    return `<${tag} class="small muted m0 set-short">${esc(short)} <button class="link small set-exact-btn" type="button" data-action="exact-toggle" data-id="${esc(id)}" aria-expanded="${open}" aria-controls="exact-${esc(id)}">What exactly goes</button></${tag}>${open ? `<div class="small muted set-exact" id="exact-${esc(id)}">${full}</div>` : ''}`;
}

/**
 * "Also over the network": what goes and has no setting above it, a line each, no state and no switch. The plan limits'
 * numbers have their switch on Plan limits only. facts: {site, signedIn}.
 */
export function networkLines({ site = 'keepplain.com', signedIn = true } = {}) {
    // Each line short (Дополнение 25), its whole text a click away; what no switch stops is in the short one.
    const short = {
        account: signedIn ? `Who you are, with your sign-in, when you sign in, open Home, connect an agent or prepare a send; while the app runs, the ids of every session sent from here, to ${site}.` : null,
        library: `The list of the library tools is asked for at ${site}/mcp at most once a day, signed in or not; no switch stops it. What your agent asks them goes there too.`,
        limits: `Only if you turn it on in Plan limits: your plan and its fitted numbers, with your sign-in, once a day, to ${site}.`,
        updates: 'GitHub is asked for the app’s releases while it runs, and for the program’s when you run it in a terminal.',
        terminal: `keepplain commands send what each says, to ${site}; the import of past sessions goes on by itself once started; with share auto on, each session’s start asks it about the repository.`,
    };
    return [
        { id: 'account', what: 'Your account', text: signedIn ? `${site} is asked who you are (GET /api/v1/me), with your sign-in: when you sign in, each time Home opens, when an agent is connected, when you turn sending on, and when a session is prepared to send. While the app runs, also the ids of every session sent from here, 500 at a time, to show what became of them: shortly after it starts, every six hours and a minute after a send.` : `You are signed out: nothing that needs your account goes to ${site}.` },
        { id: 'library', what: 'The library tools', text: `With the index on, the program asks ${site}/mcp for the list of the library tools at most once a day and keeps it on this computer, with your sign-in, and also when you are signed out; no switch stops it. When your agent calls one of them, its name and what your agent wrote into it go to ${site}. With the index off, your agent connects to ${site}/mcp itself at its start and with each tool call, and the work-memory tools (search_my_work and the others) are answered there, with what your agent asks.` },
        { id: 'limits', what: 'Your plan limits’ numbers', text: `Once a day to ${site}, with your sign-in, only if you turn it on in Plan limits: the plan as the agent names it, the agent’s version, how many samples and answers, their dates, and for each window the fitted numbers (dollars and tokens per percent with their range and how many days it is over, the weights of models and kinds, how many steps were used and left out). The recording starts it, so it goes while you work in Claude Code or Codex, not only while the app runs; with nothing recorded, nothing goes. Never a session.`, link: { view: 'limits', label: 'Plan limits' } },
        { id: 'updates', what: 'Checking for updates', text: 'The app asks GitHub for its own releases when it starts and every six hours, with its version and no account. The program asks GitHub for its releases only when it is the single file you run in a terminal: after a command, at most once a day (KEEPPLAIN_NO_UPDATE_CHECK=1 stops it).' },
        { id: 'terminal', what: 'Commands you run yourself', text: `keepplain login, share, use, import-past and blame (blame with the index off; with it on, only in a team’s repository: see Teammates’ sessions in Blame) send what each says, when you run them. The import of past sessions, once you start it, goes on by itself: an agent’s session start runs it while it is not done, and so does Home when it finds it stopped; each step sends sessions to your private drafts and asks ${site} who you are. With share auto on (in a terminal, or from Settings → GitHub on ${site}), each session’s start asks ${site} at most once an hour for each repository whether sessions wait to be shared, with the repository’s GitHub address.` },
    ].map((l) => ({ ...l, short: short[l.id] ?? l.text }));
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
 * `keepplain logout` (this computer's sign-in only) do it. disable also takes out the plan limits' recording, as `limits
 * uninstall` does (the program's step 17): the person's status line back, the samples kept; connecting again does not
 * start it. limits: whether Plan limits records (state.limits.status.installed): true, false, or null when not read.
 * sharing: whether "Send my numbers" is on (state.limits.status.share.on), the same three. Neither disable nor logout
 * turns it off (limits/cli.mjs share.json): signed out nothing goes (it needs the sign-in), but once signed in and
 * connected again a Codex turn's end (lib/hooks.mjs stop) or a recording sample (limits record) sends the day's
 * numbers again, Claude Code's from the samples kept (shareNow) (finding 5 of the recheck). The usage reports stay on
 * too and go with the sign-in only (usage-metrics.mjs sendDue: signed_out). signedIn false (the account is optional):
 * nothing is said of signing out or of the site.
 */
export function disconnectWords(site = 'keepplain.com', { limits = null, sharing = null, signedIn = true } = {}) {
    const recording = 'it stops recording: your own status line in Claude Code is put back, and the samples stay. Connecting again does not start it; Plan limits does.';
    const numbers = 'nothing is sent while you are signed out, but once you sign in and connect again, the day’s numbers go again (at the end of a Codex turn, or once Plan limits records), from the samples kept here, Claude Code’s too. To stop that, turn it off on Plan limits first.';

    return {
        title: 'Disconnect this computer from KeepPlain?',
        happens: [
            'KeepPlain is taken out of every agent: its plugin, hooks and tools, and the git hooks it put in your repositories.',
            ...(limits === false ? [] : [limits ? `Plan limits records: ${recording}` : `If Plan limits records, ${recording}`]),
            ...(sharing === false ? [] : [sharing ? `“Send my numbers” stays on: ${numbers}` : `If “Send my numbers” is on, it stays on: ${numbers}`]),
            // Not signed in (the account is optional): there is no sign-in to forget, and nothing of the site to say.
            ...(signedIn ? [`You are signed out on this computer. The sign-in stays valid on ${site} until you remove it there (Settings → Agent plugins).`] : []),
        ],
        stays: [
            'On this computer: the index of your sessions, the memory, the snapshots, your settings and the plan limits’ samples. Connecting again uses them as they are.',
            signedIn ? 'While the app runs, asking for prices (no account). The usage reports, if they are on, stay on, and go only once you sign in again.' : 'While the app runs, asking for prices (no account).',
            ...(signedIn ? [`On ${site}: your drafts and Builds.`] : []),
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
    if (!rs.on) return rs.off_by === 'environment' ? 'Off by KEEPPLAIN_RULES=0 in the environment: the site is not asked for your rules.' : '';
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
