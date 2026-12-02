// The window in a test: the real page (src/renderer/app.js and everything it imports, built by esbuild as the app is
// built) run in a jsdom window, over a stand-in for the bridge to the app (window.ct, preload.cjs) that answers from a
// table and writes down every call. What a screen test does: open the app with the answers it needs, act as a person
// does (click, type, press a key), and check what the page shows and what the app was asked, with which params.
//
//   const app = await openApp({ answers: { 'sessions.list': { sessions: [] } } });
//   await app.click('.nav [data-view="sessions"]');
//   assert.deepEqual(app.calls('sessions.list').at(-1), { limit: 100, … });
//   app.close();
//
// Answers (answers.mjs, typicalAnswers): one per method of window.ct.call, and one per method of `keepplain serve` (asked
// as call('serve', {method, params})), each:
//   a value            the method's result: {ok: true, result: value} for the commands and serve, as the app returns
//   fail('words', code)    a failure ({ok: false, error, code})
//   (params, app) => …     an answer of its own (a value, fail(…), or a promise of one)
//   raw({…})           returned as it is (the app's own methods that are not commands: init, updateState, confirm…)
// A method with no answer is a failure the test sees (app.unanswered) and an error that fails it at close.
//
// What a jsdom window lacks, made up here in one place: no layout (an item of a long list, a turn of a session among
// them, counts 40 px; the window is 1280 × 900), no ResizeObserver or IntersectionObserver (they never call back), no
// CSS.escape, no scrollIntoView, no checkVisibility (here: hidden, or in a closed <details> past its summary, is not);
// scrollTop is kept as set (from 0, no end), so a place put back is seen, not whether the right rows are on screen.
// The time is fixed (now, given or the answers' own), and moves only with the test's waits.
//
// Any exception in the window (a handler that throws, a promise nobody catches) is an error of the test: close()
// throws it, so a screen that breaks fails the test that opened it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach } from 'node:test';
import * as esbuild from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

/**
 * The words of $el as a person reads them: its texts in order, elements apart ("1,800" and "sessions" in two spans are
 * "1,800 sessions"), spaces folded. Hidden parts (hidden, aria-hidden) are left out.
 */
export function words(el) {
    const out = [];
    const walk = (node) => {
        for (const n of node.childNodes) {
            if (n.nodeType === 3) out.push(n.data);
            else if (n.nodeType === 1 && !n.hidden && n.getAttribute('aria-hidden') !== 'true' && n.tagName !== 'TEMPLATE') {
                out.push(' ');
                walk(n);
                out.push(' ');
            }
        }
    };
    walk(el);

    return out.join('').replace(/\s+/g, ' ').trim();
}

/** The windows open: a test that failed before close() leaves its window, closed after it (its timers would keep the test's process alive). */
const open = new Set();
afterEach(() => {
    for (const app of open) app.close({ quiet: true });
});

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', 'src', 'renderer');

/**
 * The page's script, and what scrolls by the app's styles (overflowRules), built once per test process as the app's
 * build makes them (the fonts left out).
 */
let built = null;
function page() {
    built ??= esbuild
        .build({
            entryPoints: [join(SRC, 'app.js')],
            outdir: join(HERE, 'out'),
            bundle: true,
            write: false,
            format: 'iife',
            platform: 'browser',
            target: 'es2023',
            charset: 'utf8',
            sourcemap: 'inline',
            loader: { '.woff2': 'empty' },
            logLevel: 'silent',
        })
        .then(async (r) => {
            // esbuild's service would keep the test's process alive after its last test: built once, it is not needed.
            await esbuild.stop();
            return { script: r.outputFiles.find((f) => f.path.endsWith('.js')).text, overflow: overflowRules(r.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '') };
        });

    return built;
}

