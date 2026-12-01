// The keys every screen has (Дополнение 20; keys.js says them): Ctrl+, to Settings, Alt+← and Alt+→ along the screens
// the person went through, "?" for the keys of the screen shown and of every screen. Ctrl+K and "/" are Search's
// (screens/search.js), Ctrl+B the shell's. Heard after the screen's own keys: a screen that took a key (its "?", its
// Alt+← back along its own trail) keeps it. A letter typed in a field is the field's (keys.js typingIn).
import { state } from '../core.js';
import { createHistory, keysListHtml, shortcutOf } from '../keys.js';
import { currentScreen, go, onViewShown } from '../shell.js';
import { openModal } from './modal.js';

const history = createHistory();
/** Set while a move along the history goes: the screen it shows is not a new step. */
let moving = false;
onViewShown((view) => {
    if (!moving) history.visit(view);
});

/** Along the history: the screen before (-1) or after (1), when there is one. */
function move(step) {
    const view = step < 0 ? history.back() : history.forward();
    if (!view || view === state.view) return false;
    moving = true;
    try {
        go(view);
    } finally {
        moving = false;
    }

    return true;
}

/** The keys of the screen shown and of every screen, in the app's own window. */
export function showKeys() {
    const screen = currentScreen();
    openModal({ id: 'keys', title: 'Keys', body: `<div class="keys-window">${keysListHtml(screen?.keys ?? [])}</div>` });
}

document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || state.modal || !document.querySelector('.shell')) return;
    const s = shortcutOf(event);
    if (s === 'settings') {
        event.preventDefault();
        if (state.view !== 'settings') go('settings');
    } else if (s === 'back' || s === 'forward') {
        if (move(s === 'back' ? -1 : 1)) event.preventDefault();
    } else if (s === 'keys') {
        event.preventDefault();
        showKeys();
    }
});
