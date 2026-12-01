// Blame opened from an editor: the address keepplain://blame?file=<whole path, percent-encoded>[&line=<n>[&to=<n>]]
// (src/main/link.mjs), as the plugin's `keepplain blame --open file:line` hands it to the system. What is checked is what
// the requirement says: the address is read strictly (only blame, only file, line and to, each once; the path whole,
// the lines numbers) and its path given as it was meant (spaces, letters past ASCII, the drive's colon, a plus, E: and F:
// as they are); anything else is not an address of the app and opens nothing; a second start gives its address to the
// running app instead of opening a second window; the one the app was started with waits until the page can take it;
// the app registers as the address's handler only when installed; a long file opens at the part that holds the line.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createLinks, linkIn, parseLink } from '../src/main/link.mjs';
import { editorNote, partAt, partsOf } from '../src/renderer/blame.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const address = (file, line, to) => `keepplain://blame?file=${encodeURIComponent(file)}&line=${line}${to ? `&to=${to}` : ''}`;

test('an address of Blame: the path as it was meant, the line, the range', () => {
    // Spaces, letters past ASCII, the drive's colon: given back as they were.
    const file = 'F:\\dev\\мой проект\\src\\a b+c.ts';
    assert.deepEqual(parseLink(address(file, 12), 'win32'), { file, line: 12, to: 12 });
    assert.deepEqual(parseLink(address(file, 12, 20), 'win32'), { file, line: 12, to: 20 });
    // A plus is a plus (percent-encoding, not a form's), and forward slashes stay.
    assert.equal(parseLink('keepplain://blame?file=E:/dev/a+b.js&line=3', 'win32').file, 'E:/dev/a+b.js');
    // E:\dev and F:\dev are two places: neither is turned into the other here (blame.file finds the project of each).
    assert.equal(parseLink(address('E:\\dev\\coders.talk\\app\\X.php', 5), 'win32').file, 'E:\\dev\\coders.talk\\app\\X.php');
    assert.equal(parseLink(address('F:\\dev\\coders.talk\\app\\X.php', 5), 'win32').file, 'F:\\dev\\coders.talk\\app\\X.php');
    // The parameters in any order; "keepplain://blame/?…" too; the scheme in any case.
    assert.deepEqual(parseLink(`keepplain://blame/?line=7&file=${encodeURIComponent('/home/me/x y.py')}`, 'linux'), { file: '/home/me/x y.py', line: 7, to: 7 });
    assert.deepEqual(parseLink(`KEEPPLAIN://blame?file=${encodeURIComponent('/Users/me/ü.swift')}&line=1`, 'darwin'), { file: '/Users/me/ü.swift', line: 1, to: 1 });
    // No line (`keepplain blame --open <file>`, an editor's empty macros): the file alone. A range with no start is not.
    assert.deepEqual(parseLink(`keepplain://blame?file=${encodeURIComponent(file)}`, 'win32'), { file, line: null, to: null });
    assert.equal(parseLink(`keepplain://blame?file=${encodeURIComponent(file)}&to=5`, 'win32'), null);
    assert.equal(parseLink(`keepplain://blame?file=${encodeURIComponent(file)}&line=`, 'win32'), null);
    // The screen: with no line, Blame on the file with nothing picked and no panel; with one, its lines; each said to
    // come from the editor.
    const link = readFileSync(join(HERE, '..', 'src', 'renderer', 'blame-link.js'), 'utf8');
    assert.match(link, /openBlame\(link\.file, link\.line \? \{ goto: \{ from: link\.line, to: link\.to \?\? link\.line \}, editor \} : \{ editor \}\)/);
    assert.match(link, /if \(link\?\.refused\) return openBlame\(null, \{ editor: \{ refused: true \} \}\);/);
});

test('the bar of an address from an editor: where it opened, a line the file does not have, an address not read', () => {
    assert.deepEqual(editorNote(null), null);
    assert.deepEqual(editorNote({ line: 65, to: 65 }, 900), { kind: 'info', text: 'Opened from your editor at line 65.' });
    assert.deepEqual(editorNote({ line: 40, to: 52 }, 900), { kind: 'info', text: 'Opened from your editor at lines 40–52.' });
    assert.deepEqual(editorNote({ line: null, to: null }, 900), { kind: 'info', text: 'Opened from your editor.' });
    assert.deepEqual(editorNote({ line: 999999, to: 999999 }, 121), { kind: 'warn', text: 'Your editor asked for line 999,999, but the file has 121 lines: it is shown from the start.' });
    assert.deepEqual(editorNote({ refused: true }), { kind: 'warn', text: 'Your editor sent an address KeepPlain could not read: nothing was opened from it.' });
    // Shown above the code, on the empty page and on a file that could not be blamed too.
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'blame.js'), 'utf8');
    assert.match(screen, /let out = editorBarHtml\(\);/);
    assert.match(screen, /<div class="page">\$\{editorBarHtml\(\)\}<div data-keep="bl-pick">/);
    assert.match(screen, /\$\{headHtml\(\)\}\$\{editorBarHtml\(\)\}\$\{failedHtml\(\)\}/);
});

