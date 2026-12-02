/**
 * KeepPlain for macOS and Windows: one window over the keepplain CLI (src/main/cli.mjs runs it, src/main/api.mjs
 * says what the window may ask of it). The window has no Node and no network of its own: it asks through the preload
 * (preload.cjs), and only for the methods api.mjs has. Links open in the person's browser, and only the site's.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, session, shell } from 'electron';
import electronUpdater from 'electron-updater';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApi } from './src/main/api.mjs';
import { SCHEME, createLinks } from './src/main/link.mjs';
import { CLI_NAME, cliEnv, ensureCli, runCli } from './src/main/cli.mjs';
import { withSystemProxy } from './src/main/proxy.mjs';
import { WINDOW_BACKGROUND, blameOpened, cloudAnswer, resumeFirst, setResumeFirst, theme, themeAtStart, usageAnswer } from './src/main/prefs.mjs';
import { createServeClient } from './src/main/serve.mjs';
import { findInPath, isAppLink, launchPlan, resumeWay } from './src/main/resume.mjs';
import { createUpdater } from './src/main/updater.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// The page as scripts/build-renderer.mjs builds it from src/renderer (npm start and npm run dist build it first).
const PAGE = join(HERE, 'dist', 'renderer', 'index.html');
const PAGE_URL = pathToFileURL(PAGE).href;

// A separate settings folder, for trying the app beside the installed one (and for its UI checks).
if (process.env.KEEPPLAIN_APP_DATA) app.setPath('userData', process.env.KEEPPLAIN_APP_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

/** The app's own settings: the window's size, and the person's answer to the cloud question (src/main/prefs.mjs). */
const settingsFile = () => join(app.getPath('userData'), 'settings.json');
function readSettings() {
    try {
        return JSON.parse(readFileSync(settingsFile(), 'utf8'));
    } catch {
        return {};
    }
}
function writeSettings(patch) {
    const next = { ...readSettings(), ...patch };
    mkdirSync(dirname(settingsFile()), { recursive: true });
    writeFileSync(settingsFile(), JSON.stringify(next, null, 2));

    return next;
}

/** The keepplain file inside the app: resources/bin in a build, the staged or built one while developing. */
function bundledCli() {
    if (app.isPackaged) return join(process.resourcesPath, 'bin', CLI_NAME);
    const os = { darwin: 'mac', win32: 'win' }[process.platform] ?? process.platform;
    const staged = join(HERE, 'resources', 'bin', `${os}-${process.arch}`, CLI_NAME);
    if (existsSync(staged)) return staged;
    const built = join(HERE, '..', 'dist', process.platform === 'win32' ? `keepplain-windows-${process.arch}.exe` : `keepplain-${process.platform}-${process.arch}`);

    return existsSync(built) ? built : null;
}

let cli = null;
let cliError = null;
let api = null;
/** The one `keepplain serve --stdio` (src/main/serve.mjs), started by the first request of a screen that needs it. */
let serve = null;
/** The site keepplain talks to, from its last status: the only one whose pages the app opens. */
let site = null;
/** The app's own updates (src/main/updater.mjs); the window hears of each change of state. */
const updater = createUpdater({
    app,
    net,
    autoUpdater: electronUpdater.autoUpdater,
    broadcast: (state) => broadcast('ct:update', state),
});

