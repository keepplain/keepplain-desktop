// The keys every screen has (Дополнение 20; keys.js says them): Ctrl+, to Settings, Alt+← and Alt+→ along the window's
// one history (shell.js step: the same steps as every back button, Escape and a trail's crumbs), the mouse's back and
// forward buttons the same, "?" for the keys of the screen shown and of every screen. Ctrl+K and "/" are Search's
// (screens/search.js), Ctrl+B the shell's. Heard after the screen's own keys: a screen that took a key (its "?") keeps
// it. A letter typed in a field is the field's (keys.js typingIn).
import { state } from '../core.js';
import { keysListHtml, shortcutOf } from '../keys.js';
import { currentScreen, go, step } from '../shell.js';
import { openModal } from './modal.js';

/** The keys of the screen shown and of every screen, in the app's own window. */
export function showKeys() {
    const screen = currentScreen();
    openModal({ id: 'keys', title: 'Keys', body: `<div class="keys-window">${keysListHtml(screen?.keys ?? [])}</div>` });
}

/** A step back (1) or forward (-1) along the history, when the window is in a screen with nothing open over it. */
const along = (n) => !state.modal && Boolean(document.querySelector('.shell')) && step(n);

document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || state.modal || !document.querySelector('.shell')) return;
    const s = shortcutOf(event);
    if (s === 'settings') {
        event.preventDefault();
        if (state.view !== 'settings') go('settings');
    } else if (s === 'back' || s === 'forward') {
        if (along(s === 'back' ? 1 : -1)) event.preventDefault();
    } else if (s === 'keys') {
        event.preventDefault();
        showKeys();
    }
});

// The mouse's back and forward buttons (3 and 4): the same steps as Alt+← and Alt+→.
document.addEventListener('mouseup', (event) => {
    if (event.button !== 3 && event.button !== 4) return;
    event.preventDefault();
    along(event.button === 3 ? 1 : -1);
});
