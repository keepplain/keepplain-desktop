// Plan limits, run as the window runs it (test/dom/app.mjs): what was recorded, then the fit of it, each for the agent
// chosen; recording started with one click; sending switched here; a command line too old said in plain words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

async function limits(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('limits');
    return app;
}

test('what was recorded, then the fit of it: the windows drawn with what a percent is worth', async () => {
    const app = await limits();
    assert.deepEqual(app.calls('limitsStatus').at(-1), { agent: 'claude' });
    assert.deepEqual(app.calls('limitsFit').at(-1), { agent: 'claude' });
    const st = result('limitsStatus');
    assert.match(app.text('.main'), new RegExp(`${st.samples.toLocaleString('en-US')} samples since`));
    assert.match(app.text('.main'), /Weekly window Estimate: good/);
    assert.match(app.text('.main'), /The whole window ≈ \$/);
    app.close();
});

test('Codex: asked for Codex', async () => {
    const app = await limits();
    await app.click('[data-action="limits-agent"][data-agent="codex"]');
    assert.deepEqual(app.calls('limitsStatus').at(-1), { agent: 'codex' });
    app.close();
});

test('not recording yet: one button starts it, and the status is read again', async () => {
    const answers = typicalAnswers();
    let installed = false;
    answers.limitsStatus = () => (installed ? result('limitsStatus') : { ...result('limitsStatus'), installed: false, samples: 0 });
    answers.limitsInstall = () => ((installed = true), { installed: true });
    const app = await limits(answers);
    assert.match(app.text('.main'), /Measure your plan/);
    await app.click('[data-action="limits-install"]');
    assert.equal(app.calls('limitsInstall').length, 1);
    assert.match(app.text('.main'), /Weekly window/);
    app.close();
});

test('sending switched on Plan limits: limitsShare with the switch’s state', async () => {
    const answers = typicalAnswers();
    answers.limitsShare = ({ on }) => ({ on });
    const app = await limits(answers);
    const sw = app.$('[data-action="limits-share"]');
    await app.choose(sw, !sw.checked);
    assert.deepEqual(app.calls('limitsShare'), [{ on: !result('limitsStatus').share?.on }]);
    app.close();
});

test('“Last sent” in the one form of a date of the window (finding 15: it was “01/12/2026, 00:04:11”)', async () => {
    const answers = typicalAnswers();
    const st = result('limitsStatus');
    answers.limitsStatus = { ...st, share: { ...st.share, on: true, sentAt: Date.UTC(2026, 11, 1, 0, 4, 11) } };
    const app = await limits(answers);
    const line = app.text('.main').match(/Last sent [^.]*\./)?.[0];
    assert.match(line, /^Last sent \d{1,2} Dec 2026, \d\d:\d\d\.$/);
    app.close();
});

test('a command line without limits: what to do, in words', async () => {
    const answers = typicalAnswers();
    answers.limitsStatus = fail('Unknown command "limits".');
    const app = await limits(answers);
    assert.match(app.text('.main'), /This needs a newer KeepPlain command line\./);
    app.close();
});