test('anything else is not an address of the app: nothing is opened from it', () => {
    const ok = address('C:\\x\\a.js', 3);
    assert.ok(parseLink(ok, 'win32'));
    const bad = [
        // another action, another scheme, a fragment, nothing at all
        'keepplain://open?file=C%3A%5Cx%5Ca.js&line=3', 'keepplain://run?cmd=calc', 'keepplain://blame', 'keepplain://blame?', `${ok}#x`,
        'https://keepplain.com/blame?file=C%3A%5Cx%5Ca.js&line=3', 'javascript:alert(1)', '', ' ', null, undefined, 42, {},
        // a parameter not known, given twice, without a value
        `${ok}&run=calc`, `${ok}&line=4`, `${ok}&file=C%3A%5Cy.js`, `${ok}&to`, 'keepplain://blame?file&line=3',
        // the line not a number, none, zero, negative, a fraction, too big; a range backwards
        address('C:\\x\\a.js', 'abc'), address('C:\\x\\a.js', '0'), address('C:\\x\\a.js', '-1'), address('C:\\x\\a.js', '1.5'), address('C:\\x\\a.js', '12a'),
        address('C:\\x\\a.js', '99999999'), address('C:\\x\\a.js', 'abc', 5), address('C:\\x\\a.js', '0', 5), `keepplain://blame?file=${encodeURIComponent('C:\\x\\a.js')}&to=5`, address('C:\\x\\a.js', 9, 3), address('C:\\x\\a.js', 3, 'x'),
        // the path not whole, a share, a control character, broken percent-encoding, too long
        address('a.js', 1), address('..\\..\\a.js', 1), address('\\\\server\\share\\a.js', 1), address('C:a.js', 1), address('C:\\x\\a\u0000.js', 1), address('C:\\x\\a\n.js', 1),
        'keepplain://blame?file=C%3A%5C%E0%A4&line=1', `keepplain://blame?file=C:\\${'a'.repeat(1001)}&line=1`, `keepplain://blame?file=C:\\a.js&line=1&to=2${'&'.repeat(5000)}`,
    ];
    for (const text of bad) assert.equal(parseLink(text, 'win32'), null, `not an address: ${String(text).slice(0, 80)}`);
    // Whose paths are whole: a drive on Windows, the root elsewhere.
    assert.equal(parseLink(address('/home/me/a.js', 1), 'win32'), null);
    assert.equal(parseLink(address('C:\\x\\a.js', 1), 'linux'), null);
});

test('a second start gives its address to the running app; the one it was started with waits for the page', () => {
    // The address among a command line's arguments, Chromium's switches around it.
    assert.equal(linkIn(['C:\\KeepPlain\\KeepPlain.exe', '--allow-file-access-from-files', 'keepplain://blame?file=C%3A%5Ca.js&line=2']), 'keepplain://blame?file=C%3A%5Ca.js&line=2');
    assert.equal(linkIn(['KeepPlain.exe', '--inspect']), null);
    assert.equal(linkIn(null), null);

    const sent = [];
    const links = createLinks({ send: (l) => sent.push(l), platform: 'win32' });
    // Before the page is ready: kept, the last one the person clicked wins; nothing sent yet.
    assert.equal(links.take(['KeepPlain.exe', address('C:\\x\\a.js', 3)]), true);
    assert.equal(links.take(address('C:\\x\\b.js', 8, 9)), true);
    // A start with no address at all, or something that is not a keepplain: address: nothing, the address kept stays.
    assert.equal(links.take(['KeepPlain.exe']), false);
    assert.equal(links.take('https://keepplain.com/blame?file=C%3A%5Ca.js&line=1'), false);
    assert.equal(links.take(['KeepPlain.exe', 'C:\\x\\a.js']), false);
    assert.deepEqual(links.peek(), { file: 'C:\\x\\b.js', line: 8, to: 9 });
    // A keepplain: address not read: the last click, said as refused (nothing of it passed on).
    assert.equal(links.take(['KeepPlain.exe', 'keepplain://run?cmd=calc']), false);
    assert.deepEqual(links.peek(), { refused: true });
    assert.equal(links.take(address('C:\\x\\b.js', 8, 9)), true);
    assert.deepEqual(sent, []);
    assert.deepEqual(links.ready(), { file: 'C:\\x\\b.js', line: 8, to: 9 });
    // Given once.
    assert.equal(links.ready(), null);
    // From then on, each one as it comes: one not read too, as refused.
    links.take(['KeepPlain.exe', address('C:\\x\\c.js', 1)]);
    links.take('keepplain://blame?file=relative.js&line=1');
    links.take(['KeepPlain.exe', '--flag']);
    assert.deepEqual(sent, [{ file: 'C:\\x\\c.js', line: 1, to: 1 }, { refused: true }]);
});

