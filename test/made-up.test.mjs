// The fixtures' made-up answers (test/dom/made-up.mjs): nothing of the original can be got back, and what one answer
// says of another still holds.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMadeUp, leftovers, secretsOf } from './dom/made-up.mjs';

const SID = '0b5e1c2a-7f3d-4c9e-8a21-5d6f7e8a9b0c';
const answers = {
    list: { sessions: [{ id: SID, title: 'Fix the vestnik checkout', project: { name: 'vestnik', root: 'F:\\dev\\vestnik' } }] },
    get: { id: SID, cwd: 'F:\\dev\\vestnik', files: ['F:\\dev\\vestnik\\src\\Cart.php'], prompts: [{ text: 'In F:\\dev\\vestnik\\src\\Cart.php the vestnik total, commit 706e63c' }] },
    blame: { commits: { '706e63c1a2b3c4d5e6f708192a3b4c5d6e7f8091': { short: '706e63c', author: 'mkovalenko' } }, session: SID.slice(0, 8) },
    who: { by: 'Memory plan review', kind: 'prompt', agent: 'Claude Code' },
};

test('made up twice, the same answers come out different: there is no draw to redo', () => {
    assert.notEqual(JSON.stringify(createMadeUp().made(answers)), JSON.stringify(createMadeUp().made(answers)));
});

test('within one recording a word, a folder and an id are the same everywhere, and a short id starts its whole one', () => {
    const m = createMadeUp().made(answers);
    const id = m.list.sessions[0].id;
    assert.notEqual(id, SID);
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(m.get.id, id);
    assert.equal(m.blame.session, id.slice(0, 8));
    const [long] = Object.keys(m.blame.commits);
    assert.equal(m.blame.commits[long].short, long.slice(0, 7));
    assert.notEqual(long.slice(0, 7), '706e63c');
    // The project's root is its cwd, its file lies under it, the prompt names the same file.
    const root = m.list.sessions[0].project.root;
    assert.equal(m.get.cwd, root);
    assert.ok(m.get.files[0].startsWith(`${root}\\`) && m.get.files[0].endsWith('.php'));
    assert.ok(m.get.prompts[0].text.includes(m.get.files[0]));
    assert.ok(m.get.prompts[0].text.endsWith(long.slice(0, 7)));
    assert.equal(m.list.sessions[0].project.name, root.split('\\').at(-1));
    // The program's own words stay; a name under "by" does not.
    assert.equal(m.who.kind, 'prompt');
    assert.equal(m.who.agent, 'Claude Code');
    assert.notEqual(m.who.by, 'Memory plan review');
});

test('what must not stay is found in the raw answers, and none of it is in the made-up ones', () => {
    const secrets = secretsOf(answers, { extra: ['mkovalenko'] });
    assert.ok(secrets.names.includes('vestnik') && secrets.names.includes('mkovalenko'));
    assert.ok(secrets.ids.includes(SID) && secrets.ids.includes('706e63c'));
    assert.ok(secrets.words.includes('checkout') && !secrets.words.includes('prompt'));
    assert.deepEqual(leftovers(createMadeUp().made(answers), secrets), { names: [], ids: [], words: [] });
});
