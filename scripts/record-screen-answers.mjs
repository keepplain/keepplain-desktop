#!/usr/bin/env node
/**
 * The answers the screen tests are given (test/fixtures/screens/typical.json), taken from a real program over a real
 * index, then made up in every word that could be someone's: the shape and the numbers stay the program's, the text is
 * invented (test/dom/made-up.mjs). Only reads are asked: nothing of the index, the memory or the agents is changed.
 *
 *   node scripts/record-screen-answers.mjs --program <keepplain(.exe)> [--raw <folder>] [--keep-raw]
 *
 * Run it in the environment of a sandbox, never the person's own: KEEPPLAIN_HOME (the index and memory to read), HOME
 * and USERPROFILE, CLAUDE_CONFIG_DIR and the other agents' folders, KEEPPLAIN_URL (a site that does not answer is fine:
 * what needs it is recorded as its failure). The raw answers go to --raw (the system's temp folder by default) and are
 * deleted at the end unless --keep-raw: they hold the sessions' own words.
 *
 * Afterwards: `node --test test/screens/*.test.mjs` with the new answers, and the check of what stayed (printed at the
 * end: the names, folders, ids and the person's words of the raw answers, found on this computer as it runs and looked
 * for in the made-up ones; zero found, or the run fails). --show-left prints what stayed, to this terminal only.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { basename } from 'node:path';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi, SERVE_METHODS } from '../src/main/api.mjs';
import { runCli } from '../src/main/cli.mjs';
import { createServeClient } from '../src/main/serve.mjs';
import { createMadeUp, leftovers, secretsOf } from '../test/dom/made-up.mjs';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : null;
};
const OUT = arg('out') ?? join(HERE, 'test', 'fixtures', 'screens', 'typical.json');
const program = arg('program');
if (!program) throw new Error('Give the program: --program <keepplain>.');
if (!process.env.KEEPPLAIN_HOME || process.env.KEEPPLAIN_HOME === join(homedir(), '.keepplain')) throw new Error('KEEPPLAIN_HOME must be a sandbox’s, not the person’s own.');
const raw = arg('raw') ?? mkdtempSync(join(tmpdir(), 'kp-answers-'));
mkdirSync(raw, { recursive: true });

// As the app's window starts it, not as an agent's shell: an agent's variables would make the program refuse decisions.
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_|CODEX_THREAD|CODEX_SESSION|ELECTRON_RUN_AS_NODE)/.test(k)) delete env[k];
const home = process.env.USERPROFILE || process.env.HOME || homedir();
const serve = createServeClient({ start: async () => ({ program, args: ['serve', '--stdio'], env, cwd: home }) });
const api = createApi({
    run: (args, options = {}) => runCli(program, args, { env, cwd: home, ...options }),
    serve: (m, p, o) => serve.request(m, p, o),
    // As main.mjs lists a project's files: git ls-files, only read.
    git: (args, { cwd, timeoutMs }) =>
        new Promise((resolve) => {
            if (!existsSync(cwd)) return resolve({ ok: false, error: 'The project’s folder is not on this computer.' });
            execFile('git', args, { cwd, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true, encoding: 'utf8', env }, (error, stdout, stderr) => resolve(error ? { ok: false, error: String(stderr || error.message).trim().split('\n')[0] } : { ok: true, stdout }));
        }),
});

/** method → its answer as the app gets it ({ok, result} or {ok: false, error, code}). */
// When they were taken: the screen tests' clock (test/dom/answers.mjs, recordedAt), so "2 hours ago" and "the last 30
// days" are of the same day as the answers.
const answers = { recorded: { ok: true, result: { at: new Date().toISOString() } } };
async function ask(name, method, params = {}) {
    const r = SERVE_METHODS[method] ? await api.serve({ method, params }) : await api[method](params, () => {});
    answers[name] = r.ok ? { ok: true, result: r.result } : { ok: false, error: r.error, code: r.code ?? null };
    console.log(`${r.ok ? 'ok  ' : 'fail'} ${name}${r.ok ? '' : `: ${r.error}`}`);

    return r.ok ? r.result : null;
}

