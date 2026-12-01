// One form of a date in the whole window (src/renderer/lib/dates.js; Дополнение 23, finding 15): a day "26 Nov 2026",
// a moment "26 Nov 2026, 14:05", short without the year; anything that is not a time says nothing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { clockText, dayLongText, dayText, momentText } from '../src/renderer/lib/dates.js';

const at = new Date(2026, 10, 26, 14, 5);

test('a day, a moment, short and long, from an ISO string, a time in ms or a Date', () => {
    assert.equal(dayText(at), '26 Nov 2026');
    assert.equal(dayText(at.toISOString()), '26 Nov 2026');
    assert.equal(dayText(at.getTime()), '26 Nov 2026');
    assert.equal(dayText(at, { short: true }), '26 Nov');
    assert.equal(clockText(at), '14:05');
    assert.equal(momentText(at), '26 Nov 2026, 14:05');
    assert.equal(momentText(at, { short: true }), '26 Nov, 14:05');
    assert.equal(dayLongText(at), 'Thu, 26 Nov 2026');
    // 'auto': the year only when it is not this year's.
    const thisYear = new Date(new Date().getFullYear(), 0, 5, 9, 0);
    assert.equal(dayText(thisYear, { short: 'auto' }), '5 Jan');
    assert.equal(momentText(new Date(2020, 0, 5, 9, 0), { short: 'auto' }), '5 Jan 2020, 09:00');
});

test('not a time: nothing, never “Invalid Date”', () => {
    for (const v of [null, undefined, '', 'soon', Number.NaN]) {
        assert.equal(dayText(v), '', String(v));
        assert.equal(momentText(v), '', String(v));
    }
});
