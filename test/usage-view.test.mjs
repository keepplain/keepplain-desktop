// The daily usage report in the app (src/renderer/usage-view.js, parts/usage.js; prefs.mjs keeps the answer): asked once
// and only after sign-in, both answers of equal weight with nothing picked, a report shown exactly as it goes, nothing
// counted without the yes and nothing the program does not take, an honest word when deleting could not reach the site,
// and no screen still saying that nothing leaves the computer when a report does.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SERVE_METHODS } from '../src/main/api.mjs';
import { usageAnswer } from '../src/main/prefs.mjs';
import { QUESTION, countable, dayStatus, forgetText, questionHtml, reportHtml, statusLine, usageLeaves, usageQuestionNeeded } from '../src/renderer/usage-view.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RENDERER = join(HERE, '..', 'src', 'renderer');
const OFF = { on: false, install: null, since: null, account: null, site: 'https://keepplain.com', signed_in: true, sending: false, next_at: null, retry_at: null, blocked: null, forget_waiting: 0 };
const ON = { ...OFF, on: true, install: '0b9d5a3e-6c1f-4a2b-9c3d-1e2f3a4b5c6d', since: '2026-11-29T10:00:00Z', account: 'lee' };
const REPORT = {
    v: 1, day: '2026-11-28', install: ON.install, app: '0.4.0', program: '0.19.1', os: 'windows', os_version: '11', arch: 'x64', language: 'ru',
    state: { index: true, cloud: false, keep_days: null, agents: ['claude-code'] }, size: { sessions: '1000-9999', memory: '1-9', tasks: '100-999' },
    used: { screens: { home: 3, memory: 1 }, actions: { app_start: 2, search: 1 } }, hooks: { memory: { 'claude-code': 4 }, rules: {} }, faults: {},
};
const NOTES = { v: 'The version of this report format.', day: 'The day (UTC) these counts are for.', used: 'How many times each screen was opened and each action was taken. Never what you searched for or opened.' };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the question: the site’s words, both answers the same kind of button, nothing picked, an example on request', () => {
    const html = questionHtml();
    assert.match(text(html), /Help us make KeepPlain better\? Once a day, the app can send us a short report: .* It never includes your sessions, code, file names or what you search for\. You can see every report before it goes, and turn this off any time in Settings\./);
    const yes = html.match(/<button class="([^"]*)" data-action="usage-yes"/)[1];
    const no = html.match(/<button class="([^"]*)" data-action="usage-no"/)[1];
    assert.equal(yes, no, 'equal weight');
    assert.doesNotMatch(yes, /primary/);
    assert.match(html, /Send usage reports/);
    assert.match(html, /No thanks/);
    assert.doesNotMatch(html, /checked|aria-pressed="true"|autofocus/, 'nothing picked before');
    assert.match(html, /data-action="usage-example" aria-expanded="false">See an example/);
    assert.match(questionHtml({ exampleOpen: true, example: '<div class="x">EXAMPLE</div>' }), /EXAMPLE/);
    assert.equal(QUESTION.yes, 'Send usage reports');
});

test('asked once, after sign-in, not over the cloud question, and not of someone who said yes elsewhere', () => {
    assert.equal(usageQuestionNeeded({ signedIn: true, status: OFF, saved: null }), true);
    assert.equal(usageQuestionNeeded({ signedIn: false, status: OFF, saved: null }), false);
    assert.equal(usageQuestionNeeded({ signedIn: true, status: OFF, saved: { answer: 'off' } }), false, 'a no is an answer');
    assert.equal(usageQuestionNeeded({ signedIn: true, status: OFF, saved: undefined }), false, 'not read yet');
    assert.equal(usageQuestionNeeded({ signedIn: true, status: ON, saved: null }), false);
    assert.equal(usageQuestionNeeded({ signedIn: true, status: null, saved: null }), false, 'an older program');
    assert.equal(usageQuestionNeeded({ signedIn: true, status: OFF, saved: null, cloudAsked: true }), false);
    // The answer is kept per site and account; another account is asked again; only on and off are answers.
    let kept = {};
    const store = { read: () => kept, write: (x) => (kept = { ...kept, ...x }), now: () => new Date('2026-11-29T12:00:00Z') };
    const me = { site: 'https://keepplain.com', username: 'lee' };
    assert.equal(usageAnswer('usageAnswer', me, store), null);
    assert.deepEqual(usageAnswer('setUsageAnswer', { ...me, answer: 'off' }, store), { answer: 'off', at: '2026-11-29T12:00:00.000Z' });
    assert.equal(usageAnswer('usageAnswer', me, store).answer, 'off');
    assert.equal(usageAnswer('usageAnswer', { ...me, username: 'kim' }, store), null);
    assert.equal(usageAnswer('setUsageAnswer', { ...me, answer: 'later' }, store), null);
});

