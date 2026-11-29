// The window's page as scripts/build-renderer.mjs builds it: everything src/renderer/app.js imports bundles without a
// warning, nothing in it needs what the page's CSP forbids, and the installer carries the built page, not its sources
// or source maps.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
    for (const id of ['welcome', 'home', 'memory', 'memory-record', 'sessions', 'tasks', 'task', 'search', 'stats', 'session', 'confirm', 'blame', 'limits', 'storage', 'settings']) assert.match(js, new RegExp(`id: "${id}"`), id);
    assert.ok(result.outputFiles.some((f) => f.path.endsWith('app.css')), 'the styles are bundled too');
});

test('the page\'s CSP stays strict: its own files only, no inline script or style, no eval', () => {
    const html = readFileSync(join(HERE, 'src', 'renderer', 'index.html'), 'utf8');
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.equal(csp, "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'");
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline script');
    assert.doesNotMatch(html, /\sstyle=/, 'no inline style');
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
