// What became of a session sent to the site, in words and HTML (parts/sent.js and the Sessions, Session and Home screens
// draw it), from SessionItem.sent as `keepplain serve` gives it: {sent_at, how, draft_url, build: Build|null,
// deleted_on_site}; Build as the site's POST /api/v1/builds/state answers ({slug, state, title, space, url, edit_url,
// share, published_at, updated_at, checked_at}). The contract is the header of the plugin's scripts/local/serve.mjs,
// "What became of the sessions sent".
import { addIcons, esc, icon, LOCALE } from './lib/html.js';

// A link (Copy link here; the Session screen's links to other sessions use it too).
addIcons({ link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>' });

/** The label of each state, and how it looks. */
export const BUILD_STATES = {
    draft: { label: 'Draft', cls: '' },
    published: { label: 'Published', cls: 'ok' },
    unpublished: { label: 'Unpublished', cls: '' },
    hidden: { label: 'Hidden by moderators', cls: 'warn' },
    deleted: { label: 'Deleted on the site', cls: 'danger' },
    unavailable: { label: 'No longer available', cls: 'danger' },
};

/**
 * Where a sent session stands: {state, label, cls, team} or null for one never sent. A Build the site no longer has
 * (deleted_on_site) is deleted; one not asked yet (no Build: signed out, or asked not yet) is "Sent" with its draft link.
 */
export function sentState(sent) {
    if (!sent) return null;
    if (sent.deleted_on_site) return { state: 'deleted', ...BUILD_STATES.deleted, team: null };
    const b = sent.build;
    if (!b) return { state: 'sent', label: 'Sent', cls: '', team: null };
    const s = BUILD_STATES[b.state] ?? { label: String(b.state ?? 'Sent'), cls: '' };

    return { state: b.state, ...s, team: b.space?.name ?? null };
}

/** Who can open the shared link, as the site says (share.audience), in the person's words. */
export function audienceText(share, space) {
    const team = space?.name ?? 'the team';
    switch (share?.audience) {
        case 'anyone': return 'Anyone with the link can open it';
        case 'team': return `Everyone in ${team} can open it`;
        case 'team_admins': return `${team}’s owners and admins can open it`;
        default: return '';
    }
}

/**
 * What can be done with it: copy the shared link (only when the site gives one: share), open it on the site (url), edit
 * the draft (edit_url, while a draft or unpublished), or open the draft the send made (no Build known yet: draft_url).
 * why: one line on why there is no link to copy, when that is what the person would look for.
 */
export function sentActions(sent) {
    const st = sentState(sent);
    if (!st) return { copy: null, open: null, edit: null, why: null };
    const b = sent.build;
    if (sent.deleted_on_site) return { copy: null, open: null, edit: null, why: 'It is no longer on the site: send it again to make a new draft.' };
    // In the site's bin: shown nowhere, and it can still be put back there.
    if (b?.state === 'deleted') return { copy: null, open: null, edit: null, why: 'It is in the bin on the site: put it back there to see it again, or send it again.' };
    if (!b) return { copy: null, open: sent.draft_url ?? null, edit: null, why: null, draft: Boolean(sent.draft_url) };
    const copy = b.share?.url ? { url: b.share.url, audience: audienceText(b.share, b.space) } : null;
    const edit = b.edit_url && ['draft', 'unpublished'].includes(b.state) ? b.edit_url : null;
    let why = null;
    if (!copy) {
        if (b.state === 'draft' && !b.space) why = 'Only you can see a draft: publish it on the site to get a link to share.';
        else if (b.state === 'draft') why = `A draft is not shared yet: publish it to ${b.space.name} on the site to get a link.`;
        else if (b.state === 'unpublished') why = 'Unpublished: no one else can open it until you publish it again.';
        else if (b.state === 'hidden') why = 'The site’s moderators hid it: its link opens for no one else.';
        else if (b.state === 'unavailable') why = 'The site no longer shows it.';
    }

    return { copy, open: b.url ?? null, edit, why };
}

const when = (iso) => (iso ? new Date(iso).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/**
 * When the site was last asked, said when it matters: it could not be asked since ($builds.failed: "shown as it was
 * then"), or this computer is signed out (no asking). '' while the answer is fresh.
 */
export function checkedNote(sent, builds, host = 'keepplain.com') {
    const at = sent?.build?.checked_at ?? builds?.checked_at ?? null;
    if (!sent || !at) return '';
    if (builds && builds.signed_in === false) return `As ${host} said on ${when(at)}: sign in to check again.`;
    if (builds?.blocked) return `As ${host} said on ${when(at)}: it refused the sign-in since, so sign in again to check.`;
    if (builds?.failed) return `${host} could not be asked since ${when(builds.failed.at)}: shown as it said on ${when(at)}.`;

    return '';
}

/**
 * The state and the actions, in one of three places: a row of the Sessions list (the badge and Copy link), the Session
 * screen's header and Home's card (all of it, with the line why there is no link and when the site was asked).
 */
export function sentHtml(sent, { builds = null, host = 'keepplain.com', place = 'head' } = {}) {
    const st = sentState(sent);
    if (!st) return '';
    const a = sentActions(sent);
    const team = st.team ? ` · ${esc(st.team)}` : '';
    const badge = `<span class="badge sent-state ${st.cls}" title="${esc(sent.sent_at ? `Sent ${when(sent.sent_at)}` : 'Sent')}">${icon('send', 'sm')}${esc(st.label)}${team}</span>`;
    const copy = a.copy
        ? `<button class="btn sm ${place === 'row' ? 'ghost' : ''}" data-action="sent-copy" data-url="${esc(a.copy.url)}" data-audience="${esc(a.copy.audience)}" title="Copy the link. ${esc(a.copy.audience)}." ${place === 'row' ? 'tabindex="-1"' : ''}>${icon('link', 'sm')}Copy link</button>`
        : '';
    if (place === 'row') return `<span class="sent-row">${badge}${copy}</span>`;
    const open = a.open ? `<button class="btn sm" data-action="sent-open" data-url="${esc(a.open)}">${a.draft ? 'Open draft' : 'Open on the site'}${icon('out', 'sm')}</button>` : '';
    const edit = a.edit ? `<button class="btn sm" data-action="sent-edit" data-url="${esc(a.edit)}">Edit draft${icon('out', 'sm')}</button>` : '';
    const note = checkedNote(sent, builds, host);

    return `<div class="sent-box ${place}">
        <div class="sent-line">${badge}${copy}${open}${edit}</div>
        ${a.copy ? `<p class="small muted sent-who">${esc(a.copy.audience)}.</p>` : ''}
        ${a.why ? `<p class="small muted sent-why">${esc(a.why)}</p>` : ''}
        ${note ? `<p class="small faint sent-checked">${esc(note)}</p>` : ''}
    </div>`;
}
