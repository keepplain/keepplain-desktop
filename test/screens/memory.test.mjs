// Memory, run as the window runs it (test/dom/app.mjs): what waits as the program listed it, each decision sent with
// the version the person read, its Undo, a window that takes no decisions, a record's page, and a failure in words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/**
 * The answers, with the program's to each decision (the record after it) and an inbox that, as the program's, no
 * longer lists what was decided (until an Undo).
 */
function memoryAnswers() {
    const inbox = result('memory.inbox');
    const byId = (id) => inbox.candidates.find((r) => r.id === id);
    const decided = new Set();
    return {
        ...typicalAnswers(),
        'memory.inbox': () => {
            const candidates = inbox.candidates.filter((r) => !decided.has(r.id));
            return { ...inbox, candidates, counts: { ...inbox.counts, waiting: candidates.length } };
        },
        'memory.counts': () => ({ ...inbox.counts, waiting: inbox.candidates.length - decided.size }),
        'memory.accept': ({ id }) => (decided.add(id), { record: { ...byId(id), status: 'active', confirmed_by: 'app' }, superseded: null }),
        'memory.reject': ({ id }) => (decided.add(id), { record: { ...byId(id), status: 'archived', archive_reason: 'rejected' } }),
        'memory.unaccept': ({ id }) => (decided.delete(id), { record: byId(id), restored: null }),
    };
}

async function memory(answers = memoryAnswers()) {
    const app = await openApp({ answers });
    await app.go('memory');
    return app;
}

const texts = (app) => app.$$('.mm-item .mm-text').map((e) => e.textContent);
const item = (app, id) => app.$(`.mm-item[data-key="c${id}"]`);

test('what waits, as the program listed it, and the count on Memory’s button', async () => {
    const app = await memory();
    const waiting = result('memory.inbox').candidates;
    assert.deepEqual(texts(app), waiting.map((r) => r.text));
    assert.equal(app.text('.nav [data-view="memory"] .nav-badge'), String(waiting.length));
    app.close();
});

test('Accept sends the version read; the record leaves the inbox; Undo puts it back where it was', async () => {
    const app = await memory();
    const [first, second] = result('memory.inbox').candidates;
    await app.click(item(app, second.id).querySelector('[data-action="mm-accept"]'));
    assert.deepEqual(app.calls('memory.accept'), [{ id: second.id, version: second.version }]);
    assert.equal(app.has(`.mm-item[data-key="c${second.id}"]:not(.gone)`), false, 'not waiting any more');
    assert.match(app.text('.main'), new RegExp(`Accepted #${second.id}`));
    await app.click(app.button('Undo'));
    assert.deepEqual(app.calls('memory.unaccept'), [{ id: second.id }]);
    assert.deepEqual(texts(app).slice(0, 2), [first.text, second.text], 'back in its place');
    app.close();
});

test('Reject sends the version read; the record goes', async () => {
    const app = await memory();
    const r = result('memory.inbox').candidates[0];
    await app.click(item(app, r.id).querySelector('[data-action="mm-reject"]'));
    assert.deepEqual(app.calls('memory.reject'), [{ id: r.id, version: r.version }]);
    assert.equal(app.has(`.mm-item[data-key="c${r.id}"]:not(.gone)`), false);
    app.close();
});

test('a decision the program refuses as changed meanwhile: said, and the record read again', async () => {
    const answers = memoryAnswers();
    const r = result('memory.inbox').candidates[0];
    answers['memory.accept'] = fail('The record changed since the app showed it.', -32003);
    const app = await memory(answers);
    const asked = app.calls('memory.inbox').length;
    await app.click(item(app, r.id).querySelector('[data-action="mm-accept"]'));
    assert.ok(app.calls('memory.inbox').length > asked, 'read again');
    assert.ok(app.has(`.mm-item[data-key="c${r.id}"]`), 'still there to decide');
    app.close();
});

