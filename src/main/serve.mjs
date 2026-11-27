/**
 * The one long-lived `keepplain serve --stdio` the app keeps for the screens of this computer's data (memory, search,
 * sessions…): starting keepplain for every request costs a second, and a search as you type cannot wait that long. No
 * Electron here: the tests drive this with a stand-in program under Node.
 *
 * JSON-RPC 2.0 over the child's stdin and stdout, one message a line, no port. A request gets its own id and the answer
 * with that id, or an error after its timeout; messages from the program without an id are notifications, handed to
 * onNotification. Lines that are not JSON (a warning printed through) are left out.
 *
 * The program starts on the first request and stays. When it stops, the requests in flight fail and the next request
 * starts it again; when it keeps stopping (maxCrashes within crashWindowMs) it is left alone for cooldownMs, so a broken
 * program does not turn into a loop of restarts. A keepplain from before `serve` says "Unknown command" and stops: that
 * is its own error (code old_program), asking for an update.
 */
import { spawn } from 'node:child_process';

/** What a failed request says: code is one of the names below, or the program's own JSON-RPC error code (a number). */
export class ServeError extends Error {
    constructor(code, message, details = null) {
        super(message);
        this.code = code;
        this.details = details;
    }
}

export const SERVE_ERRORS = {
    /** keepplain has no `serve`: a release from before it. */
    OLD: 'old_program',
    /** No answer within the request's time. */
    TIMEOUT: 'timeout',
    /** The program stopped (or could not start) before it answered. */
    STOPPED: 'stopped',
    /** The program stopped too often lately and is left alone for a while; or the app is quitting. */
    UNAVAILABLE: 'unavailable',
};

const OLD_PROGRAM = /Unknown command "serve"/;
const STDERR_KEPT = 16_000;

/** The lines of a stream, cut at each newline as they come; one long line (a session of thousands of turns) is joined once. */
export class Lines {
    constructor(onLine) {
        this.onLine = onLine;
        this.parts = [];
    }

    push(chunk) {
        let start = 0;
        let end;
        while ((end = chunk.indexOf('\n', start)) !== -1) {
            this.parts.push(chunk.slice(start, end));
            const line = this.parts.join('');
            this.parts = [];
            start = end + 1;
            this.onLine(line.endsWith('\r') ? line.slice(0, -1) : line);
        }
        if (start < chunk.length) this.parts.push(chunk.slice(start));
    }

    end() {
        if (this.parts.length) this.onLine(this.parts.join(''));
        this.parts = [];
    }
}

const lastLine = (text) => text.trim().split('\n').at(-1)?.trim() ?? '';

/**
 * @param {object} deps
 * @param {() => Promise<{program: string, args: string[], env?: object, cwd?: string}>|object} deps.start  what to run
 *        (it may throw: keepplain could not be found); args include `serve --stdio`
 * @param {number} [deps.timeoutMs]  a request's time unless it asks for another
 * @param {(message: {method: string, params?: any}) => void} [deps.onNotification]
 */
