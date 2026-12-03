// Changes asked from the window (0.5.1; the owner's words: a switch that lands seconds after its toast, a switch that
// cannot be moved while another agent's works, "switch it off and on" ten times after an update, the sending mode whose
// spinner hung and showed the old choice on coming back). What must hold: the control shows the choice at once and says
// it is being applied; a slow change does not hold unrelated controls, and changes that write the same files are queued,
// not refused; a failure says what was not applied and the control shows how things truly are; no status read that
// started before a change ended puts an old value back. Run as the window runs it (test/dom/app.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw, withEvents } from '../dom/app.mjs';
import { typicalAnswers } from '../dom/answers.mjs';

/** A promise this test settles when it wants: the answer of a command still running. */
function held() {
    let resolve;
    const promise = new Promise((r) => (resolve = r));
    return { promise, resolve };
}

/** Four agents KeepPlain manages, connected, at the program's version unless $outdated names them. */
function agents({ outdated = [], connected = ['claude-code', 'codex', 'cursor', 'antigravity'] } = {}) {
    return ['claude-code', 'codex', 'cursor', 'pi', 'antigravity'].map((id) => ({
        id,
        name: { 'claude-code': 'Claude Code', codex: 'Codex', cursor: 'Cursor', pi: 'Pi', antigravity: 'Antigravity' }[id],
        present: true,
        can_install: true,
        connected: connected.includes(id),
        managed: connected.includes(id),
        outdated: outdated.includes(id),
        plugins: connected.includes(id) ? [{ id: 'keepplain@keepplain-local', version: outdated.includes(id) ? '0.19.0' : '0.19.1', source: 'local' }] : [],
        auto: 'off',
        notes: [],
    }));
}

/** The answers with a status the test changes as the program would ($now.agents), every read counted. */
function computer(now) {
    const answers = typicalAnswers();
    const base = answers.status;
    answers.status = () => structuredClone({ ...base, agents: now.agents });

    return answers;
}

const row = (app, id) => app.$(`input[data-action="toggle-agent"][data-agent="${id}"]`);
const rowText = (app, id) => app.text(`.agent-row:has(input[data-agent="${id}"])`);

test('switches clicked one after another: each shows its choice at once, they run one at a time in that order, and a failure of one leaves the next to run', async () => {
    const now = { agents: agents() };
    const answers = computer(now);
    const running = [];
    const waits = { codex: held(), cursor: held() };
    answers.setAgent = async ({ agent, on }) => {
        running.push(agent);
        const r = await waits[agent].promise;
        if (r.ok) now.agents = now.agents.map((a) => (a.id === agent ? { ...a, connected: on, managed: on } : a));
        return r.value;
    };
    const app = await openApp({ answers });
    await app.choose(row(app, 'codex'), false);
    await app.choose(row(app, 'cursor'), false);
    // Both switches moved; codex works, cursor waits its turn, and neither holds Claude Code's switch.
    assert.equal(row(app, 'codex').checked, false);
    assert.equal(row(app, 'cursor').checked, false);
    assert.match(rowText(app, 'codex'), /Working…/);
    assert.match(rowText(app, 'cursor'), /Waiting…/);
    assert.equal(row(app, 'claude-code').disabled, false, 'another agent is not held');
    assert.deepEqual(running, ['codex'], 'one at a time: cursor has not started');
    // Codex fails: its row says why and shows it connected; cursor goes next.
    waits.codex.resolve({ ok: false, value: fail('Codex said: plugin remove failed.') });
    await app.settle();
    assert.deepEqual(running, ['codex', 'cursor']);
    assert.match(rowText(app, 'codex'), /plugin remove failed/);
    assert.equal(row(app, 'codex').checked, true, 'not disconnected: the switch shows it connected');
    waits.cursor.resolve({ ok: true, value: withEvents({}, [{ event: 'done', installed: [], failed: [] }]) });
    await app.settle();
    assert.equal(row(app, 'cursor').checked, false);
    assert.doesNotMatch(rowText(app, 'cursor'), /Working|Waiting/);
    assert.match(rowText(app, 'codex'), /plugin remove failed/, 'each row keeps its own outcome');
    app.close();
});

test('a status read that started before a switch ended and comes back after it does not put the switch back', async () => {
    const now = { agents: agents() };
    const answers = computer(now);
    const status = answers.status;
    const late = held();
    let reads = 0;
    answers.status = () => {
        reads += 1;
        // What the program says when the read starts; the read after the first switch answers only at the end.
        const said = status();
        return reads === 2 ? late.promise.then(() => said) : said;
    };
    answers.setAgent = ({ agent, on }) => {
        now.agents = now.agents.map((a) => (a.id === agent ? { ...a, connected: on, managed: on } : a));
        return withEvents({}, [{ event: 'done', installed: [], failed: [] }]);
    };
    const app = await openApp({ answers });
    // Claude Code off: its status read starts, Codex still connected in what it says.
    await app.choose(row(app, 'claude-code'), false);
    await app.settle();
    assert.equal(reads, 2);
    // Codex off lands, and its own read says so; then the first read comes back.
    await app.choose(row(app, 'codex'), false);
    await app.settle();
    assert.equal(row(app, 'codex').checked, false, 'landed with its outcome');
    late.resolve();
    await app.settle();
    assert.equal(row(app, 'codex').checked, false, 'the read from before it is not taken');
    assert.equal(row(app, 'claude-code').checked, false);
    app.close();
});