test('counted only with the yes, and only what the program takes: it says its list once, and a refused value is not sent again', () => {
    assert.equal(countable('home', { on: false }), false);
    assert.equal(countable('home', { on: true }), true, 'before the program said its list');
    const allowed = ['app_start', 'search', 'search_empty', 'session_open', 'memory_accept', 'memory_reject', 'task_answer'];
    assert.equal(countable('link_copy', { on: true, allowed }), false);
    assert.equal(countable('search', { on: true, allowed }), true);
    assert.equal(countable('link_copy', { on: true, refused: new Set(['link_copy']) }), false);
    // The app's points use the contract's names: every action it counts is one the contract lists.
    // The app's share of the contract's actions (the program counts the rest in its own methods: never twice).
    const contract = ['app_start', 'search', 'search_empty', 'session_open', 'memory_accept', 'memory_reject', 'task_answer', 'session_send', 'link_copy', 'site_open'];
    const used = new Set();
    const walk = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            if (e.isDirectory() && e.name !== 'site') walk(join(dir, e.name));
            else if (e.name.endsWith('.js')) for (const m of readFileSync(join(dir, e.name), 'utf8').matchAll(/countAction\((?:[^'()]*\? )?'([a-z_]+)'(?: : '([a-z_]+)')?\)/g)) for (const v of m.slice(1)) if (v) used.add(v);
        }
    };
    walk(RENDERER);
    assert.deepEqual([...used].filter((a) => !contract.includes(a)), []);
    for (const a of contract) assert.ok(used.has(a), `${a} is counted`);
    assert.equal(countable(undefined, { on: true }), false);
});

test('a report as it goes: the JSON exactly, a note beside each of its keys, nothing drawn as HTML', () => {
    const html = reportHtml(REPORT, NOTES);
    const lines = [...html.matchAll(/<code class="uj-line">([^<]*)<\/code>/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    assert.equal(lines.join('\n'), JSON.stringify(REPORT, null, 2));
    // Beside each top-level key, its note; the lines under it (nested keys) in the same block, with no note of their own.
    const blocks = [...html.matchAll(/<pre class="uj-block">([\s\S]*?)<\/pre><span class="uj-note">([^<]*)<\/span>/g)].map((m) => ({ first: m[1].match(/<code class="uj-line">([^<]*)<\/code>/)[1], lines: (m[1].match(/uj-line/g) ?? []).length, note: m[2] }));
    const used = blocks.find((b) => b.first.startsWith('  &quot;used&quot;'));
    assert.match(used.note, /^How many times each screen was opened/);
    assert.equal(used.lines, 10, 'used and everything under it, one block');
    assert.match(blocks.find((b) => b.first.startsWith('  &quot;day&quot;')).note, /^The day \(UTC\)/);
    assert.equal(blocks.find((b) => b.first.startsWith('  &quot;install&quot;')).note, '', 'no note given for it here');
    assert.equal(blocks.filter((b) => /screens/.test(b.first)).length, 0, 'a nested key is not a block of its own');
    assert.doesNotMatch(reportHtml({ app: '<img src=x>' }, { app: '<b>' }), /<img|<b>/);
});

test('what became of each day, where the reports stand, and turning off and deleting said as it went', () => {
    assert.equal(dayStatus({ status: 'sent', result: 'created' }).text, 'Sent');
    assert.match(dayStatus({ status: 'rejected', problems: [{ path: 'used.screens.x', code: 'unknown_key' }] }).text, /refused it \(used\.screens\.x: unknown_key\)/);
    assert.match(dayStatus({ status: 'failed' }).text, /did not answer/);
    assert.match(statusLine(OFF), /^Off: nothing is counted and nothing is sent\./);
    assert.match(statusLine(ON), /^On since .* for @lee\. A report goes once a day/);
    assert.match(statusLine({ ...ON, blocked: { http: 401, at: '2026-11-29T10:00:00Z' } }), /refused the sign-in/);
    assert.match(statusLine({ ...ON, signed_in: false }), /signed out here/);
    assert.deepEqual(forgetText({ deleted: 3, asked: true, waiting: 0 }, 'localhost:8000'), { kind: 'ok', text: 'Turned off. localhost:8000 deleted 3 reports this computer sent, and the copies here are gone.' });
    const away = forgetText({ deleted: null, asked: false, waiting: 1 }, 'localhost:8000');
    assert.equal(away.kind, 'warn');
    assert.match(away.text, /could not be asked to delete what was sent: KeepPlain asks it again/);
    assert.doesNotMatch(away.text, /deleted \d/);
});

test('no screen says that nothing leaves the computer: what it says is of the sessions; with the reports on, the report is said too', () => {
    const files = [];
    const walk = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            if (e.isDirectory() && e.name !== 'site') walk(join(dir, e.name));
            else if (e.name.endsWith('.js')) files.push(join(dir, e.name));
        }
    };
    walk(RENDERER);
    const claims = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/Nothing (?:is sent|leaves)[^'`"<]*/g)].map((m) => `${f.slice(RENDERER.length)}: ${m[0]}`));
    // The one left is true with the reports on: nothing is sent while setting up (the question comes after it).
    assert.deepEqual(claims.filter((c) => !/Nothing is sent while setting up/.test(c)), []);
    assert.equal(usageLeaves(false), '');
    assert.match(usageLeaves(true), /daily usage report goes too.*never your sessions, code or searches/);
});

test('the bridge lets through the usage and builds methods the app calls', () => {
    const calls = new Set();
    const walk = (dir) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
            if (e.isDirectory() && e.name !== 'site') walk(join(dir, e.name));
            else if (e.name.endsWith('.js')) for (const m of readFileSync(join(dir, e.name), 'utf8').matchAll(/serve\('((?:usage|builds)\.[A-Za-z]+)'/g)) calls.add(m[1]);
        }
    };
    walk(RENDERER);
    assert.deepEqual([...calls].sort(), ['builds.refresh', 'builds.status', 'usage.consent', 'usage.count', 'usage.forget', 'usage.preview', 'usage.status']);
    for (const m of calls) assert.ok(SERVE_METHODS[m], `${m} is let through`);
});
