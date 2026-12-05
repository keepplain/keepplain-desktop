// Rules, run as the window runs it (test/dom/app.mjs): the person's own rules with the sync off (the note, and add,
// edit, delete with its Undo, the site never asked), the site's rules in the same list with it on, a team's rule that
// cannot be changed, what the program says of a field, a window that takes no decisions, and a program without rules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SERVE_METHODS } from '../../src/main/api.mjs';
import { fail, openApp } from '../dom/app.mjs';
import { recordedAt, result, typicalAnswers } from '../dom/answers.mjs';

const STACKS = [{ value: '*', label: 'Everywhere' }, { value: 'laravel', label: 'Laravel' }, { value: 'vue', label: 'Vue' }];
const rule = (over) => ({
    id: 1, version: 1, stack: '*', label: 'Everywhere', symptom: 'A test fails after a change', avoid: 'Fix the cause, never loosen the test',
    line: 'A test fails after a change — Fix the cause, never loosen the test', from: 'you', team: null, origin: 'hand', status: 'active', editable: true, site: null, ...over,
});
const OWN = [
    rule({ id: 11, version: 2, stack: 'vue', label: 'Vue', symptom: 'A prop is changed in a child', avoid: 'Emit an event to the parent' }),
    rule({ id: 12, version: 3 }),
    rule({ id: 13, stack: 'laravel', label: 'Laravel', symptom: 'A query runs in a loop', avoid: 'Load the relation once, before the loop' }),
];
const OFF = { on: false, why: 'off', site: 'keepplain.com', synced_at: null, error: null };
const on = (over = {}) => ({ on: true, why: null, site: 'keepplain.com', synced_at: Date.parse(recordedAt()) - 5 * 60_000, error: null, ...over });

/**
 * The answers of a program that has the rules: its list as the decisions leave it, each decision answered as the
 * contract says. With the sync off rules.sync has no answer: a call of it fails the test.
 */
function rulesAnswers({ sync = OFF, rules = OWN, afterSync = null, allowed = true } = {}) {
    const hello = result('serve.hello');
    let list = structuredClone(rules);
    const removed = new Map();
    const view = () => ({ sync, rules: list, stacks: STACKS, limit: 12 });

    return {
        ...typicalAnswers(),
        'serve.hello': { ...hello, methods: [...hello.methods, 'rules.list', 'rules.add', 'rules.edit', 'rules.remove', 'rules.sync'], decisions: allowed ? { allowed: true } : { allowed: false, why: 'started from an agent' } },
        'rules.list': view,
        // The first pass brings what the site has (afterSync); the later ones find nothing new.
        ...(sync.on ? { 'rules.sync': () => {
            if (afterSync) list = structuredClone(afterSync);
            afterSync = null;
            return view();
        } } : {}),
        'rules.add': ({ stack, symptom, avoid }) => {
            const made = rule({ id: 100 + list.length, stack, label: STACKS.find((s) => s.value === stack).label, symptom, avoid, line: `${symptom} — ${avoid}` });
            list = [...list, made];
            return { rule: made };
        },
        'rules.edit': ({ id, symptom, avoid }) => {
            const now = { ...list.find((r) => r.id === id), symptom, avoid, line: `${symptom} — ${avoid}` };
            now.version += 1;
            list = list.map((r) => (r.id === id ? now : r));
            return { rule: now };
        },
        'rules.remove': ({ id }) => {
            removed.set(id, list.find((r) => r.id === id));
            list = list.filter((r) => r.id !== id);
            return { removed: true, id };
        },
        'memory.restore': ({ id }) => {
            list = [...list, removed.get(id)];
            return { record: { id, status: 'active' }, superseded: null };
        },
        'memory.accept': ({ id }) => {
            list = list.map((r) => (r.id === id ? { ...r, status: 'active' } : r));
            return { record: { id, status: 'active' }, superseded: null };
        },
    };
}

async function open(options) {
    const app = await openApp({ answers: rulesAnswers(options) });
    await app.go('rules');
    return app;
}

