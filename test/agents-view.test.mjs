// Дополнение 15, item 4: an agent's mark and colour come from one place (lib/html.js AGENTS and agentClass; style.css
// .ag-* and --ag-*), the same in Blame's gutter as on Sessions, Home, Statistics, Search, Storage, Tasks and a session.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { AGENTS, agentClass, mark } from '../src/renderer/lib/html.js';
import { agentClass as blameClass, agentMark } from '../src/renderer/blame.js';

const css = readFileSync(new URL('../src/renderer/style.css', import.meta.url), 'utf8');

test('an agent’s mark and colour: one place for every screen', () => {
    assert.equal(blameClass, agentClass, 'Blame takes the class from lib/html.js');
    for (const [id, a] of Object.entries(AGENTS)) {
        assert.equal(agentClass(id), `ag-${id}`);
        assert.match(mark(id), new RegExp(`^<span class="mark ag-${id}" aria-hidden="true">${a.mark}</span>$`));
        assert.match(agentMark(id), new RegExp(`class="am ag-${id}"[^>]*>${a.mark}<`));
        assert.match(css, new RegExp(`\\.ag-${id} \\{\\s*--ag: var\\(--ag-${id}\\);`), `${id}: its class sets its colour`);
        assert.equal([...css.matchAll(new RegExp(`--ag-${id}: #[0-9a-f]{6};`, 'g'))].length, 2, `${id}: a colour for light and one for dark`);
    }
    assert.equal(agentClass('gemini'), 'ag-other');
    assert.equal(agentClass(null), 'ag-none');
    // The screens' mark is drawn in its agent's colour, as Blame's is.
    assert.match(css, /\.mark \{[^}]*color: var\(--ag, var\(--accent-text\)\);/);
    // No screen keeps its own list of the agents' letters.
    const dir = new URL('../src/renderer/screens/', import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
        assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /'claude-code':\s*\{[^}]*mark:/, `${f} keeps no letters of its own`);
    }
});
