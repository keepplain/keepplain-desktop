// The sidebar's groups (Дополнение 15): Home alone; the screens one works in; the ones that tell how it went; Settings at
// the bottom with the account. A quiet title over each group (none over Home); the folded sidebar (Ctrl+B) shows a line
// between groups instead. A screen with a sidebar button not named here goes at the end of the last group.
export const MENU = [
    { title: null, ids: ['home'] },
    { title: 'Workspace', ids: ['memory', 'rules', 'sessions', 'tasks', 'search', 'blame'] },
    { title: 'Insights', ids: ['stats', 'limits'] },
];
export const MENU_BOTTOM = ['settings'];

/** The screens with a sidebar button ($ids, in their order of registration) as groups: [{title, ids}], and the bottom's. */
export function menuOf(ids) {
    const have = new Set(ids);
    const named = new Set([...MENU.flatMap((g) => g.ids), ...MENU_BOTTOM]);
    const groups = MENU.map((g) => ({ title: g.title, ids: g.ids.filter((id) => have.has(id)) }));
    groups.at(-1).ids.push(...ids.filter((id) => !named.has(id)));

    return { groups: groups.filter((g) => g.ids.length), bottom: MENU_BOTTOM.filter((id) => have.has(id)) };
}