export function createServeClient({ start, timeoutMs = 30_000, maxCrashes = 3, crashWindowMs = 60_000, cooldownMs = 30_000, onNotification = null, now = Date.now }) {
    /** The running program: {child, pending: Map(id → {resolve, reject, timer}), stderr, answered, exit: Promise}. */
    let proc = null;
    /** A program being started (start() may be async): the requests meanwhile wait for the same one. */
    let starting = null;
    let nextId = 0;
    /** When the program stopped by itself lately (ms), for the cooldown. */
    let crashes = [];
    /** Why the program is not started again until `until`: {error, until}. */
    let resting = null;
    let stopped = false;

    function finish(p, error) {
        for (const [, request] of p.pending) {
            clearTimeout(request.timer);
            request.reject(error);
        }
        p.pending.clear();
    }

    function onLine(p, line) {
        const text = line.trim();
        if (!text.startsWith('{')) return;
        let message;
        try {
            message = JSON.parse(text);
        } catch {
            return;
        }
        p.answered = true;
        if (message.id === undefined || message.id === null) {
            if (typeof message.method === 'string') onNotification?.({ method: message.method, params: message.params });
            return;
        }
        const request = p.pending.get(message.id);
        // An answer after its timeout, or to nothing asked: left out.
        if (!request) return;
        p.pending.delete(message.id);
        clearTimeout(request.timer);
        if (message.error) {
            const e = message.error;
            request.reject(new ServeError(typeof e.code === 'number' ? e.code : 'error', String(e.message ?? 'keepplain serve could not do that.'), e.data ?? null));
        } else request.resolve(message.result ?? null);
    }

    /** The program stopped: what it means for the requests in flight and for the next start. */
    function onExit(p, code, signal, spawnError) {
        if (proc === p) proc = null;
        p.ended = true;
        const asked = p.pending.size > 0;
        const stderr = p.stderr.trim();
        let error;
        if (spawnError) error = new ServeError(SERVE_ERRORS.STOPPED, `Could not start keepplain: ${spawnError.message}`);
        else if (!p.answered && OLD_PROGRAM.test(stderr)) {
            error = new ServeError(SERVE_ERRORS.OLD, 'This needs a newer KeepPlain: the keepplain program here has no "serve". Update KeepPlain (restart the app after it updates, or run keepplain update), then try again.');
        } else if (p.stopping) error = new ServeError(SERVE_ERRORS.UNAVAILABLE, 'KeepPlain is closing.');
        else error = new ServeError(SERVE_ERRORS.STOPPED, `keepplain serve stopped${signal ? ` (${signal})` : ` with code ${code}`}${lastLine(stderr) ? `: ${lastLine(stderr)}` : '.'}`, stderr || null);
        p.error = error;
        finish(p, error);
        p.resolveExit();
        // Closing, or a program that ended by itself with nothing asked of it: no reason to hold off the next start.
        if (p.stopping || (code === 0 && !asked)) return;

        // An old program stays old until KeepPlain updates: asked again only after the cooldown, never in a loop.
        if (error.code === SERVE_ERRORS.OLD) {
            resting = { error, until: now() + cooldownMs };
            return;
        }
        const at = now();
        crashes = [...crashes.filter((t) => at - t < crashWindowMs), at];
        if (crashes.length >= maxCrashes) {
            resting = {
                error: new ServeError(SERVE_ERRORS.UNAVAILABLE, `keepplain serve stopped ${crashes.length} times in a row; it is started again in ${Math.round(cooldownMs / 1000)} seconds.${lastLine(stderr) ? ` Last: ${lastLine(stderr)}` : ''}`, stderr || null),
                until: at + cooldownMs,
            };
            crashes = [];
        }
    }

    async function launch() {
        const how = await start();
        const child = spawn(how.program, how.args ?? [], { env: how.env, cwd: how.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        const p = { child, pending: new Map(), stderr: '', answered: false, stopping: false, ended: false, error: null };
        p.exit = new Promise((resolve) => (p.resolveExit = resolve));
        let ended = false;
        const end = (code, signal, spawnError) => {
            if (ended) return;
            ended = true;
            lines.end();
            onExit(p, code, signal, spawnError);
        };
        const lines = new Lines((line) => onLine(p, line));
        child.stdout.setEncoding('utf8').on('data', (c) => lines.push(c));
        child.stderr.setEncoding('utf8').on('data', (c) => (p.stderr = (p.stderr + c).slice(-STDERR_KEPT)));
        // A write after the program stopped: its exit says what happened.
        child.stdin.on('error', () => {});
        child.on('error', (e) => end(null, null, e));
        child.on('close', (code, signal) => end(code, signal, null));

        return p;
    }

    async function running() {
        if (proc) return proc;
        if (starting) return starting;
        if (stopped) throw new ServeError(SERVE_ERRORS.UNAVAILABLE, 'KeepPlain is closing.');
        if (resting && now() < resting.until) throw resting.error;
        resting = null;
        starting = launch().then(
            (p) => {
                starting = null;
                // A start that failed at once (no such file) may have ended already: then nothing runs.
                if (!p.ended) proc = p;
                return p;
            },
            (e) => {
                starting = null;
                throw e instanceof ServeError ? e : new ServeError(SERVE_ERRORS.STOPPED, e.message);
            },
        );

        return starting;
    }

    return {
        /** The result of $method, or a ServeError. options.timeoutMs: this request's time (0: none). */
        async request(method, params = {}, options = {}) {
            const p = await running();
            const id = ++nextId;
            const wait = options.timeoutMs ?? timeoutMs;

            return new Promise((resolve, reject) => {
                if (p.ended) return reject(p.error);
                const timer = wait ? setTimeout(() => {
                    p.pending.delete(id);
                    reject(new ServeError(SERVE_ERRORS.TIMEOUT, `keepplain did not answer ${method} within ${Math.round(wait / 1000)} seconds.`));
                }, wait) : null;
                p.pending.set(id, { resolve, reject, timer });
                p.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
            });
        },

        /** Whether a program runs now. */
        running: () => Boolean(proc),

        /**
         * The app quits: no more starts; the program's stdin closes so it can end its work, and it is killed after
         * graceMs if it has not. Resolves once it is gone.
         */
        async stop(graceMs = 2_000) {
            stopped = true;
            const p = proc ?? (starting ? await starting.catch(() => null) : null);
            if (!p || p.ended) return;
            p.stopping = true;
            p.child.stdin.end();
            const kill = setTimeout(() => p.child.kill(), graceMs);
            await p.exit;
            clearTimeout(kill);
        },
    };
}
