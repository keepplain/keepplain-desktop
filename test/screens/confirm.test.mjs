// The confirmation before a send, run as the window runs it (test/dom/app.mjs): opened from a session's "Send…" in the
// list, it asks the command line for a preview of that session (what goes, where, what was hidden), sends only on the
// person's Send, and leaving it without sending discards what was prepared.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

/** A preview as `keepplain preview --json` gives it (keepplain.mjs, JSON_OUT), for the session $s. */
const preview = (s) => ({
    session_id: s.id,
    agent: s.agent,
    site: 'http://127.0.0.1:9',
    project: 'project-a',
    folders: [],
    repositories: [],
    prompts: 6,
    tool_calls: 40,
    duration: '1 h 12 min',
    size: { session: '2.1 MB', trimmed: '900 KB', compressed: '210 KB' },
    git: ['main at 1a2b3c4'],
    code: '3 files changed',
    tokens: '1.2M tokens',
    subagents: null,
    library: null,
    title: s.title,
    fork: null,
    includes: [],
    continues: null,
    goes_to: { text: 'your private Builds: only you see the draft', space: 'personal', team: null, keep_private: null, choices: null },
    draft_url: null,
    privacy: { findings: [{ n: 1, type: 'EMAIL', label: 'email address', count: 2, kept: false }], paths: 1, words_file: 'privacy.json' },
    connected: true,
});

function sendAnswers() {
    const answers = typicalAnswers();
    answers.preview = ({ id }) => preview(result('sessions.list:tree').sessions.find((x) => x.id === id) ?? { id, agent: 'claude-code', title: 'A session' });
    answers.discard = {};
    answers.send = () => withEvents({}, [{ event: 'created', edit_url: 'http://127.0.0.1:9/builds/1/edit', space: { type: 'personal' } }, { event: 'done' }]);
    return answers;
}

async function confirm(answers = sendAnswers()) {
    const app = await openApp({ answers });
    await app.go('sessions');
    const row = app.$$('.ix-row').find((r) => r.querySelector('[data-action="ix-menu"]'));
    await app.click(row.querySelector('[data-action="ix-menu"]'));
    await app.click('[data-action="ix-send"]');
    return { app, id: row.dataset.id };
}

test('Send… opens the confirmation: the preview of that session, where it goes and what was hidden', async () => {
    const { app, id } = await confirm();
    const asked = app.calls('preview').at(-1);
    assert.equal(asked.id, id);
    assert.equal(asked.space, null);
    assert.match(app.text('.main'), /Who can see it Your private Builds: only you see the draft\./);
    assert.match(app.text('.main'), /1 value replaced with \[REDACTED\]/);
    assert.match(app.text('.main'), /Email address · 2 places/);
    assert.equal(app.calls('send').length, 0, 'nothing sent by opening it');
    app.close();
});

// L3 gate, finding 6: the head said "7 prompts · 32 min" of a session whose own head says 3 prompts and 2 min.
test('a session that continued earlier ones: its head says the prompts and time are of them all', async () => {
    const answers = sendAnswers();
    const one = answers.preview;
    answers.preview = (p) => ({ ...one(p), prompts: 7, duration: '32 min', includes: ['0a1b2c3d-0000-4000-8000-000000000001', '0a1b2c3d-0000-4000-8000-000000000002'] });
    const { app } = await confirm(answers);
    assert.match(app.text('.metas'), /7 prompts 32 min with the 2 earlier sessions it continued$/);
    app.close();
    const alone = await confirm();
    assert.doesNotMatch(alone.app.text('.metas'), /earlier session/);
    alone.app.close();
});

test('what is included names the title, the check’s summary and the task numbers; the bar says only who you are was asked', async () => {
    // Finding 8 of the recheck, by the program's importForm (session_title, privacy, task_keys) and the preview's /me.
    const { app, id } = await confirm();
    const s = result('sessions.list:tree').sessions.find((x) => x.id === id);
    const included = app.text('.more .facts');
    assert.ok(included.includes(`Title ${s.title}`), included.slice(0, 200));
    assert.match(included, /The check What it replaced, by kind and how many places: never the values/);
    assert.match(included, /Task numbers Up to five found in your prompts and commit titles/);
    assert.match(app.text('.bar'), /The session has not left your computer: only who you are was asked of the site, to say where it can go\./);
    assert.doesNotMatch(app.text('.main'), /Nothing has left your computer/);
    app.close();
});

test('the preview is asked with the session’s folder on this computer, so its repository is found', async () => {
    const { app, id } = await confirm();
    const s = result('sessions.list:tree').sessions.find((x) => x.id === id);
    assert.ok(s.project?.here && s.project.root, 'a session of a project on this computer');
    assert.equal(app.calls('preview').at(-1).folder, s.project.root);
    app.close();
});

