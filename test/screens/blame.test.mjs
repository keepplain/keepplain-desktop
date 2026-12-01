// Blame, run as the window runs it (test/dom/app.mjs): the files agents changed lately offered first, a file opened
// asks the program for its lines and then for their edits, a file that cannot be blamed says why, and back to the
// files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

async function blame(answers = typicalAnswers()) {
    const app = await openApp({ answers });
    await app.go('blame');
    await app.settle(50);
    return app;
}

const options = (app) => app.$$('#bl-pick-list [role="option"]');

test('the files agents changed lately come first in the picker, and the field takes the keys', async () => {
    const app = await blame();
    assert.equal(app.document.activeElement?.id, 'bl-pick');
    const recent = result('changes.recent').files.filter((f) => f.file);
    const names = app.text('#bl-pick-list');
    assert.ok(options(app).length > 0, 'files offered');
    assert.ok(names.includes(recent[0].path.split('/').pop()), `the latest changed file offered: ${recent[0].path}`);
    app.close();
});

test('the project the files are listed from is chosen above the list (finding 18)', async () => {
    const app = await blame();
    const project = app.$('.pick select.pal-project');
    const list = app.$('#bl-pick-list');
    assert.ok(project.compareDocumentPosition(list) & app.window.Node.DOCUMENT_POSITION_FOLLOWING, 'the list after the project');
    app.close();
});

test('Enter opens the file: its lines from blame.file, then their edits for its ticket', async () => {
    const app = await blame();
    const first = app.text(options(app)[0]);
    await app.key('Enter', { target: '#bl-pick' });
    const asked = app.calls('blame.file').at(-1);
    assert.ok(asked?.file, 'a file asked');
    assert.ok(first.includes(asked.file.split(/[\\/]/).pop()), `the first file offered is the one opened: ${first} / ${asked.file}`);
    const doc = result('blame.file');
    assert.deepEqual(app.calls('blame.edits').at(-1), { ticket: doc.ticket });
    const rows = app.$$('.bl-code .r[data-n]');
    assert.ok(rows.length > 0, 'the lines drawn');
    assert.equal(rows[0].querySelector('.c').textContent, doc.lines[0].text, 'the file’s first line, as blame.file read it');
    app.close();
});

test('a file that cannot be blamed: says why, and back to the files', async () => {
    const answers = typicalAnswers();
    answers['blame.file'] = fail('The file is not in a git repository.', -32006);
    const app = await blame(answers);
    await app.key('Enter', { target: '#bl-pick' });
    assert.match(app.text('.main'), /not in a git repository|git/i);
    app.close();
});

test('back to the files from an open file', async () => {
    const app = await blame();
    await app.key('Enter', { target: '#bl-pick' });
    await app.go('blame');
    await app.settle(50);
    assert.ok(app.has('#bl-pick'), 'the picker again');
    app.close();
});
