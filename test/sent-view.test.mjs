// A session sent to the site, as the app shows it (src/renderer/sent-view.js), from SessionItem.sent as `keepplain serve`
// gives it: the state by its label (a team's with the team), Copy link only for a shared link and said by who can open
// it, Open on the site and Edit draft only when there is one, why a private draft has no link, and when the site could
// not be asked since.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audienceText, checkedNote, sentActions, sentHtml, sentState } from '../src/renderer/sent-view.js';

const build = (over) => ({
    slug: 'b-1', state: 'draft', title: 'Fix the import lock', space: null, url: null, edit_url: 'http://localhost:8000/builds/b-1/edit',
    share: null, published_at: null, updated_at: '2026-11-29T10:00:00Z', checked_at: '2026-11-29T10:05:00Z', ...over,
});
const sent = (b, over = {}) => ({ sent_at: '2026-11-29T09:00:00Z', how: 'manual', draft_url: 'http://localhost:8000/builds/b-1/edit', build: b, deleted_on_site: false, ...over });
const TEAM = { team: 'acme', name: 'Acme' };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('each state by its label, a team’s with the team’s name', () => {
    const labels = Object.fromEntries(['draft', 'published', 'unpublished', 'hidden', 'deleted', 'unavailable'].map((s) => [s, sentState(sent(build({ state: s }))).label]));
    assert.deepEqual(labels, { draft: 'Draft', published: 'Published', unpublished: 'Unpublished', hidden: 'Hidden by moderators', deleted: 'Deleted on the site', unavailable: 'No longer available' });
    assert.equal(sentState(sent(build({ state: 'published', space: TEAM }))).team, 'Acme');
    assert.match(text(sentHtml(sent(build({ state: 'published', space: TEAM }))))  , /Published · Acme/);
    assert.equal(sentState(sent(null, { deleted_on_site: true })).label, 'Deleted on the site');
    assert.equal(sentState(sent(null)).label, 'Sent', 'the site not asked yet');
    assert.equal(sentState(null), null);
});

test('Copy link only when the site gives a shared link, said by who can open it', () => {
    const anyone = sent(build({ state: 'published', url: 'http://localhost:8000/b/b-1', edit_url: null, share: { url: 'http://localhost:8000/s/xyz', audience: 'anyone' } }));
    const a = sentActions(anyone);
    assert.deepEqual(a.copy, { url: 'http://localhost:8000/s/xyz', audience: 'Anyone with the link can open it' });
    assert.equal(a.open, 'http://localhost:8000/b/b-1');
    assert.equal(a.edit, null, 'no Edit draft once published');
    const html = sentHtml(anyone);
    assert.match(html, /data-action="sent-copy" data-url="http:\/\/localhost:8000\/s\/xyz"/);
    assert.match(text(html), /Copy link Open on the site/);
    assert.match(text(html), /Anyone with the link can open it\./);
    assert.equal(audienceText({ audience: 'team' }, TEAM), 'Everyone in Acme can open it');
    assert.equal(audienceText({ audience: 'team_admins' }, TEAM), 'Acme’s owners and admins can open it');
    // Published, but the site gives no link: no Copy link.
    assert.equal(sentActions(sent(build({ state: 'published', url: 'http://localhost:8000/b/b-1' }))).copy, null);
});

test('a private draft: no Copy link, one line why; Edit draft while a draft or unpublished', () => {
    const draft = sentActions(sent(build()));
    assert.equal(draft.copy, null);
    assert.equal(draft.why, 'Only you can see a draft: publish it on the site to get a link to share.');
    assert.equal(draft.edit, 'http://localhost:8000/builds/b-1/edit');
    const html = sentHtml(sent(build()));
    assert.doesNotMatch(html, /sent-copy/);
    assert.match(text(html), /Draft Edit draft Only you can see a draft/);
    assert.equal(sentActions(sent(build({ state: 'unpublished' }))).edit, 'http://localhost:8000/builds/b-1/edit');
    assert.equal(sentActions(sent(build({ state: 'hidden' }))).edit, null);
    assert.match(sentActions(sent(build({ state: 'draft', space: TEAM }))).why, /publish it to Acme/);
    // Deleted on the site: nothing to open or copy; in the bin it can still be put back, gone for good it cannot.
    const gone = sentActions(sent(null, { deleted_on_site: true, draft_url: null }));
    assert.deepEqual([gone.copy, gone.open, gone.edit], [null, null, null]);
    assert.match(gone.why, /no longer on the site: send it again/);
    const bin = sentActions(sent(build({ state: 'deleted', url: null, edit_url: null })));
    assert.deepEqual([bin.copy, bin.open, bin.edit], [null, null, null]);
    assert.match(bin.why, /in the bin on the site/);
});

test('the site down or signed out: what was got stays, with when it was checked', () => {
    const s = sent(build({ state: 'published', share: { url: 'http://localhost:8000/s/xyz', audience: 'anyone' } }));
    assert.equal(checkedNote(s, { signed_in: true, failed: null }), '');
    assert.match(checkedNote(s, { signed_in: true, failed: { at: '2026-11-29T11:00:00Z', error: 'fetch failed' } }, 'localhost:8000'), /^localhost:8000 could not be asked since .*: shown as it said on /);
    assert.match(checkedNote(s, { signed_in: false }), /sign in to check again/);
    assert.match(sentHtml(s, { builds: { signed_in: true, failed: { at: '2026-11-29T11:00:00Z' } } }), /sent-checked/);
});

test('a row of the list: the state and Copy link only; nothing from the site drawn as HTML', () => {
    const row = sentHtml(sent(build({ state: 'published', share: { url: 'http://localhost:8000/s/xyz', audience: 'anyone' } })), { place: 'row' });
    assert.match(text(row), /^Published Copy link$/);
    assert.doesNotMatch(row, /sent-open|sent-edit/);
    const evil = '"><img src=x onerror=alert(1)>';
    const html = sentHtml(sent(build({ state: 'published', space: { team: 't', name: evil }, url: evil, share: { url: evil, audience: 'team' } })));
    assert.doesNotMatch(html, /<img/);
});
