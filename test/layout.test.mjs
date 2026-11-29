// Nothing makes a page wider than the window (the owner's note of 29.11: "the interface sometimes does not fit the
// size"). The live check measures every screen at window widths 560 to 1920 and scaling 100 to 150% with texts of 300
// characters without a space; this keeps what that check relies on in the app's styles: the frame lets a long word
// break and a flex or grid item be narrower than its content, a row of choices wraps, and no grid of columns that fit
// keeps a column wider than the window.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TRANSCRIPT_TURNS_CSS } from '../src/renderer/lib/site/transcript-html.js';

const RENDERER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'renderer');
// The app's own styles: the site's (lib/site) come as the site has them.
const sheets = [join(RENDERER, 'style.css'), ...readdirSync(join(RENDERER, 'screens')).filter((f) => f.endsWith('.css')).map((f) => join(RENDERER, 'screens', f))];
const css = Object.fromEntries(sheets.map((f) => [f, readFileSync(f, 'utf8')]));
const rule = (text, selector) => text.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

test('the frame lets a long word break and a flex or grid item be narrower than its content, at no weight', () => {
    const style = css[join(RENDERER, 'style.css')];
    assert.match(rule(style, ':where(.main, .welcome)'), /overflow-wrap:\s*anywhere/);
    assert.match(rule(style, ':where(.main, .welcome) *'), /min-width:\s*0/);
    assert.match(rule(style, '.pills'), /flex-wrap:\s*wrap/);
    // A linked session's row ("Continued from" and the session): the session goes under it when there is no room.
    assert.match(rule(css[join(RENDERER, 'screens', 'session.css')], '.sv-link'), /flex-wrap:\s*wrap/);
});

test('short things are never cut in the middle: each keeps its longest word, the long text beside it shrinks', () => {
    // The owner's note: a time cut "03:0" / "4", a model's name and its kind in a column. Not wider than the window and
    // not cutting short words hold together: the frame lets boxes shrink (above), and these keep their word.
    const style = css[join(RENDERER, 'style.css')];
    const at = style.indexOf(':where(.main, .welcome) :where(h2,');
    assert.ok(at > 0, 'the rule of short things is there');
    const selector = style.slice(at, style.indexOf('{', at));
    const body = style.slice(style.indexOf('{', at), style.indexOf('}', at));
    // Not shrunk by a neighbour, never wider than its line (a word longer than the line still breaks in it).
    assert.match(body, /flex-shrink:\s*0/);
    assert.match(body, /max-width:\s*100%/);
    assert.doesNotMatch(body, /min-width:\s*auto/, 'a minimum of its longest word would let a 300-character one widen the page');
    // A time, a state, a count, a sum, a size, a key, a badge, a button, an id's chip, a heading; in the turns as the site
    // draws them, a turn's heading (who, when, what) and a subagent's numbers and kind; what a linked session is to this
    // one ("Continued from").
    for (const s of ['time', '.badge', '.kbd', '.btn', 'h2', 'h3', '.stat strong', '.stx-usd', '.st-size', '.mm-origin code', '.kt-turn > h3 > *', '.kt-pill', '.kt-sa-stat', '.kt-kind', '.sv-link-kind']) {
        assert.ok(selector.includes(s), `${s} keeps its word`);
    }
    // And it comes after the frame's rule, which it takes back for them (both at no weight: the later one wins).
    assert.ok(at > style.indexOf(':where(.main, .welcome) *'));
});

test('a subagent’s folded block gives its description the line first, its state and numbers wrap whole: the renderer’s, not overridden', () => {
    // The site's renderer does it now (its step 2v): the app takes its styles as they are.
    assert.match(rule(TRANSCRIPT_TURNS_CSS, '.kt-sa-head'), /flex-wrap:\s*wrap/);
    assert.match(rule(TRANSCRIPT_TURNS_CSS, '.kt-sa-stat > span'), /white-space:\s*nowrap/, '"12 turns", "$0.62" whole');
    const session = css[join(RENDERER, 'screens', 'session.css')];
    assert.doesNotMatch(session.replace(/:not\([^)]*\)/g, ''), /\.kt-sa[-\s>{.:]/, 'no style of the app over a subagent’s block');
    // What the site left as on its pages, the session's own turns' headings and its folded lines (an app's event, a
    // scheduled run), wraps here, but not inside a subagent's block or a subagent's report, which the renderer wraps.
    assert.match(rule(session, '.sv-scroll .kt-turn:not(.kt-sa-body .kt-turn) > h3'), /flex-wrap:\s*wrap/);
    assert.match(rule(session, '.sv-scroll .kt-aside:not(.kt-sub) > summary'), /flex-wrap:\s*wrap/);
});

