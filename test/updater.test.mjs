// The app's own updates (src/main/updater.mjs) with stand-ins for Electron's net and electron-updater: what it asks, and
// that a copy from the Microsoft Store never updates itself.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createUpdater } from '../src/main/updater.mjs';
import { channelFile } from '../src/main/updates.mjs';

function deps({ version = '0.1.0', releases = [], store = false, packaged = true } = {}) {
    const asked = [];
    const states = [];
    const autoUpdater = Object.assign(new EventEmitter(), {
        feeds: [],
        setFeedURL(feed) {
            this.feeds.push(feed);
        },
        async checkForUpdates() {
            this.emit('download-progress', { percent: 50 });
            this.emit('update-downloaded', { version: '0.2.0' });
        },
        quitAndInstall() {},
    });
    const net = {
        async fetch(url) {
            asked.push(url);
            return { ok: true, json: async () => releases };
        },
    };
    const app = { isPackaged: packaged, getVersion: () => version };
    const updater = createUpdater({ app, net, autoUpdater, broadcast: (s) => states.push(s.state), env: {}, store });

    return { updater, asked, states, autoUpdater };
}

// The update file of the platform the tests run on: the CI's Linux reads latest-linux.yml, not Windows' latest.yml.
const release = (tag) => ({ tag_name: tag, draft: false, prerelease: false, assets: [{ name: channelFile() }] });

test('a copy from the Microsoft Store leaves updates to the Store: it never asks GitHub', async () => {
    const { updater, asked } = deps({ store: true, releases: [release('desktop--v9.0.0')] });
    assert.equal(updater.state().state, 'store');
    assert.equal((await updater.check()).state, 'store');
    assert.equal(updater.install(), false);
    assert.deepEqual(asked, []);
});

test('a copy that is not installed never checks', async () => {
    const { updater, asked } = deps({ packaged: false });
    assert.equal((await updater.check()).state, 'off');
    assert.deepEqual(asked, []);
});

test('the newest app release is downloaded from its own release folder, and then it is ready', async () => {
    const { updater, asked, states, autoUpdater } = deps({ releases: [release('keepplain--v1.0.0'), release('desktop--v0.2.0')] });
    const state = await updater.check();
    assert.equal(asked.length, 1);
    assert.deepEqual(autoUpdater.feeds, [{ provider: 'generic', url: 'https://github.com/keepplain/keepplain-desktop/releases/download/desktop--v0.2.0' }]);
    assert.deepEqual(states, ['checking', 'downloading', 'downloading', 'ready']);
    assert.deepEqual(state, { state: 'ready', version: '0.2.0' });
    assert.equal(updater.install(), true);
});

test('no newer release: up to date, and nothing downloads', async () => {
    const { updater, autoUpdater } = deps({ version: '0.2.0', releases: [release('desktop--v0.2.0')] });
    assert.equal((await updater.check()).state, 'none');
    assert.deepEqual(autoUpdater.feeds, []);
});

// L3 gate, finding 2: with no network the person read "Could not check for updates: net::ERR_PROXY_CONNECTION_FAILED".
test('GitHub not reached: said in words, as the app says any site it cannot reach; GitHub’s own answer as it is', async () => {
    const { updateLine } = await import('../src/renderer/core.js');
    const failing = (error) =>
        createUpdater({
            app: { isPackaged: true, getVersion: () => '0.1.0' },
            net: {
                fetch: async () => {
                    throw error;
                },
            },
            autoUpdater: Object.assign(new EventEmitter(), { setFeedURL() {}, async checkForUpdates() {} }),
            broadcast: () => {},
            env: {},
        });
    for (const code of ['ERR_PROXY_CONNECTION_FAILED', 'ERR_INTERNET_DISCONNECTED', 'ERR_NAME_NOT_RESOLVED', 'ERR_CONNECTION_REFUSED', 'ERR_TIMED_OUT']) {
        const state = await failing(new Error(`net::${code}`)).check();
        assert.equal(state.state, 'error');
        assert.equal(state.unreached, true, code);
        assert.equal(updateLine(state), "Can't reach GitHub, where the updates are. Check your internet connection and try again.");
    }
    const answered = await failing(new Error('GitHub answered 403.')).check();
    assert.equal(answered.unreached, undefined);
    assert.equal(updateLine(answered), 'Could not check for updates: GitHub answered 403.');
    const cert = await failing(new Error('net::ERR_CERT_AUTHORITY_INVALID')).check();
    assert.equal(cert.unreached, undefined, 'reached, and not trusted: not the network being down');
});

// L3 gate, finding 5: GitHub is asked once after the start, then every six hours; a check that failed is not repeated sooner.
test('one check a little after the start, the next six hours later, failed or not', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    let asked = 0;
    const updater = createUpdater({
        app: { isPackaged: true, getVersion: () => '0.1.0' },
        net: {
            fetch: async () => {
                asked += 1;
                throw new Error('net::ERR_PROXY_CONNECTION_FAILED');
            },
        },
        autoUpdater: Object.assign(new EventEmitter(), { setFeedURL() {}, async checkForUpdates() {} }),
        broadcast: () => {},
        env: {},
    });
    updater.schedule();
    const settle = () => new Promise((r) => setImmediate(r));
    t.mock.timers.tick(14_999);
    await settle();
    assert.equal(asked, 0, 'the window comes up first');
    t.mock.timers.tick(1);
    await settle();
    assert.equal(asked, 1);
    t.mock.timers.tick(6 * 60 * 60_000 - 15_001);
    await settle();
    assert.equal(asked, 1, 'not again before six hours, though it failed');
    t.mock.timers.tick(1);
    await settle();
    assert.equal(asked, 2);
});