function start() {
    const env = cliEnv();
    try {
        cli = ensureCli({ bundled: bundledCli(), env });
    } catch (e) {
        cliError = e.message;
    }
    // The system's proxy, asked again for each command: a VPN client may have been switched on or off meanwhile.
    const proxied = () => withSystemProxy(env, process.env.KEEPPLAIN_URL || site || 'https://keepplain.com', (url) => session.defaultSession.resolveProxy(url));
    serve = createServeClient({
        start: async () => {
            if (!cli) throw new Error(cliError);
            return { program: cli.path, args: ['serve', '--stdio'], env: await proxied(), cwd: app.getPath('home') };
        },
        onNotification: (message) => broadcast('ct:serve', message),
    });
    api = createApi({
        run: async (args, options = {}) => {
            if (!cli) return { ok: false, result: null, events: [], error: cliError, details: null };
            // A session's folder may be gone (a removed worktree): keepplain finds the session by its id from anywhere.
            return runCli(cli.path, args, { env: await proxied(), ...options, cwd: options.cwd && existsSync(options.cwd) ? options.cwd : app.getPath('home') });
        },
        serve: (method, params, options) => serve.request(method, params, options),
        // Blame's list of a project's files (git ls-files): git as the person's PATH finds it, in that folder, only read.
        git: (args, { cwd, timeoutMs }) => new Promise((resolve) => {
            if (!existsSync(cwd)) return resolve({ ok: false, error: 'The project’s folder is not on this computer.' });
            execFile('git', args, { cwd, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true, encoding: 'utf8' }, (error, stdout, stderr) => {
                resolve(error ? { ok: false, error: String(stderr || error.message).trim().split('\n')[0] } : { ok: true, stdout });
            });
        }),
    });
}

/** A message to every window of the app. */
function broadcast(channel, data) {
    BrowserWindow.getAllWindows().forEach((w) => !w.webContents.isDestroyed() && w.webContents.send(channel, data));
}

/** The app's one window, once made. */
let mainWindow = null;

/** The window to the front: restored if minimized, shown, focused. */
function toFront() {
    const win = mainWindow;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}

/**
 * keepplain://blame?… (src/main/link.mjs): from an editor through the system, given to this app on a cold start (its
 * command line), to the running one by a second start (second-instance: Windows, Linux) or by macOS (open-url). The
 * page asks for one kept until it can take it (linkReady), and is sent the next as they come.
 */
const links = createLinks({
    send: (link) => {
        broadcast('ct:link', link);
        toFront();
    },
    // Not taken yet (the welcome is open): the page says that it waits, also when it comes by a second start.
    wait: (link) => {
        broadcast('ct:linkWaits', link);
        toFront();
    },
});
links.take(process.argv);
app.on('open-url', (event, url) => {
    event.preventDefault();
    links.take(url);
    toFront();
});

function createWindow() {
    const { bounds } = readSettings();
    const win = new BrowserWindow({
        width: bounds?.width ?? 1040,
        height: bounds?.height ?? 720,
        minWidth: 760,
        minHeight: 520,
        title: 'KeepPlain',
        // The page's own background in the theme set before it (themeAtStart), so the window does not flash while it loads.
        backgroundColor: WINDOW_BACKGROUND[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'],
        // macOS: the traffic lights sit on the page's sidebar, as in the system's own apps.
        ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 18 } } : {}),
        show: false,
        // Windows and Linux show it in the title bar and the taskbar; macOS takes the bundle's.
        ...(process.platform === 'darwin' ? {} : { icon: join(HERE, 'build', 'icon.png') }),
        webPreferences: {
            preload: join(HERE, 'preload.cjs'),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            spellcheck: false,
        },
    });
    win.once('ready-to-show', () => win.show());
    win.on('close', () => writeSettings({ bounds: win.getBounds() }));
    // The page is the app's own file and stays so: no navigation, no new windows.
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.loadFile(PAGE);

    return win;
}

/** Calls from the app's own page only. */
const fromPage = (event) => event.senderFrame?.url === PAGE_URL;

