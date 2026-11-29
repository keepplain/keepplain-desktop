// Long lists that draw only what can be seen: a list of thousands of items of different heights keeps a few dozen in
// the page, with the space of the others above and below. The page itself is drawn with innerHTML (shell.js render), so
// a screen puts the list's placeholder in its HTML (virtualList(...).html) and the shell fills it after each render; on
// scroll and resize only the list's own items change.
//
// Heights: an item counts as its estimate until it has been drawn once, then as measured (kept by its key, across
// renders). Items are wrapped in a block that holds their margins (display: flow-root), so a measured height is all the
// room the item takes.
//
// The first part (offsets, visibleRange, Layout) needs no window: the tests run it under Node.

/** Where each item starts: offsets[i] is the top of item i, offsets[n] the height of all n. */
export function offsetsOf(heights) {
    const offsets = new Array(heights.length + 1);
    offsets[0] = 0;
    for (let i = 0; i < heights.length; i++) offsets[i + 1] = offsets[i] + heights[i];

    return offsets;
}

/** The first item whose bottom is below $y: the one $y falls in (the last one for $y past the end). */
function itemAt(offsets, y) {
    let lo = 0;
    let hi = offsets.length - 2;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (offsets[mid + 1] > y) hi = mid;
        else lo = mid + 1;
    }

    return lo;
}

/**
 * The items to draw for a view of the list from $top to $bottom (in the list's own coordinates), with $overscan pixels
 * more on either side: {start, end} (end not included), {start: 0, end: 0} for an empty list or a view that misses it.
 */
export function visibleRange(offsets, top, bottom, overscan = 0) {
    const n = offsets.length - 1;
    const from = Math.max(0, top - overscan);
    const to = Math.min(offsets[n], bottom + overscan);
    if (n <= 0 || to <= from || from >= offsets[n]) return { start: 0, end: 0 };
    const start = itemAt(offsets, from);
    const end = itemAt(offsets, to - 1e-6) + 1;

    return { start, end: Math.max(end, start + 1) };
}

/**
 * The heights of one list: measured ones by key, and for items never drawn their estimate, scaled by how the measured
 * items of the list compare with their own estimates (rows that all turn out 2% taller than guessed make the others 2%
 * taller too, so the list's height and the scroll's place in it stay close to the truth).
 */
export class Layout {
    constructor() {
        this.measured = new Map();
        this.offsets = [0];
    }

    /** Lays out $count items (key(i), estimate(i)) and returns the offsets. */
    update(count, key, estimate) {
        const heights = new Array(count);
        const guesses = new Array(count);
        let guessed = 0;
        let found = 0;
        for (let i = 0; i < count; i++) {
            guesses[i] = estimate(i);
            const h = this.measured.get(key(i));
            if (h === undefined) continue;
            heights[i] = h;
            guessed += guesses[i];
            found += h;
        }
        const scale = guessed > 0 ? found / guessed : 1;
        for (let i = 0; i < count; i++) if (heights[i] === undefined) heights[i] = guesses[i] * scale;
        this.offsets = offsetsOf(heights);

        return this.offsets;
    }

    /** A drawn item's height (fractional, as laid out); true when it differs from what was counted. */
    measure(itemKey, height) {
        const known = this.measured.get(itemKey);
        if (known !== undefined && Math.abs(known - height) < 0.01) return false;
        this.measured.set(itemKey, height);

        return true;
    }
}

/* ---------- in the window ---------- */

/** The lists of the page being drawn: id → spec, and their layouts, which outlive a render. */
const specs = new Map();
const layouts = new Map();

/**
 * A long list for a screen's HTML. spec: {count, key(i), estimate(i), html(i), overscan?, className?, drawn?(box)};
 * drawn is called with the list's element after each draw of its items; html(i) is the
 * item's HTML (escaped by the screen, as everywhere), key(i) a string that stays with the item while its height does.
 * Returns the placeholder to put in the page; the shell fills it. id: one name per list on the page.
 */
export function virtualList(id, spec) {
    specs.set(id, { overscan: 800, ...spec });

    return `<div class="vlist${spec.className ? ` ${spec.className}` : ''}" data-vlist="${id}"></div>`;
}

/** The scrolling ancestor of $el: the element whose scrollTop moves the list. */
function scrollerOf(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
        const { overflowY } = getComputedStyle(p);
        if (overflowY === 'auto' || overflowY === 'scroll') return p;
    }

    return document.scrollingElement;
}

