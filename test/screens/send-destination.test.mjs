// Where Send… sends a session (the owner's decision of 02.12, the program's steps 26 and 27): to the team of its
// repository, and who there sees it is the team's settings. The person picks no team from a list of theirs. "Only me"
// only where the team lets a member keep it; a team picked only where the repository is several of the person's teams';
// a refusal's words on the screen with nothing left marked. The answers below are step 27's own preview --json (its
// texts verbatim, from the stand-in site): text for people, hint for the terminal (never shown here), and
// repository_teams, the repository's teams wherever the session goes. A program before step 27 (step 26b, the owner's
// build now) has neither hint nor repository_teams: answersFor(name, {older: true}).
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, withEvents } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

const acme = { slug: 'acme', name: 'Acme' };
const labs = { slug: 'labs', name: 'Acme Labs' };
const SETTINGS = "who there sees the draft is up to the team's settings";

/** goes_to as step 27 answers for each case of the stand-in's teams, by the place asked (null, 'personal', a slug). */
const CASES = {
    holds: { null: { text: `the Acme team, because acme/* is the team's: ${SETTINGS}. Acme does not let its sessions stay private.`, hint: null, space: 'team', team: acme, repository_teams: [acme], keep_private: false, choices: null } },
    gives: {
        null: { text: `the Acme team, because acme/* is the team's: ${SETTINGS}.`, hint: 'Add --private to keep it to yourself.', space: 'team', team: acme, repository_teams: [acme], keep_private: true, choices: null },
        personal: { text: "your private Builds: only you see the draft. The repository is Acme's, and Acme lets its sessions stay private.", hint: 'Without --private it goes to Acme.', space: 'personal', team: null, repository_teams: [acme], keep_private: true, choices: null },
        acme: { text: `the Acme team: ${SETTINGS}.`, hint: 'Add --private to keep it to yourself.', space: 'team', team: acme, repository_teams: [acme], keep_private: true, choices: null },
    },
    two: {
        null: { text: 'no space yet: the repository belongs to several of your teams (acme, labs), and Acme does not let its sessions stay private: name the team the session goes to.', hint: 'Preview it again with --team=acme or --team=labs.', space: 'choose', team: null, repository_teams: [acme, labs], keep_private: false, choices: [acme, labs] },
        labs: { text: `the Acme Labs team: ${SETTINGS}. Acme Labs does not let its sessions stay private. The repository is also another of your teams'.`, hint: '--team=acme or --team=labs names the team.', space: 'team', team: labs, repository_teams: [acme, labs], keep_private: false, choices: [acme, labs] },
    },
    twoGive: { null: { text: "your private Builds: only you see the draft. The repository is several of your teams' (Acme, Acme Labs), each of which lets its sessions stay private.", hint: '--team=acme or --team=labs sends it to one of them.', space: 'personal', team: null, repository_teams: [acme, labs], keep_private: true, choices: [acme, labs] } },
    pending: {
        null: { text: 'your private Builds: only you see the draft. The Acme team changed what it sees and waits for you to agree: http://127.0.0.1:9370/teams/acme/consent; until you do, its sessions stay with you.', hint: '--team=acme sends this one to it all the same.', space: 'personal', team: null, repository_teams: [acme], keep_private: true, choices: null },
    },
    // With the field a program before step 26 gave (every team of the person): not a list to pick from any more.
    personal: { null: { text: 'your private Builds: only you see the draft', hint: null, space: 'personal', team: null, repository_teams: [], keep_private: true, choices: null, teams: [acme, labs] } },
    unknown: { null: { text: 'the team whose repository it is, if acme/* belongs to one of your teams; else your private Builds: only you see the draft', hint: null, space: 'unknown', team: null, repository_teams: null, keep_private: null, choices: null } },
};