test('Send… from a session: the way back says Session and returns to it', async () => {
    const app = await openApp({ answers: sendAnswers() });
    await app.go('sessions');
    // The session recorded whole (its head and turns are in the answers).
    const id = result('sessions.get').session.id;
    await app.click(app.$$('.ix-row').find((r) => r.dataset.id === id).querySelector('.ix-open'));
    assert.ok(app.has('[data-action="sv-send"]'), 'the session is open');
    await app.click('[data-action="sv-send"]');
    assert.equal(app.calls('preview').at(-1).id, id);
    assert.equal(app.text('.main [data-action="cancel-confirm"]'), 'Session');
    await app.click('.main [data-action="cancel-confirm"]');
    assert.ok(app.has('[data-action="sv-send"]'), 'back in the session');
    assert.equal(app.calls('discard').at(-1).id, id);
    app.close();
});

test('Send sends that session, once; done, it says so', async () => {
    const { app, id } = await confirm();
    await app.click('[data-action="confirm-send"]');
    assert.deepEqual(app.calls('send'), [{ id }]);
    assert.equal(app.calls('discard').length, 0);
    app.close();
});

test('leaving without sending discards what the preview prepared', async () => {
    const { app, id } = await confirm();
    await app.click('[data-action="cancel-confirm"]');
    assert.equal(app.calls('send').length, 0);
    assert.equal(app.calls('discard').at(-1).id, id);
    assert.equal(app.screen(), 'sessions');
    app.close();
});

// The account is optional (решение №2 of 02.12): Send… is reached without it; the sign-in is asked right here, and
// once signed in the person is on the same confirmation, the session checked again with the account, Send theirs to press.
test('not signed in: no Send to press; the sign-in is asked here, and after it the same session is checked again', async () => {
    const answers = sendAnswers();
    const base = answers.preview;
    let signedIn = false;
    const status = answers.status;
    answers.status = () => ({ ...(typeof status === 'function' ? status() : result('status')), signed_in: signedIn, account: signedIn ? result('status').account : null });
    answers.preview = (p) => ({ ...base(p), connected: signedIn });
    answers.login = () => ((signedIn = true), withEvents({ username: 'tester' }, [{ event: 'opened', user_code: 'ABCD-EFGH', url: 'http://127.0.0.1:9/connect' }, { event: 'connected', username: 'tester' }]));
    const { app, id } = await confirm(answers);
    assert.equal(app.$('[data-action="confirm-send"]')?.disabled ?? true, true);
    assert.match(app.text('.signin-need'), /needs your account/);
    assert.doesNotMatch(app.text('.main'), /from Home/, 'not sent elsewhere to sign in');
    const before = app.calls('preview').length;
    await app.click('.signin-need [data-action="sign-in"]');
    assert.equal(app.calls('login').length, 1);
    assert.ok(app.has('[data-action="confirm-send"]'), 'still the same confirmation');
    assert.equal(app.calls('discard').length, 0, 'nothing prepared was let go');
    assert.equal(app.calls('preview').length, before + 1, 'checked again, now with the account');
    assert.equal(app.calls('preview').at(-1).id, id);
    assert.equal(app.has('.signin-need'), false);
    assert.equal(app.$('[data-action="confirm-send"]').disabled, false);
    assert.equal(app.calls('send').length, 0, 'nothing sent by signing in');
    app.close();
});

test('not signed in: a sign-in that fails says so here, and Send stays off', async () => {
    const answers = sendAnswers();
    const base = answers.preview;
    answers.status = () => ({ ...result('status'), signed_in: false, account: null });
    answers.preview = (p) => ({ ...base(p), connected: false });
    answers.login = fail('Could not reach http://127.0.0.1:9: Unable to connect.', 'offline');
    const { app } = await confirm(answers);
    await app.click('.signin-need [data-action="sign-in"]');
    assert.match(app.text('.main'), /Can.t reach 127\.0\.0\.1:9/);
    assert.ok(app.has('[data-action="confirm-send"]'), 'still the confirmation');
    assert.equal(app.$('[data-action="confirm-send"]').disabled, true);
    app.close();
});

test('the preview fails: its words, and Try again', async () => {
    const answers = sendAnswers();
    const base = answers.preview;
    answers.preview = fail('The transcript could not be read.');
    const { app } = await confirm(answers);
    assert.match(app.text('.main'), /The transcript could not be read\./);
    answers.preview = base;
    await app.click('[data-action="retry-preview"]');
    assert.ok(app.has('[data-action="confirm-send"]'));
    app.close();
});
