// An index written by a newer version of KeepPlain (-32008), read by an older program: Blame says it as Home, Sessions
// and Search do (minor 9 of the recheck), not that no file was changed and there is no project.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fail, openApp } from '../dom/app.mjs';
import { result, typicalAnswers } from '../dom/answers.mjs';

test('Blame over a newer version’s index: the same words as the other screens, not “no file changed”', async () => {
    const answers = typicalAnswers();
    const newer = fail('The index was written by a newer version of KeepPlain.', -32008);
    for (const m of ['changes.recent', 'sessions.projects', 'sessions.list', 'tasks.list', 'tasks.doubts', 'search.query']) answers[m] = newer;
    answers['index.status'] = { ...result('index.status'), newer: { store: 'local.db', schema: 25 } };
    const app = await openApp({ answers });
    await app.go('blame');
    const page = app.text('.main');
    assert.match(page, /The index on this computer was written by a newer version of KeepPlain\. Update the app to use it\./);
    assert.doesNotMatch(page, /No file was changed by an agent lately/);
    assert.doesNotMatch(page, /No project here/);
    app.close({ allowUnanswered: true });
});
