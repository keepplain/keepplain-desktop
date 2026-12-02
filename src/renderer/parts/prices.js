// The price table the costs use (`keepplain serve` stats.prices and its notification): where it is from, asking the site
// now, and the switch that lets the program ask the site at all. Statistics shows one line of it with its details a
// click away (stats-view.js priceStatus); the switch and what the request carries are in Settings (pricesSettingsHtml).
// Its state is state.prices.
import { esc, icon, LOCALE } from '../lib/html.js';
import { friendly, render, serve, state, toast } from '../core.js';
import { registerActions } from '../shell.js';
import { checkedText, priceStatus, sourceText } from '../stats-view.js';
import { exactHtml, goesShort } from '../settings-view.js';

state.prices = {
    /** stats.prices's answer ({prices, online, url, asking}), or null until read. */
    answer: null,
    /** "Check now" out, and how it went ({kind, text}); the switch being set; the details open on Statistics. */
    checking: false,
    checked: null,
    switching: false,
    open: false,
};
const pr = state.prices;
const changed = new Set();

/** fn() after the table or where it is from changed (Statistics reads its costs again). */
export const onPricesChanged = (fn) => changed.add(fn);

export async function loadPrices() {
    const r = await serve('stats.prices', {});
    if (r.ok) pr.answer = r.result;
    render();
}

/** The table as the costs use it: stats.prices's, or the one stats.usage came with. */
export const pricesNow = (fallback = null) => pr.answer?.prices ?? fallback;

window.ct.onServe?.(({ method, params } = {}) => {
    if (method !== 'stats.prices') return;
    if (pr.answer) pr.answer = { ...pr.answer, prices: params?.prices ?? pr.answer.prices };
    if (pr.checking) {
        pr.checking = false;
        pr.checked = checkedText(params, { locale: LOCALE, words: friendly });
    }
    for (const fn of changed) fn();
    render();
});

async function checkNow() {
    if (pr.checking) return;
    pr.checking = true;
    pr.checked = null;
    render();
    const r = await serve('stats.prices', { refresh: true });
    if (!r.ok) {
        pr.checking = false;
        pr.checked = { kind: 'warn', text: `Could not ask: ${friendly(r.error, r.code)}` };
    } else {
        pr.answer = r.result;
        // Not asked (asking is off, or no site): no notification follows.
        if (!r.result.asking) {
            pr.checking = false;
            pr.checked = { kind: 'warn', text: r.result.online ? 'There is no site to ask.' : 'Asking the site is off: switch it on in Settings to check.' };
        }
    }
    render();
}

async function setOnline(on) {
    if (pr.switching) return;
    pr.switching = true;
    render();
    const r = await serve('stats.prices', { online: on });
    pr.switching = false;
    if (r.ok) {
        pr.answer = r.result;
        pr.checked = null;
        toast(on ? 'KeepPlain may ask its site for prices' : 'KeepPlain no longer asks its site for prices');
        for (const fn of changed) fn();
    } else {
        toast(r.code === -32001 ? 'This window was started from an agent’s environment: the switch is yours to set in KeepPlain opened on its own.' : `Could not set it: ${r.error}`, 'bad');
    }
    render();
}

const checkedHtml = () => (pr.checked ? `<div class="notice ${pr.checked.kind === 'ok' ? 'ok' : 'warn'}" role="status">${icon(pr.checked.kind === 'ok' ? 'check' : 'alert', 'sm')}<div class="grow">${esc(pr.checked.text)}</div></div>` : '');
const checkButton = (online) => `<button class="btn sm" data-action="prices-check" ${pr.checking || !online ? 'disabled' : ''}>${pr.checking ? '<span class="spinner"></span> Checking…' : 'Check now'}</button>`;

/**
 * Statistics' one line on the prices, with Details: where the table is from and of when, why it is not the site's now
 * (the program's own words, the answer's code among them, only here), and Check now.
 */
export function pricesLineHtml(fallback = null) {
    const p = pricesNow(fallback);
    if (!p) return '';
    const status = priceStatus(p, { locale: LOCALE });
    const online = pr.answer ? pr.answer.online : p.online;
    const s = sourceText(p, { locale: LOCALE, url: pr.answer?.url });

    return `<div class="stx-prices">
        <p class="small muted m0">${icon(status.kind === 'site' ? 'check' : 'alert', 'sm')}<span>${esc(status.line)}</span><button class="link" data-action="prices-details" aria-expanded="${pr.open}" aria-controls="stx-prices-more">Details</button></p>
        ${pr.open ? `<div class="stx-prices-more small" id="stx-prices-more"><p class="m0"><strong>${esc(s.title)}</strong></p><p class="muted m0">${esc(s.detail)}</p>
            ${checkedHtml()}
            <div class="row mt-s">${checkButton(online)}<button class="link" data-action="go" data-view="settings">Asking the site: Settings</button></div></div>` : ''}
    </div>`;
}

/** Settings' card: the switch that lets the program ask the site, what the request carries, and Check now. */
export function pricesSettingsHtml() {
    const p = pricesNow();
    const online = pr.answer?.online ?? p?.online ?? true;
    const url = pr.answer?.url;
    const refused = state.local?.hello?.allowed === false;
    const status = p ? priceStatus(p, { locale: LOCALE }) : null;

    return `<div class="card">
        <h2>Prices of tokens</h2>
        <p class="small muted">Statistics and Plan limits price tokens at the providers’ API list prices, from one table.${status ? ` ${esc(status.line)}.` : ''}</p>
        <div class="setting"><div class="grow"><strong>Ask KeepPlain’s site for prices</strong>
            <div class="small muted">Off, the costs use the table last saved, or the program’s own.${refused ? ' This window was started from an agent’s environment: the switch is yours to set in KeepPlain opened on its own.' : ''}</div>
            ${exactHtml({ id: 'prices', esc, open: Boolean(state.exactOpen?.prices), short: goesShort.prices(url ? new URL(url).host : 'the site'), full: `<p class="m0">While the app runs (shortly after it starts, then every three hours, never more than once an hour) and when you press Check now, the program asks ${url ? `<span class="mono">${esc(url)}</span>` : 'the site'} for the table: a plain GET with no sign-in, which carries only the program’s name and version and which table it already has. The site also sees your computer’s address.</p>` })}</div>
            <label class="switch"><input type="checkbox" aria-label="Ask KeepPlain’s site for prices" data-action="prices-online" ${online ? 'checked' : ''} ${pr.switching || refused ? 'disabled' : ''}><span></span></label></div>
        ${checkedHtml()}
        <div class="row mt-s">${checkButton(online)}</div>
    </div>`;
}

registerActions({
    click: {
        'prices-check': () => checkNow(),
        'prices-details': () => {
            pr.open = !pr.open;
            render();
        },
    },
    change: {
        'prices-online': (el) => setOnline(el.checked),
    },
});
