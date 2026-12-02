// Where Send… sends a session (the owner's decision of 02.12, the program's step 26): to the team of its repository, and
// who there sees it is the team's settings. The person picks no team from a list of theirs. "Only me" only where the
// team lets a member keep it; a team picked only where the repository is several of the person's teams'; a refusal's
// words on the screen with nothing left marked. The answers below are step 26's own preview --json (its texts verbatim).
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

const acme = { slug: 'acme', name: 'Acme' };
const labs = { slug: 'labs', name: 'Acme Labs' };
const PRIVATE = { text: 'your private Builds: only you see the draft', space: 'personal', team: null };
const HOLDS = 'Acme does not let its sessions stay private.';

/** goes_to as step 26 answers for each case of the stand-in's teams, by the place asked (null, 'personal', a slug). */
const CASES = {
    holds: { null: { text: `the Acme team, because acme/* is the team's: the team sees the draft, nobody else. ${HOLDS}`, space: 'team', team: acme, keep_private: false, choices: null } },
    gives: {
        null: { text: "the Acme team, because acme/* is the team's: the team sees the draft, nobody else.", space: 'team', team: acme, keep_private: true, choices: null },
        personal: { ...PRIVATE, keep_private: true, choices: null },
        acme: { text: 'the Acme team: the team sees the draft, nobody else.', space: 'team', team: acme, keep_private: true, choices: null },
    },
    two: {
        null: { text: `no space yet: the repository belongs to several of your teams (acme, labs), and ${HOLDS.slice(0, -1)}: name the team the session goes to. Preview it again with --team=acme or --team=labs.`, space: 'choose', team: null, keep_private: false, choices: [acme, labs] },
        labs: { text: `the Acme Labs team: the team sees the draft, nobody else. ${HOLDS.replace('Acme', 'Acme Labs')}`, space: 'team', team: labs, keep_private: false, choices: [acme, labs] },
    },
    twoGive: { null: { text: "your private Builds: only you see the draft. The repository is several of your teams' (acme, labs): --team=acme or --team=labs sends it to one of them.", space: 'personal', team: null, keep_private: true, choices: [acme, labs] } },
    // With the field a program before step 26 gave (every team of the person): not a list to pick from any more.
    personal: { null: { ...PRIVATE, keep_private: true, choices: null, teams: [acme, labs] } },
    unknown: { null: { text: 'the team whose repository it is, if acme/* belongs to one of your teams; else your private Builds: only you see the draft', space: 'unknown', team: null, keep_private: null, choices: null } },
};

function answersFor(name) {
    const answers = typicalAnswers();
    answers.preview = ({ id, space }) => {
        const goes = CASES[name][space ?? 'null'];
        if (!goes) return fail(`No answer for ${space}.`);
        const s = result('sessions.list:tree').sessions.find((x) => x.id === id);
        return { session_id: id, agent: s?.agent ?? 'claude-code', site: 'http://127.0.0.1:9', project: 'widget', folders: [], repositories: [], prompts: 1, tool_calls: 0, duration: '1 min', size: { session: '1 KB', trimmed: '1 KB', compressed: '1 KB' }, git: [], code: null, tokens: null, subagents: null, library: null, title: s?.title ?? null, fork: null, includes: [], continues: null, goes_to: goes, draft_url: null, privacy: { findings: [], paths: 0, words_file: 'privacy.json' }, connected: space !== undefined && name !== 'unknown' };
    };
    answers.discard = {};
    answers.send = () => withEvents({}, [{ event: 'created', edit_url: 'http://127.0.0.1:9/builds/1/edit', space: { type: 'team', name: 'Acme' } }, { event: 'done' }]);
    return answers;
}

async function confirm(answers) {
    const app = await openApp({ answers });
    await app.go('sessions');
    const row = app.$$('.ix-row').find((r) => r.querySelector('[data-action="ix-menu"]'));
    await app.click(row.querySelector('[data-action="ix-menu"]'));
    await app.click('[data-action="ix-send"]');
    return app;
}

const choices = (app) => app.$$('[data-action="space"]').map((b) => `${b.querySelector('strong').textContent}${b.classList.contains('on') ? ' (on)' : ''}`);
const send = (app) => app.$('[data-action="confirm-send"]');

