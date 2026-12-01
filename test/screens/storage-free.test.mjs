// "Free up space…" (finding 3 of the check of 1.12.2026), run as the window runs it: what comes back of each part is
// one rule (storage-view.js comesBack, from the program's storage.* and serve-storage.mjs restoreTheTree), and what a
// clear loses for good is worked out from the parts picked together, for any of them: the window says that and asks
// for its own yes before it clears; after it, no button brings back nothing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** Sizes with every part filled, and recorded changes cleared before for $restorable sessions still in their snapshots. */
function usage({ cleared = 0, restorable = 0 } = {}) {
    const u = structuredClone(result('storage.usage'));
    u.parts.snapshots = { ...u.parts.snapshots, bytes: 25_000_000, files: 120, sessions: 40 };
    u.parts.readers = { ...u.parts.readers, bytes: 1_000_000, files: 8, sessions: 8 };
    u.parts.worktree = { ...u.parts.worktree, cleared, restorable };
    return u;
}

/** The program's storage.clear, as serve-storage.mjs: what goes, and the worktree's way back as it is after. */
function answers(start = {}) {
    let now = usage(start);
    return {
        ...typicalAnswers(),
        'storage.usage': () => now,
        'storage.clear': ({ parts }) => {
            const before = now;
            const u = structuredClone(before);
            const wt = before.parts.worktree;
            for (const p of parts) u.parts[p] = { ...u.parts[p], bytes: 0, files: 0, sessions: 0, ...(p === 'worktree' ? { intervals: 0 } : {}) };
            // What the recorded changes can come back from: the snapshots still there, and tree.db kept (not with the index).
            const snapshotsLeft = !parts.includes('snapshots') && Number(before.parts.snapshots.bytes) > 0;
            if (parts.includes('worktree')) {
                const cleared = parts.includes('index') ? 0 : Number(wt.cleared) + Number(wt.sessions);
                u.parts.worktree = { ...u.parts.worktree, cleared, restorable: snapshotsLeft && !parts.includes('index') ? Math.min(cleared, 40) : 0 };
            } else if (!snapshotsLeft) u.parts.worktree = { ...u.parts.worktree, restorable: 0 };
            now = u;
            return { cleared: parts.map((part) => ({ part, bytes: before.parts[part].bytes, files: 1, failed: 0 })), usage: u };
        },
    };
}

async function freeUp(start, parts) {
    const app = await openApp({ answers: answers(start) });
    await app.go('settings');
    await app.click('#st-open');
    await app.click('#st-free');
    for (const p of parts) await app.choose(`.modal [data-action="modal-pick"][data-part="${p}"]`, true);
    return app;
}

const yesOff = (app) => app.$('.modal [data-action="modal-yes"]').disabled;
const understand = (app) => app.$('.modal [data-action="modal-pick"][data-apart="1"]');

test('the recorded changes alone: what is older than 14 days does not come back, said, and asked', async () => {
    const app = await freeUp({}, ['worktree']);
    assert.equal(yesOff(app), true);
    assert.match(app.text(understand(app).closest('label')), /the recorded changes of sessions older than 14 days do not come back/);
    app.close();
});

test('the recorded changes with the snapshots: none comes back — the snapshots they come back from go too', async () => {
    const app = await freeUp({}, ['snapshots', 'worktree']);
    assert.equal(yesOff(app), true);
    const words = app.text(understand(app).closest('label'));
    assert.match(words, /none of the recorded changes come back/);
    assert.match(words, /the snapshots they would come back from are cleared too/);
    assert.doesNotMatch(words, /older than 14 days/, 'not the lesser loss');
    await app.choose(understand(app), true);
    await app.click('.modal [data-action="modal-yes"]');
    assert.deepEqual(app.calls('storage.clear'), [{ parts: ['snapshots', 'worktree'] }]);
    app.close();
});

test('the recorded changes with the index: none comes back — they go whole with it', async () => {
    const app = await freeUp({}, ['index', 'worktree']);
    const words = app.text(understand(app).closest('label'));
    assert.match(words, /none of the recorded changes come back/);
    assert.match(words, /with the index they go whole/);
    app.close();
});

test('the snapshots alone, while changes cleared before could still come back from them: said, and asked', async () => {
    const app = await freeUp({ cleared: 12, restorable: 9 }, ['snapshots']);
    assert.equal(yesOff(app), true, 'not without its own yes');
    assert.match(app.text(understand(app).closest('label')), /the recorded changes cleared before for 9 sessions can no longer be brought back/);
    app.close();
});

test('the snapshots alone, with nothing to bring back from them: no yes of its own', async () => {
    const app = await freeUp({}, ['snapshots']);
    assert.equal(yesOff(app), false);
    assert.equal(app.has('.modal [data-action="modal-pick"][data-apart="1"]'), false);
    app.close();
});

test('the index and the copies come back from the agents: no yes of their own', async () => {
    const app = await freeUp({}, ['index', 'readers']);
    assert.equal(yesOff(app), false);
    app.close();
});

test('after a clear nothing can come back from: no “Bring back (0 sessions)”, the words say none can', async () => {
    const app = await freeUp({}, ['snapshots', 'worktree']);
    await app.choose(understand(app), true);
    await app.click('.modal [data-action="modal-yes"]');
    assert.equal(app.has('#st-restore'), false, 'no button that brings back nothing');
    assert.match(app.text('.main'), /None can be brought back/);
    app.close();
});

test('after a clear of the recorded changes alone: Bring back, for the sessions still in their snapshots', async () => {
    const app = await freeUp({}, ['worktree']);
    await app.choose(understand(app), true);
    await app.click('.modal [data-action="modal-yes"]');
    assert.match(app.text('#st-restore'), /Bring back \(\d+ sessions\)/);
    app.close();
});
