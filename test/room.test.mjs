// Room for the code (src/renderer/room.js): the sidebar folded to its icons and the width of Blame's panel, kept across
// restarts; the width always one the window has room for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODE_MIN, WHY_W, createRoom, whyWidth } from '../src/renderer/room.js';

const memory = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('room for the code: the menu folded and the panel’s width are kept across restarts', () => {
    const store = memory();
    const before = createRoom(store);
    assert.equal(before.sideMini, false);
    assert.equal(before.whyWidth, null);
    before.sideMini = true;
    before.whyWidth = 520.4;
    const after = createRoom(store);
    assert.equal(after.sideMini, true);
    assert.equal(after.whyWidth, 520);
    after.sideMini = false;
    after.whyWidth = null;
    assert.equal(store.m.size, 0, 'nothing left once back to the usual');
    // A store that refuses: nothing kept, nothing breaks.
    const no = () => {
        throw new Error('no');
    };
    const refusing = createRoom({ getItem: no, setItem: no, removeItem: no });
    refusing.sideMini = true;
    assert.equal(refusing.sideMini, false);
});

test('room for the code: the panel’s width is one the window has room for, the code keeps its share', () => {
    assert.equal(whyWidth(null, 2000), WHY_W.def);
    assert.equal(whyWidth(520, 2000), 520);
    assert.equal(whyWidth(520, 900), 900 - CODE_MIN);
    assert.equal(whyWidth(100, 2000), WHY_W.min);
    assert.equal(whyWidth(5000, 5000), WHY_W.max);
    assert.equal(whyWidth(520, 500), WHY_W.min, 'never below its least');
});
