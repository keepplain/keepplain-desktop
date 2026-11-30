// The way to Blame from other screens (the Session screen's changed files, Search's file hits), without importing the
// Blame screen there: screens/blame.js puts its opener here when it registers. A screen with a sidebar button imported
// by another one would register before its place in the sidebar (screens/index.js).
let opener = null;

export const setBlameOpener = (fn) => (opener = fn);

/**
 * Blames $file (its whole path on this computer). at: the edit to open at ({session, cursor, subagent, loose}: loose,
 * a session's file rather than one edit); back: the screen it was opened from (session, search).
 */
export const openBlame = (file, options) => opener?.(file, options);

/**
 * An address from an editor (keepplain://blame?…, read strictly in the main process: src/main/link.mjs) opened in
 * Blame: at its lines, the panel open; with no line, the file; one the app could not read ({refused}), Blame says so.
 * Each says it came from the editor (editor), and where.
 */
export const openFromEditor = (link) => {
    if (link?.refused) return openBlame(null, { editor: { refused: true } });
    if (!link?.file) return;
    const editor = { line: link.line ?? null, to: link.to ?? link.line ?? null };

    return openBlame(link.file, link.line ? { goto: { from: link.line, to: link.to ?? link.line }, editor } : { editor });
};

let taking = false;
/**
 * From now on the page takes the editor's addresses: the one the app was started with first (call: the app's main
 * process), then each as it comes. Once only; called when the person is past the welcome (Home, or the welcome's end).
 */
export function takeLinks(call) {
    if (taking) return;
    taking = true;
    window.ct.onLink?.(openFromEditor);
    call('linkReady').then(openFromEditor, () => {});
}
