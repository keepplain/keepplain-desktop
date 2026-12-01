// Settings (Дополнение 19), from its requirements: one dictionary of where sessions go on every screen; everything that
// leaves the computer in one list, a row for each kind; the plan limits' sharing switch drawn from one state in both
// places; words to hide added several at once; disconnecting says what happens and what stays, as the program does it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SEND_MODES, modeOf, sendWords } from '../src/renderer/send-words.js';
import { APPLIES, OUTGOING_IDS, SECTIONS, disconnectWords, outgoingRows, splitWords } from '../src/renderer/settings-view.js';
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

test('what leaves this computer: a row for every kind, its state in words, where it goes, what it carries, where it changes', () => {
    const facts = { agents: [{ auto: 'team' }], site: 'keepplain.com', signedIn: true, user: 'ann', usage: false, limitsShare: true, pricesOnline: true, updates: 'on', rules: true };
    const rows = outgoingRows(facts);
    assert.deepEqual(rows.map((r) => r.id), OUTGOING_IDS);
    assert.deepEqual(OUTGOING_IDS, ['sessions', 'usage', 'limits', 'prices', 'updates', 'account', 'rules', 'library', 'terminal']);
    for (const r of rows) for (const k of ['what', 'state', 'to', 'carries', 'control']) assert.ok(r[k] !== undefined && r[k] !== '', `${r.id}.${k}`);
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    assert.equal(by.sessions.state, 'Only your teams’');
    assert.equal(outgoingRows({ ...facts, agents: [{ auto: 'on' }, { auto: 'off' }] })[0].state, 'Differs per agent');
    assert.equal(outgoingRows({ ...facts, agents: [{ auto: 'push' }] })[0].state, 'On push');
    assert.equal(outgoingRows({ ...facts, agents: [] })[0].state, 'Off', 'no agent connected: nothing goes by itself');
    assert.deepEqual([by.usage.state, by.limits.state, by.prices.state, by.updates.state, by.account.state, by.rules.state], ['Off', 'On', 'On', 'On', 'Signed in', 'On']);
    assert.equal(outgoingRows({ ...facts, limitsShare: null })[2].state, 'Not known', 'not read yet: not said to be off');
    assert.equal(by.rules.incoming, true, 'rules come in: what goes out to get them is said');
    assert.match(by.prices.carries, /also when signed out/);
    assert.equal(by.sessions.control.section, 'sending', 'the same choices as Sending sessions, not a second switch');
    assert.deepEqual(by.limits.control, { kind: 'switch', action: 'limits-share', label: 'Send my numbers once a day' });
    assert.equal(by.usage.show.kind, 'usage', 'the program can show what goes');
    assert.deepEqual(SECTIONS.map((s) => s.id), ['sending', 'in-sessions', 'outgoing', 'words', 'prices', 'storage', 'about', 'disconnect']);
    // Home's line and foot lead here.
    assert.match(read('screens/home.js'), /data-action="set-go" data-id="outgoing">Change<\/button>/);
    assert.match(read('screens/home.js'), /data-action="set-go" data-id="outgoing">What leaves this computer<\/button>/);
});

test('the plan limits’ sharing switch: one state, one action, drawn by one function on Plan limits and in Settings', () => {
    const on = shareSwitchHtml({ share: { on: true } }, { signedIn: true, busy: false });
    assert.match(on, /data-action="limits-share" checked/);
    assert.match(shareSwitchHtml(null, { signedIn: true, busy: false }), /disabled/, 'not read yet: not a switch to press');
    assert.match(shareSwitchHtml({ share: { on: false } }, { signedIn: false, busy: false }), /disabled/);
    assert.match(read('limits.js'), /export function shareHtml\([\s\S]*?\$\{shareSwitchHtml\(status, \{ signedIn, busy \}\)\}/);
    const settings = read('screens/settings.js');
    assert.match(settings, /const ls = state\.limits\?\.status \?\? null;/);
    assert.match(settings, /shareSwitchHtml\(ls, \{/);
    assert.doesNotMatch(settings, /limitsShare\s*[:=]\s*(true|false)|'limits-share':/, 'no state or handler of its own');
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
    assert.match(w.stays.join(' '), /the index of your sessions, the memory, the snapshots, your settings and the plan limits’ recording/);
    assert.match(w.stays.join(' '), /your drafts and Builds/);
    assert.match(read('screens/settings.js'), /openModal\(\{\s*id: 'disconnect'/);
});
