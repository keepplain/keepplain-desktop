// Blame, run as the window runs it (test/dom/app.mjs): the files agents changed lately offered first, a file opened
// asks the program for its lines and then for their edits, a file that cannot be blamed says why, and back to the
// files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp, raw } from '../dom/app.mjs';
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

test('a file opened is in “Opened in Blame” the next time the app starts', async () => {
    // Where main.mjs keeps the list (src/main/prefs.mjs): what setBlameOpened added, given back by blameOpened.
    let kept = [];
    const keeping = () => {
        const answers = typicalAnswers();
        answers.blameOpened = () => raw(kept);
        answers.setBlameOpened = (p) => raw((kept = [p.add, ...kept.filter((f) => f !== p.add)]));
        return answers;
    };
    // A file of the project no agent changed lately: listed again only as one opened here.
    const recent = new Set(result('changes.recent').files.map((f) => f.path));
    const path = result('projectFiles').files.find((f) => f.includes('/') && !recent.has(f));
    const name = path.split('/').pop();
    const app = await blame(keeping());
    assert.ok(!app.text('#bl-pick-list').includes(name), 'not offered before it is opened');
    await app.type('#bl-pick', name.replace(/\.[^.]+$/, ''));
    await app.key('Enter', { target: '#bl-pick' });
    assert.ok(app.calls('blame.file').at(-1).file.replace(/\\/g, '/').endsWith(path), 'that file opened');
    app.close();
    const again = await blame(keeping());
    assert.match(again.text('#bl-pick-list'), new RegExp(`Opened in Blame ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    again.close();
});

/** A press on line $n's code, as a person clicks it (shift: the range to it). */
async function clickLine(app, n, { shift = false } = {}) {
    const c = app.$(`.bl-code .r[data-n="${n}"] .c`);
    c.dispatchEvent(new app.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, shiftKey: shift }));
    await app.settle();
}

test('lines 2 to 4 picked: their earlier versions are asked for those lines', async () => {
    const answers = typicalAnswers();
    const h = result('blame.history');
    answers['blame.history'] = (p) => (p.from > p.to ? fail('from and to reversed.', -32602) : { ...h, from: p.from, to: p.to });
    const app = await blame(answers);
    await app.key('Enter', { target: '#bl-pick' });
    await clickLine(app, 2);
    await clickLine(app, 4, { shift: true });
    await app.click('.why .tabs [data-tab="history"]');
    const asked = app.calls('blame.history').at(-1);
    assert.equal(asked.from, 2);
    assert.equal(asked.to, 4);
    app.close();
});

test('another project chosen in the picker: the files agents changed lately there, none of another project’s', async () => {
    const app = await blame();
    const files = result('changes.recent').files.filter((f) => f.file);
    const select = app.$('.pick select.pal-project');
    const other = [...select.options].map((o) => o.value).find((v) => v && v !== select.value && files.some((f) => f.project.key === v));
    assert.ok(other, 'another project with files changed lately');
    await app.choose(select, other);
    await app.settle(50);
    assert.equal(app.calls('changes.recent').at(-1).project, other);
    // The section of the project chosen: the options under its heading, up to the next heading.
    const section = [];
    let inIt = false;
    for (const el of app.$('#bl-pick-list').children) {
        if (el.classList.contains('pal-sec')) inIt = /^Changed by agents lately · in /.test(app.text(el));
        else if (inIt && el.getAttribute('role') === 'option') section.push(app.text(el));
    }
    const listed = section.join('\n');
    const mine = files.filter((f) => f.project.key === other).map((f) => f.path.split('/').pop());
    const theirs = files.filter((f) => f.project.key !== other).map((f) => f.path.split('/').pop()).filter((n) => !mine.includes(n));
    assert.ok(mine.some((n) => listed.includes(n)), 'its own files listed');
    for (const n of theirs) assert.ok(!listed.includes(n), `${n} is of another project`);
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
