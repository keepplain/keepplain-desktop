#!/usr/bin/env node
/**
 * The window's page, built: src/renderer/app.js and everything it imports in one app.js, the styles it imports in one
 * app.css with the fonts beside it, and index.html, into dist/renderer, which main.mjs loads and the installer carries.
 * The code stays plain JavaScript and stays readable (not minified); a .map beside each file is for the developer tools
 * and is left out of the installer (build.files in package.json). The page's CSP (index.html) allows scripts and styles
 * from these files only: nothing here may need eval or inline styles.
 *
 *   node scripts/build-renderer.mjs            build once
 *   node scripts/build-renderer.mjs --watch    build again on every change (reload the window with Ctrl+R / Cmd+R)
 */
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(HERE, 'src', 'renderer');
export const OUT = join(HERE, 'dist', 'renderer');
const watch = process.argv.includes('--watch');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'fonts'), { recursive: true });
copyFileSync(join(SRC, 'index.html'), join(OUT, 'index.html'));
copyFileSync(join(SRC, 'fonts', 'LICENSE-Geist.txt'), join(OUT, 'fonts', 'LICENSE-Geist.txt'));

const options = {
    entryPoints: { app: join(SRC, 'app.js') },
    outdir: OUT,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    // Electron 44's Chromium runs all of it as written.
    target: 'es2023',
    charset: 'utf8',
    sourcemap: 'linked',
    loader: { '.woff2': 'file' },
    assetNames: 'fonts/[name]',
    logLevel: 'warning',
};

if (watch) {
    const context = await esbuild.context({ ...options, logLevel: 'info' });
    await context.watch();
    console.log(`Watching src/renderer: dist/renderer is built again on every change.`);
} else {
    const result = await esbuild.build({ ...options, metafile: true });
    const files = Object.keys(result.metafile.outputs).filter((f) => !f.endsWith('.map'));
    console.log(`Built dist/renderer: ${files.length + 2} files.`);
}
