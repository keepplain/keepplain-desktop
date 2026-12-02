// Дополнение 15, item 7: the welcome's steps say what their page shows, and "Install a coding agent first" waits for the
// search of the agents to end (src/renderer/setup.js welcomeStepNames, welcomeSteps, welcomePromise). The account is
// optional (решение №2 of 02.12): no step signs in, and the cloud — which needs the account — is a step only for a
// person signed in.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { welcomePromise, welcomeStepNames, welcomeSteps } from '../src/renderer/setup.js';

test('the welcome: looking for the agents, connecting them, then the last page — no step signs in', () => {
    assert.deepEqual(welcomeStepNames({ signedIn: false }), ['Find your agents', 'Connect agents', 'Your sessions']);
    assert.deepEqual(welcomeStepNames({ signedIn: true }), ['Find your agents', 'Connect agents', 'Cloud sync'], 'the cloud only with an account');
    for (const signedIn of [false, true]) assert.ok(!welcomeStepNames({ signedIn }).some((s) => /sign/i.test(s)));
    assert.deepEqual(welcomeSteps({ phase: 'idle' }), ['current', 'pending', 'pending']);
    // No agent found, back on the first page: its step (L3 gate, finding 4).
    assert.deepEqual(welcomeSteps({ phase: 'idle', error: 'No coding agent was found on this computer.' }), ['failed', 'pending', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'connect' }), ['done', 'current', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'done' }), ['done', 'failed', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'cloud' }), ['done', 'done', 'current']);
    assert.deepEqual(welcomeSteps({ phase: 'ready' }), ['done', 'done', 'current']);
});

test('the welcome: “Install a coding agent first” only once the search found none', () => {
    assert.equal(welcomePromise({ searching: true, found: [] }), null, 'still looking: nothing said');
    assert.equal(welcomePromise({ searching: false, found: [] }), 'Install a coding agent first: Claude Code, Codex, Cursor, Pi or Antigravity.');
    assert.equal(welcomePromise({ searching: false, found: [{ id: 'pi' }] }), null);
    assert.equal(welcomePromise({ searching: false, found: [], statusError: 'KeepPlain did not answer.' }), null, 'an error is said by itself');
    const screen = readFileSync(new URL('../src/renderer/screens/welcome.js', import.meta.url), 'utf8');
    // A search that failed is no search going on (Дополнение 20): its error is said, with "Look again".
    assert.match(screen, /const searching = !state\.statusError && \(!state\.status \|\| \(state\.loading && !agents\.length\)\);/);
    assert.match(screen, /data-action="welcome-look-again"/);
    assert.match(screen, /const none = welcomePromise\(\{ searching, found, statusError: state\.statusError \}\);/);
    assert.doesNotMatch(screen, /'Install a coding agent first/, 'the words come from setup.js only');
    assert.match(screen, /welcomeSteps\(w\)/);
});