// The app's commands (the account and the plan limits); the site does not answer in a sandbox.
await ask('status', 'status');
await ask('whoami', 'whoami');
await ask('limitsStatus', 'limitsStatus');
await ask('limitsFit', 'limitsFit');
// The agents' own recent sessions, read from their folders (the list while there is no index).
await ask('sessions', 'sessions');
// The program.
await ask('serve.hello', 'serve.hello', { app: '0.4.0' });
await ask('index.status', 'index.status');
await ask('memory.counts', 'memory.counts');
await ask('memory.inbox', 'memory.inbox');
await ask('memory.projects', 'memory.projects');
await ask('memory.settings', 'memory.settings');
const records = await ask('memory.list', 'memory.list', { limit: 30 });
const record = records?.records?.find((r) => r.status === 'active') ?? records?.records?.[0];
if (record) await ask('memory.get', 'memory.get', { id: record.id });
await ask('sessions.projects', 'sessions.projects');
// Home's flat list (newest first), and the Sessions screen's: each session under the one that started it.
const list = await ask('sessions.list', 'sessions.list', { limit: 100 });
await ask('sessions.list:tree', 'sessions.list', { tree: true, limit: 100 });
// A session with turns, files and calls: the first of the list that has prompts and changed files.
const session = list?.sessions?.find((s) => (s.prompts ?? 0) >= 3 && (s.files_changed ?? 0) > 0) ?? list?.sessions?.[0];
if (session) {
    const id = session.id;
    await ask('sessions.get', 'sessions.get', { id });
    await ask('sessions.turns', 'sessions.turns', { id, limit: 40 });
    await ask('sessions.files', 'sessions.files', { id });
    await ask('sessions.calls', 'sessions.calls', { id });
    await ask('sessions.changes', 'sessions.changes', { id, limit: 20 });
    await ask('sessions.find', 'sessions.find', { id, query: 'test' });
}
const tasks = await ask('tasks.list', 'tasks.list', { limit: 50 });
const task = tasks?.tasks?.[0];
if (task) await ask('tasks.get', 'tasks.get', { id: task.id });
await ask('tasks.doubts', 'tasks.doubts');
await ask('search.query', 'search.query', { query: 'test', limit: 10 });
const recent = await ask('changes.recent', 'changes.recent', { limit: 30 });
// Blame of a file agents changed lately that is on this computer, and the files of its project.
const file = recent?.files?.find((f) => f.file);
if (file) {
    if (file.project?.root) await ask('projectFiles', 'projectFiles', { root: file.project.root });
    const blamed = await ask('blame.file', 'blame.file', { file: file.file });
    if (blamed) {
        await ask('blame.edits', 'blame.edits', { ticket: blamed.ticket });
        await ask('blame.history', 'blame.history', { ticket: blamed.ticket, from: 1, to: Math.min(5, blamed.lines.length), limit: 10 });
    }
}
await ask('storage.usage', 'storage.usage');
await ask('storage.keep', 'storage.keep');
await ask('usage.preview', 'usage.preview');
// Statistics as the screen first asks them: the last 30 days (stats-view.js usageParams), in this computer's zone.
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = new Date();
await ask('stats.usage', 'stats.usage', { tz, since: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29).toISOString() });
await ask('stats.prices', 'stats.prices');
await ask('usage.status', 'usage.status');
await ask('usage.sent', 'usage.sent');
await ask('builds.status', 'builds.status');
await ask('rules.status', 'rules.status');
await ask('privacy.check', 'privacy.check', { text: 'Write to me at someone@example.com' });
writeFileSync(join(raw, 'answers.json'), JSON.stringify(answers, null, 2));
// The made-up world lives only while this runs: what each word became is drawn at random and never written.
const made = createMadeUp().made(answers);
mkdirSync(dirname(OUT), { recursive: true });
const text = `${JSON.stringify(made, null, 1)}
`;
writeFileSync(OUT, text);
console.log(`
Written ${OUT}.`);

// What must not stay is found here, on this computer, not listed in the code: the user's and the computer's names, the
// home's folder, every part of the folders the raw answers name, their projects' names, every id, the person's words.
const secrets = secretsOf(answers, { extra: [userInfo().username, hostname(), basename(homedir()), basename(home)] });
const left = leftovers(made, secrets);
const found = [...left.names, ...left.ids, ...left.words];
console.log(`Looked for ${secrets.names.length} names, ${secrets.ids.length} ids and ${secrets.words.length} of the person's words: ${found.length ? `STILL THERE (${left.names.length} names, ${left.ids.length} ids, ${left.words.length} words)` : 'none found'}.`);
if (found.length && process.argv.includes('--show-left')) console.log(found.slice(0, 40).join(' | '));
let hidden = 0;
const PIECE = 20_000;
for (let i = 0; i < text.length; i += PIECE) {
    const r = await api.serve({ method: 'privacy.check', params: { text: text.slice(i, i + PIECE) } });
    if (!r.ok) throw new Error(`privacy.check: ${r.error}`);
    const n = (r.result.found?.length ?? 0) + (r.result.paths ?? 0) + (r.result.words ?? 0);
    if (n) console.log(`privacy.check at ${i}: ${JSON.stringify(r.result.found)} paths ${r.result.paths} words ${r.result.words}`);
    hidden += n;
}
console.log(`privacy.check over the made-up answers: ${hidden} found.`);
serve.stop?.();
if (hidden) found.push(`${hidden} found by privacy.check`);
if (!process.argv.includes('--keep-raw')) rmSync(raw, { recursive: true, force: true });
else console.log(`Raw answers kept in ${raw} (they hold the sessions’ own words).`);
process.exit(found.length ? 1 : 0);
