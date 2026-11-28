// The Memory screen (src/renderer/memory.js and screens/memory.js), from what `keepplain serve`'s memory.* methods answer
// (records shaped as the plugin's scripts/local/serve.mjs gives them). What is checked is what the screen must do: the
// inbox by project in the order it came, what the person reads keeping its place, a changed record never decided unseen,
// a failed decision said for what it is, nothing from a record drawn as HTML, and only the methods it calls let through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SERVE_METHODS } from '../src/main/api.mjs';
import {
    addProblem, confirmedBadge, decisionOutcome, groupInbox, historyHtml, inboxItems, itemHtml, memoryEmpty, mergeInbox, NOT_INDEXED, projectLabel, sessionLink, siteHtml,
    sourceTurn, waitingTotal,
} from '../src/renderer/memory.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOP = { key: '052bd377', keys: ['052bd377'], name: 'ShopApi', root: 'f:/work/shopapi' };
const BLOG = { key: '8eda8c48', keys: ['8eda8c48'], name: 'blog', root: 'f:/work/blog' };
const record = (over) => ({
    id: 1, status: 'candidate', kind: 'fact', scope: 'project', project: SHOP, stack: null, text: 'Tests run only in Docker.', reason: null,
    quote: 'тесты только в докере', quote_state: 'agent_said', version: 1, source: 'agent', agent: 'pi_plugin', session_id: 'shop-s1', site_id: null,
    triggers: null, replaces: null, superseded_by: null, check: null, pinned: false, archive_reason: null, confirmed_by: null, confirmed_version: null,
    created_at: '2026-11-27T09:13:14.656Z', updated_at: '2026-11-27T09:13:14.656Z', confirmed_at: null, replaces_record: null, deferred_at: null, ...over,
});
const INBOX = {
    candidates: [
        record({ id: 1 }),
        record({ id: 6, project: BLOG, text: 'Drafts live in content/drafts.' }),
        record({ id: 3, kind: 'decision', text: 'The import takes a Postgres advisory lock.', reason: 'Redis locks expired.' }),
        record({ id: 7, project: BLOG, text: 'The theme is built with Vite now.', replaces: 5, replaces_record: record({ id: 5, status: 'active', project: BLOG, text: 'The theme is built with esbuild.', confirmed_by: 'chat' }) }),
        record({ id: 12, scope: 'stack', project: null, stack: 'php', text: 'Composer runs in the container.' }),
    ],
    site: { count: 2, records: [record({ id: 9, kind: 'procedure', scope: 'everywhere', project: null, source: 'site', agent: null, site_id: 'site-1', text: 'Write commit messages in English.' }), record({ id: 10, kind: 'procedure', scope: 'stack', stack: 'php', project: null, source: 'site', site_id: 'site-2', version: 2, text: 'Run composer audit before a release.' })] },
    flagged: [record({ id: 2, status: 'active', confirmed_by: 'cli', text: 'The retry budget lives in src/retry.js.', check: { reason: 'the file src/retry.js it depends on is gone from the main branch' } })],
    archive_requests: [record({ id: 4, status: 'active', project: BLOG, confirmed_by: 'chat', text: 'Tabs, not spaces.', request: { at: '2026-11-27T09:13:18.442Z', session_id: 'blog-s3', reason: 'Prettier decides now.' } })],
    counts: { waiting: 5, site_waiting: 2, active: 3, flagged: 1, archive_requests: 1, skipped: 0 },
};
const keys = (kept) => kept.order.join(' ');

test('the inbox: every project at once, each by its name, in the order the program answered', () => {
    const groups = groupInbox(mergeInbox(null, INBOX));
    assert.deepEqual(groups.map((g) => [g.label, g.items.map((i) => i.key)]), [
        ['ShopApi', ['c1', 'c3', 'f2']],
        ['blog', ['c6', 'c7', 'a4']],
        ['php projects', ['c12']],
    ]);
    const types = Object.fromEntries(inboxItems(INBOX).map((i) => [i.key, i.type]));
    assert.deepEqual(types, { c1: 'candidate', c6: 'candidate', c3: 'candidate', c7: 'replacement', c12: 'candidate', f2: 'flagged', a4: 'request' });
    // The site's rules are their own group, not a project's.
    assert.ok(!groups.flatMap((g) => g.items).some((i) => i.record.source === 'site'));
    // A project is named by its name, never by the key or the lower-cased path; a nameless one by its folder.
    assert.equal(projectLabel(SHOP), 'ShopApi');
    assert.equal(projectLabel({ key: 'abc', keys: ['abc'], name: null, root: 'c:/users/me/work/shop' }), 'shop');
});

