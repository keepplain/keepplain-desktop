// Who gets a record (the program's step 29: Record.triggers, memory.triggers, memory.accept with triggers): decisions
// about one screen were given to every session of the project, because the agent left the part out and the person never
// saw it. Now the person sees it on the proposal and on the record's page, changes it, and accepts with it in one step;
// the list names the part beside the kind and marks a decision given to every session. Run as the window runs it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

const SEND = { label: 'Send screen', keywords: ['send', 'preview', 'отправка'], paths: ['src/renderer/screens/confirm.js'] };

/**
 * A program of step 29 (memory.triggers among its methods) with two proposals: #1 a decision given to every session,
 * #2 a fact given to work on the Send screen alone; and, in force, #5 a decision and #6 a fact for every session.
 */
function scopeAnswers({ step29 = true } = {}) {
    const base = result('memory.inbox').candidates[0];
    const rec = (id, more) => ({ ...base, id, version: 1, session_id: null, evidence: [], history: [], quote: null, quote_state: null, ...more });
    const records = new Map([
        [1, rec(1, { kind: 'decision', text: 'The Send screen shows where a session goes.', reason: 'People sent to the wrong team.', triggers: null })],
        [2, rec(2, { kind: 'fact', text: 'Preview answers goes_to.', triggers: SEND, quote: 'превью отдаёт goes_to', quote_state: 'agent_said' })],
        [5, rec(5, { kind: 'decision', status: 'active', version: 3, text: 'Sign-in is optional.', reason: 'Everything local works without it.', triggers: null, confirmed_by: 'app' })],
        [6, rec(6, { kind: 'fact', status: 'active', text: 'Tests run under Node.', triggers: null, confirmed_by: 'app' })],
    ]);
    const decided = new Set();
    const hello = result('serve.hello');
    const methods = hello.methods.filter((m) => m !== 'memory.triggers');
    const inbox = result('memory.inbox');
    return {
        ...typicalAnswers(),
        'serve.hello': { ...hello, methods: step29 ? [...methods, 'memory.triggers'] : methods },
        'memory.inbox': () => {
            const candidates = [1, 2].filter((id) => !decided.has(id)).map((id) => records.get(id));
            return { ...inbox, candidates, flagged: [], archive_requests: [], counts: { ...inbox.counts, waiting: candidates.length } };
        },
        'memory.get': ({ id }) => records.get(id) ?? fail(`No record #${id}.`, -32002),
        'memory.list': () => ({ records: [...records.values()], total: records.size }),
        'memory.accept': ({ id, triggers }) => {
            decided.add(id);
            const now = { ...records.get(id), status: 'active', confirmed_by: 'app', version: records.get(id).version + 1, ...(triggers !== undefined ? { triggers } : {}) };
            records.set(id, now);
            return { record: now, superseded: null };
        },
        // As step 29 answers it (keepplain-step29.exe, 03.12): its own words for a part without a name, -32004 for the
        // same part again; the version stays, the history gets an "area" step.
        'memory.triggers': ({ id, triggers }) => {
            const was = records.get(id);
            if (triggers && !triggers.label) return fail(`triggers.label is the part's short name, as the person would call it ("Send screen", "Sign-in").`, -32602);
            if (JSON.stringify(triggers) === JSON.stringify(was.triggers)) return fail(`#${id} says that already.`, -32004, { why: 'unchanged', record: was });
            const step = { at: '2026-12-03T07:04:48.555Z', event: 'area', version: was.version, by: 'person', way: 'app', note: `${triggers ? triggers.label : 'always'}; was: ${was.triggers ? was.triggers.label : 'always'}` };
            const now = { ...was, triggers, history: [...(was.history ?? []), step] };
            records.set(id, now);
            return { record: now };
        },
        'memory.unaccept': ({ id }) => (decided.delete(id), { record: records.get(id), restored: null }),
    };
}

async function memory(answers = scopeAnswers()) {
    const app = await openApp({ answers });
    await app.go('memory');
    return app;
}

const item = (app, id) => app.$(`.mm-item[data-key="c${id}"]`);

test('a proposal says who gets it: every session of the project, or only work on its part with the words and files', async () => {
    const app = await memory();
    assert.match(app.text(item(app, 1)), /Given to Every session of djelafpco\./);
    const part = app.text(item(app, 2));
    assert.match(part, /Given to Only work on Send screen in djelafpco/);
    assert.match(part, /send preview отправка/);
    assert.match(part, /src\/renderer\/screens\/confirm\.js/);
    assert.doesNotMatch(part, /Every session/);
    // The words it came from, not checked against the session yet.
    assert.match(part, /As the agent quoted it, not checked yet/);
    app.close();
});

