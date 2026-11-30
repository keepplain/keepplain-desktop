// The window's only way out: window.ct.call(method, params, onEvent) asks the app (main.mjs), which checks it. onEvent
// gets the steps of a long command (sign-in, connecting agents, sending) as they happen. onUpdate hears of the app's own
// updates (src/main/updater.mjs). A method of `keepplain serve` is call('serve', {method, params}) (src/main/api.mjs
// says which); onServe hears what that program says unasked ({method, params}).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const listeners = new Map();
let next = 0;
ipcRenderer.on('ct:event', (_event, { token, data }) => listeners.get(token)?.(data));
const updateListeners = new Set();
ipcRenderer.on('ct:update', (_event, state) => updateListeners.forEach((cb) => cb(state)));
const serveListeners = new Set();
ipcRenderer.on('ct:serve', (_event, message) => serveListeners.forEach((cb) => cb(message)));
const linkListeners = new Set();
ipcRenderer.on('ct:link', (_event, link) => linkListeners.forEach((cb) => cb(link)));
const linkWaitListeners = new Set();
ipcRenderer.on('ct:linkWaits', (_event, link) => linkWaitListeners.forEach((cb) => cb(link)));

contextBridge.exposeInMainWorld('ct', {
    call(method, params = {}, onEvent = null) {
        const token = ++next;
        if (onEvent) listeners.set(token, onEvent);

        return ipcRenderer.invoke('ct', { method, params, token }).finally(() => listeners.delete(token));
    },
    onUpdate(cb) {
        updateListeners.add(cb);
    },
    /** Listens to keepplain serve's notifications; the function it returns stops listening. */
    onServe(cb) {
        serveListeners.add(cb);
        return () => serveListeners.delete(cb);
    },
    /** keepplain://blame?… read by the app ({file, line, to}), as it comes after the page asked for the first (linkReady). */
    onLink(cb) {
        linkListeners.add(cb);
    },
    /** An address kept until the person is set up (the welcome is open), each time one comes: the page says it waits. */
    onLinkWaits(cb) {
        linkWaitListeners.add(cb);
    },
    /** Where a file dropped on the window is (the Blame screen): the page itself is not told. */
    pathOf(file) {
        try {
            return webUtils.getPathForFile(file) || null;
        } catch {
            return null;
        }
    },
});
