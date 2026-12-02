// Whether the saved sign-in still works (src/renderer/core.js, checkAccount), from what `keepplain whoami --json` answers:
// only the site's no to the saved token (its 401, "The saved token was not accepted") means the sign-in expired and the
// person is asked to sign in again. A site that does not answer (no network: "Could not reach …"; its own failure) says
// nothing of the sign-in: the full check (finding 5) found the app saying "Your sign-in has expired" offline.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAccount, state } from '../src/renderer/core.js';

async function check(answer) {
    globalThis.window = { ct: { call: async (method) => (method === 'whoami' ? answer : null) } };
    state.status = { signed_in: true };
    state.account = null;
    await checkAccount();

    return state.account;
}

test('a site that does not answer is not an expired sign-in; only the site saying no to it is', async () => {
    const offline = await check({ ok: false, error: 'Could not reach http://127.0.0.1:9: Unable to connect. Is the computer able to access the url?' });
    assert.equal(offline.ok, false);
    assert.equal(offline.expired, false);
    assert.match(offline.error, /Can't reach/);

    const down = await check({ ok: false, error: 'The site answered 503.' });
    assert.equal(down.expired, false);

    const rejected = await check({ ok: false, error: 'The saved token was not accepted (revoked or from another site). Run keepplain login to connect again.' });
    assert.equal(rejected.expired, true);
    // Said where the sign-in is offered (Home, Settings): no "from Home" sending the person elsewhere (L3 gate).
    assert.match(rejected.error, /did not accept your sign-in: sign in again/);
    assert.doesNotMatch(rejected.error, /from Home/);

    // A program with failure codes ({"error", "code"}): the code decides, whatever the sentence says.
    const coded = await check({ ok: false, error: 'The site said no.', code: 'unauthorized', status: 401 });
    assert.equal(coded.expired, true);
    const away = await check({ ok: false, error: 'The saved token was not accepted, or the network is down.', code: 'offline' });
    assert.equal(away.expired, false);
    assert.match(away.error, /Can't reach/);
    assert.equal((await check({ ok: false, error: 'The site answered 503.', code: 'unavailable', status: 503 })).expired, false);

    const fine = await check({ ok: true, result: { username: 'tester' } });
    assert.deepEqual(fine, { ok: true, username: 'tester' });
});
