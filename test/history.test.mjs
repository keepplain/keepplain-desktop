// The window's one history (src/renderer/history.js; Дополнение 23, finding 6): a step is a screen and its place, a
// step back restores the place kept, a visit after steps back drops the ones ahead, and nothing is a step twice.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHistory } from '../src/renderer/history.js';

test('steps back and forward carry the place; where the person was is kept when they leave', () => {
    const h = createHistory();
    h.visit('stats');
    h.visit('sessions', { project: 'p1' });
    h.keep({ project: 'p1', sort: 'prompts' });
    h.visit('session', { id: 'a', cursor: 0 });
    h.keep({ id: 'a', cursor: 120 });
    h.visit('session', { id: 'b', cursor: 0 });
    assert.deepEqual(h.back(), { view: 'session', place: { id: 'a', cursor: 120 } }, 'the session left, at the turn it was at');
    assert.deepEqual(h.back(), { view: 'sessions', place: { project: 'p1', sort: 'prompts' } });
    assert.deepEqual(h.back(), { view: 'stats', place: null });
    assert.equal(h.back(), null, 'nothing before the first step');
    assert.deepEqual(h.forward(), { view: 'sessions', place: { project: 'p1', sort: 'prompts' } });
});

test('a visit after steps back drops the steps ahead; the step shown again is not a second step', () => {
    const h = createHistory();
    h.visit('home');
    h.visit('search', { query: 'x' });
    h.visit('session', { id: 'a' });
    h.back();
    h.visit('blame', { file: 'f' });
    assert.equal(h.forward(), null, 'the session ahead is gone');
    h.visit('blame', { file: 'f' });
    assert.equal(h.size, 3, 'home, search, blame: Blame shown again is not a step');
    assert.deepEqual(h.peek(1), { view: 'search', place: { query: 'x' } });
    assert.deepEqual(h.back(2), { view: 'home', place: null }, 'a crumb two steps back');
});

test('the same thing opened again is the same step, at its place now', () => {
    const h = createHistory();
    h.visit('sessions');
    h.visit('session', { key: 'a', cursor: 0 });
    h.visit('session', { key: 'a', cursor: 40 });
    assert.equal(h.size, 2);
    assert.deepEqual(h.now, { view: 'session', place: { key: 'a', cursor: 40 } });
    h.visit('session', { key: 'b', cursor: 0 });
    assert.equal(h.size, 3, 'another session is another step');
});

test('at most $max steps, the oldest dropped', () => {
    const h = createHistory(3);
    for (const v of ['a', 'b', 'c', 'd']) h.visit(v);
    assert.equal(h.size, 3);
    assert.equal(h.back(2).view, 'b');
});
