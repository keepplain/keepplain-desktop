// The session viewer's code and the styles of its turns are the site's (keepplain.com's resources/js/lib/transcriptHtml.ts),
// written into src/renderer/lib/site/ by `npm run desktop:sync` in the site's repository, so a session reads the same
// in the app as on /transcript. An edit made here would be lost at the next sync, or a sync would quietly undo it: each
// file carries the sha256 of what is below its header, and this test fails when they no longer match. Change the
// site's file and sync again instead.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/** Line endings do not count: git may check the app out with CRLF on Windows. */
const digest = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('lib/site/transcript-html.js is the site\'s, as synced', () => {
    const text = read('../src/renderer/lib/site/transcript-html.js');
    const header = text.match(/^(?:\/\/.*\n)*?\/\/ sha256:([0-9a-f]{64})\n\n/);
    assert.ok(header, 'transcript-html.js has no hash: it was not written by npm run desktop:sync');
    assert.equal(digest(text.slice(header[0].length)), header[1], 'transcript-html.js was edited here: change the site\'s transcriptHtml.ts and run npm run desktop:sync there');
});

test('lib/site/transcript.css is the site\'s, as synced', () => {
    const text = read('../src/renderer/lib/site/transcript.css');
    const header = text.match(/^\/\*[^]*?\* sha256:([0-9a-f]{64})\n[^]*?\*\/\n/);
    assert.ok(header, 'transcript.css has no hash: it was not written by npm run desktop:sync');
    assert.equal(digest(text.slice(header[0].length)), header[1], 'transcript.css was edited here: change TRANSCRIPT_TURNS_CSS on the site and run npm run desktop:sync there');
});

test('the Session screen draws turns with the synced code and styles, not a copy of its own', () => {
    const screen = read('../src/renderer/screens/session.js');
    assert.match(screen, /from '\.\.\/lib\/site\/transcript-html\.js'/);
    assert.match(screen, /import '\.\.\/lib\/site\/transcript\.css'/);
});