const row = (app, id) => app.$(`.rl-rule[data-id="${id}"]`);
const acts = (el) => [...el.querySelectorAll('button')].map((b) => b.textContent.trim());

test('Rules is in the menu right after Memory; the rules are listed by stack, Everywhere first, each with what to do instead', async () => {
    const app = await open();
    const menu = app.$$('.side [data-action="go"][data-view]').map((b) => b.dataset.view);
    assert.equal(menu[menu.indexOf('memory') + 1], 'rules');
    assert.equal(app.title(), 'Rules');
    assert.deepEqual(app.$$('.main .mm-group').map((g) => app.text(g)), ['Everywhere · 1', 'Laravel · 1', 'Vue · 1']);
    assert.equal(app.text(row(app, 13).querySelector('.rl-text')), 'A query runs in a loop — Load the relation once, before the loop');
    app.close();
});

test('the sync off: the note with its way to the switch in Settings; add, edit and delete ask the program, and the site is never asked', async () => {
    const app = await open();
    assert.match(app.text('.main'), /Rules here are the ones you write\. To have rules suggested automatically from your sessions, turn on sync with keepplain\.com\./);
    assert.equal(app.$('.rl-off .link').dataset.id, 'in-sessions', 'signed in, the switch off: to the switch');

    await app.click(app.button('Add a rule'));
    await app.choose('#rl-stack', 'laravel');
    await app.type('#rl-symptom', 'A migration changes a live table');
    await app.type('#rl-avoid', 'Add a new migration, never edit an old one');
    await app.click(app.button('Add'));
    assert.deepEqual(app.calls('rules.add'), [{ stack: 'laravel', symptom: 'A migration changes a live table', avoid: 'Add a new migration, never edit an old one' }]);
    assert.match(app.text('.main'), /A migration changes a live table — Add a new migration, never edit an old one/);
    assert.equal(app.has('#rl-symptom'), false, 'the form closed');

    await app.click(row(app, 12).querySelector('[data-action="rl-edit"]'));
    assert.equal(app.$('#rl-symptom').value, 'A test fails after a change');
    await app.type('#rl-avoid', 'Read the failure first');
    await app.key('Enter', { target: '#rl-avoid', ctrl: true });
    assert.deepEqual(app.calls('rules.edit'), [{ id: 12, version: 3, symptom: 'A test fails after a change', avoid: 'Read the failure first' }]);
    assert.equal(app.text(row(app, 12).querySelector('.rl-text')), 'A test fails after a change — Read the failure first');

    await app.click(row(app, 11).querySelector('[data-action="rl-delete"]'));
    assert.deepEqual(app.calls('rules.remove'), [{ id: 11, version: 2 }]);
    assert.equal(app.has('.rl-rule[data-id="11"]'), false);
    assert.equal(app.calls('rules.sync').length, 0);
    app.close();
});

test('not signed in: the note leads to Settings, where the account is', async () => {
    const app = await open({ sync: { ...OFF, why: 'not_signed_in' } });
    await app.click('.rl-off .link');
    assert.equal(app.screen(), 'settings');
    app.close();
});

test('a deleted rule comes back with Undo', async () => {
    const app = await open();
    await app.click(row(app, 13).querySelector('[data-action="rl-delete"]'));
    assert.equal(app.has('.rl-rule[data-id="13"]'), false);
    await app.click(app.button('Undo'));
    assert.deepEqual(app.calls('memory.restore'), [{ id: 13 }]);
    assert.ok(app.has('.rl-rule[data-id="13"]'), 'listed again');
    app.close();
});

