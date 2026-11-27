// Long lists (src/renderer/lib/vlist.js): which items are drawn for a given scroll, with items of different heights,
// and how measured heights replace the estimates. No window needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Layout, offsetsOf, visibleRange } from '../src/renderer/lib/vlist.js';

test('offsets are where each item starts, and the last one is the height of all', () => {
    assert.deepEqual(offsetsOf([]), [0]);
    assert.deepEqual(offsetsOf([10, 30, 5]), [0, 10, 40, 45]);
});

test('the items drawn are those the view touches, items of different heights', () => {
    // 0:[0,100) 1:[100,120) 2:[120,420) 3:[420,440) 4:[440,540)
    const offsets = offsetsOf([100, 20, 300, 20, 100]);
    assert.deepEqual(visibleRange(offsets, 0, 50), { start: 0, end: 1 });
    assert.deepEqual(visibleRange(offsets, 0, 100), { start: 0, end: 1 }, 'an item that starts where the view ends is not in it');
    assert.deepEqual(visibleRange(offsets, 0, 101), { start: 0, end: 2 });
    assert.deepEqual(visibleRange(offsets, 110, 130), { start: 1, end: 3 });
    // A view inside one tall item draws that item only.
    assert.deepEqual(visibleRange(offsets, 200, 300), { start: 2, end: 3 });
    assert.deepEqual(visibleRange(offsets, 430, 1000), { start: 3, end: 5 }, 'a view past the end stops at the last item');
    assert.deepEqual(visibleRange(offsets, 600, 900), { start: 0, end: 0 }, 'a view below the list draws nothing');
    assert.deepEqual(visibleRange(offsets, -300, -10), { start: 0, end: 0 }, 'nor one above it');
    assert.deepEqual(visibleRange(offsets, -300, 10), { start: 0, end: 1 }, 'the list starting lower in the page');
});

test('overscan draws a margin of items above and below the view', () => {
    const offsets = offsetsOf([100, 20, 300, 20, 100]);
    assert.deepEqual(visibleRange(offsets, 200, 300, 0), { start: 2, end: 3 });
    assert.deepEqual(visibleRange(offsets, 200, 300, 90), { start: 1, end: 3 });
    assert.deepEqual(visibleRange(offsets, 200, 300, 150), { start: 0, end: 5 });
});

test('an empty list draws nothing', () => {
    assert.deepEqual(visibleRange(offsetsOf([]), 0, 500, 800), { start: 0, end: 0 });
});

test('of ten thousand rows only a screenful is drawn, wherever the scroll is', () => {
    const heights = Array.from({ length: 10_000 }, (_, i) => (i % 7 === 0 ? 120 : 40));
    const offsets = offsetsOf(heights);
    for (const top of [0, 12_345, offsets.at(-1) - 700]) {
        const { start, end } = visibleRange(offsets, top, top + 700, 0);
        assert.ok(offsets[start] <= top && offsets[start + 1] > top, `the first drawn row holds the top of the view at ${top}`);
        assert.ok(offsets[end - 1] < top + 700 && offsets[end] >= top + 700, `the last drawn row holds its bottom at ${top}`);
        assert.ok(end - start <= 700 / 40 + 2);
    }
});

test('a measured height replaces the estimate, and moves the items after it', () => {
    const layout = new Layout();
    const key = (i) => `row-${i}`;
    const estimate = (i) => (i === 0 ? 100 : 50);
    assert.deepEqual(layout.update(4, key, estimate), [0, 100, 150, 200, 250]);
    assert.equal(layout.measure('row-0', 100), true);
    assert.equal(layout.measure('row-0', 100), false, 'the same height again changes nothing');
    assert.equal(layout.measure('row-0', 100.004), false, 'nor a difference below a hundredth of a pixel');
    assert.deepEqual(layout.update(4, key, estimate), [0, 100, 150, 200, 250], 'measured as estimated: the others stay');
    assert.equal(layout.measure('row-1', 60.5), true);
    // Kept by key: the list filtered, row-1 now first, keeps its height.
    assert.deepEqual(layout.update(1, (i) => `row-${i + 1}`, () => 50), [0, 60.5]);
});

test('items never drawn are estimated as the drawn ones turned out', () => {
    const layout = new Layout();
    const key = (i) => `row-${i}`;
    // Rows guessed at 50 that measure 60: the ones not drawn yet count as 60 too, so the list is as tall as it will be.
    layout.measure('row-0', 60);
    layout.measure('row-1', 60);
    assert.deepEqual(layout.update(5, key, () => 50), [0, 60, 120, 180, 240, 300]);
    // A tall item guessed tall keeps its proportion: guessed 200, it counts as 240.
    assert.deepEqual(layout.update(3, key, (i) => (i === 2 ? 200 : 50)), [0, 60, 120, 360]);
});
