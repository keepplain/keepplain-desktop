#!/usr/bin/env node
/**
 * The answers of `keepplain limits fit --json` the Plan limits screen's tests are given
 * (test/fixtures/screens/limits-fits.json), one for each way a window comes out (fit.mjs analyze, 1.12.2026):
 *   answer     a real fit with one answer: the program over a copy of the limits' samples and the agent's transcripts;
 *   outside    the same samples with no transcripts: every step's work was elsewhere (a real answer too);
 *   ambiguous, unpriced, few
 *              the program's own synthetic weeks (its test/limits.test.mjs: elsewhereWeek at 0.65, the plan's week with
 *              its work by a model without a price, and a short one), run through its own fit.
 * Numbers and times only: no session, name or path is in a fit.
 *
 *   node scripts/record-limits-fits.mjs --program <keepplain(.exe)> --source <the plugin's folder> --claude <transcripts>
 *
 * Run it in the environment of a sandbox: KEEPPLAIN_HOME holds the copy of the samples (limits/), never the person's own.
 * --claude is the folder of Claude Code's transcripts the fit reads (read only).
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : null;
};
const [program, source, claude] = [arg('program'), arg('source'), arg('claude')];
if (!program || !source || !claude) throw new Error('Give --program <keepplain>, --source <the plugin’s folder> and --claude <transcripts>.');
if (!process.env.KEEPPLAIN_HOME || process.env.KEEPPLAIN_HOME === join(homedir(), '.keepplain')) throw new Error('KEEPPLAIN_HOME must be a sandbox’s, not the person’s own.');
const OUT = arg('out') ?? join(HERE, 'test', 'fixtures', 'screens', 'limits-fits.json');

/** The program's fit over the sandbox's samples, with $transcripts as Claude Code's folder. */
const fit = (transcripts) => JSON.parse(execFileSync(program, ['limits', 'fit', '--json'], { env: { ...process.env, CLAUDE_CONFIG_DIR: transcripts, KEEPPLAIN_NO_UPDATE_CHECK: '1' }, maxBuffer: 64 << 20, timeout: 300_000 }).toString());

const at = (p) => pathToFileURL(join(source, 'scripts', p)).href;
const { report } = await import(at('limits/fit.mjs'));
const { dollars, setPrices } = await import(at('limits/prices.mjs'));
const { PRICES } = await import(at('lib/prices.mjs'));
const { priceEntry } = await import(at('local/pricing.mjs'));
setPrices((model) => {
    const key = priceEntry(PRICES.models, model);
    return key === null ? null : { key, price: PRICES.models[key] };
});

/** test/limits.test.mjs's seeded generator. */
function random(seed) {
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
}

/** test/limits.test.mjs week(): Opus and Sonnet, the plan counting each kind's dollars by known weights. */
function week({ weights = { input: 0.25, write: 0.25, read: 0.125, output: 0.25 }, n = 4000, weekScale = 0.1 } = {}) {
    const next = random(42);
    const [rows, samples] = [[], []];
    let used = 0;
    let at = Date.parse('2026-11-02T08:00:00Z');
    const resetsW = Math.floor(at / 1000) + 7 * 86400;
    for (let i = 0; i < n; i++) {
        at += 20_000 + Math.floor(next() * 60_000);
        const model = next() < 0.7 ? 'claude-opus-5-5' : 'claude-sonnet-5-5';
        const r = { at, model, input: Math.floor(next() * 50), w5: Math.floor(next() * 8000), w1: 0, read: 20_000 + Math.floor(next() * 150_000), output: 100 + Math.floor(next() * 1500), fast: false };
        rows.push(r);
        const d = dollars(r);
        used += d.input * weights.input + d.write * weights.write + d.read * weights.read + d.output * weights.output;
        samples.push({ at: at + 300, s: 'abcd1234', h: null, w: [Math.min(100, Math.round(used * weekScale * 100) / 10), resetsW] });
    }

    return { rows, samples };
}

/** test/limits.test.mjs elsewhereWeek(): in $share of the steps the percent rose by use elsewhere. */
function elsewhereWeek(share, seed = 5) {
    const next = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const [rows, samples] = [[], []];
    let at = Date.parse('2026-11-02T08:00:00Z');
    const reset = Math.floor(at / 1000) + 7 * 86400;
    let used = 0;
    for (let step = 0; step < 90; step++) {
        if (next() < share) {
            at += 600_000;
            rows.push({ at, model: 'claude-opus-5-5', input: 10, w5: 0, w1: 0, read: 50_000 + Math.floor(next() * 100_000), output: 200, fast: false });
            used += 1;
            samples.push({ at: at + 300, s: 'abcd1234', h: null, w: [used, reset] });
            continue;
        }
        let d = 0;
        while (d < 25 * (0.9 + 0.2 * next())) {
            at += 30_000;
            const r = { at, model: 'claude-opus-5-5', input: 20, w5: 2000, w1: 0, read: 1_500_000, output: 1500, fast: false };
            rows.push(r);
            const x = dollars(r);
            d += x.input + x.write + x.read + x.output;
            samples.push({ at: at + 300, s: 'abcd1234', h: null, w: [used, reset] });
        }
        used += 1;
        samples.push({ at: at + 400, s: 'abcd1234', h: null, w: [used, reset] });
    }

    return { rows, samples };
}

const as = (r) => ({ ...r, agent: 'claude', plan: 'max_20x' });
const w = week();
const e = elsewhereWeek(0.65);
const short = week({ n: 200 });
const fits = {
    answer: fit(claude),
    outside: fit(mkdtempSync(join(tmpdir(), 'kp-no-transcripts-'))),
    ambiguous: as(report(e.samples, e.rows)),
    unpriced: as(report(w.samples, w.rows.map((r) => ({ ...r, model: 'claude-zzz-9' })))),
    few: as(report(short.samples, short.rows)),
};
for (const [k, v] of Object.entries(fits)) console.log(k, v.seven_day.enough ? 'answer' : v.seven_day.reason, `usable ${v.seven_day.usable}, steps ${v.seven_day.intervals}`);
writeFileSync(OUT, `${JSON.stringify(fits, null, 1)}\n`);
console.log(`Written: ${OUT}`);