test('a subagent’s colours are the app’s in both themes, its text readable (4.5:1) on all it stands on', () => {
    // The renderer's --sub and --warn are optional and fall back to colours made for a light page (on the dark theme
    // 3.7:1 and 3.9:1): the app gives its own, for its mark, links, kind and "no report" / "stopped".
    const style = css[join(RENDERER, 'style.css')];
    const at = style.indexOf('@media (prefers-color-scheme: dark)');
    const themes = { light: style.slice(0, at), dark: style.slice(at) };
    const session = css[join(RENDERER, 'screens', 'session.css')];
    assert.match(rule(session, '.sv-body'), /--sub:\s*var\(--subagent\)/);
    assert.match(rule(session, '.sv-scroll.kt-doc'), /--faint:\s*var\(--doc-faint\)/);
    assert.match(rule(session, '.sv-scroll.kt-doc'), /--good:\s*var\(--doc-ok\)/);
    assert.match(rule(session, '.sv-scroll.kt-doc'), /--bad:\s*var\(--danger\)/);
    assert.doesNotMatch(session, /--warn:/, 'the renderer’s --warn is the app’s own, not another');
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, p, b) => a.map((v, i) => v * p + b[i] * (1 - p));
    const lum = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    // The renderer's colour of text → the app's that stands for it in the turns. Every part of a subagent, a run and its
    // agents' rows and groups ("#k", a group's name and count, "(no report: …)", "Stopped by the session…", "↑ subagent",
    // its pills, numbers and foot) takes its colour from one of these, so each is measured on all it stands on.
    const APP = { sub: 'subagent', warn: 'warn', faint: 'doc-faint', good: 'doc-ok', bad: 'danger', muted: 'muted', fg: 'fg' };
    const used = new Set();
    for (const [, selector, body] of TRANSCRIPT_TURNS_CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        if (!/\.kt-(sa|phase|back|fold|pill|dim|report-ref|kind)\b/.test(selector)) continue;
        for (const [, name] of body.matchAll(/(?<![-\w])color:\s*var\(--([\w-]+)/g)) used.add(name);
    }
    assert.ok(used.has('sub') && used.has('faint'), 'the renderer’s colours of a subagent’s parts are read');
    for (const name of used) assert.ok(APP[name], `--${name}, a colour of a subagent’s text, is one the app gives and measures`);
    for (const [name, text] of Object.entries(themes)) {
        const v = (n) => hex(text.match(new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1] ?? assert.fail(`--${n} in the ${name} theme`));
        const [sub, bg] = [v('subagent'), v('bg')];
        // The page, the panels (and a row or a group under the pointer), an open block's summary (9% of --sub on --bg)
        // and its body, as the renderer mixes them.
        const summary = mix(sub, 0.09, bg);
        const under = { bg, surface: v('surface'), summary, body: mix(summary, 0.4, bg) };
        for (const fg of Object.values(APP)) {
            for (const [where, c] of Object.entries(under)) assert.ok(ratio(v(fg), c) >= 4.5, `${name}: --${fg} on ${where} ${ratio(v(fg), c).toFixed(2)}:1`);
        }
    }
});