ipcMain.handle('ct', async (event, { method, params, token } = {}) => {
    if (!fromPage(event)) throw new Error('Not from the app.');
    const send = (data) => !event.sender.isDestroyed() && event.sender.send('ct:event', { token, data });

    // The first call finds or installs keepplain: the window is up by then and says it is starting.
    if (method === 'init') {
        if (!api) start();
        return { cli, cliError, app: app.getVersion(), platform: process.platform };
    }
    if (method === 'chooseFolder') {
        const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { title: 'The folder your agent sessions ran in', properties: ['openDirectory'] });
        if (r.canceled || !r.filePaths[0]) return null;
        return { folder: r.filePaths[0] };
    }
    if (method === 'chooseFile') {
        const folder = typeof params?.folder === 'string' && params.folder ? { defaultPath: params.folder } : {};
        const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { title: 'A file of a git repository', properties: ['openFile'], ...folder });
        if (r.canceled || !r.filePaths[0]) return null;
        return { file: r.filePaths[0] };
    }
    if (method === 'cloudAnswer' || method === 'setCloudAnswer') return cloudAnswer(method, params, { read: readSettings, write: writeSettings });
    if (method === 'usageAnswer' || method === 'setUsageAnswer') return usageAnswer(method, params, { read: readSettings, write: writeSettings });
    if (method === 'theme' || method === 'setTheme') return theme(method, params, { read: readSettings, write: writeSettings, nativeTheme });
    if (method === 'blameOpened' || method === 'setBlameOpened') return blameOpened(method, params, { read: readSettings, write: writeSettings, exists: existsSync });
    if (method === 'open') return openLink(params?.url);
    if (method === 'linkReady') return links.ready();
    if (method === 'linkPeek') return links.peek();
    if (method === 'updateState') return updater.state();
    if (method === 'checkUpdates') return updater.check();
    if (method === 'installUpdate') return updater.install();
    if (method === 'confirm') {
        const r = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
            type: 'warning',
            buttons: [String(params?.yes ?? 'OK'), 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            message: String(params?.message ?? ''),
            detail: String(params?.detail ?? ''),
        });
        return r.response === 0;
    }

    if (method === 'resumeWay') return wayToResume(params?.id);
    if (method === 'resume') return resumeSession(params?.id);
    if (method === 'resumeInApp') return resumeInApp(params?.id);

    if (!api || typeof api[method] !== 'function') throw new Error(`Unknown request ${method}.`);
    const r = await api[method](params ?? {}, send);
    if (method === 'status' && r.ok && r.result?.site) site = r.result.site;
    if (method === 'status' && r.ok && Array.isArray(r.result?.agents)) agentsFound = r.result.agents;

    return r;
});

/** The agents keepplain found, from its last status ({id, cli}): the programs a session is continued with. */
let agentsFound = null;

const isDir = (path) => {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
};

/**
 * How session $id goes on in its agent (src/main/resume.mjs): read here from the index and this computer, never taken
 * from the page; null when there is no way. The page sends only the id.
 */
async function wayToResume(id) {
    if (typeof id !== 'string' || !api) return null;
    const got = await api.serve({ method: 'sessions.get', params: { id } });
    if (!got.ok || !got.result?.session) return null;
    const head = got.result.session;
    // What the way rests on that does not change (agent, folder, who started it), for the press of its button: a
    // session just opened keeps keepplain serve busy reading its turns, and the press would wait behind them.
    const { agent, cwd, started_by, source_present, app_conversation, started_in } = head;
    heads.set(head.id, { id: head.id, agent, cwd, started_by, source_present, app_conversation, started_in });
    if (heads.size > 50) heads.delete(heads.keys().next().value);
    if (!agentsFound) {
        const status = await api.status();
        if (status.ok && Array.isArray(status.result?.agents)) agentsFound = status.result.agents;
    }

    return wayOf(head);
}

/** The way of a head, with this computer looked at now: folders, the agents' programs and apps, the kept order. */
const wayOf = (head) => resumeWay(head, agentsFound ?? [], {
    isDir,
    // The system's default app for the protocol (Windows: its registered handler; macOS: Launch Services). Its name is
    // not relied on, only that there is one: the agent's app is installed.
    hasHandler: (scheme) => Boolean(app.getApplicationNameForProtocol(`${scheme}//`)),
    first: resumeFirst(readSettings),
});

/** The heads wayToResume read lately, by id (at most 50). */
const heads = new Map();

/** The way of session $id for a press of its button: the head read again only if its way was never asked. */
async function wayForPress(id) {
    const known = typeof id === 'string' ? heads.get(id) : null;
    return known ? wayOf(known) : wayToResume(id);
}

