// Settings (Дополнения 19, 22), from its requirements: one dictionary of where sessions go on every screen; each setting
// once, with what goes while it is on in its own words; what goes with no setting in one short list; the plan limits'
// sharing switched on Plan limits only; words to hide added several at once; disconnecting says what happens and what stays, as the program does it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SEND_MODES, modeOf, sendWords } from '../src/renderer/send-words.js';
import { APPLIES, SECTIONS, disconnectWords, exactHtml, goesShort, goesWith, networkLines, splitWords } from '../src/renderer/settings-view.js';
import { shareSwitchHtml } from '../src/renderer/limits.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');

test('one dictionary of where sessions go: Settings’ choices, Home’s line, the cloud card and the list of what leaves', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(SEND_MODES).map(([k, v]) => [k, v.title])), {
        off: 'Keep them on this computer', on: 'Send every session', team: 'Only your teams’ sessions', push: 'When you push', mixed: 'Differs per agent',
    });
    assert.deepEqual(['off', 'on', 'team', 'push', 'mixed'].map((m) => SEND_MODES[m].short), ['Off', 'Every session', 'Only your teams’', 'On push', 'Differs per agent']);
    assert.equal(modeOf([]), 'off');
    assert.equal(modeOf([{ auto: 'on' }, { auto: 'on' }]), 'on');
    assert.equal(modeOf([{ auto: 'on' }, { auto: 'off' }]), 'mixed');
    assert.equal(modeOf([{}]), 'off');
    assert.equal(sendWords('on', 'staging.keepplain.com').line, 'Every session also goes to staging.keepplain.com');
    // Each screen takes its words from it; "Ask me each time" was not true (off asks nothing: no session is sent by itself).
    assert.match(read('screens/settings.js'), /<strong>\$\{esc\(SEND_MODES\[c\.mode\]\.title\)\}<\/strong>/);
    assert.match(read('parts/cloud.js'), /option\('off', 'lock', SEND_MODES\.off\.title,/);
    assert.match(read('home-view.js'), /return \{ mode, text: sendWords\(mode, host\)\.line \};/);
    for (const f of ['screens/settings.js', 'parts/cloud.js', 'screens/home.js', 'screens/welcome.js']) assert.doesNotMatch(read(f), /Ask me each time/, f);
});

