// A person's text is drawn as typed (minor 11 of the recheck): Geist Sans joins "<!--", "=>", "!=" into one sign, and
// a `font:` shorthand turns the joins back on (it resets font-feature-settings), so each rule whose shorthand names the
// sans font turns them off again. Measured live: before, the body's own shorthand undid the setting on <html> for the
// whole page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/renderer/style.css', import.meta.url), 'utf8');

test('every font shorthand with the sans font is followed by the features off; the base text among them', () => {
    assert.match(css, /--as-typed: 'liga' 0, 'clig' 0, 'calt' 0;/);
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim().split('\n').pop(), body }));
    const sans = rules.filter((r) => /(^|;)\s*font:[^;]*var\(--sans\)/.test(r.body));
    assert.ok(sans.some((r) => /\bbody\b/.test(r.sel)), 'the base text of the page');
    for (const r of sans) {
        const at = r.body.search(/(^|;)\s*font:[^;]*var\(--sans\)/);
        assert.match(r.body.slice(at), /font-feature-settings: var\(--as-typed\);/, `${r.sel}: features off after its shorthand`);
    }
});