/**
 * The rules of the app's styles that make an element scroll: [{selector, x, y}] in their order (media queries left out:
 * the window is a desktop one). The page asks the computed style for this only (lib/vlist.js, the scroller of a long
 * list); jsdom's own getComputedStyle matches every rule of the sheet each time (35 ms a call with the app's styles), so
 * the window's is answered from these: the last matching rule wins (specificity aside), inline styles over all.
 */
function overflowRules(css) {
    const { document } = new JSDOM('').window;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    const out = [];
    const walk = (rules) => {
        for (const rule of rules) {
            if (rule.type === 4) continue;
            if (rule.cssRules && !rule.selectorText) walk(rule.cssRules);
            if (!rule.style || !rule.selectorText) continue;
            const all = rule.style.getPropertyValue('overflow');
            const x = rule.style.getPropertyValue('overflow-x') || all.split(/\s+/)[0];
            const y = rule.style.getPropertyValue('overflow-y') || all.split(/\s+/).at(-1);
            const ws = rule.style.getPropertyValue('white-space');
            if (x || y || ws) out.push({ selector: rule.selectorText, x, y, ws });
        }
    };
    walk(style.sheet.cssRules);

    return out;
}

/**
 * The window's getComputedStyle by overflowRules: overflow, overflowX, overflowY, and white-space (inherited: the
 * nearest element up the page a rule gives it to); anything else empty.
 */
function computedStyle(w, rules) {
    const matches = (el, selector) => {
        try {
            return el.matches(selector);
        } catch {
            return false;
        }
    };
    const own = (el, prop) => {
        let v = '';
        for (const r of rules) if (r[prop] && matches(el, r.selector)) v = r[prop];
        return v;
    };
    return (el) => {
        const x = el.style?.overflowX || el.style?.overflow || own(el, 'x') || 'visible';
        const y = el.style?.overflowY || el.style?.overflow || own(el, 'y') || 'visible';
        let ws = '';
        for (let e = el; e?.nodeType === 1 && !ws; e = e.parentElement) ws = e.style?.whiteSpace || own(e, 'ws');
        ws ||= 'normal';
        const values = { overflow: x === y ? x : `${x} ${y}`, overflowX: x, overflowY: y, 'overflow-x': x, 'overflow-y': y, whiteSpace: ws, 'white-space': ws };

        return { ...values, getPropertyValue: (p) => values[p] ?? '' };
    };
}

const ANSWER = Symbol('answer');
/** A failure as the app returns one; details: what a serve error carries beside its words (its data). */
export const fail = (error = 'It failed.', code = 'error', details = null) => ({ [ANSWER]: 'fail', error, code, details });
/** Returned as it is. */
export const raw = (value) => ({ [ANSWER]: 'raw', value });
/** The program has no such method (an older program). */
export const missing = () => fail('Method not found', -32601);
/** A command that tells its steps as it goes (sign-in, connecting agents): each event to the page's onEvent, then the result with them. */
export const withEvents = (result, events) => ({ [ANSWER]: 'events', result, events });

/** The app's own methods (main.mjs) that answer a plain value, not {ok, result}. */
const PLAIN = new Set(['init', 'updateState', 'checkUpdates', 'installUpdate', 'confirm', 'open', 'linkReady', 'linkPeek', 'cloudAnswer', 'setCloudAnswer', 'usageAnswer', 'setUsageAnswer', 'blameOpened', 'setBlameOpened', 'theme', 'setTheme', 'chooseFile', 'chooseFolder']);

const VIEW = { width: 1280, height: 900, item: 40 };

/**
 * Opens the app. answers: the table above (merged over typicalAnswers when given base); now: the time of the window
 * (a Date or ISO string); storage: localStorage to start with ({key: value}).
 */