test('Accept with a part chosen: one memory.accept carrying the part, at the version read; the note names the part', async () => {
    const app = await memory();
    await app.click(item(app, 1).querySelector('[data-action="mm-scope-open"]'));
    await app.choose('[data-action="mm-scope-part"][value="part"]', true);
    await app.type('#mm-scope-label', ' Send screen ');
    await app.type('#mm-scope-keywords', 'send, preview,, send , отправка');
    await app.type('#mm-scope-paths', 'src/renderer/screens/confirm.js\n\nsrc/renderer/parts/');
    await app.click(app.button('Accept for this part'));
    assert.deepEqual(app.calls('memory.accept'), [{ id: 1, version: 1, triggers: { label: 'Send screen', keywords: ['send', 'preview', 'отправка'], paths: ['src/renderer/screens/confirm.js', 'src/renderer/parts/'] } }]);
    assert.equal(app.calls('memory.triggers').length, 0, 'one step, not two');
    assert.equal(app.has('.mm-item[data-key="c1"]'), false);
    assert.match(app.text('.mm-notice'), /Accepted #1: new sessions of djelafpco get it when their work is about Send screen\./);
    app.close();
});

test('a plain Accept leaves who gets it as it is: no triggers sent', async () => {
    const app = await memory();
    await app.click(item(app, 2).querySelector('[data-action="mm-accept"]'));
    assert.deepEqual(app.calls('memory.accept'), [{ id: 2, version: 1 }]);
    app.close();
});

test('a part given back to every session: Accept for every session sends null', async () => {
    const app = await memory();
    await app.click(item(app, 2).querySelector('[data-action="mm-scope-open"]'));
    // The editor starts from what the record says.
    assert.equal(app.$('#mm-scope-label').value, 'Send screen');
    assert.equal(app.$('#mm-scope-keywords').value, 'send, preview, отправка');
    await app.choose('[data-action="mm-scope-part"][value="whole"]', true);
    await app.click(app.button('Accept for every session'));
    assert.deepEqual(app.calls('memory.accept'), [{ id: 2, version: 1, triggers: null }]);
    app.close();
});

test('a record in force, on its page: Change, then Save sends memory.triggers, and the page says the new part', async () => {
    const app = await memory();
    await app.click(app.$('[data-action="mm-tab"][data-tab="known"]'));
    await app.click(app.$('.mm-row[data-id="5"]'));
    assert.match(app.text('.main'), /Given to Every session of djelafpco\./);
    await app.click('[data-action="mm-rec-scope"]');
    assert.equal(app.has('[data-action="mm-scope-accept"]'), false, 'in force already: nothing to accept');
    await app.choose('[data-action="mm-scope-part"][value="part"]', true);
    await app.type('#mm-scope-keywords', 'sign in, login');
    await app.click(app.button('Save who gets it'));
    // The program's sentence beside the editor; what was typed stays.
    assert.match(app.text('.mm-scope-edit'), /triggers\.label is the part's short name, as the person would call it/);
    assert.equal(app.$('#mm-scope-keywords').value, 'sign in, login');
    await app.type('#mm-scope-label', 'Sign-in');
    await app.click(app.button('Save who gets it'));
    assert.deepEqual(app.calls('memory.triggers').at(-1), { id: 5, triggers: { label: 'Sign-in', keywords: ['sign in', 'login'], paths: [] } });
    assert.equal(app.has('.mm-scope-edit'), false);
    assert.match(app.text('.main'), /Given to Only work on Sign-in in djelafpco/);
    assert.match(app.text('.mm-notice'), /Saved: #5 is given only to work on Sign-in\./);
    app.close();
});

test('the list: the part’s name beside the kind; a decision given to every session marked quietly, a fact not', async () => {
    const app = await memory();
    await app.click(app.$('[data-action="mm-tab"][data-tab="known"]'));
    const row = (id) => app.$(`.mm-row[data-id="${id}"] .mm-row-kind`);
    assert.equal(app.text(row(2)), 'Fact Send screen');
    assert.equal(app.text(row(1)), 'Decision every session');
    assert.equal(app.text(row(5)), 'Decision every session');
    assert.equal(app.text(row(6)), 'Fact');
    app.close();
});

test('a program before step 29: who gets it is said, but not offered to change', async () => {
    const app = await memory(scopeAnswers({ step29: false }));
    assert.match(app.text(item(app, 1)), /Given to Every session of djelafpco\./);
    assert.equal(app.has('[data-action="mm-scope-open"]'), false);
    await app.click(item(app, 1).querySelector('.mm-id'));
    assert.equal(app.has('[data-action="mm-rec-scope"]'), false);
    app.close();
});

test('on a record’s page: the change of who gets it is a step of its history, with the program’s note; the same part again is said, not hidden', async () => {
    const app = await memory();
    await app.click(app.$('[data-action="mm-tab"][data-tab="known"]'));
    await app.click(app.$('.mm-row[data-id="5"]'));
    await app.click('[data-action="mm-rec-scope"]');
    await app.click(app.button('Save who gets it'));
    // Every session again, as it is: the program says so, and the editor stays.
    assert.match(app.text('.mm-scope-edit'), /#5 says that already\./);
    await app.choose('[data-action="mm-scope-part"][value="part"]', true);
    await app.type('#mm-scope-label', 'Sign-in');
    await app.type('#mm-scope-keywords', 'login');
    await app.click(app.button('Save who gets it'));
    assert.match(app.text('.mm-history'), /Who gets it changed You in this app .*Sign-in; was: always/);
    app.close();
});

test('a rule of keepplain.com refused by the program (-32004 site): its words beside the editor, not “decided elsewhere”', async () => {
    // The screen offers no Change on a site rule; the program refuses one all the same if the record became one meanwhile.
    const answers = scopeAnswers();
    answers['memory.triggers'] = () => fail("#5 is a rule of keepplain.com: who gets it is the site's to say.", -32004, { why: 'site' });
    const app = await memory(answers);
    await app.click(app.$('[data-action="mm-tab"][data-tab="known"]'));
    await app.click(app.$('.mm-row[data-id="5"]'));
    await app.click('[data-action="mm-rec-scope"]');
    await app.choose('[data-action="mm-scope-part"][value="part"]', true);
    await app.type('#mm-scope-label', 'Sign-in');
    await app.type('#mm-scope-keywords', 'login');
    await app.click(app.button('Save who gets it'));
    assert.match(app.text('.mm-scope-edit'), /#5 is a rule of keepplain\.com: who gets it is the site's to say\./);
    assert.doesNotMatch(app.text('.main'), /decided somewhere else/i);
    app.close();
});
