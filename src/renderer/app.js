// The window: a welcome of three steps, then Home, Memory, Sessions (with the confirmation before each send), Tasks, Search,
// Statistics, Blame,
// Plan limits and Settings (with its Storage page), over the keepplain CLI (Memory and the index of this computer's sessions through
// `keepplain serve`). Everything it shows comes from a command's JSON (window.ct.call, preload.cjs); everything it changes
// is one command. Text from sessions is the person's own, so all of it is escaped.
//
// Built into dist/renderer by scripts/build-renderer.mjs (esbuild): this file, the screens it imports (screens/index.js),
// and the styles (style.css and any a screen imports).
import './style.css';
import { call, checkAccount, connectedAgents, loadStatus, render, state, toast, updateLine } from './core.js';
import './shell.js';
import './screens/index.js';
import { loadCloudAnswer } from './parts/cloud.js';
import { loadLocal, startLocal } from './parts/local-index.js';
import { loadBuilds } from './parts/sent.js';
import { countAction, loadUsage, loadUsageAnswer } from './parts/usage.js';
import { openBlame } from './blame-link.js';
import { firstScreen } from './setup.js';
import { setSizeBase } from './storage-view.js';

window.ct.onUpdate((u) => {
    const asked = state.updateAsked;
    state.update = u;
    if (asked && ['none', 'error', 'ready'].includes(u.state)) {
        state.updateAsked = false;
        if (u.state !== 'ready') toast(u.state === 'none' ? 'You have the latest version' : updateLine(u), u.state === 'error' ? 'bad' : '');
    }
    if (u.state === 'ready' && !asked) toast(`Update ${u.version} is ready`);
    render();
});

/**
 * Where the window opens: the welcome for a person not signed in, or with no agent connected who did not go on without
 * one; Home for everyone else (setup.js, firstScreen). For a person set up before, the index of this computer's
 * sessions starts by itself (or shows where a run is, after a restart) and Home asks the cloud question once
 * (parts/cloud.js): nothing waits on either.
 */
async function boot() {
    state.init = await call('init');
    // Sizes are written as this system's file manager writes them (storage-view.js).
    setSizeBase(state.init.platform);
    state.update = await call('updateState');
    document.documentElement.classList.toggle('mac', state.init.platform === 'darwin');
    state.view = 'welcome';
    if (state.init.cliError) return render();
    await loadStatus();
    // Whether the usage reports are on (counted from here only if so; the start first), and the answer kept here; what
    // the site says of the sessions sent. Nothing waits on them.
    countAction('app_start');
    loadUsage();
    loadUsageAnswer();
    loadBuilds();
    const signedIn = Boolean(state.status?.signed_in);
    const connected = connectedAgents().length > 0;
    // Signed in with no agent connected: one who went on without them on the welcome has the index on (it is read here
    // all the same), and opens on Home. Asked only then: everyone else is decided without serve.
    const indexOn = signedIn && !connected ? Boolean((await loadLocal())?.enabled) : false;
    if (firstScreen({ signedIn, connected, indexOn }) === 'home') {
        state.view = 'home';
        render();
        checkAccount();
        loadCloudAnswer();
        startLocal();
        takeLinks();
        return;
    }
    render();
}

/**
 * keepplain://blame?… from an editor (src/main/link.mjs reads it, strictly, in the main process): Blame on its file,
 * its lines picked and in view, the panel open. The one the app was started with first, then each as it comes. Only
 * once the person is past the welcome: there it waits, and the window only comes to the front.
 */
function takeLinks() {
    // An address with no line: the file, no line picked, no panel.
    const open = (link) => link?.file && openBlame(link.file, link.line ? { goto: { from: link.line, to: link.to ?? link.line } } : {});
    window.ct.onLink?.(open);
    call('linkReady').then(open, () => {});
}

boot();