test('H3: an address that comes while the welcome is open (a second start) is told to wait as it comes, not met with nothing', () => {
    const waited = [];
    const sent = [];
    const links = createLinks({ send: (l) => sent.push(l), wait: (l) => waited.push(l), platform: 'win32' });
    links.take(['KeepPlain.exe', address('C:\\x\\a.js', 3)]);
    links.take('keepplain://run?cmd=calc');
    assert.deepEqual(waited, [{ file: 'C:\\x\\a.js', line: 3, to: 3 }, { refused: true }]);
    links.ready();
    links.take(address('C:\\x\\b.js', 1));
    assert.equal(waited.length, 2, 'once the page takes them, they are sent, not told to wait');
    assert.equal(sent.length, 1);
    // The main process says it to the page; the welcome says it, from the first and from each one after.
    const main = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
    assert.match(main, /wait: \(link\) => \{\s*broadcast\('ct:linkWaits', link\);\s*toFront\(\);/);
    assert.match(readFileSync(new URL('../preload.cjs', import.meta.url), 'utf8'), /onLinkWaits\(cb\) \{\s*linkWaitListeners\.add\(cb\);/);
    const app = readFileSync(new URL('../src/renderer/app.js', import.meta.url), 'utf8');
    assert.match(app, /sayLinkWaits\(\);\s*\/\/[^\n]*\n\s*window\.ct\.onLinkWaits\?\.\(\(link\) => sayLinkWaits\(link\)\);/);
});

test('one app: a second start hands over its command line and quits; the window comes forward; macOS sends its own', () => {
    const main = readFileSync(join(HERE, '..', 'main.mjs'), 'utf8');
    assert.match(main, /if \(!app\.requestSingleInstanceLock\(\)\) app\.quit\(\);/);
    assert.match(main, /app\.on\('second-instance', \(_event, argv\) => \{\s*links\.take\(argv\);\s*toFront\(\);/);
    assert.match(main, /app\.on\('open-url', \(event, url\) => \{\s*event\.preventDefault\(\);\s*links\.take\(url\);/);
    // The cold start's own command line.
    assert.match(main, /links\.take\(process\.argv\);/);
    // The page asks for the one kept (linkReady) and is sent the rest (ct:link), only once past the welcome.
    assert.match(main, /if \(method === 'linkReady'\) return links\.ready\(\);/);
    assert.match(main, /broadcast\('ct:link', link\);/);
    const app = readFileSync(join(HERE, '..', 'src', 'renderer', 'app.js'), 'utf8');
    assert.match(app, /startLocal\(\);\s*takeLinks\(call\);\s*return;/);
    // On the welcome: what waits is said; it opens at the welcome's end (both ways out of it).
    assert.match(main, /if \(method === 'linkPeek'\) return links\.peek\(\);/);
    assert.match(app, /go\('welcome'\);[^]*?\n\s*sayLinkWaits\(\);/);
    const welcome = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'welcome.js'), 'utf8');
    assert.equal((welcome.match(/go\('home'\);\s*(?:\/\/[^\n]*\n\s*)?takeLinks\(call\);/g) ?? []).length, 2);
});

test('the app registers as the handler of keepplain:// only when installed, never a copy run while developing', () => {
    const main = readFileSync(join(HERE, '..', 'main.mjs'), 'utf8');
    const calls = main.match(/setAsDefaultProtocolClient\([^)]*\)/g) ?? [];
    assert.equal(calls.length, 1);
    assert.match(main, /if \(app\.isPackaged && !app\.isDefaultProtocolClient\(SCHEME\)\) app\.setAsDefaultProtocolClient\(SCHEME\);/);
    // macOS's Info.plist and Linux's desktop entry get it from the build.
    const pkg = JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8'));
    assert.deepEqual(pkg.build.protocols, [{ name: 'KeepPlain', schemes: ['keepplain'] }]);
});

test('a long file opens at the part that holds the line', () => {
    assert.deepEqual(partAt(1, 12_000, 5000), { from: 1, to: 5000 });
    assert.deepEqual(partAt(5000, 12_000, 5000), { from: 1, to: 5000 });
    assert.deepEqual(partAt(5001, 12_000, 5000), { from: 5001, to: 10_000 });
    assert.deepEqual(partAt(11_999, 12_000, 5000), { from: 10_001, to: 12_000 });
    // A line past the end: the last part.
    assert.deepEqual(partAt(99_999, 12_000, 5000), { from: 10_001, to: 12_000 });
    // Every part a button (composer.lock, 12,795 lines: the third was out of reach), each as much as the program blames
    // at a time: the words ("up to 10,000") and the buttons agree.
    assert.deepEqual(partsOf(12_795, 10_000), [{ from: 1, to: 10_000 }, { from: 10_001, to: 12_795 }]);
    assert.deepEqual(partsOf(25_000, 10_000).map((p) => p.to), [10_000, 20_000, 25_000]);
    const screen = readFileSync(join(HERE, '..', 'src', 'renderer', 'screens', 'blame.js'), 'utf8');
    assert.match(screen, /const MAX_LINES = 10_000;/);
    assert.match(screen, /const PART = MAX_LINES;/);
    assert.match(screen, /partsOf\(lines, PART\)\.map\(/);
});