test('each setting once, its own switch, and in its own words what goes while it is on; no menu, no second list', () => {
    const settings = read('screens/settings.js');
    // One switch per setting on the page: each data-action of a setting drawn once.
    for (const action of ['data-action="auto"', 'data-action="rules"', 'data-action="nudge"']) assert.equal(settings.split(action).length - 1, 1, action);
    assert.equal(read('parts/usage.js').split('data-action="usage-switch"').length - 1, 1, 'the usage report: one switch');
    assert.doesNotMatch(settings, /usage-show/, 'its "Show what is sent" is its own card’s, not a second row');
    assert.equal(settings.split('usageSettingsHtml()').length - 1, 1, 'the usage card drawn once on the page');
    assert.match(settings, /import \{ loadPreview, loadUsage, usageSettingsHtml \} from '\.\.\/parts\/usage\.js';/);
    assert.doesNotMatch(settings, /set-nav|set-layout|outgoingRows|out-row/, 'no menu of sections, no list of the settings again');
    // What goes, in the setting's own description.
    assert.match(goesWith.sessions('keepplain.com'), /^With your sign-in, to your private drafts on keepplain\.com, or your team’s space/);
    assert.match(goesWith.rules('keepplain.com'), /the kinds of project \(stacks\), the repository’s GitHub owner and the names of the team rule blocks in its \.keepplain\/uses\.json\. No code\./);
    // Дополнение 25: a short line for each, never promising less than the whole (what no switch stops is in it).
    // Дополнение 27, the program's step 17: rules off asks nothing (a team's rules too); the team mode decides here.
    assert.match(goesShort.rules('keepplain.com'), /Off, nothing asks the site for rules by itself\./);
    assert.doesNotMatch(goesShort.rules('keepplain.com') + goesWith.teamRules('keepplain.com'), /even with this off|Only signing out stops|Not stopped by this switch/);
    assert.match(goesWith.teamRules('keepplain.com'), /This switch stops that too: off, a team’s block in the repository’s files works as written, and you are not told when the team changes it\./);
    assert.match(goesWith.rules('keepplain.com'), /only in a git repository or a folder of a known kind of project, at most once an hour for each folder .* and an hour after a failure/);
    assert.match(goesShort.team('keepplain.com'), /^Decided on this computer: the list of your teams is asked of keepplain\.com at most once an hour, and nothing about a repository of no team’s leaves\.$/);
    assert.doesNotMatch(goesWith.team('keepplain.com'), /GitHub address|a team’s or not|every 5 minutes/);
    assert.match(goesWith.team('keepplain.com'), /A team waiting for your consent gets nothing until you agree\./);
    assert.match(goesShort.usage('keepplain.com'), /with your account/);
    assert.match(exactHtml({ id: 'x', short: 'S', full: '<p>F</p>' }), /^<p class="small muted m0 set-short">S <button class="link small set-exact-btn" type="button" data-action="exact-toggle" data-id="x" aria-expanded="false" aria-controls="exact-x">What exactly goes<\/button><\/p>$/);
    assert.match(exactHtml({ id: 'x', short: 'S', full: '<p>F</p>', open: true }), /<div class="small muted set-exact" id="exact-x"><p>F<\/p><\/div>$/);
    // The places a link elsewhere scrolls to.
    assert.deepEqual(SECTIONS.map((s) => s.id), ['sending', 'in-sessions', 'words', 'usage', 'prices', 'storage', 'network', 'about', 'disconnect']);
    assert.match(read('screens/home.js'), /data-action="set-go" data-id="sending">Change<\/button>/);
    assert.match(read('screens/home.js'), /data-action="set-go" data-id="network">What leaves this computer<\/button>/);
});

test('also over the network: only what has no setting, a line each, with no state and no switch', () => {
    const lines = networkLines({ site: 'keepplain.com', signedIn: true });
    assert.deepEqual(lines.map((l) => l.id), ['account', 'library', 'limits', 'updates', 'terminal']);
    for (const l of lines) assert.deepEqual(Object.keys(l).filter((k) => !['id', 'what', 'text', 'short', 'link'].includes(k)), [], `${l.id}: no state, no control`);
    assert.match(lines.find((l) => l.id === 'library').short, /^The list of the library tools is asked for at keepplain\.com\/mcp at most once a day, signed in or not; no switch stops it/);
    assert.doesNotMatch(lines.find((l) => l.id === 'library').text, /At every start/);
    // The plan limits' numbers carry no tier, and nothing goes with nothing recorded (step 17, row 14).
    assert.doesNotMatch(lines.find((l) => l.id === 'limits').text, /tier/);
    assert.match(lines.find((l) => l.id === 'limits').text, /with nothing recorded, nothing goes/);
    assert.match(lines.find((l) => l.id === 'updates').text, /^The app asks GitHub for its own releases/);
    assert.deepEqual(lines.find((l) => l.id === 'limits').link, { view: 'limits', label: 'Plan limits' });
    assert.match(networkLines({ signedIn: false })[0].text, /signed out: nothing that needs your account goes/);
    // Findings 8 and 12 of the recheck (c8f76a5): /me at each Home and agent connect; every sent id, 500 at a time;
    // the import of past sessions goes on by itself; share auto is set from the site too.
    const account = lines.find((l) => l.id === 'account');
    assert.match(account.short, /when you sign in, open Home, connect an agent or prepare a send; while the app runs, the ids of every session sent from here/);
    assert.match(account.text, /each time Home opens, when an agent is connected, .* the ids of every session sent from here, 500 at a time/);
    assert.doesNotMatch(account.text, /up to 500/);
    const terminal = lines.find((l) => l.id === 'terminal');
    assert.match(terminal.short, /the import of past sessions goes on by itself once started/);
    assert.match(terminal.text, /an agent’s session start runs it while it is not done, and so does Home when it finds it stopped/);
    assert.match(terminal.text, /in a terminal, or from Settings → GitHub on keepplain\.com/);
    const settings = read('screens/settings.js');
    assert.match(settings, /<h2>Also over the network<\/h2>/);
    assert.ok(settings.indexOf('${networkHtml(st)}') < settings.indexOf('${aboutHtml(st)}'), 'before About');
    assert.equal(settings.split('Read more on ${esc(siteHost())}').length - 1, 1, '"Read more" once on the page');
    assert.doesNotMatch(settings, /data-id="network">What leaves this computer/, 'no link from the page to itself');
});