test('Blame’s text is readable (4.5:1) on everything it stands on, in both themes', () => {
    // Its gutter is tinted with each agent's colour (6%, 15% under the pointer or selected), the selected lines with the
    // accent's (13%), the diff's lines with the added and removed colours; the picker's chosen row is the accent's soft.
    const style = css[join(RENDERER, 'style.css')];
    const blame = css[join(RENDERER, 'screens', 'blame.css')];
    // The dark theme's blocks (each @media of the dark scheme, whole) and the rest: a colour the dark theme does not set
    // again is the light one.
    const dark = [];
    let light = style;
    for (let at = light.indexOf('@media (prefers-color-scheme: dark)'); at >= 0; at = light.indexOf('@media (prefers-color-scheme: dark)')) {
        let depth = 0;
        let end = light.indexOf('{', at);
        do {
            if (light[end] === '{') depth++;
            if (light[end] === '}') depth--;
            end++;
        } while (depth > 0);
        dark.push(light.slice(at, end));
        light = light.slice(0, at) + light.slice(end);
    }
    const themes = { light, dark: `${dark.join('\n')}\n${light}` };
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, p, b) => a.map((v, i) => v * p + b[i] * (1 - p));
    const lum = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const AGENTS = ['claude-code', 'codex', 'cursor', 'pi', 'antigravity', 'other'];
    // Each colour of text the screen's rules give, and what it stands on.
    const ON = {
        fg: ['bg', 'surface', 'raised', 'sunken', 'gutter', 'selected', 'added', 'removed', 'soft', 'warnSoft'],
        muted: ['bg', 'surface', 'raised', 'sunken', 'gutter', 'selected', 'added', 'removed', 'soft', 'warnSoft'],
        // A line's number: on the code, the lines of the edit selected (5% of its agent's colour), the selection.
        faint: ['bg', 'surface', 'raised', 'edited', 'selected', 'added', 'removed', 'soft'],
        warn: ['surface', 'raised', 'gutter', 'warnSoft'],
        'accent-text': ['surface', 'raised', 'selected', 'soft'],
        'doc-ok': ['raised', 'added', 'sunken'],
        danger: ['raised', 'removed', 'sunken'],
        ag: ['raised'],
        // The person's mark ("you"): the page's colour on the text's.
        bg: ['fg'],
        'tok-k': ['surface', 'selected'], 'tok-s': ['surface', 'selected'], 'tok-c': ['surface', 'selected'], 'tok-n': ['surface', 'selected'], 'tok-f': ['surface', 'selected'],
    };
    const used = new Set([...blame.matchAll(/(?<![-\w])color:\s*var\(--([\w-]+)/g)].map((m) => m[1]));
    // The selected lines' tint, as the screen sets it.
    const selectedTint = Number(rule(blame, '.bl-page .r.sel .c').match(/var\(--accent\)\s*(\d+)%/)?.[1] ?? assert.fail('the selection’s tint')) / 100;
    for (const name of used) assert.ok(ON[name], `--${name}, a colour of Blame's text, is measured`);
    const bad = [];
    for (const [name, text] of Object.entries(themes)) {
        const v = (n) => hex(text.match(new RegExp(`--${n}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1] ?? assert.fail(`--${n} in the ${name} theme`));
        const surface = v('surface');
        const raised = v('raised');
        const under = {
            bg: [v('bg')], fg: [v('fg')], surface: [surface], raised: [raised], sunken: [v('sunken')], soft: [v('accent-soft')], warnSoft: [v('warn-soft')],
            gutter: AGENTS.flatMap((a) => [mix(v(`ag-${a}`), 0.06, surface), mix(v(`ag-${a}`), 0.15, surface)]),
            edited: AGENTS.map((a) => mix(v(`ag-${a}`), 0.05, surface)),
            selected: [mix(v('accent'), selectedTint, surface)],
            added: [mix(v('ok'), 0.12, raised)],
            removed: [mix(v('danger'), 0.1, raised)],
        };
        for (const [fg, where] of Object.entries(ON)) {
            const colours = fg === 'ag' ? AGENTS.map((a) => v(`ag-${a}`)) : [v(fg)];
            for (const w of where) {
                const worst = Math.min(...colours.flatMap((c) => under[w].map((b) => ratio(c, b))));
                if (worst < 4.5) bad.push(`${name}: --${fg} on ${w} ${worst.toFixed(2)}:1`);
            }
        }
    }
    assert.deepEqual(bad, []);
});

test('no grid of columns that fit keeps a column wider than the window', () => {
    for (const [file, text] of Object.entries(css)) {
        for (const m of text.matchAll(/repeat\(\s*auto-(?:fit|fill)\s*,\s*minmax\((min\([^)]*\)|[^,]+),/g)) {
            assert.match(m[1].trim(), /^(?:0|min\(.*100%\))$/, `${file}: ${m[0]} — its minimum is wider than a narrow window: min(…, 100%)`);
        }
    }
});
