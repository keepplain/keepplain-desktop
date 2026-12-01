// The app's theme (Дополнение 26), from its requirements: System, Light or Dark, kept in the app's settings.json; the
// kept one is Electron's nativeTheme.themeSource before the window is made (no flash of the other theme at a start),
// a choice applies at once, and anything else kept reads as the system's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { THEMES, WINDOW_BACKGROUND, theme, themeAtStart } from '../src/main/prefs.mjs';

const store = (kept = {}) => {
    let settings = { ...kept };
    const nativeTheme = { themeSource: 'system' };
    return { nativeTheme, read: () => settings, write: (patch) => (settings = { ...settings, ...patch }), kept: () => settings };
};
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the kept theme is the themeSource at the start; what is not a theme reads as the system’s', () => {
    assert.deepEqual(THEMES, ['system', 'light', 'dark']);
    for (const t of THEMES) {
        const s = store({ theme: t });
        assert.equal(themeAtStart(s), t);
        assert.equal(s.nativeTheme.themeSource, t);
    }
    for (const kept of [{}, { theme: 'sepia' }, { theme: 1 }, { theme: null }]) {
        const s = store(kept);
        s.nativeTheme.themeSource = 'dark';
        assert.equal(themeAtStart(s), 'system', JSON.stringify(kept));
        assert.equal(s.nativeTheme.themeSource, 'system');
        assert.equal(theme('theme', {}, s), 'system');
    }
});

test('a choice is kept and applied at once; what is not a theme changes nothing', () => {
    const s = store({ bounds: { width: 900 } });
    assert.equal(theme('setTheme', { theme: 'dark' }, s), 'dark');
    assert.equal(s.nativeTheme.themeSource, 'dark', 'at once, no restart');
    assert.deepEqual(s.kept(), { bounds: { width: 900 }, theme: 'dark' }, 'beside the other settings');
    assert.equal(theme('theme', {}, s), 'dark');
    assert.equal(theme('setTheme', { theme: 'blue' }, s), null);
    assert.equal(theme('setTheme', {}, s), null);
    assert.equal(s.nativeTheme.themeSource, 'dark');
    assert.equal(theme('theme', {}, s), 'dark');
});

test('main.mjs: the kept theme set before the window is made, the window’s colour the page’s in either theme', () => {
    const main = read('main.mjs');
    const ready = main.slice(main.indexOf('app.whenReady()'));
    assert.ok(ready.indexOf('themeAtStart({ read: readSettings, nativeTheme })') >= 0, 'applied at the start');
    assert.ok(ready.indexOf('themeAtStart(') < ready.indexOf('createWindow()'), 'before the window');
    assert.match(main, /backgroundColor: WINDOW_BACKGROUND\[nativeTheme\.shouldUseDarkColors \? 'dark' : 'light'\]/);
    assert.match(main, /nativeTheme\.on\('updated', [^\n]*setBackgroundColor\(WINDOW_BACKGROUND\[/);
    assert.match(main, /method === 'theme' \|\| method === 'setTheme'\) return theme\(method, params, \{ read: readSettings, write: writeSettings, nativeTheme \}\)/);
    // The window's colour before the page is the page's own background, light and dark (style.css --bg).
    const css = read('src/renderer/style.css');
    const bgs = [...css.matchAll(/--bg: (#[0-9a-f]{6});/g)].map((m) => m[1]);
    assert.deepEqual([WINDOW_BACKGROUND.light, WINDOW_BACKGROUND.dark], bgs.slice(0, 2));
});
