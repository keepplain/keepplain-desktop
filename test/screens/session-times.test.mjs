// One time zone on the Session screen (0.5.1, seen on the README's screenshots: the head said the start in the computer's
// time, the turns under it in UTC, hours apart). What must hold: every time the screen says of a session (its start in
// the head, each turn, the lines of a subagent) is in the computer's zone. A zone far from UTC, so the two cannot agree
// by chance; the time 05:07 UTC is 14:07 in Tokyo.
process.env.TZ = 'Asia/Tokyo';

const assert = (await import('node:assert/strict')).default;
const test = (await import('node:test')).default;
const { openApp } = await import('../dom/app.mjs');
const { paged, result, typicalAnswers } = await import('../dom/answers.mjs');

const AT = Date.parse('2026-11-26T05:07:00Z');

/** The recorded session, first in the list, every turn and its start at AT; a subagent stopped at AT + 5 minutes. */
function answersAt() {
    const answers = typicalAnswers();
    const got = structuredClone(result('sessions.get'));
    const iso = new Date(AT).toISOString();
    got.session = { ...got.session, started_at: iso, started: AT };
    if (got.stats) got.stats = { ...got.stats, started_at: iso };
    const tree = structuredClone(result('sessions.list:tree'));
    tree.sessions = [{ ...got.session, nested: [] }, ...tree.sessions.filter((x) => x.id !== got.session.id)];
    answers['sessions.list'] = paged(tree, 'sessions');
    const sub = { id: 'agent-1', parent: null, run: null, label: 'Look around', phase: '', description: 'Look around the code', agentType: 'Explore', model: 'claude-haiku-5-5', background: false, started: AT, ended: null, status: 'stopped', stopped: { at: AT + 5 * 60_000, prompt: null }, task: 'Look around the code', report: null, stats: { calls: 1, files: 0, lines: 0 }, usage: null, omitted: null, cut: { task: false, report: false }, cursor: 1, unplaced: false, turn_count: 1, files_outside: 0, report_cursor: null, report_at: null, turns: 1, usd: null };
    answers['sessions.get'] = { ...answers['sessions.get'], ...got, subagents: { subagents: [sub], workflows: [] } };
    const turnsOf = answers['sessions.turns'];
    answers['sessions.turns'] = (p, app) => {
        const r = structuredClone(turnsOf(p, app));
        for (const t of r.turns) t.at = AT;
        for (const t of r.turns) if (t.cursor === 1) Object.assign(t, { call: 'Agent', text: 'Agent {"description":"Look around the code"}', sub: sub.id });
        return r;
    };
    answers['sessions.subagent'] = (p) => ({ session_id: got.session.id, agent: sub.id, cursor: 1, task: sub.task, report: null, from: p.cursor ?? 0, to: 1, total: 1, turns: [{ cursor: 0, role: 'user', text: 'Look around the code', at: AT, flags: [] }], next_cursor: null, before: null });

    return { answers, id: got.session.id };
}

test('the Session screen says every time in the computer’s zone: the head, each turn, and a subagent’s line alike', async () => {
    const { answers, id } = answersAt();
    const app = await openApp({ answers });
    await app.go('sessions');
    await app.click(`.ix-row[data-id="${id}"] .ix-open`);
    await app.settle(50);
    const times = [...app.window.document.querySelectorAll('#sv-turns time')].map((t) => t.textContent.trim());
    assert.ok(times.length > 0, 'the turns say their time');
    assert.deepEqual([...new Set(times)], ['14:07'], 'each turn at 14:07 Tokyo, not 05:07 UTC');
    assert.match(app.text('.main'), /26 Nov 2026, 14:07/, 'the head in the same zone');
    assert.match(app.text('details.kt-sa'), /stopped at 14:12/);
    assert.doesNotMatch(app.text('#sv-turns'), /\b05:(07|12)\b/);
    app.close();
});