export async function openApp({ answers = {}, now = null, storage = {} } = {}) {
    const errors = [];
    const log = [];
    const unanswered = [];
    let pending = 0;
    const virtualConsole = new VirtualConsole();
    // jsdom's own CSS parser does not know every rule the app's Chromium does: not an error of the page.
    virtualConsole.on('jsdomError', (e) => e.type !== 'css-parsing' && !/Could not parse CSS stylesheet/.test(e.message) && errors.push(e));
    // The window's console stays clean (L3 gate): anything the page writes there fails the test, not only errors.
    for (const level of ['error', 'warn', 'info', 'log', 'debug', 'trace']) virtualConsole.on(level, (...a) => errors.push(new Error(`console.${level}: ${a.map(String).join(' ')}`)));
    const html = readFileSync(join(SRC, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<link[^>]*>/g, '');
    const dom = new JSDOM(html, { url: 'https://app.localhost/index.html', pretendToBeVisual: true, runScripts: 'outside-only', virtualConsole });
    const w = dom.window;
    for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);

    // The time: fixed, moving with the real clock from the start (so waits and timeouts still pass).
    const start = Date.now();
    // The window's time: given, else when the answers were recorded (answers.recorded, test/dom/answers.mjs).
    const at = new Date(now ?? answers.recorded?.at ?? '2026-12-01T12:00:00Z').getTime();
    const RealDate = w.Date;
    class FixedDate extends RealDate {
        constructor(...a) {
            if (a.length === 0) super(at + (Date.now() - start));
            else super(...a);
        }
        static now() {
            return at + (Date.now() - start);
        }
    }
    w.Date = FixedDate;

    // What jsdom lacks.
    w.CSS = { escape: (s) => String(s).replace(/[^a-zA-Z0-9_ -￿-]/g, (c) => `\\${c}`) };
    w.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    w.IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() {
            return [];
        }
    };
    w.Element.prototype.scrollIntoView = function () {};
    w.Element.prototype.scrollTo = function (x, y) {
        if (typeof x === 'object') ({ left: x, top: y } = x ?? {});
        if (Number.isFinite(y)) this.scrollTop = y;
    };
    w.scrollTo = () => {};
    // Without layout, what the DOM alone says hides an element: the hidden attribute on it or above it, or a closed
    // <details> it is in (its own summary aside).
    w.Element.prototype.checkVisibility = function () {
        if (this.closest('[hidden]')) return false;
        for (let d = this.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) {
            if (!d.open && !this.closest('summary')?.parentElement?.isSameNode(d)) return false;
        }
        return true;
    };
    Object.defineProperty(w, 'innerWidth', { value: VIEW.width });
    Object.defineProperty(w, 'innerHeight', { value: VIEW.height });
    // What scrolls (by the app's styles: overflow auto or scroll) is as tall as the window; everything else measures 0
    // (no layout).
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', {
        get() {
            const { overflowY } = w.getComputedStyle(this);
            return overflowY === 'auto' || overflowY === 'scroll' ? VIEW.height : 0;
        },
        configurable: true,
    });
    Object.defineProperty(w.document, 'scrollingElement', { get: () => w.document.documentElement });
    // Where an element is scrolled to: kept as set (jsdom keeps none), never below 0; with no layout there is no end to
    // keep it within. So a test sees a screen put the place back (main.scrollTop = what was kept), not that it shows.
    const scrolled = new WeakMap();
    Object.defineProperty(w.Element.prototype, 'scrollTop', {
        get() {
            return scrolled.get(this) ?? 0;
        },
        set(v) {
            scrolled.set(this, Math.max(0, Number(v) || 0));
        },
        configurable: true,
    });
    const rect = w.Element.prototype.getBoundingClientRect;
    w.Element.prototype.getBoundingClientRect = function () {
        if (this.classList?.contains('vitem') || this.classList?.contains('sv-item')) return { x: 0, y: 0, top: 0, left: 0, right: VIEW.width, bottom: VIEW.item, width: VIEW.width, height: VIEW.item, toJSON() {} };
        return rect.call(this);
    };
    const clipboard = [];
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => clipboard.push(String(t)) } });

    // The bridge.
    const listeners = { update: [], serve: [], link: [], linkWaits: [] };
    const answerOf = (method, params) => {
        const name = method === 'serve' ? params?.method : method;
        if (!Object.hasOwn(answers, name)) return undefined;
        const a = answers[name];
        return typeof a === 'function' ? a(method === 'serve' ? (params?.params ?? {}) : params, app) : a;
    };
    const shape = (method, value) => {
        if (value === undefined) {
            const name = method === 'serve' ? 'serve ' : '';
            return { ok: false, result: null, error: `No answer in the test for ${name}`, code: 'test' };
        }
        if (value?.[ANSWER] === 'raw') return value.value;
        if (value?.[ANSWER] === 'fail') return { ok: false, result: null, events: [], error: value.error, code: value.code, details: value.details ?? null };
        if (value?.[ANSWER] === 'events') return { ok: true, result: value.result, events: value.events, error: null, details: null };
        if (PLAIN.has(method)) return value;

        return { ok: true, result: value, events: [], error: null, details: null };
    };
    w.ct = {
        call(method, params = {}, onEvent = null) {
            const copy = JSON.parse(JSON.stringify(params ?? {}));
            log.push({ method, params: copy });
            pending++;
            return (async () => {
                try {
                    const value = await answerOf(method, copy);
                    if (value === undefined) unanswered.push(method === 'serve' ? `serve ${copy.method}` : method);
                    if (value?.[ANSWER] === 'events' && onEvent) for (const e of value.events) onEvent(e);
                    return w.JSON.parse(JSON.stringify(shape(method, value) ?? null));
                } finally {
                    pending--;
                }
            })();
        },
        onUpdate: (cb) => listeners.update.push(cb),
        onServe: (cb) => {
            listeners.serve.push(cb);
            return () => listeners.serve.splice(listeners.serve.indexOf(cb), 1);
        },
        onLink: (cb) => listeners.link.push(cb),
        onLinkWaits: (cb) => listeners.linkWaits.push(cb),
        pathOf: () => null,
    };
    // A promise of the page that nobody catches: an error of the test.
    const rejected = (reason) => errors.push(reason instanceof Error ? reason : new Error(`Unhandled rejection: ${String(reason)}`));
    process.on('unhandledRejection', rejected);

    const tick = () => new Promise((r) => setTimeout(r, 0));
    const app = {
        window: w,
        document: w.document,
        errors,
        unanswered,
        clipboard,
        /** Every call of the bridge: [{method, params}], serve's as {method: 'serve', params: {method, params}}. */
        log,
        /** The params of each call of $method (a command, or a method of serve), in order. */
        calls(method) {
            return log.filter((c) => c.method === method || (c.method === 'serve' && c.params.method === method)).map((c) => (c.method === 'serve' ? c.params.params ?? {} : c.params));
        },
        /** Forgets the calls so far (what an action asks, alone). */
        clearLog() {
            log.length = 0;
        },
        /** Sets or replaces answers while the window is open. */
        answer(more) {
            Object.assign(answers, more);
        },
        /** Until every call has its answer and the page has drawn: then a few turns more (timers of 0, frames). */
        async settle(ms = 0) {
            if (ms) await new Promise((r) => setTimeout(r, ms));
            let quiet = 0;
            for (let i = 0; i < 400 && quiet < 4; i++) {
                await tick();
                quiet = pending === 0 ? quiet + 1 : 0;
            }
            await new Promise((r) => setTimeout(r, 20));
            for (let i = 0; i < 8; i++) await tick();
        },
        /** The element, or a failure that says what was looked for. */
        $(selector) {
            const el = w.document.querySelector(selector);
            if (!el) throw new Error(`Nothing in the page matches ${selector}. The page says: ${app.text().slice(0, 600)}`);
            return el;
        },
        $$: (selector) => [...w.document.querySelectorAll(selector)],
        has: (selector) => Boolean(w.document.querySelector(selector)),
        /** The visible words of $selector (the whole page by default), spaces folded. */
        text(selector = '#app') {
            const el = typeof selector === 'string' ? w.document.querySelector(selector) : selector;
            return el ? words(el) : '';
        },
        /** A click as a person makes it: on $target (a selector or an element), then the page settles. */
        async click(target) {
            const el = typeof target === 'string' ? app.$(target) : target;
            el.focus?.();
            el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
            await app.settle();
        },
        /** To a screen by its button in the sidebar, as a person goes there. */
        async go(view) {
            await app.click(`.nav [data-view="${view}"]`);
        },
        /** A button found by its words (exactly, spaces folded) within $scope. */
        button(words, scope = '#app') {
            const found = [...w.document.querySelectorAll(`${scope} button, ${scope} [role="button"], ${scope} a`)].find((b) => b.textContent.replace(/\s+/g, ' ').trim() === words);
            if (!found) throw new Error(`No button "${words}". Buttons: ${[...w.document.querySelectorAll(`${scope} button`)].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ')}`);
            return found;
        },
        /** Types $value into a field as a person does: the value, then input (and change when asked). */
        async type(target, value, { change = false, wait = 0 } = {}) {
            const el = typeof target === 'string' ? app.$(target) : target;
            el.focus();
            el.value = value;
            el.dispatchEvent(new w.Event('input', { bubbles: true }));
            if (change) el.dispatchEvent(new w.Event('change', { bubbles: true }));
            await app.settle(wait);
        },
        /** Picks an option of a select, or sets a checkbox, then change. */
        async choose(target, value) {
            const el = typeof target === 'string' ? app.$(target) : target;
            if (el.type === 'checkbox' || el.type === 'radio') el.checked = Boolean(value);
            else el.value = value;
            el.dispatchEvent(new w.Event('input', { bubbles: true }));
            el.dispatchEvent(new w.Event('change', { bubbles: true }));
            await app.settle();
        },
        /** A key pressed on the focused element (or $target): key as KeyboardEvent.key, mods {ctrl, shift, alt, meta}. */
        async key(key, { target = null, ctrl = false, shift = false, alt = false, meta = false } = {}) {
            const el = (typeof target === 'string' ? app.$(target) : target) ?? w.document.activeElement ?? w.document.body;
            const e = new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ctrlKey: ctrl, shiftKey: shift, altKey: alt, metaKey: meta });
            el.dispatchEvent(e);
            await app.settle();
            return e;
        },
        /** What the program says unasked (index.progress, …), as serve sends it. */
        async notify(method, params = {}) {
            for (const cb of [...listeners.serve]) cb({ method, params });
            await app.settle();
        },
        /** The window comes to the front again. */
        async focusWindow() {
            w.dispatchEvent(new w.Event('focus'));
            await app.settle();
        },
        /** The screen shown (its sidebar button lit), and the main area's first heading. */
        screen() {
            return w.document.querySelector('.nav [aria-current="page"]')?.dataset.view ?? null;
        },
        title: () => w.document.querySelector('.main h1')?.textContent.replace(/\s+/g, ' ').trim() ?? '',
        /** Closes the window; throws the first error the page had (a test then fails on it), and any method without an answer. */
        close({ allowUnanswered = false, quiet = false } = {}) {
            if (!open.has(app)) return;
            open.delete(app);
            process.off('unhandledRejection', rejected);
            w.close();
            if (quiet) return;
            if (errors.length) throw errors[0];
            if (!allowUnanswered && unanswered.length) throw new Error(`The page asked for what the test did not answer: ${[...new Set(unanswered)].join(', ')}`);
        },
    };

    const { script, overflow } = await page();
    w.getComputedStyle = computedStyle(w, overflow);
    open.add(app);
    w.eval(script);
    await app.settle();

    return app;
}