/** Draws the items of $box that are in view, measures them, and does it again while their heights move things. */
function draw(box) {
    const spec = specs.get(box.dataset.vlist);
    // A list the page has drawn over since (a scroll event comes after the render that replaced its scroller): its
    // items measure 0 there, which would count as their height.
    if (!spec || !box.isConnected) return;
    const layout = layouts.get(box.dataset.vlist);
    const scroller = box.scroller;
    for (let pass = 0; pass < 3; pass++) {
        const offsets = layout.update(spec.count, spec.key, spec.estimate);
        const listTop = box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        const viewTop = scroller.scrollTop - listTop;
        const { start, end } = visibleRange(offsets, viewTop, viewTop + scroller.clientHeight, spec.overscan);
        // The same items as drawn stay as they are (a hover, a focused button), only the space around them changes; a
        // scroll that moves the range keeps the items still in it, and adds or drops only those at its ends (the focus
        // on an item the keys moved to stays on it while the list follows).
        const was = box.drawn;
        if (was?.start !== start || was?.end !== end || was?.count !== spec.count) {
            const item = (i) => `<div class="vitem" data-vi="${i}">${spec.html(i)}</div>`;
            if (was && was.count === spec.count && start < was.end && end > was.start) {
                for (const el of [...box.children]) {
                    const i = Number(el.dataset.vi);
                    if (i < start || i >= end) el.remove();
                }
                let above = '';
                for (let i = start; i < was.start; i++) above += item(i);
                let below = '';
                for (let i = Math.max(was.end, start); i < end; i++) below += item(i);
                if (above) box.insertAdjacentHTML('afterbegin', above);
                if (below) box.insertAdjacentHTML('beforeend', below);
            } else {
                let html = '';
                for (let i = start; i < end; i++) html += item(i);
                box.innerHTML = html;
            }
            box.drawn = { start, end, count: spec.count };
        }
        box.style.paddingTop = `${offsets[start] ?? 0}px`;
        box.style.paddingBottom = `${offsets[spec.count] - (offsets[end] ?? offsets[spec.count])}px`;

        // What was drawn, measured: an item above the view that turned out taller or shorter moves the view with it, so
        // what the person looks at stays where it was.
        const anchor = start < end ? Math.min(end - 1, Math.max(start, visibleRange(offsets, viewTop, viewTop + 1).start)) : null;
        const anchorTop = anchor === null ? 0 : offsets[anchor];
        let changed = false;
        for (const el of box.children) changed = layout.measure(spec.key(Number(el.dataset.vi)), el.getBoundingClientRect().height) || changed;
        if (!changed) break;
        const after = layout.update(spec.count, spec.key, spec.estimate);
        // Only a real move is written: a write of the same place still stops a wheel's smooth scroll half way.
        const moved = anchor === null ? 0 : after[anchor] - anchorTop;
        if (viewTop > 0 && Math.abs(moved) >= 0.5) scroller.scrollTop += moved;
    }
    // What the screen does with the items drawn now (spec.drawn): a list with one stop for Tab keeps one among them.
    spec.drawn?.(box);
}

/**
 * After the page is drawn: each placeholder gets its items and follows its scroller. Lists no longer in the page are
 * forgotten; their measured heights are kept while the same list comes back.
 */
export function mountLists(root) {
    for (const box of root.querySelectorAll('[data-vlist]')) {
        const id = box.dataset.vlist;
        if (!layouts.has(id)) layouts.set(id, new Layout());
        box.scroller = scrollerOf(box);
        draw(box);
        if (!box.scroller.vlistBound) {
            box.scroller.vlistBound = true;
            box.scroller.addEventListener('scroll', () => refreshLists(box.scroller), { passive: true });
        }
    }
    for (const id of specs.keys()) if (!root.querySelector(`[data-vlist="${id}"]`)) specs.delete(id);
}

/** Draws again what is in view: after the scroller moved (a scroll, the shell putting the scroll back) or resized. */
export function refreshLists(scope = document) {
    for (const box of scope.querySelectorAll('[data-vlist]')) if (box.scroller) draw(box);
}

/**
 * Draws list $id again with its items as they are now, the same range included: a screen that changed what an item
 * shows without a render (a page of a list that came, an item answered) calls virtualList(id, spec) and then this.
 */
export function redrawList(id, scope = document) {
    const box = scope.querySelector(`[data-vlist="${id}"]`);
    if (!box?.scroller) return;
    box.drawn = null;
    draw(box);
}

// A narrower window wraps text onto more lines: the items in view are measured again.
if (typeof window !== 'undefined') window.addEventListener('resize', () => refreshLists());
