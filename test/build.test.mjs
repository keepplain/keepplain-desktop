// The window's page as scripts/build-renderer.mjs builds it: everything src/renderer/app.js imports bundles without a
// warning, nothing in it needs what the page's CSP forbids, and the installer carries the built page, not its sources
// or source maps.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the page bundles without errors or warnings, and needs no eval', async () => {
    const result = await esbuild.build({
        entryPoints: [join(HERE, 'src', 'renderer', 'app.js')],
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: 'es2023',
        loader: { '.woff2': 'file' },
        outdir: join(HERE, 'out-test', 'renderer'),
        write: false,
        logLevel: 'silent',
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
    const js = result.outputFiles.find((f) => f.path.endsWith('app.js')).text;
    assert.doesNotMatch(js, /\beval\(|new Function\(/);
    // Every screen made it in: each registers itself.
    for (const id of ['welcome', 'home', 'memory', 'memory-record', 'rules', 'sessions', 'tasks', 'task', 'search', 'stats', 'session', 'confirm', 'blame', 'limits', 'storage', 'settings']) assert.match(js, new RegExp(`id: "${id}"`), id);
    assert.ok(result.outputFiles.some((f) => f.path.endsWith('app.css')), 'the styles are bundled too');
});

test('the page\'s CSP stays strict: its own files only, no inline script or style, no eval', () => {
    const html = readFileSync(join(HERE, 'src', 'renderer', 'index.html'), 'utf8');
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.equal(csp, "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'");
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline script');
    assert.doesNotMatch(html, /\sstyle=/, 'no inline style');
});

test('the fonts: Geist and Geist Mono 1.9.2 from this folder, Latin and Cyrillic, every weight the interface uses, their license beside them', () => {
    const fonts = join(HERE, 'src', 'renderer', 'fonts');
    // The package geist@1.9.2 (registry.npmjs.org/geist/-/geist-1.9.2.tgz), its dist/fonts files as they are.
    const sha = (f) => createHash('sha256').update(readFileSync(join(fonts, f))).digest('hex');
    assert.equal(sha('Geist-Variable.woff2'), '3626eba547294501c8a4d662c7d9ea3b49734409a4c5a1ccf12fa86429b1687e');
    assert.equal(sha('GeistMono-Variable.woff2'), '5d93ee62680bbec1abc5405c2658311f9396f6f9a821ef8551ec463887e600d4');
    assert.match(readFileSync(join(fonts, 'LICENSE-Geist.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
    assert.deepEqual(readdirSync(fonts).sort(), ['Geist-Variable.woff2', 'GeistMono-Variable.woff2', 'LICENSE-Geist.txt'], 'no other font left');
    const css = readFileSync(join(HERE, 'src', 'renderer', 'style.css'), 'utf8');
    const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => m[1]);
    assert.equal(faces.length, 2);
    for (const [family, file] of [['Geist Sans', 'Geist-Variable.woff2'], ['Geist Mono', 'GeistMono-Variable.woff2']]) {
        const face = faces.find((f) => f.includes(`'${family}'`));
        assert.match(face, /font-weight: 100 900;/, `${family}: its range said`);
        assert.match(face, new RegExp(`url\\('fonts/${file}'\\)`));
    }
    // Every weight the styles ask for is in the range.
    const all = [...css.matchAll(/font-weight:\s*(\d+)|font:\s*(\d{3})\s/g)].map((m) => Number(m[1] ?? m[2]));
    for (const w of all) assert.ok(w >= 100 && w <= 900, String(w));
});

test('the installer carries the built page and the main process, not the renderer\'s sources or maps', () => {
    const { main, build } = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
    assert.equal(main, 'main.mjs');
    assert.ok(build.files.includes('dist/renderer/**'));
    assert.ok(build.files.includes('!dist/renderer/**/*.map'));
    assert.ok(build.files.includes('src/main/**'));
    assert.ok(!build.files.some((f) => f === 'src/**' || f.startsWith('src/renderer')), 'the sources stay out');
    assert.match(readFileSync(join(HERE, 'main.mjs'), 'utf8'), /join\(HERE, 'dist', 'renderer', 'index\.html'\)/);
});