test('a team that keeps its sessions: where it goes in the program’s words, no choice at all, Send to the team', async () => {
    const app = await confirm(answersFor('holds'));
    assert.equal(app.calls('preview').at(-1).space, null, 'the program decides by the repository');
    assert.match(app.text('.main'), /Who can see it The Acme team, because acme\/\* is the team's: the team sees the draft, nobody else\. Acme does not let its sessions stay private\. It is not published/);
    assert.deepEqual(choices(app), []);
    assert.doesNotMatch(app.text('.main'), /Only me|stay private\.\./);
    assert.equal(send(app).disabled, false);
    assert.match(send(app).textContent, /Send to Acme/);
    app.close();
});

test('a team that lets members keep it: the team or Only me, each checked again by the program', async () => {
    const app = await confirm(answersFor('gives'));
    assert.deepEqual(choices(app), ['Acme (on)', 'Only me']);
    await app.click('[data-action="space"][data-space="personal"]');
    assert.equal(app.calls('preview').at(-1).space, 'personal');
    assert.deepEqual(choices(app), ['Acme', 'Only me (on)']);
    assert.match(send(app).textContent, /Send to my drafts/);
    await app.click('[data-action="space"][data-space="acme"]');
    assert.equal(app.calls('preview').at(-1).space, 'acme');
    assert.match(send(app).textContent, /Send to Acme/);
    app.close();
});

test('a session of no team: no choice, even where keeping it would be allowed; no list of the person’s teams', async () => {
    const app = await confirm(answersFor('personal'));
    assert.deepEqual(choices(app), []);
    assert.match(app.text('.main'), /Your private Builds: only you see the draft\./);
    assert.match(send(app).textContent, /Send to my drafts/);
    app.close();
});

test('a repository of two teams, one keeps its sessions: Send waits until a team is picked; no Only me', async () => {
    const app = await confirm(answersFor('two'));
    assert.deepEqual(choices(app), ['Acme', 'Acme Labs'], 'none marked: no team is named yet');
    assert.equal(send(app).disabled, true);
    assert.match(app.text('.main'), /Pick the team it goes to/);
    await app.click(send(app));
    assert.equal(app.calls('send').length, 0);
    await app.click('[data-action="space"][data-space="labs"]');
    assert.equal(app.calls('preview').at(-1).space, 'labs');
    assert.deepEqual(choices(app), ['Acme', 'Acme Labs (on)']);
    assert.equal(send(app).disabled, false);
    assert.match(send(app).textContent, /Send to Acme Labs/);
    app.close();
});

test('a repository of two teams that both let members keep it: their own drafts by default, or either team', async () => {
    const app = await confirm(answersFor('twoGive'));
    assert.deepEqual(choices(app), ['Acme', 'Acme Labs', 'Only me (on)']);
    assert.equal(send(app).disabled, false);
    app.close();
});

test('where it goes is not known (no sign-in or no network): the program’s words, no choice', async () => {
    const app = await confirm(answersFor('unknown'));
    assert.deepEqual(choices(app), []);
    assert.match(app.text('.main'), /The team whose repository it is, if acme\/\* belongs to one of your teams; else your private Builds/);
    app.close();
});

test('the program refuses the place picked: its words as they are, and the earlier choice is not left marked', async () => {
    const answers = answersFor('gives');
    const { preview } = answers;
    const refusal = "This session is from Acme's repository, and Acme does not let its sessions stay private: it goes to the team, and who there sees it is up to the team's settings.";
    answers.preview = (p) => (p.space === 'personal' ? fail(refusal, 'space_refused') : preview(p));
    const app = await confirm(answers);
    await app.click('[data-action="space"][data-space="personal"]');
    assert.ok(app.text('.main').includes(refusal), app.text('.main').slice(0, 300));
    assert.equal(app.$$('[data-action="space"].on').length, 0);
    assert.equal(app.has('[data-action="confirm-send"]'), false, 'nothing prepared to send');
    await app.click('[data-action="retry-preview"]');
    assert.equal(app.calls('preview').at(-1).space, null, 'checked again where the program sends it');
    assert.deepEqual(choices(app), ['Acme (on)', 'Only me']);
    app.close();
});

test('the site refuses the send: its words, nothing was sent, and it is checked again before another try', async () => {
    const answers = answersFor('holds');
    const words = "This repository is not Acme's: only sessions from Acme's repositories go to it.";
    answers.send = fail(words, 'space_refused');
    const app = await confirm(answers);
    await app.click('[data-action="confirm-send"]');
    assert.ok(app.text('.main').includes(words));
    assert.match(app.text('.main'), /Nothing was sent/);
    assert.equal(app.has('[data-action="confirm-send"]'), false);
    app.close();
});

test('an address in the program’s words opens in the browser', async () => {
    const answers = answersFor('holds');
    CASES.consent = { null: { ...CASES.holds.null, text: 'your private Builds for now: the Acme team waits for you to agree at http://127.0.0.1:9/teams/acme/consent.' } };
    const { preview } = answersFor('consent');
    answers.preview = preview;
    const app = await confirm(answers);
    const link = app.$('.main [data-action="open"][data-url="http://127.0.0.1:9/teams/acme/consent"]');
    assert.ok(link, app.text('.main').slice(0, 300));
    assert.match(app.text('.main'), /agree at http:\/\/127\.0\.0\.1:9\/teams\/acme\/consent ?\. It is not published/);
    app.close();
});
