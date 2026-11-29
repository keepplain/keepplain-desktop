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