/**
 * Its conversation in the agent's app, by the link resume.mjs makes: opened only if it is one of those (isAppLink), not
 * through openLink, which opens the site's pages only. Kept as the place this agent's sessions go on first.
 */
async function resumeInApp(id) {
    const way = await wayForPress(id);
    if (!way?.app || !isAppLink(way.app.url)) return { ok: false, error: way?.why ?? 'It cannot be opened in the agent’s app.' };
    try {
        await shell.openExternal(way.app.url);
    } catch (e) {
        return { ok: false, error: e.message };
    }
    setResumeFirst(way.agent, 'app', { read: readSettings, write: writeSettings });

    return { ok: true };
}

/** A terminal in the session's folder running its agent's resume command: {ok} or {ok: false, error}. */
async function resumeSession(id) {
    // The folder and the program looked at again now.
    const way = await wayForPress(id);
    if (!way?.open) return { ok: false, error: way?.why ?? 'This session cannot go on from here.' };
    const plan = launchPlan(way, { env: cliEnv(), find: (name) => findInPath(name, cliEnv(), (p) => existsSync(p) && !isDir(p)) });
    if (plan.error) return { ok: false, error: plan.error };
    const kept = (r) => {
        if (r.ok) setResumeFirst(way.agent, 'terminal', { read: readSettings, write: writeSettings });
        return r;
    };

    return new Promise((done) => {
        const resolve = (r) => done(kept(r));
        let child;
        try {
            child = spawn(plan.file, plan.args, plan.options);
        } catch (e) {
            return resolve({ ok: false, error: e.message });
        }
        child.once('error', (e) => resolve({ ok: false, error: e.message }));
        // Windows' start and macOS's osascript end at once and say by their code whether the terminal opened; a Linux
        // terminal runs as long as its window: started is enough.
        if (plan.wait) child.once('exit', (code) => resolve(code === 0 ? { ok: true } : { ok: false, error: `the terminal did not start (code ${code})` }));
        else child.once('spawn', () => {
            child.unref();
            resolve({ ok: true });
        });
    });
}

/** A page of the site in the person's browser; anything else is refused. */
function openLink(url) {
    let target;
    try {
        target = new URL(url);
    } catch {
        return false;
    }
    const allowed = site ? new URL(site).origin : 'https://keepplain.com';
    if (target.origin !== allowed) return false;
    shell.openExternal(target.href);

    return true;
}

// Windows groups the taskbar button and the Start menu shortcut by this id (the installer gives the shortcut the same).
// From the Store (MSIX) the package gives the app its id: setting another one would split the taskbar button from it.
if (process.platform === 'win32' && !process.windowsStore) app.setAppUserModelId('com.keepplain.desktop');

app.whenReady().then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    // The system sends keepplain:// to this app: only the installed one registers it, never a copy run while developing
    // (it would take the address from the installed app, in the person's own system settings). macOS and Linux also
    // have it from the build (package.json, build.protocols).
    if (app.isPackaged && !app.isDefaultProtocolClient(SCHEME)) app.setAsDefaultProtocolClient(SCHEME);
    // The kept theme before the window, so it opens in it; a change (Settings, or the system's own while it is followed)
    // gives the window the page's background of the theme now.
    themeAtStart({ read: readSettings, nativeTheme });
    nativeTheme.on('updated', () => mainWindow && !mainWindow.isDestroyed() && mainWindow.setBackgroundColor(WINDOW_BACKGROUND[nativeTheme.shouldUseDarkColors ? 'dark' : 'light']));
    mainWindow = createWindow();
    updater.schedule();
    // A second start gives its command line here and quits: an address in it opens Blame, else the window comes forward.
    app.on('second-instance', (_event, argv) => {
        links.take(argv);
        toFront();
    });
});
app.on('window-all-closed', () => app.quit());
// keepplain serve ends with the app: its stdin closes so it can finish what it writes, and it is killed if it lingers.
let serveStopped = false;
app.on('will-quit', (event) => {
    if (serveStopped || !serve?.running()) return;
    event.preventDefault();
    serveStopped = true;
    serve.stop().finally(() => app.quit());
});
