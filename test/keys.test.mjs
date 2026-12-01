// The keys (Дополнение 20), from the requirements: one set on every screen, listed by "?" on each with the screen's own;
// a letter typed in a field is the field's; Escape gives the focus back where it came from; Alt+← and Alt+→ along the
// screens gone through; a status is never a spinner alone, and with less motion a spinner stands still.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { COMMON_KEYS, createHistory, keysListHtml, shortcutOf, typingIn } from '../src/renderer/keys.js';

const read = (f) => readFileSync(new URL(`../src/renderer/${f}`, import.meta.url), 'utf8');
const key = (over) => ({ key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target: { tagName: 'BODY' }, ...over });

test('one set of keys on every screen, listed by "?" with the screen’s own first', () => {
    assert.deepEqual(COMMON_KEYS.map(([k]) => k), ['Ctrl K', '/', 'Ctrl B', 'Ctrl ,', 'Alt ←', 'Alt →', '?', 'Esc']);
    const html = keysListHtml([['J K', 'between sessions']]);
    assert.ok(html.includes('On this screen') && html.indexOf('On this screen') < html.indexOf('Everywhere'));
    for (const [k] of COMMON_KEYS) for (const part of k.split(' ')) assert.ok(html.includes(`<span class="kbd">${part.replace('<', '&lt;')}</span>`), k);
    assert.doesNotMatch(keysListHtml([]), /On this screen/);
    // Every "?" opens that one list: the shared window with the screen's own keys; no screen keeps a list of its own.
    assert.match(read('parts/shortcuts.js'), /openModal\(\{ id: 'keys', title: 'Keys', body: `<div class="keys-window">\$\{keysListHtml\(screen\?\.keys \?\? \[\]\)\}<\/div>` \}\);/);
    for (const f of readdirSync(new URL('../src/renderer/screens/', import.meta.url)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`screens/${f}`), /class="keys-pop"/, f);
    assert.match(read('screens/sessions.js'), /'ix-keys': \(\) => showKeys\(\),/);
    assert.match(read('screens/blame.js'), /'bl-keys': \(\) => showKeys\(\),/);
    for (const f of ['screens/sessions.js', 'screens/session.js', 'screens/tasks.js', 'screens/search.js', 'screens/blame.js']) assert.match(read(f), /\n {4}keys: \[\[/, f);
});

test('the shortcuts by their keys; a letter typed in a field is the field’s', () => {
    assert.equal(shortcutOf(key({ ctrlKey: true, code: 'KeyK', key: 'k' })), 'search');
    assert.equal(shortcutOf(key({ ctrlKey: true, code: 'KeyB', key: 'b' })), 'menu');
    assert.equal(shortcutOf(key({ ctrlKey: true, key: ',' })), 'settings');
    assert.equal(shortcutOf(key({ altKey: true, key: 'ArrowLeft' })), 'back');
    assert.equal(shortcutOf(key({ altKey: true, key: 'ArrowRight' })), 'forward');
    assert.equal(shortcutOf(key({ key: '?' })), 'keys');
    assert.equal(shortcutOf(key({ key: '/' })), 'find');
    for (const target of [{ tagName: 'INPUT', type: 'text' }, { tagName: 'INPUT', type: 'search' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: true }]) {
        assert.equal(typingIn(target), true, JSON.stringify(target));
        assert.equal(shortcutOf(key({ key: '?', target })), null, `? in ${target.tagName}`);
        assert.equal(shortcutOf(key({ key: '/', target })), null, `/ in ${target.tagName}`);
    }
    assert.equal(typingIn({ tagName: 'INPUT', type: 'checkbox' }), false, 'a switch is no field');
    assert.equal(shortcutOf(key({ key: '?', target: { tagName: 'INPUT', type: 'checkbox' } })), 'keys');
    // Ctrl and Alt shortcuts work in a field too (they type nothing).
    assert.equal(shortcutOf(key({ ctrlKey: true, code: 'KeyK', target: { tagName: 'INPUT', type: 'text' } })), 'search');
    // The screens' own letters keep quiet in a field.
    assert.match(read('screens/sessions.js'), /const typing = \/\^\(INPUT\|SELECT\|TEXTAREA\)\$\/\.test\(event\.target\.tagName\);/);
    assert.match(read('screens/search.js'), /const slash = event\.key === '\/' && !typing/);
});

test('Escape closes a window or a panel and gives the focus back to what opened it; the window keeps the focus inside', () => {
    const modal = read('parts/modal.js');
    assert.match(modal, /const opener = from && from !== document\.body \? \{ el: from, id: from\.id \|\| null, action: from\.dataset\?\.action \?\? null \} : null;/);
    assert.match(modal, /back\?\.focus\(\{ preventScroll: true \}\);/);
    assert.match(modal, /if \(e\.key === 'Tab'\) \{/);
    assert.match(read('parts/local-index.js'), /loc\.open = false;\s*render\(\);\s*\/\/[^\n]*\n\s*document\.querySelector\('\.ix-line'\)\?\.focus/);
    assert.match(read('screens/session.js'), /if \(event\.key === 'Escape' && !typing && sv\.phase === 'ready' && \(sv\.filesOpen \|\| sv\.privacyOpen\)\) \{/);
});

test('Alt+← and Alt+→ go along the screens gone through, as a browser’s history', () => {
    const h = createHistory();
    for (const v of ['home', 'sessions', 'session', 'sessions']) h.visit(v);
    assert.equal(h.back(), 'session');
    assert.equal(h.back(), 'sessions');
    assert.equal(h.forward(), 'session');
    h.visit('stats');
    assert.equal(h.forward(), null, 'a new screen drops what was ahead');
    assert.equal(h.back(), 'session');
    h.visit('session');
    assert.equal(h.now, 'session', 'the same screen twice in a row is one');
    assert.equal(h.back(), 'sessions', 'not session again');
    const small = createHistory(3);
    for (const v of ['a', 'b', 'c', 'd']) small.visit(v);
    assert.equal(small.size, 3);
    assert.equal(createHistory().back(), null);
    const one = createHistory();
    one.visit('home');
    assert.equal(one.back(), null, 'nothing before the first');
    assert.equal(one.now, 'home');
    // Moving along it adds nothing; a screen that went back along its own trail (a session) keeps Alt+← for itself.
    const sc = read('parts/shortcuts.js');
    assert.match(sc, /onViewShown\(\(view\) => \{\s*if \(!moving\) history\.visit\(view\);/);
    assert.match(sc, /if \(event\.defaultPrevented \|\| state\.modal \|\| !document\.querySelector\('\.shell'\)\) return;/);
});

test('no status is a spinner alone; with less motion asked for, a spinner stands still', () => {
    const css = read('style.css');
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?animation-iteration-count: 1 !important;[\s\S]*?\.spinner \{\s*animation: none !important;/);
    assert.match(read('screens/sessions.js'), /'<span class="spinner"><\/span><span class="sr">Reading…<\/span>'/);
    assert.match(read('screens/stats.js'), /<span class="spinner"><\/span> Reading…<\/span>/);
});
