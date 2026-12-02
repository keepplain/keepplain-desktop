// Storage (Settings → Manage storage), run as the window runs it (test/dom/app.mjs): the sizes the program gave, "Free
// up space…" clearing exactly the parts ticked, the recorded changes only with their own yes, nothing to clear while
// indexing, and the lists elsewhere read again once the index is cleared.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, missing, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';
import { size } from '../../src/renderer/storage-view.js';

/**
 * The sizes as recorded, with snapshots and the temporary copies of readers that the sandbox it was recorded in did not
 * have: 25 MB of snapshots of 40 sessions, 1 MB of copies.
 */
function usage() {
    const u = structuredClone(result('storage.usage'));
    u.parts.snapshots = { ...u.parts.snapshots, bytes: 25_000_000, files: 120, sessions: 40 };
    u.parts.readers = { ...u.parts.readers, bytes: 1_000_000, files: 8, sessions: 8 };
    u.total += 26_000_000;
    return u;
}

/** What storage.clear answers: each part cleared, and the sizes after. */
function clearedAnswer(parts) {
    const u = usage();
    const cleared = parts.map((part) => ({ part, bytes: u.parts[part]?.bytes ?? 0, files: 3, failed: 0 }));
    for (const part of parts) u.parts[part] = { ...u.parts[part], bytes: 0, sessions: 0 };
    u.total -= cleared.reduce((n, c) => n + c.bytes, 0);
    return { cleared, usage: u };
}

/** The typical answers with these sizes, and storage.clear answering as the program does. */
function storageAnswers() {
    return { ...typicalAnswers(), 'storage.usage': usage(), 'storage.clear': ({ parts }) => clearedAnswer(parts) };
}

async function storage(answers = storageAnswers()) {
    const app = await openApp({ answers });
    await app.go('settings');
    await app.click('#st-open');
    return app;
}

const tick = (app, part) => app.choose(`.modal [data-action="modal-pick"][data-part="${part}"]`, true);

test('Storage shows what KeepPlain keeps, as the program measured it', async () => {
    const app = await storage();
    assert.equal(app.title(), 'Storage');
    const u = usage();
    assert.match(app.text('.main'), new RegExp(size(u.total).replace(/[.]/g, '\\.')));
    assert.match(app.text('.main'), new RegExp(size(u.parts.index.bytes).replace(/[.]/g, '\\.')));
    app.close();
});

test('Free up space clears exactly the parts ticked, in one storage.clear, and says what went', async () => {
    const app = await storage();
    await app.click('#st-free');
    assert.ok(app.has('.modal'), 'the window opens');
    assert.equal(app.$('.modal [data-action="modal-yes"]').disabled, true, 'nothing picked: nothing to do');
    await tick(app, 'snapshots');
    await tick(app, 'readers');
    assert.match(app.text('.modal'), /will be freed/);
    await app.click('.modal [data-action="modal-yes"]');
    assert.deepEqual(app.calls('storage.clear'), [{ parts: ['snapshots', 'readers'] }]);
    assert.equal(app.has('.modal'), false);
    assert.ok(app.has('.notice[role="status"]'), 'the outcome is said');
    app.close();
});

test('the recorded changes go only with their own yes', async () => {
    const app = await storage();
    await app.click('#st-free');
    await tick(app, 'worktree');
    assert.equal(app.$('.modal [data-action="modal-yes"]').disabled, true, 'not without “I understand”');
    await app.choose('.modal [data-action="modal-pick"][data-apart="1"]', true);
    assert.equal(app.$('.modal [data-action="modal-yes"]').disabled, false);
    await app.click('.modal [data-action="modal-yes"]');
    assert.deepEqual(app.calls('storage.clear'), [{ parts: ['worktree'] }]);
    app.close();
});

test('while indexing runs, nothing can be freed: the button is off and says why', async () => {
    const answers = storageAnswers();
    const ix = result('index.status');
    answers['index.status'] = { ...ix, run: { ...ix.run, status: 'running', finished_at: null, done: 300, indexed: 300 } };
    const app = await storage(answers);
    assert.equal(app.$('#st-free').disabled, true);
    assert.match(app.text('.st-free'), /Indexing is running: space can be freed once it is done\./);
    await app.click('#st-free');
    assert.equal(app.has('.modal'), false, 'no window opens');
    app.close();
});

test('the index cleared: the list of sessions held from before is read again when it shows', async () => {
    const app = await storage();
    await app.go('sessions');
    await app.go('settings');
    await app.click('#st-open');
    await app.click('#st-free');
    await tick(app, 'index');
    await app.click('.modal [data-action="modal-yes"]');
    assert.deepEqual(app.calls('storage.clear'), [{ parts: ['index'] }]);
    const before = app.calls('sessions.list').filter((p) => p.tree).length;
    await app.go('sessions');
    assert.ok(app.calls('sessions.list').filter((p) => p.tree).length > before, 'Sessions asked again');
    app.close();
});

test('a shorter keeping time, said yes to: the program is asked for those days, and the choice is now the kept one', async () => {
    const answers = { ...storageAnswers(), confirm: true };
    const app = await storage(answers);
    await app.choose('#st-keep-90', true);
    await app.click('#st-keep-apply');
    assert.deepEqual(app.calls('storage.keep').filter((p) => 'days' in p), [{ days: 90 }]);
    assert.match(app.text(app.$('#st-keep-90').closest('label')), /Now/);
    assert.equal(app.has('#st-keep-apply'), false, 'nothing left to apply');
    app.close();
});

test('the way back says where it goes: Home when opened from Home, Settings from Settings', async () => {
    const app = await openApp({ answers: storageAnswers() });
    await app.click('.main [data-action="st-open"]');
    assert.equal(app.title(), 'Storage');
    assert.equal(app.text('#st-back'), 'Home');
    await app.click('#st-back');
    assert.equal(app.screen(), 'home');
    await app.go('settings');
    await app.click('#st-open');
    assert.equal(app.text('#st-back'), 'Settings');
    await app.click('#st-back');
    assert.equal(app.screen(), 'settings');
    app.close();
});

test('the program fails to measure: its words and Try again; an older program: what to do', async () => {
    const answers = storageAnswers();
    answers['storage.usage'] = fail('The disk could not be read.');
    const app = await storage(answers);
    assert.match(app.text('.main'), /Could not read what KeepPlain keeps: The disk could not be read\./);
    answers['storage.usage'] = usage();
    await app.click('#st-retry');
    assert.ok(app.has('#st-free'));
    app.close();
    const old = storageAnswers();
    old['storage.usage'] = missing();
    const app2 = await storage(old);
    assert.equal(app2.has('#st-free'), false);
    assert.match(app2.text('.main'), /update/i);
    app2.close();
});
