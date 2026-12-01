// Home (Дополнение 16), from its requirements: the line on where sessions go by the agents' modes; an agent's line of
// two facts; "Waiting for you" only when something waits; a tile only for a figure the program gave.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { agentLine, homeTiles, sendingLine, waitingRows } from '../src/renderer/home-view.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');

test('the line under Home’s title says where sessions go, by the connected agents’ modes', () => {
    assert.deepEqual(sendingLine([]), { mode: 'off', text: 'Sessions stay on this computer' });
    assert.deepEqual(sendingLine([{ auto: 'off' }, { auto: 'off' }]), { mode: 'off', text: 'Sessions stay on this computer' });
    assert.deepEqual(sendingLine([{}]), { mode: 'off', text: 'Sessions stay on this computer' }, 'no mode is off');
    assert.deepEqual(sendingLine([{ auto: 'off' }, {}]), { mode: 'off', text: 'Sessions stay on this computer' }, 'one with no mode and one off: not mixed');
    assert.deepEqual(sendingLine([{ auto: 'on' }]), { mode: 'on', text: 'Every session also goes to keepplain.com' });
    assert.equal(sendingLine([{ auto: 'on' }], 'staging.keepplain.com').text, 'Every session also goes to staging.keepplain.com');
    assert.deepEqual(sendingLine([{ auto: 'team' }]), { mode: 'team', text: 'Only your teams’ sessions go' });
    assert.deepEqual(sendingLine([{ auto: 'on' }, { auto: 'off' }]), { mode: 'mixed', text: 'It differs per agent' });
    // One line, Settings a click away; the usage report is not on it.
    const home = read('screens/home.js');
    // To Settings' list of what leaves this computer (Дополнение 19).
    assert.match(home, /<p class="home-status">.*data-action="set-go" data-id="outgoing">Change<\/button><\/p>/);
    assert.doesNotMatch(home, /usageLeaves/);
});

test('an agent’s line keeps two facts apart: connected to KeepPlain, and whether its sessions leave', () => {
    const a = { present: true, connected: true, can_install: true };
    assert.deepEqual(agentLine({ ...a, auto: 'off' }), { text: 'Connected · sessions stay here', on: true });
    assert.deepEqual(agentLine(a), { text: 'Connected · sessions stay here', on: true });
    assert.deepEqual(agentLine({ ...a, auto: 'on' }), { text: 'Connected · sends every session', on: true });
    assert.deepEqual(agentLine({ ...a, connected: false, auto: 'on' }), { text: 'Not connected', on: false }, 'not connected: nothing of sending');
    assert.equal(agentLine({ ...a, connected: false, can_install: false }).text, 'Not connected · needs a step by hand');
    assert.deepEqual(agentLine({ present: false, connected: false }), { text: 'Not installed', on: false });
    // Those not installed are folded under one line.
    assert.match(read('screens/home.js'), /<details class="agent-more"><summary>\$\{absent\.length\} more not installed<\/summary>/);
});

test('"Waiting for you" lists only what waits, a line each with its count; nothing waits, no block', () => {
    assert.deepEqual(waitingRows({ counts: { waiting: 0, site_waiting: 0, flagged: 0, archive_requests: 0, active: 40 }, doubts: 0 }), []);
    assert.deepEqual(waitingRows({}), []);
    assert.deepEqual(waitingRows({ counts: { waiting: 2, flagged: 1, archive_requests: 1, site_waiting: 21 }, doubts: 40 }).map((r) => [r.id, r.n, r.text, r.view]), [
        ['memory', 4, 'memory records to decide on', 'memory'],
        ['site', 21, 'rules from keepplain.com to review', 'memory'],
        ['doubts', 40, 'questions about tasks', 'tasks'],
    ]);
    assert.deepEqual(waitingRows({ counts: { site_waiting: 1 } }).map((r) => r.text), ['rule from keepplain.com to review']);
    assert.match(read('screens/home.js'), /const rows = waitingRows\(\{ counts, doubts \}, siteHost\(\)\);\s*if \(!rows\.length\) return '';/);
});

test('a tile only for a figure the program gave; each to its screen; the index’s figures grow while it is read', () => {
    assert.deepEqual(homeTiles({ sessions: 1800, projects: 63, active: 40, waiting: 3, tasks: 1170 }).map((t) => [t.id, t.value, t.label, t.view]), [
        ['sessions', 1800, 'sessions', 'sessions'],
        ['projects', 63, 'projects', 'sessions'],
        ['memory', 40, 'memory records in force', 'memory'],
        ['tasks', 1170, 'tasks', 'tasks'],
    ]);
    assert.deepEqual(homeTiles({ sessions: null, projects: undefined, active: 5, tasks: null }).map((t) => t.id), ['memory'], 'no figure, no tile');
    assert.deepEqual(homeTiles({}), []);
    assert.equal(homeTiles({ sessions: 0 })[0].value, 0, 'zero is a figure');
    assert.equal(homeTiles({ sessions: 1, active: 1 }).map((t) => t.label).join('|'), 'session|memory record in force');
    assert.equal(homeTiles({ active: 4, waiting: 3 })[0].waiting, 3);
    const growing = homeTiles({ sessions: 900, projects: 20, active: 4, tasks: 300, growing: true });
    assert.deepEqual(growing.map((t) => [t.id, Boolean(t.grows)]), [['sessions', true], ['projects', true], ['memory', false], ['tasks', true]]);
});

test('Recent sessions are the program’s flat list, by last activity, newest first: no trees of sessions started by others', () => {
    // sessions.list orders by coalesce(ended_at, started_at) newest first; with tree it orders trees by their newest
    // session and shows each tree's root, out of order (seen: 13 hours, 2 days, 17 hours ago).
    const home = read('screens/home.js');
    assert.match(home, /serve\('sessions\.list', \{ limit: RECENT \}\)/);
    assert.doesNotMatch(home, /tree: true/);
});