test('after the app brought a newer program, the agents it manages are brought up to date by themselves; one that fails gets Update, never off and on', async () => {
    const now = { agents: agents({ outdated: ['claude-code', 'codex'] }) };
    const answers = computer(now);
    const asked = [];
    answers.setAgent = ({ agent, on }) => {
        asked.push([agent, on]);
        if (agent === 'codex' && asked.filter(([a]) => a === 'codex').length === 1) return fail('Codex did not answer.');
        now.agents = now.agents.map((a) => (a.id === agent ? { ...a, outdated: false } : a));
        return withEvents({}, [{ event: 'done', installed: [{ id: agent, restart: 'Restart it' }], failed: [] }]);
    };
    const app = await openApp({ answers });
    await app.settle();
    assert.deepEqual(asked, [['claude-code', true], ['codex', true]], 'each connected outdated agent: enable, once');
    const section = app.text('.agent-list').concat(' ', app.text('.section:has(.agent-list)'));
    assert.doesNotMatch(section, /off and on/i);
    assert.match(section, /KeepPlain 0\.19\.1 is now in Claude Code: it loads it when it starts next\./);
    assert.match(rowText(app, 'codex'), /Not updated: Codex did not answer\./);
    const update = app.$('[data-action="agents-update"]');
    assert.ok(update, 'one Update for what is left');
    assert.match(update.textContent, /Update Codex/);
    await app.click(update);
    await app.settle();
    assert.deepEqual(asked.at(-1), ['codex', true]);
    assert.equal(app.has('[data-action="agents-update"]'), false);
    assert.match(app.text('.section:has(.agent-list)'), /is now in Claude Code and Codex/);
    app.close();
});

test('the sending mode: shown at once and said to be saving, only its own choices held; coming back shows it still saving, then how it ended; a failure names the agents not changed', async () => {
    const now = { agents: agents() };
    const answers = computer(now);
    const saving = held();
    answers.setAuto = async ({ mode, agents: ids }) => {
        await saving.promise;
        now.agents = now.agents.map((a) => (a.id === 'claude-code' ? { ...a, auto: mode } : a));
        return raw({ ok: false, events: [], error: 'the settings file is locked.', code: null, details: null, result: { mode, applied: ['claude-code'], failed: ids.filter((id) => id !== 'claude-code').map((agent) => ({ agent, error: 'locked' })) } });
    };
    const app = await openApp({ answers });
    await app.go('settings');
    await app.choose('[data-action="auto"][value="on"]', true);
    const choice = () => (app.has('input[data-action="auto"]:checked') ? app.$('input[data-action="auto"]:checked').value : undefined);
    assert.equal(choice(), 'on', 'the choice shows at once');
    assert.equal(app.$('input[data-action="auto"][value="off"]').disabled, true, 'its own choices held');
    assert.equal(app.$('[data-action="rules"]').disabled, false, 'other settings are not');
    assert.match(app.text('#set-sending'), /Saving…/);
    // Away and back while it saves: still saving, the person's choice.
    await app.go('home');
    await app.go('settings');
    assert.equal(choice(), 'on');
    assert.match(app.text('#set-sending'), /Saving…/);
    saving.resolve();
    await app.settle();
    assert.doesNotMatch(app.text('#set-sending'), /Saving…/);
    assert.match(app.text('#set-sending'), /Sending was not changed for Codex, Cursor and Antigravity/);
    assert.equal(choice(), undefined, 'mixed now (Claude Code took it): neither choice is shown as made');
    app.close();
});

test('the sending mode asked while a switch connects an agent: it goes to that agent too, so the choice shown is every agent’s', async () => {
    const now = { agents: agents() };
    const answers = computer(now);
    const connecting = held();
    answers.setAgent = async ({ agent, on }) => {
        await connecting.promise;
        now.agents = now.agents.map((a) => (a.id === agent ? { ...a, connected: on, managed: on, plugins: [{ id: 'keepplain@keepplain-local', version: '0.19.1', source: 'local' }] } : a));
        return withEvents({}, [{ event: 'done', installed: [{ id: agent, restart: 'Restart it' }], failed: [] }]);
    };
    answers.setAuto = ({ mode, agents: ids }) => {
        now.agents = now.agents.map((a) => (ids.includes(a.id) ? { ...a, auto: mode } : a));
        return { mode, applied: ids, failed: [] };
    };
    const app = await openApp({ answers });
    await app.choose(row(app, 'pi'), true);
    await app.go('settings');
    await app.choose('[data-action="auto"][value="on"]', true);
    assert.match(app.text('#set-sending'), /Waiting for the change before it/);
    connecting.resolve();
    await app.settle();
    assert.deepEqual(app.calls('setAuto').at(-1).agents.sort(), ['antigravity', 'claude-code', 'codex', 'cursor', 'pi']);
    assert.equal(app.$('input[data-action="auto"]:checked').value, 'on', 'every agent sends: the choice shows it');
    app.close();
});