/** older: a program before step 27 (26b): the same answers without hint and repository_teams. */
function answersFor(name, { older = false } = {}) {
    const answers = typicalAnswers();
    answers.preview = ({ id, space }) => {
        const given = CASES[name][space ?? 'null'];
        if (!given) return fail(`No answer for ${space}.`);
        const { hint, repository_teams, ...before } = given;
        const goes = older ? before : given;
        const s = result('sessions.list:tree').sessions.find((x) => x.id === id);
        return { session_id: id, agent: s?.agent ?? 'claude-code', site: 'http://127.0.0.1:9', project: 'widget', folders: [], repositories: [], prompts: 1, tool_calls: 0, duration: '1 min', size: { session: '1 KB', trimmed: '1 KB', compressed: '1 KB' }, git: [], code: null, tokens: null, subagents: null, library: null, title: s?.title ?? null, fork: null, includes: [], continues: null, goes_to: goes, draft_url: null, privacy: { findings: [], paths: 0, words_file: 'privacy.json' }, connected: name !== 'unknown' };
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
    assert.match(app.text('.main'), /Who can see it The Acme team, because acme\/\* is the team's: who there sees the draft is up to the team's settings\. Acme does not let its sessions stay private\. It is not published/);
    assert.deepEqual(choices(app), []);
    assert.doesNotMatch(app.text('.main'), /Only me|stay private\.\./);
    assert.equal(send(app).disabled, false);
    assert.match(send(app).textContent, /Send to Acme/);
    app.close();
});

test('a team that lets members keep it: the team or Only me, each checked again; kept private, the way back is the repository’s team', async () => {
    const app = await confirm(answersFor('gives'));
    assert.deepEqual(choices(app), ['Acme (on)', 'Only me']);
    await app.click('[data-action="space"][data-space="personal"]');
    assert.equal(app.calls('preview').at(-1).space, 'personal');
    assert.deepEqual(choices(app), ['Acme', 'Only me (on)'], 'repository_teams names Acme though the session goes to nobody’s team');
    assert.match(send(app).textContent, /Send to my drafts/);
    await app.click('[data-action="space"][data-space="acme"]');
    assert.equal(app.calls('preview').at(-1).space, 'acme');
    assert.match(send(app).textContent, /Send to Acme/);
    app.close();
});

test('the terminal’s hint is never shown: no flags on the screen, in any case', async () => {
    for (const [name, places] of Object.entries(CASES)) {
        const app = await confirm(answersFor(name));
        for (const place of Object.keys(places).filter((p) => p !== 'null')) await app.click(`[data-action="space"][data-space="${place}"]`);
        assert.doesNotMatch(app.text('.main'), /--private|--team|Add --|Preview it again/, name);
        app.close();
    }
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

test('a team waiting for the person’s consent: its address opens in the browser, and the team can be picked all the same', async () => {
    const app = await confirm(answersFor('pending'));
    assert.ok(app.$('.main [data-action="open"][data-url="http://127.0.0.1:9370/teams/acme/consent"]'), app.text('.main').slice(0, 300));
    assert.match(app.text('.main'), /agree: http:\/\/127\.0\.0\.1:9370\/teams\/acme\/consent ?; until you do, its sessions stay with you\. Acme/);
    assert.deepEqual(choices(app), ['Acme', 'Only me (on)']);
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

// The owner's build now (step 26b): no repository_teams. Everything above works the same from team and choices, but one
// thing: kept private, its answer names no team, so the way back to it is gone until the session is checked again.
test('a program before step 27: the choices from team and choices; kept private, no team to go back to', async () => {
    const two = await confirm(answersFor('two', { older: true }));
    assert.deepEqual(choices(two), ['Acme', 'Acme Labs']);
    assert.equal(send(two).disabled, true);
    two.close();
    const app = await confirm(answersFor('gives', { older: true }));
    assert.deepEqual(choices(app), ['Acme (on)', 'Only me']);
    await app.click('[data-action="space"][data-space="personal"]');
    assert.equal(app.calls('preview').at(-1).space, 'personal');
    assert.deepEqual(choices(app), [], 'step 26b names no team once kept private');
    assert.match(send(app).textContent, /Send to my drafts/);
    app.close();
});