test('read again while open: what was shown keeps its place, what came is added after, what was decided elsewhere stays marked', () => {
    const shown = mergeInbox(null, INBOX);
    // Meanwhile: #1 was kept in an agent's chat, a new proposal came for ShopApi, the agent rewrote #6.
    const later = { ...INBOX, candidates: [record({ id: 6, project: BLOG, version: 2, text: 'Drafts live in content/drafts and stay unpublished.' }), INBOX.candidates[2], INBOX.candidates[3], INBOX.candidates[4], record({ id: 14, text: 'Logs go to stderr.' })] };
    const kept = mergeInbox(shown, later);
    assert.equal(keys(kept), 'c1 c6 c3 c7 c12 f2 a4 c14');
    assert.equal(kept.items.get('c1').gone, true);
    assert.deepEqual(kept.items.get('c6').changed, { was: 'Drafts live in content/drafts.' });
    assert.equal(kept.items.get('c6').record.version, 2);
    assert.equal(kept.items.get('c3').changed, null);
    // The new one goes to its project's group, after what was there.
    assert.deepEqual(groupInbox(kept)[0].items.map((i) => i.key), ['c1', 'c3', 'f2', 'c14']);
    // Opened afresh, the program's order again, without what left.
    assert.equal(keys(mergeInbox(null, later)), 'c6 c3 c7 c12 c14 f2 a4');
});

