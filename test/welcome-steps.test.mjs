// Дополнение 15, item 7: the welcome's steps say what their page shows, and "Install a coding agent first" waits for the
// search of the agents to end (src/renderer/setup.js WELCOME_STEPS, welcomeSteps, welcomePromise).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { WELCOME_STEPS, welcomePromise, welcomeSteps } from '../src/renderer/setup.js';

test('the welcome: looking for the agents, then signing in, then connecting, then the cloud — each step named so', () => {
    assert.deepEqual(WELCOME_STEPS, ['Find your agents', 'Sign in', 'Connect agents', 'Cloud sync']);
    assert.deepEqual(welcomeSteps({ phase: 'idle' }), ['current', 'pending', 'pending', 'pending'], 'the agents’ search: its own step, not “Sign in”');
    assert.deepEqual(welcomeSteps({ phase: 'login' }), ['done', 'current', 'pending', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'idle', loginError: 'cancelled' }), ['done', 'failed', 'pending', 'pending'], 'a sign-in that failed: on Sign in');
    // No agent found, back on the first page: its step, not Sign in's (L3 gate, finding 4).
    assert.deepEqual(welcomeSteps({ phase: 'idle', error: 'No coding agent was found on this computer.' }), ['failed', 'pending', 'pending', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'connect' }), ['done', 'done', 'current', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'done' }), ['done', 'done', 'failed', 'pending']);
    assert.deepEqual(welcomeSteps({ phase: 'cloud' }), ['done', 'done', 'done', 'current']);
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
