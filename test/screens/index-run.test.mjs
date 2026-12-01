// An index run asked for that does not start is said, whatever the answer (Дополнение 23, finding 9: the program
// answered {started: true, run: null}, nothing ran, and the window said nothing). Run as the window runs it: Storage's
// "Read every session again…", the sidebar's line and its window.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';
import { runStartError } from '../../src/renderer/setup.js';

async function rebuildWith(runAnswer) {
    const answers = { ...typicalAnswers(), confirm: raw(true), 'index.run': runAnswer };
    const app = await openApp({ answers });
    await app.go('settings');
    await app.click('#st-open');
    await app.click('#st-rebuild');
    return app;
}

for (const [what, answer, words] of [
    ['no process', { started: true, run: null }, /Indexing did not start: the program gave no process for it\./],
    ['a run with an error', { started: true, run: { status: 'starting', pid: null, error: 'powershell.exe was not found' } }, /Indexing did not start: powershell\.exe was not found/],
    ['a refusal', fail('An index run is going on.', -32004), /Could not start indexing: An index run is going on\./],
]) {
    test(`a run that did not start (${what}): said in words, not a run going`, async () => {
        const app = await rebuildWith(answer);
        assert.deepEqual(app.calls('index.run').at(-1), { rebuild: true });
        assert.match(app.text('#app'), words);
        assert.doesNotMatch(app.text('.main'), /Every session is being read again/, 'not said to be going');
        assert.match(app.text('.side'), /Indexing did not start/, 'the sidebar’s line too, with Try again in its window');
        app.close();
    });
}

test('a run that started: no error, the run is the one the program gave', async () => {
    const run = { ...result('index.status').run, status: 'running', finished_at: null };
    const app = await rebuildWith({ started: true, run });
    assert.doesNotMatch(app.text('#app'), /did not start/);
    assert.match(app.text('.main'), /Every session is being read again/);
    app.close();
});

test('the words for each answer', () => {
    assert.equal(runStartError({ ok: true, result: { started: true, run: { status: 'running', pid: 4 } } }), null);
    assert.equal(runStartError({ ok: true, result: { started: false, run: null } }), 'Indexing did not start: KeepPlain gave no reason.');
    assert.equal(runStartError({ ok: true, result: { started: true, run: { status: 'failed' } } }), 'Indexing did not start: it stopped at once, and KeepPlain gave no reason.');
    assert.equal(runStartError({ ok: false }), 'Could not start indexing: KeepPlain did not answer.');
});
