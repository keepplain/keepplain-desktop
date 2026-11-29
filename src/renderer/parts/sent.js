// What became of the sessions sent, for every screen that shows one (Sessions, Session, Home): whether the site could be
// asked (builds.status), asking it again while a sent session is on screen (builds.refresh: at most once a minute, the
// answer comes as builds.changed), and the actions: Copy link (the share link only, with who can open it), Open on the
// site, Edit draft. Words and HTML: ../sent-view.js. Its state is state.builds.
import { call, render, serve, state, toast } from '../core.js';
import { registerActions } from '../shell.js';
import { countAction } from './usage.js';
import './sent.css';

/** builds.status as last read or told (BuildsStatus), null until then or with a program that does not say. */
state.builds = null;

const listeners = [];
/** Who reads its sent sessions again when the site's answer changed (builds.changed). */
export const onBuildsChanged = (fn) => listeners.push(fn);

export async function loadBuilds() {
    const r = await serve('builds.status');
    state.builds = r.ok ? r.result : null;
    render();
}

let askedAt = 0;
/**
 * The site asked now, because a sent session is on screen; the program asks at most once a minute and so does this, so
 * screens drawn again do not ask again.
 */
export function refreshBuilds() {
    if (Date.now() - askedAt < 60_000) return;
    askedAt = Date.now();
    serve('builds.refresh').then((r) => {
        if (r.ok) state.builds = { ...(state.builds ?? {}), ...r.result };
    });
}

window.ct.onServe?.(({ method, params } = {}) => {
    if (method !== 'builds.changed') return;
    const { sessions = [], error, ...status } = params ?? {};
    state.builds = { ...(state.builds ?? {}), ...status };
    for (const fn of listeners) fn(sessions);
    render();
});

registerActions({
    click: {
        'sent-copy': (el) => {
            const url = el.dataset.url;
            const who = el.dataset.audience;
            countAction('link_copy');
            navigator.clipboard?.writeText(url).then(
                () => toast(`Link copied. ${who}.`),
                () => toast('Could not copy: the clipboard did not take it.', 'bad'),
            );
        },
        'sent-open': (el) => {
            countAction('site_open');
            call('open', { url: el.dataset.url });
        },
        'sent-edit': (el) => call('open', { url: el.dataset.url }),
    },
});
