// The way to a task's page from other screens (the Session screen's "Task:" in its head, Search's results), without
// importing the Tasks screen there: screens/tasks.js puts its opener here when it registers. A screen with a sidebar
// button imported by another one would register before its place in the sidebar (screens/index.js).
let opener = null;

export const setTaskOpener = (fn) => (opener = fn);

/** Opens the page of task $id; back: where its back button goes ({view: tasks|search|session}). */
export const openTask = (id, back) => opener?.(id, back);