test('the plan limits’ sharing: switched on Plan limits only; Settings has no switch of it', () => {
    const on = shareSwitchHtml({ share: { on: true } }, { signedIn: true, busy: false });
    assert.match(on, /data-action="limits-share" checked/);
    assert.match(shareSwitchHtml(null, { signedIn: true, busy: false }), /disabled/, 'not read yet: not a switch to press');
    assert.match(shareSwitchHtml({ share: { on: false } }, { signedIn: false, busy: false }), /disabled/);
    assert.match(read('limits.js'), /export function shareHtml\([\s\S]*?\$\{shareSwitchHtml\(status, \{ signedIn, busy \}\)\}/);
    assert.doesNotMatch(read('screens/settings.js'), /shareSwitchHtml|limits-share|ensureLimitsStatus/);
});

test('words to hide: several at once, by commas or lines, each once, none already there', () => {
    assert.deepEqual(splitWords('Acme, Globex\n  initech ,acme'), ['Acme', 'Globex', 'initech']);
    assert.deepEqual(splitWords('Acme\nnew', ['acme']), ['new']);
    assert.deepEqual(splitWords('acme, Other', ['Acme']), ['Other'], 'one already there, in another case');
    assert.deepEqual(splitWords(' ,\n , '), []);
    assert.match(read('screens/settings.js'), /It lowers the risk; it cannot promise that every sensitive thing is found\./);
    assert.equal(APPLIES.words, 'Applies to what is sent from now on; nothing sent before changes.');
});

test('disconnecting says what happens and what stays, as disable and logout do it', () => {
    const w = disconnectWords('keepplain.com');
    assert.match(w.happens.join(' '), /taken out of every agent: its plugin, hooks and tools, and the git hooks/);
    assert.match(w.happens.join(' '), /signed out on this computer\. The sign-in stays valid on keepplain\.com until you remove it there/);
    assert.match(w.stays.join(' '), /the index of your sessions, the memory, the snapshots, your settings and the plan limits’ samples/);
    // disable takes out the plan limits' recording too (the program's step 17), by what is known of it.
    assert.match(disconnectWords('keepplain.com', { limits: true }).happens.join(' '), /Plan limits records: it stops recording: your own status line in Claude Code is put back, and the samples stay\. Connecting again does not start it; Plan limits does\./);
    assert.match(w.happens.join(' '), /If Plan limits records, it stops recording/);
    assert.doesNotMatch(w.happens.join(' '), /goes on recording|limits uninstall/);
    assert.doesNotMatch(disconnectWords('keepplain.com', { limits: false, sharing: false }).happens.join(' '), /Plan limits|stops recording/);
    assert.match(w.stays.join(' '), /your drafts and Builds/);
    // Send my numbers: neither disable nor logout turns it off; said when on, or when not known; not when off.
    const on = disconnectWords('keepplain.com', { sharing: true }).happens.join(' ');
    assert.match(on, /“Send my numbers” stays on: nothing is sent while you are signed out, but once you sign in and connect again, the day’s numbers go again .* from the samples kept here, Claude Code’s too\. To stop that, turn it off on Plan limits first\./);
    assert.match(w.happens.join(' '), /If “Send my numbers” is on, it stays on/);
    assert.doesNotMatch(disconnectWords('keepplain.com', { sharing: false }).happens.join(' '), /Send my numbers/);
    assert.match(read('screens/settings.js'), /openModal\(\{\s*id: 'disconnect'/);
});
