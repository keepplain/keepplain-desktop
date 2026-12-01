// The keys of the app (Дополнение 20): the set that works on every screen, listed by "?" on each with the screen's own;
// the app's history of screens for Alt+← and Alt+→; and the rule that a letter typed in a field is the field's, never
// a shortcut. No DOM but what a key event carries: test/keys.test.mjs.

/** The keys every screen has, in the order "?" lists them. */
export const COMMON_KEYS = [
    ['Ctrl K', 'search inside every session'],
    ['/', 'the field of this screen (Search where there is none)'],
    ['Ctrl B', 'fold or unfold the menu'],
    ['Ctrl ,', 'Settings'],
    ['Alt ←', 'back to the screen before'],
    ['Alt →', 'forward again'],
    ['?', 'these keys'],
    ['Esc', 'close a window or a panel'],
];

/** Whether a key goes to a field the person types in (a letter there is the field's, never a shortcut). */
export function typingIn(target) {
    if (!target) return false;
    const tag = String(target.tagName ?? '').toUpperCase();
    if (target.isContentEditable) return true;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag !== 'INPUT') return false;
    const type = String(target.type ?? 'text').toLowerCase();

    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
}

/** A key event as the app's own shortcut: the name of the one it is, or null (letters in a field: null). */
export function shortcutOf(e) {
    const ctrl = Boolean(e.ctrlKey || e.metaKey);
    if (ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyK') return 'search';
    if (ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyB') return 'menu';
    if (ctrl && !e.altKey && e.key === ',') return 'settings';
    if (e.altKey && !ctrl && e.key === 'ArrowLeft') return 'back';
    if (e.altKey && !ctrl && e.key === 'ArrowRight') return 'forward';
    if (ctrl || e.altKey || typingIn(e.target)) return null;
    if (e.key === '?') return 'keys';
    if (e.key === '/') return 'find';

    return null;
}

/**
 * The screens the person went through, for Alt+← and Alt+→: a screen gone to is added after the one shown (what was
 * ahead of it is dropped, as a browser's history); going back or forward moves along it without adding. The same
 * screen twice in a row is one. At most MAX kept.
 */
export function createHistory(max = 50) {
    let list = [];
    let at = -1;

    return {
        visit(view) {
            if (list[at] === view) return;
            list = [...list.slice(0, at + 1), view].slice(-max);
            at = list.length - 1;
        },
        back() {
            if (at <= 0) return null;
            at -= 1;
            return list[at];
        },
        forward() {
            if (at >= list.length - 1) return null;
            at += 1;
            return list[at];
        },
        get now() {
            return list[at] ?? null;
        },
        get size() {
            return list.length;
        },
    };
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** The keys as "?" lists them: this screen's own first (when it has any), then the ones every screen has. */
export function keysListHtml(own = []) {
    const row = ([k, w]) => `<li><span class="keys-k">${k.split(' ').map((x) => `<span class="kbd">${esc(x)}</span>`).join('')}</span><span>${esc(w)}</span></li>`;

    return `${own.length ? `<h3 class="field-label">On this screen</h3><ul class="keys-list">${own.map(row).join('')}</ul>` : ''}<h3 class="field-label">Everywhere</h3><ul class="keys-list">${COMMON_KEYS.map(row).join('')}</ul>`;
}