test('the sync on: the site is asked once on the way in, its rules are in the list, a waiting one is accepted at the version read, a team’s rule cannot be changed', async () => {
    const waiting = rule({ id: 21, version: 4, symptom: 'A secret shows in a log', avoid: 'Mask it before it is written', origin: 'site', status: 'waiting', site: { id: '01JSITE', state: 'synced', reason: null } });
    const team = rule({ id: 22, stack: 'laravel', label: 'Laravel', symptom: 'A job is retried', avoid: 'Make it safe to run twice', from: 'team', team: 'Acme', origin: 'site', editable: false, site: { id: '01JTEAM', state: 'synced', reason: null } });
    const app = await open({ sync: on(), afterSync: [...OWN, waiting, team] });
    assert.equal(app.calls('rules.list').length, 1);
    assert.equal(app.calls('rules.sync').length, 1);
    assert.match(app.text('.main'), /In step with keepplain\.com · checked 5 min ago/);
    assert.match(app.text(row(app, 21)), /A secret shows in a log — Mask it before it is written.*from keepplain\.com/);
    assert.match(app.text(row(app, 22)), /team Acme/);
    assert.deepEqual(acts(row(app, 22)), [], 'a team’s rule: no Edit, no Delete');
    assert.deepEqual(acts(row(app, 12)), ['Edit', 'Delete']);
    assert.match(app.text(row(app, 12)), /not on the site yet/);

    await app.click(row(app, 21).querySelector('[data-action="rl-accept"]'));
    assert.deepEqual(app.calls('memory.accept'), [{ id: 21, version: 4 }]);
    assert.deepEqual(acts(row(app, 21)), ['Edit', 'Delete'], 'in force now');
    app.close();
});

test('the site not reached: said in one plain line, and the rules are there', async () => {
    const app = await open({ sync: on({ error: { kind: 'offline', message: 'Could not reach keepplain.com.' } }) });
    assert.match(app.text('.rl-sync'), /^Could not reach keepplain\.com: your rules work here and will be sent later\./);
    assert.equal(app.has('.main .alert.bad'), false, 'no alarm');
    assert.equal(app.$$('.rl-rule').length, OWN.length);
    app.close();
});

test('what the program says of a field shows under that field, and what was typed stays', async () => {
    const answers = rulesAnswers();
    answers['rules.add'] = () => fail('The rule was not saved.', -32602, { fields: { symptom: 'Write at least 3 characters.', avoid: 'Leave the link out.' } });
    const app = await openApp({ answers });
    await app.go('rules');
    await app.click(app.button('Add a rule'));
    await app.type('#rl-symptom', 'x');
    await app.type('#rl-avoid', 'See https://example.com');
    await app.click(app.button('Add'));
    assert.equal(app.text(app.$('#rl-symptom').closest('.mm-field').querySelector('.mm-err')), 'Write at least 3 characters.');
    assert.equal(app.text(app.$('#rl-avoid').closest('.mm-field').querySelector('.mm-err')), 'Leave the link out.');
    assert.equal(app.$('#rl-avoid').value, 'See https://example.com');
    app.close();
});

test('a window started from an agent’s environment shows the rules and changes none', async () => {
    const waiting = rule({ id: 21, origin: 'site', status: 'waiting', site: { id: '01JSITE', state: 'synced', reason: null } });
    const app = await open({ rules: [...OWN, waiting], allowed: false });
    assert.equal(app.$$('.rl-rule').length, 4);
    assert.match(app.text('.main'), /Changes are off in this window/);
    assert.deepEqual(app.$$('.main [data-action^="rl-"]').map((b) => b.dataset.action), ['rl-reload'], 'nothing to add, edit, delete or accept with');
    app.close();
});

test('a program from before the rules: the screen says to update KeepPlain and asks it for nothing it lacks', async () => {
    const app = await openApp({ answers: typicalAnswers() });
    await app.go('rules');
    assert.match(app.text('.main'), /Rules need a newer KeepPlain/);
    assert.equal(app.calls('rules.list').length, 0);
    app.close();
});

test('the bridge lets through every method the Rules screen calls', () => {
    const screen = readFileSync(new URL('../../src/renderer/screens/rules.js', import.meta.url), 'utf8');
    const called = new Set([...screen.matchAll(/'((?:rules|memory|serve)\.[A-Za-z]+)'/g)].map((m) => m[1]));
    assert.deepEqual([...called].filter((m) => m.startsWith('rules.')).sort(), Object.keys(SERVE_METHODS).filter((m) => m.startsWith('rules.') && m !== 'rules.status').sort());
    for (const m of called) assert.ok(SERVE_METHODS[m], `${m} is let through`);
});
