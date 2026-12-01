// A window over the page, the app's own (Дополнение 19): Disconnect's confirmation and Storage's "Free up space…" say
// what happens and what does not, with ticks where there are choices; the keys of a screen ("?"). Cancel has the focus
// first, Tab stays inside, Escape and a click outside close it and the focus goes back where it was. The shell draws it
// over every screen (setOverlay). Its state is state.modal.
import { esc } from '../lib/html.js';
import { render, state } from '../core.js';
import { registerActions, setOverlay } from '../shell.js';

state.modal = null;

/**
 * Opens it: {id, title, body (HTML), yes, danger, yesOff (the yes button off, with why), onYes(), onChange(el)}.
 * onYes may return a promise; the window stays until it settles, then closes unless it returns false.
 */
export function openModal(m) {
    // Where the focus was: it goes back there when the window closes (found again by id or action, the page drawn anew).
    const from = document.activeElement;
    const opener = from && from !== document.body ? { el: from, id: from.id || null, action: from.dataset?.action ?? null } : null;
    state.modal = { busy: false, ...m, opener };
    render();
    requestAnimationFrame(() => document.querySelector('.modal [data-action="modal-cancel"]')?.focus());
}

export function closeModal() {
    const opener = state.modal?.opener;
    state.modal = null;
    render();
    if (!opener) return;
    const back = opener.el?.isConnected ? opener.el : opener.id ? document.getElementById(opener.id) : opener.action ? document.querySelector(`[data-action="${CSS.escape(opener.action)}"]`) : null;
    back?.focus({ preventScroll: true });
}

/** The window as it is now, or ''. */
export function modalHtml() {
    const m = state.modal;
    if (!m) return '';
    const off = m.busy || Boolean(m.yesOff?.());

    return `<div class="modal-back" data-action="modal-cancel" data-outside="1"></div>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" data-modal="${esc(m.id ?? '')}">
            <h2 id="modal-title">${esc(m.title)}</h2>
            <div class="modal-body">${typeof m.body === 'function' ? m.body() : m.body}</div>
            <div class="modal-foot"><button class="btn" data-action="modal-cancel" ${m.busy ? 'disabled' : ''}>${m.yes ? 'Cancel' : 'Close'}</button>
                ${m.yes ? `<button class="btn ${m.danger ? 'danger' : 'primary'}" data-action="modal-yes" ${off ? 'disabled' : ''}>${m.busy ? '<span class="spinner"></span> ' : ''}${esc(typeof m.yes === 'function' ? m.yes() : m.yes)}</button>` : ''}</div>
        </div>`;
}

registerActions({
    click: {
        'modal-cancel': () => {
            if (!state.modal?.busy) closeModal();
        },
        'modal-yes': async () => {
            const m = state.modal;
            if (!m || m.busy || m.yesOff?.()) return;
            m.busy = true;
            render();
            const keep = await m.onYes?.();
            if (state.modal !== m) return;
            m.busy = false;
            if (keep === false) render();
            else closeModal();
        },
    },
    change: {
        'modal-pick': (el) => {
            state.modal?.onChange?.(el);
            render();
        },
    },
});

document.addEventListener('keydown', (e) => {
    if (!state.modal) return;
    if (e.key === 'Escape' && !state.modal.busy) {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
    }
    // The focus stays in the window: Tab from its last control goes to its first, Shift+Tab from its first to its last.
    if (e.key === 'Tab') {
        const box = document.querySelector('.modal');
        const all = box ? [...box.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.getClientRects().length) : [];
        if (!all.length) return;
        const at = all.indexOf(document.activeElement);
        if (e.shiftKey && at <= 0) {
            e.preventDefault();
            all.at(-1).focus();
        } else if (!e.shiftKey && (at === all.length - 1 || at < 0)) {
            e.preventDefault();
            all[0].focus();
        }
    }
}, true);

setOverlay(modalHtml);
