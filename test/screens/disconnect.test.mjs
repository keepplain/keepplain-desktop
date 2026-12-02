// Disconnect with "Send my numbers" on (finding 5 of the recheck): disable and logout leave it on (the program's
// limits/cli.mjs share.json), so the window says that the numbers go again once signed in and connected, and where to
// turn it off; then Disconnect is asked and the welcome comes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

test('Disconnect while Send my numbers is on: the window says it stays on and goes again after a new sign-in', async () => {
    const answers = typicalAnswers();
    const limits = result('limitsStatus');
    answers.limitsStatus = { ...limits, share: { ...limits.share, on: true, sentAt: Date.parse('2026-12-01T08:00:00Z') } };
    answers.disconnect = {};
    const app = await openApp({ answers });
    await app.go('limits');
    await app.go('settings');
    await app.click('[data-action="disconnect"]');
    const modal = app.text('.modal');
    assert.match(modal, /“Send my numbers” stays on: nothing is sent while you are signed out, but once you sign in and connect again, the day’s numbers go again/);
    assert.match(modal, /To stop that, turn it off on Plan limits first\./);
    await app.click('.modal [data-action="modal-yes"]');
    assert.equal(app.calls('disconnect').length, 1);
    assert.equal(app.screen(), null, 'the welcome: no screen of the sidebar');
    assert.ok(app.has('.welcome, [data-view-id="welcome"], #welcome') || /Get started|Welcome/i.test(app.text()), app.text().slice(0, 200));
    app.close({ allowUnanswered: true });
});
