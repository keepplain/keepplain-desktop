// The program's data on the screens (Дополнение 21, C–F), from the requirements: the share of the cost beside the share
// of the tokens; a day's sessions; the privacy check tried on a text; the site's rules in one line; the words decided.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { dayTip, kindRows } from '../src/renderer/stats-view.js';
import { rulesLine, trialLines } from '../src/renderer/settings-view.js';
import { sendFoundLine } from '../src/renderer/session-view.js';
import { indexStateWords } from '../src/renderer/setup.js';
import { taskName } from '../src/renderer/tasks-view.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
const kind = (k, tokens, usd) => ({ kind: k, tokens, usd });

test('kinds: the share of the cost beside the share of the tokens; “time not said” only when it has any; an older program as before', () => {
    const u = { kinds: [kind('input', 100, 1), kind('cache_write_5m', 100, 2), kind('cache_write_1h', 0, 0), kind('cache_write_unknown', 0, 0), kind('cache_read', 700, 1), kind('output', 100, 6)] };
    const { byCost, rows } = kindRows(u);
    assert.equal(byCost, true);
    assert.deepEqual(rows.map((r) => r.id), ['input', 'cache_write_5m', 'cache_write_1h', 'cache_read', 'output']);
    assert.equal(rows.find((r) => r.id === 'cache_read').share, 0.7);
    assert.equal(rows.find((r) => r.id === 'cache_read').costShare, 0.1);
    assert.equal(rows.find((r) => r.id === 'output').costShare, 0.6);
    const unknown = kindRows({ kinds: [kind('input', 1, null), kind('cache_write_unknown', 3, 0.5)] }).rows;
    assert.deepEqual(unknown.map((r) => [r.id, r.label, r.costShare]), [['input', 'Input', null], ['cache_write_unknown', 'Cache write, time not said', 1]], 'no price: no share of the cost');
    const old = kindRows({ total: { input: 1, cache_write: 0, cache_read: 3, output: 0 } });
    assert.equal(old.byCost, false);
    assert.equal(old.rows.every((r) => r.costShare === null), true);
});

test('a day’s tooltip says how many sessions spent its tokens', () => {
    assert.equal(dayTip({ sessions: 21 }, { date: 'Sat, 28 Nov 2026', cost: '$439.97', tokensText: '1.3B' }), 'Sat, 28 Nov 2026 · $439.97 · 1.3B tokens · 21 sessions');
    assert.equal(dayTip({ sessions: 1 }, { date: 'D', cost: '$1', tokensText: '5' }), 'D · $1 · 5 tokens · 1 session');
    assert.equal(dayTip({}, { date: 'D', cost: '$1', tokensText: '5' }), 'D · $1 · 5 tokens', 'an older program: no count');
    assert.equal(dayTip({ empty: true }, { date: 'D' }), 'D · no tokens');
});

test('Try it on a text: what was found by kind, never a value; and that nothing is written or sent', () => {
    assert.deepEqual(trialLines({ found: [{ type: 'GITHUB_TOKEN', label: 'GitHub token', count: 2, values: 2, kept: 1 }], paths: 1 }), ['GitHub token: 2 places, 2 different, 1 kept as you chose', 'Home folders shortened to ~: 1']);
    assert.deepEqual(trialLines({ found: [], paths: 0 }), ['Nothing found to hide in this text.']);
    const screen = read('screens/settings.js');
    assert.match(screen, /Checked on this computer: nothing is written, kept or sent\./);
    assert.match(screen, /await serve\('privacy\.check', \{ text: t\.text\.slice\(0, 200_000\) \}\)/);
    assert.match(screen, /if \(!serves\('privacy\.check'\)\) return '';/);
});

test('the site’s rules: how many came for how many repositories, and when it was asked', () => {
    const ago = () => '2 hours ago';
    const repos = [{ rules: 9 }, { rules: 5 }, { rules: 0 }];
    assert.equal(rulesLine({ on: true, checked_at: 'x', repositories: repos }, ago), '14 rules for 2 repositories; checked 2 hours ago.');
    assert.equal(rulesLine({ on: true, checked_at: 'x', repositories: [{ rules: 1 }] }, ago), '1 rule for 1 repository; checked 2 hours ago.');
    assert.equal(rulesLine({ on: true, checked_at: 'x', repositories: [] }, ago), 'No rules came for this computer’s repositories; checked 2 hours ago.');
    assert.match(rulesLine({ on: true, checked_at: null, repositories: [] }, ago), /^Not checked yet/);
    assert.match(rulesLine({ on: false, off_by: 'environment' }, ago), /KEEPPLAIN_RULES=0/);
    assert.match(rulesLine({ on: true, checked_at: 'x', repositories: [{ rules: 0, off_on_site: true }] }, ago), /turned off for your account on the site/);
});

test('the words decided: three phrases for indexing; values replaced, the user name said apart; Untitled task; a hidden summary quiet', () => {
    const ix = (why, failed = null) => ({ complete: false, why, failed, sessions: 0 });
    assert.deepEqual(indexStateWords(ix('stopped')).action, ['ix-run', 'Continue indexing']);
    assert.deepEqual(indexStateWords(ix(null, { other: 2 })).action, ['ix-run', 'Continue indexing']);
    assert.deepEqual(indexStateWords(ix(null)).action, ['ix-run', 'Continue indexing']);
    assert.deepEqual(indexStateWords(ix('cleared')).action, ['ix-run', 'Read my sessions back']);
    const labels = ['setup.js', 'parts/local-index.js', 'screens/blame.js', 'screens/storage.js', 'screens/sessions.js'].map(read).join('\n');
    assert.doesNotMatch(labels, /'Read them( again)?'|\['ix-run', 'Continue'\]/);
    assert.equal(sendFoundLine([{ type: 'EMAIL' }, { type: 'EMAIL' }, { type: 'USER_NAME' }]), '2 values and your user name replaced with [REDACTED]');
    assert.equal(sendFoundLine([{ type: 'USER_NAME' }]), 'Your user name replaced with [REDACTED]');
    assert.equal(sendFoundLine([{ type: 'IP' }]), '1 value replaced with [REDACTED]');
    assert.equal(sendFoundLine([]), 'No keys, tokens or addresses found');
    assert.match(read('screens/confirm.js'), /<h2>\$\{esc\(sendFoundLine\(findings\)\)\}<\/h2>/);
    assert.equal(taskName({ title: '' }), 'Untitled task');
    assert.equal(taskName({ title: 'Auth' }), 'Auth');
    assert.match(read('screens/tasks.js'), /<span class="what">\$\{esc\(taskName\(task\)\)\}<\/span>/);
});
