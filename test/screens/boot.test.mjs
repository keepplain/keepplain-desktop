// The way into a screen is one (shell.js go): at the window's start, from the welcome, back from a session, from an
// editor's address, along the history. Each way in reads what the screen shows (its enter), so a screen is never shown
// with nothing asked for it (Дополнение 23, finding 1: Home at the start read neither the projects, the memory nor the
// recent sessions, and said "Reading your sessions…" for ever).
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from '../dom/app.mjs';
import { typicalAnswers } from '../dom/answers.mjs';
import { RECENT } from '../../src/renderer/home-view.js';

/** What Home asks the program for whenever it is shown. */
export const asksOfHome = (app) => ({
    recent: app.calls('sessions.list').some((p) => p.limit === RECENT && !p.tree),
    projects: app.calls('sessions.projects').length > 0,
    counts: app.calls('memory.counts').length > 0,
});

test('the window starts on Home: Home reads its recent sessions, projects and what waits, and shows them', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    assert.equal(app.screen(), 'home');
    assert.deepEqual(asksOfHome(app), { recent: true, projects: true, counts: true });
    assert.equal(app.$$('[data-action="home-open"]').length, RECENT, 'the recent sessions shown');
    assert.doesNotMatch(app.text('.home'), /Reading your sessions…/);
    assert.equal(app.$$('.home-tiles .tile-main').length, 4, 'every figure the program gave: sessions, projects, memory, tasks');
    assert.ok(app.has('[data-action="home-wait"][data-wait="memory"]'), 'what waits for a decision');
    app.close();
});

test('the start asks each thing once: the account, the usage report, the cloud answer', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    for (const method of ['whoami', 'usage.status', 'usageAnswer', 'cloudAnswer']) assert.equal(app.calls(method).length, 1, method);
    app.close();
});

test('Send… from Sessions and Cancel: Sessions as it was left, its row taking the keys', async () => {
    const answers = typicalAnswers();
    answers.preview = () => ({ prompts: 1, duration: '1 min', connected: true, privacy: { findings: [], paths: 0 }, goes_to: { text: 'your private Builds: only you see the draft', space: 'personal', team: null, keep_private: null, choices: null }, folders: [], git: [], includes: [], size: {}, tool_calls: 0 });
    answers.discard = {};
    const app = await openApp({ answers });
    await app.go('sessions');
    const row = app.$$('.ix-row').find((r) => r.querySelector('[data-action="ix-menu"]'));
    row.focus();
    await app.click(row.querySelector('[data-action="ix-menu"]'));
    await app.click('[data-action="ix-send"]');
    await app.click('[data-action="cancel-confirm"]');
    assert.equal(app.document.activeElement?.dataset?.id, row.dataset.id, 'the row it was sent from takes the keys again');
    app.close();
});
