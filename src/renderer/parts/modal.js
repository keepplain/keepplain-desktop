// A window over the page, the app's own (Дополнение 19): Disconnect's confirmation and Storage's "Free up space…" say
// what happens and what does not, with ticks where there are choices. Cancel has the focus first, Escape and a click
// outside close it; the screen that opens it draws modalHtml() at its end. Its state is state.modal.
import { esc } from '../lib/html.js';
import { render, state } from '../core.js';
import { registerActions } from '../shell.js';

state.modal = null;

/**
 * Opens it: {id, title, body (HTML), yes, danger, yesOff (the yes button off, with why), onYes(), onChange(el)}.
 * onYes may return a promise; the window stays until it settles, then closes unless it returns false.
 */
export function openModal(m) {
    state.modal = { busy: false, ...m };
    render();
    requestAnimationFrame(() => document.querySelector('.modal [data-action="modal-cancel"]')?.focus());
}

export function closeModal() {
    state.modal = null;
    render();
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
            <div class="modal-foot"><button class="btn" data-action="modal-cancel" ${m.busy ? 'disabled' : ''}>Cancel</button>
                <button class="btn ${m.danger ? 'danger' : 'primary'}" data-action="modal-yes" ${off ? 'disabled' : ''}>${m.busy ? '<span class="spinner"></span> ' : ''}${esc(typeof m.yes === 'function' ? m.yes() : m.yes)}</button></div>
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
    if (e.key === 'Escape' && state.modal && !state.modal.busy) {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
    }
}, true);
