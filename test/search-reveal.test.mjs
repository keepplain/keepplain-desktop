// A turn opened from Search shows what was found in it (src/renderer/session-view.js findNeedles; the screen looks for
// them in the turn drawn, screens/session.js reveal): the place of a search.query excerpt is found again in the turn as
// the site's own code draws it (lib/site/transcript-html.js), once, inside the one call it is in, for every kind of turn
// an excerpt comes from: a tool's output in a folded run of calls, a call's input, an agent's markdown reply, the
// person's prompt, another session's message, a changed file. The texts are made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderTools, renderTurn } from '../src/renderer/lib/site/transcript-html.js';
import { findNeedles } from '../src/renderer/session-view.js';

const call = (name, input) => ({ role: 'tool', text: `${name} ${JSON.stringify(input)}`, call: name, at: null, flags: [] });
const reply = (text) => ({ role: 'tool', text, reply: true, at: null, flags: [] });

/** What a person reads of the HTML: its text, without tags, entities decoded. */
const shown = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** An excerpt as search.query cuts one: about 320 characters of the turn's own text around the words, "…" where cut. */
function excerptOf(text, word) {
    const at = text.toLowerCase().indexOf(word.toLowerCase());
    const from = Math.max(0, at - 120);
    return `${from > 0 ? '…' : ''}${text.slice(from, from + 320).trim()}${from + 320 < text.length ? '…' : ''}`;
}

/** The first needle found in the drawn text, and how often it is there. */
function found(html, needles) {
    const all = shown(html);
    const needle = needles.find((n) => all.includes(n));
    return needle ? { needle, at: all.indexOf(needle), times: all.split(needle).length - 1, all } : null;
}

test('a tool output in a folded run of calls is found again, inside its own call', () => {
    const turns = [];
    for (let i = 0; i < 8; i++) turns.push(call('Read', { file_path: `src/part${i}.js` }), reply(`1\texport const part${i} = ${i};\n2\t// nothing here about it`));
    const hit = `1\t/**\n2\t * Orders the boxes on the shelf, the way the Warehouse ShelfMatcher does it, by size and colour.\n3\t */\n4\texport function order(boxes) {\n5\t    return boxes.sort(bySize);\n6\t}`;
    turns.splice(9, 1, reply(hit));
    const html = renderTools(turns);
    assert.match(html, /class="kt-steps"/, 'the run is folded');
    const f = found(html, findNeedles(excerptOf(hit, 'matcher'), 'matcher'));
    assert.ok(f, 'found');
    assert.equal(f.times, 1);
    // Inside the fifth call (its input, then its output), not another one's.
    const fifth = f.all.indexOf('src/part4.js');
    assert.ok(f.at > fifth && f.at < f.all.indexOf('src/part5.js'));
    assert.match(f.needle, /ShelfMatcher/);
});

test('a call\'s input is found though the site draws its JSON as keys and lines', () => {
    const turn = call('Bash', { command: 'cd /srv/shelf && npm run build-shelf -- --watch\nnpm test', description: 'Build the shelf' });
    const html = renderTools([turn, reply('built')]);
    const f = found(html, findNeedles(excerptOf(turn.text, 'build-shelf'), 'build-shelf'));
    assert.ok(f, 'found');
    assert.match(f.needle, /build-shelf/);
});

test('an agent\'s markdown reply, the person\'s prompt and another session\'s message are found again', () => {
    const replyTurn = { role: 'assistant', at: null, flags: [], text: 'Сделал так:\n\n- **Порядок полок.** Берётся полный `shelfOrder` из склада, самый старый первым.\n- Виртуальный список рисует только видимые полки.' };
    const prompt = { role: 'user', at: null, flags: [], text: 'Посмотри, почему виртуальный список полок дёргается при прокрутке колесом, и почини.' };
    const message = { role: 'user', at: null, flags: [], origin: { kind: 'session', name: 'Склад' }, text: 'Задача: склад полок. Виртуальный список уже есть в `shelf.js`, сделай поиск по нему.' };
    for (const [turn, html] of [[replyTurn, renderTurn(replyTurn, { agent: 'Claude Code', prompts: 1, prompt: null, message: null })], [prompt, renderTurn(prompt, { prompts: 1, prompt: 1, message: null })], [message, renderTurn(message, { prompts: 0, prompt: null, message: 1 })]]) {
        const f = found(html, findNeedles(excerptOf(turn.text, 'список'), 'виртуальный список'));
        assert.ok(f, turn.text);
        assert.match(f.needle.toLowerCase(), /список/);
    }
});

test('a change found by its file is found by its path', () => {
    const edit = call('Edit', { file_path: 'src/shelf/order.js', old_string: 'a', new_string: 'b' });
    const change = { role: 'tool', at: null, flags: [], text: '@@ -1 +1 @@\n-a\n+b', change: { path: 'src/shelf/order.js', op: 'update', additions: 1, deletions: 1 } };
    const f = found(renderTools([edit, change, reply('ok')]), findNeedles('', 'order', { path: 'src/shelf/order.js' }));
    assert.equal(f?.needle, 'src/shelf/order.js');
});