test('an item: the record, its reason, the words it came from and who proposed it; a replacement beside what it switches off', () => {
    const [c1, , c3, c7] = inboxItems(INBOX);
    const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(plain(itemHtml(c1)), /Fact pi Pi session shop-s1 .* #1 Tests run only in Docker\. “тесты только в докере” As the agent quoted it Accept Reject Skip/);
    assert.match(plain(itemHtml(c3)), /Why Redis locks expired\./);
    const replacement = plain(itemHtml(c7));
    assert.match(replacement, /Now in force · #5 .*Confirmed in an agent&#39;s chat The theme is built with esbuild\. Switches off if you accept the change\. Proposed instead The theme is built with Vite now\./);
    assert.match(replacement, /Accept the change/);
    for (const [state, words] of [['verified', 'Found in the session'], ['not_found', 'Not found in the session']]) assert.match(itemHtml({ ...c1, record: { ...c1.record, quote_state: state } }), new RegExp(words));
    const [flagged, request] = inboxItems(INBOX).slice(5);
    assert.match(plain(itemHtml(flagged)), /Confirmed in the terminal.*Not given to your agents until you decide: the file src\/retry\.js .* Clear the mark Archive/);
    assert.match(plain(itemHtml(request)), /An agent asks to archive it: Prettier decides now\..* Archive Keep it/);
});

test('nothing a record holds is drawn as HTML', () => {
    const evil = '<img src=x onerror=alert(1)>"\'&';
    const item = inboxItems({ candidates: [record({ text: evil, reason: evil, quote: evil, session_id: evil, project: { ...SHOP, name: evil } })] })[0];
    for (const html of [itemHtml(item), siteHtml({ records: [record({ source: 'site', scope: 'everywhere', text: evil })] })]) {
        assert.doesNotMatch(html, /<img/);
    }
    assert.match(itemHtml(item), /&lt;img src=x onerror=alert\(1\)&gt;&quot;&#39;&amp;/);
    assert.doesNotMatch(historyHtml({ history: [{ at: '2026-11-27T09:13:14Z', event: '<b>', by: 'agent', way: '<i>', text: evil, note: evil, session_id: evil }] }), /<img|<b>|<i>/);
});

test('when this KeepPlain takes no decisions, an item says so instead of offering them; one decided elsewhere offers none', () => {
    const [c1] = inboxItems(INBOX);
    const off = itemHtml(c1, { allowed: false });
    assert.doesNotMatch(off, /data-action="mm-(accept|reject|skip)"/);
    assert.match(off, /Decisions are off in this window/);
    assert.doesNotMatch(siteHtml(INBOX.site, { allowed: false }), /mm-accept-site/);
    const gone = itemHtml({ ...c1, gone: true });
    assert.doesNotMatch(gone, /data-action="mm-(accept|reject|skip)"/);
    assert.match(gone, /Decided somewhere else meanwhile/);
    // While one decision is out, no other can start.
    assert.match(itemHtml(c1, { busy: { key: 'c3', action: 'mm-accept' } }), /data-action="mm-accept"[^>]*disabled/);
});

test('the site\'s rules: one group, all ticked to accept at once, one left out keeps waiting, one changed on the site said so', () => {
    const html = siteHtml(INBOX.site);
    assert.match(html, /Rules from keepplain\.com/);
    assert.match(html, />Accept all 2</);
    assert.equal((html.match(/data-action="mm-site-pick"[^>]* checked/g) ?? []).length, 2);
    const left = siteHtml(INBOX.site, { left: new Set([10]), changed: new Set([9]) });
    assert.match(left, />Accept 1</);
    assert.match(left, /Changed on the site: read it again/);
    assert.equal(siteHtml({ count: 0, records: [] }), '');
});

test('a failed decision: changed since shown, decided elsewhere, refused, an old program, or said as it is', () => {
    const now = record({ id: 6, version: 2, text: 'Drafts live in content/drafts and stay unpublished.' });
    assert.deepEqual(decisionOutcome({ ok: false, code: -32003, error: '#6 changed since it was shown (it is version 2 now): show it again and decide on what it says now.', details: { record: now } }).record, now);
    assert.equal(decisionOutcome({ ok: false, code: -32003, error: 'x', details: { record: now } }).kind, 'stale');
    assert.equal(decisionOutcome({ ok: false, code: -32004, error: '#3 is in force already.', details: { why: 'active', record: now } }).kind, 'gone');
    assert.equal(decisionOutcome({ ok: false, code: -32002, error: 'There is no record #3.', details: { id: 3 } }).kind, 'gone');
    // A take-back of a record the person added is not "decided elsewhere": the program says what to do instead.
    assert.deepEqual(decisionOutcome({ ok: false, code: -32004, error: '#13 was added, not confirmed, so there is no confirmation to take back: archive it instead.', details: { why: 'not_confirmed' } }).kind, 'failed');
    const refused = decisionOutcome({ ok: false, code: -32001, error: 'This keepplain serve was started from an agent\'s environment (CLAUDECODE). Nothing was changed.', details: { variables: ['CLAUDECODE'] } });
    assert.deepEqual([refused.kind, refused.variables], ['refused', ['CLAUDECODE']]);
    assert.equal(decisionOutcome({ ok: false, code: 'old_program', error: 'This needs a newer KeepPlain.' }).kind, 'old');
    assert.deepEqual(decisionOutcome({ ok: false, code: 'timeout', error: 'keepplain did not answer memory.accept within 30 seconds.' }), { kind: 'failed', text: 'keepplain did not answer memory.accept within 30 seconds.' });
});

test('a record of the person\'s own: the program\'s refusal goes beside the field it is about, in its own words', () => {
    assert.deepEqual(addProblem('The text holds a link. A record of the memory holds none: say what it is about in words.'), { field: 'text', message: 'The text holds a link. A record of the memory holds none: say what it is about in words.' });
    assert.equal(addProblem('The text tells its reader to run a command. A record says what is so and why, not what to execute.').field, 'text');
    assert.equal(addProblem('The text holds what looks like a secret or a personal detail (aws_key). Write the record without it.').field, 'text');
    assert.equal(addProblem('A decision needs its reason.').field, 'reason');
    assert.equal(addProblem('The reason holds a link. A record of the memory holds none: say what it is about in words.').field, 'reason');
    assert.equal(addProblem('text is a text of at most 2000 characters.').field, 'text');
    assert.equal(addProblem('The memory knows no project "x".').field, 'area');
});

test('a decision not taken in this app stands out; the counters and an empty memory', () => {
    assert.match(confirmedBadge(record({ status: 'active', confirmed_by: 'cli' })), /mm-elsewhere.*Confirmed in the terminal/);
    assert.match(confirmedBadge(record({ status: 'active', confirmed_by: 'chat' })), /mm-elsewhere.*Confirmed in an agent&#39;s chat/);
    assert.doesNotMatch(confirmedBadge(record({ status: 'active', confirmed_by: 'app' })), /mm-elsewhere/);
    assert.match(confirmedBadge(record({ status: 'active', source: 'person', confirmed_by: 'cli' })), /Added in the terminal/);
    const history = historyHtml({ agent: 'claude_plugin', history: [
        { at: '2026-11-27T09:13:17Z', event: 'proposed', version: 1, by: 'agent', way: 'mcp', session_id: 'blog-s1', text: 'The theme is built with esbuild.' },
        { at: '2026-11-27T09:13:18Z', event: 'confirmed', version: 1, by: 'person', way: 'chat', session_id: 'blog-s1', text: 'The theme is built with esbuild.' },
        { at: '2026-11-27T09:20:00Z', event: 'superseded', version: 1, by: 'person', way: 'app', session_id: null, text: 'The theme is built with esbuild.', note: 'replaced by #7' },
    ] });
    assert.match(history, /Proposed<\/strong><span class="muted">Claude Code through the agent&#39;s tools/);
    assert.equal((history.match(/Not in this app/g) ?? []).length, 1);
    assert.equal(waitingTotal(INBOX.counts), 9);
    assert.equal(waitingTotal(null), 0);
    assert.equal(memoryEmpty({ waiting: 0, site_waiting: 0, active: 0, flagged: 0, archive_requests: 0, skipped: 0 }, []), true);
    assert.equal(memoryEmpty(INBOX.counts, [SHOP]), false);
});

test('the way to the source turn: to the turn the index bound the quote to; none without one; no link to a session the index does not hold', () => {
    const source = (turn) => record({ session_id: 'shop-s1', evidence: [{ kind: 'source', session_id: 'shop-s1', turn, quote: 'тесты только в докере', quote_state: 'verified' }] });
    const bound = sourceTurn(source(7459));
    assert.deepEqual(bound, { session_id: 'shop-s1', turn: 7459 });
    assert.match(sessionLink(bound.session_id, bound.turn), /data-session="shop-s1" data-turn="7459">Go to turn 7460</);
    // The quote is in no turn of the session (turn null): the session from its start, never some turn.
    const unbound = sourceTurn(source(null));
    assert.deepEqual(unbound, { session_id: 'shop-s1', turn: null });
    assert.doesNotMatch(sessionLink(unbound.session_id, unbound.turn), /data-turn|Go to turn/);
    assert.match(sessionLink(unbound.session_id, unbound.turn), />Open the session</);
    // The index holds no such session: nothing to open, and the words why, in the history too.
    assert.doesNotMatch(sessionLink('shop-s1', 12, true), /mm-open-session|<button/);
    assert.match(sessionLink('shop-s1', 12, true), new RegExp(NOT_INDEXED));
    const history = historyHtml({ history: [{ at: '2026-11-27T09:13:17Z', event: 'proposed', version: 1, by: 'agent', way: 'mcp', session_id: 'shop-s1' }] }, new Set(['shop-s1']));
    assert.doesNotMatch(history, /mm-open-session/);
    assert.match(history, new RegExp(NOT_INDEXED));
});

test('the bridge lets through exactly the memory methods the screen calls', () => {
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'memory.js'), 'utf8');
    const called = new Set([...screen.matchAll(/serve\('([a-z]+\.[A-Za-z]+)'/g), ...screen.matchAll(/decide(?:Record)?\([^)]*?'(memory\.[A-Za-z]+)'/g)].map((m) => m[1]));
    const memory = Object.keys(SERVE_METHODS).filter((m) => m.startsWith('memory.'));
    assert.deepEqual([...called].filter((m) => m.startsWith('memory.')).sort(), memory.sort());
    assert.ok(called.has('serve.hello'));
    for (const m of [...called].filter((x) => x.startsWith('sessions.'))) assert.ok(SERVE_METHODS[m], `${m} is let through`);
});