test('a window started from an agent’s environment takes no decisions: no Accept, and it says why', async () => {
    const answers = memoryAnswers();
    answers['serve.hello'] = { ...result('serve.hello'), decisions: { allowed: false, why: 'started from an agent', variables: ['CLAUDE_CODE_SESSION_ID'] } };
    const app = await memory(answers);
    assert.equal(app.$$('.mm-item [data-action="mm-accept"]:not([disabled])').length, 0);
    assert.match(app.text('.main'), /agent/i);
    app.close();
});

test('a record’s page: read from the program by its id, and back to the inbox', async () => {
    const app = await memory();
    const r = result('memory.inbox').candidates[0];
    await app.click(item(app, r.id).querySelector('[data-action="mm-open"]'));
    assert.deepEqual(app.calls('memory.get').at(-1), { id: r.id });
    assert.equal(app.screen(), 'memory');
    assert.match(app.$('.main h1').textContent, /^Memory record #\d+: /, 'the page has its own heading (finding 13)');
    app.close();
});

test('the program fails: its words and Try again', async () => {
    const answers = memoryAnswers();
    answers['memory.inbox'] = fail('memory.db is locked.');
    const app = await memory(answers);
    assert.match(app.text('.main'), /memory\.db is locked\./);
    answers['memory.inbox'] = result('memory.inbox');
    await app.click('[data-action="mm-retry"]');
    assert.equal(texts(app).length, result('memory.inbox').candidates.length);
    app.close();
});

test('nothing waits: the inbox says so', async () => {
    const answers = memoryAnswers();
    const inbox = result('memory.inbox');
    answers['memory.inbox'] = { ...inbox, candidates: [], site: { count: 0, records: [] }, flagged: [], archive_requests: [], counts: { ...inbox.counts, waiting: 0 } };
    answers['memory.counts'] = { ...result('memory.counts'), waiting: 0 };
    const app = await memory(answers);
    assert.equal(texts(app).length, 0);
    assert.equal(app.has('.nav [data-view="memory"] .nav-badge'), false);
    assert.match(app.text('.main'), /nothing|no record|waits/i);
    app.close();
});

test('a record’s text, reason and quote keep their line breaks, in the inbox and on its page (finding 10)', async () => {
    const answers = memoryAnswers();
    const inbox = result('memory.inbox');
    const r = { ...inbox.candidates[0], text: 'First rule line.\nSecond line.\n- a point', reason: 'Because\nof this.', quote: 'Keep\nthis' };
    answers['memory.inbox'] = { ...inbox, candidates: [r, ...inbox.candidates.slice(1)] };
    answers['memory.get'] = { ...result('memory.get'), ...r };
    const app = await memory(answers);
    const ws = (el) => app.window.getComputedStyle(el).whiteSpace;
    const text = app.$(`.mm-item[data-key="c${r.id}"] .mm-text`);
    assert.equal(text.textContent, r.text, 'the text as written');
    assert.equal(ws(text), 'pre-line', 'its line breaks shown');
    for (const el of app.$$(`.mm-item[data-key="c${r.id}"] .mm-why, .mm-item[data-key="c${r.id}"] .mm-quote blockquote`)) assert.equal(ws(el), 'pre-line', el.className);
    await app.click(app.$(`.mm-item[data-key="c${r.id}"] [data-action="mm-open"]`));
    assert.equal(ws(app.$('.mm-rec-text')), 'pre-line', 'on the record’s page too');
    app.close();
});

test('the tab chosen is kept on the way back', async () => {
    const app = await memory();
    await app.click('[data-action="mm-tab"][data-tab="known"]');
    assert.ok(app.calls('memory.list').length > 0, 'what the agents know, read');
    await app.go('home');
    await app.go('memory');
    assert.ok(app.$('[data-action="mm-tab"][data-tab="known"]').classList.contains('on'));
    assert.equal(app.has('.mm-item [data-action="mm-accept"]'), false, 'the inbox is not what shows');
    app.close();
});
