// The states of the UI audit (Дополнение 20, 6–7), from their requirements: what each screen says when the index was
// cleared, a send failed before the site took it, nothing was found, a file is gone; numbers read the same everywhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { plural } from '../src/renderer/lib/html.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');

test('a count reads as every other count of the app: thousands split, one in the singular', () => {
    assert.equal(plural(1920, 'sample'), '1,920 samples');
    assert.equal(plural(1, 'line'), '1 line');
    assert.equal(plural(0, 'session'), '0 sessions');
});

test('the index cleared: the list of sessions held from before is read again; one lost session said in the singular', () => {
    const s = read('screens/storage.js');
    assert.match(s, /if \(parts\.includes\('index'\) && r\.ok\) \{[^}]*?state\.indexed\.stale = true;/);
    assert.match(s, /Number\(part\.gone\) === 1 \? 'session its agent' : 'sessions their agents'\} removed \$\{Number\(part\.gone\) === 1 \? 'does' : 'do'\} not come back/);
});

test('an empty list over an index not read through says the index’s own words and its step, not “no sessions yet”', () => {
    const s = read('screens/sessions.js');
    assert.match(s, /const held = !searching && !going && state\.local\.status\?\.enabled \? indexStateWords\(state\.local\.status\.index/);
    assert.match(s, /body = held \? `<div class="empty-state">\$\{icon\('disk'\)\}<h2>\$\{esc\(held\.title\)\}<\/h2>/);
});

test('a send that failed before the site took it says nothing was sent', () => {
    const s = read('screens/confirm.js');
    assert.match(s, /!c\.error && c\.sendError && !c\.editUrl \? '<p class="muted cf-kept">Nothing was sent: the session is only on this computer\./);
});

test('nothing found anywhere reads “in any project”; a file gone from its place can still be searched for in sessions', () => {
    assert.match(read('screens/search.js'), /`No session in \$\{a\.params\.project \? esc\(here\(\)\) : 'any project'\} has these words\./);
    assert.match(read('screens/blame.js'), /b\.why === 'not_in_repository' \|\| b\.why === 'not_found' \? `<button class="btn" data-action="bl-search-name">/);
});
