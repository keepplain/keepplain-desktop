// Projects as the lists of Sessions, Tasks and Search name them: the index's IndexProject ({key, name, root, here}, the
// plugin's scripts/local/serve.mjs), told apart where several have the same name. No DOM: test/projects.test.mjs.

const partsOf = (root) => String(root ?? '').split(/[\\/]/).filter(Boolean);

/** A project's name: the index's, or its folder's last part; null when it has neither. */
export const projectName = (p) => p?.name ?? partsOf(p?.root).at(-1) ?? null;

/** A long part of a path (a session's id) cut to its start; kept whole where the start would not tell it from another. */
const short = (part) => (part.length > 24 ? `${part.slice(0, 8)}…` : part);

/**
 * Names that tell projects apart in one list, by key: a name only one of them has stays as it is; a name several have
 * (five folders called "repo", "project" in several scratch folders) gets the end of each one's folder that none of the
 * others with that name shares, after a dot: "project · …\live-m1", "parser · E:\PycharmProjects". The folder's own last
 * part is the name already, so the parts above it are what is added, as few as tell them apart. Two of the same folder
 * (a repository that got an origin is two projects in the index) are told by the start of their keys. fallback: the
 * name of a project that has none.
 */
export function distinctNames(projects, fallback = 'A project without a name') {
    const names = new Map();
    const groups = new Map();
    for (const p of projects ?? []) {
        const name = projectName(p) ?? fallback;
        names.set(p.key, name);
        const same = name.toLowerCase();
        groups.set(same, [...(groups.get(same) ?? []), p]);
    }
    for (const group of groups.values()) {
        if (group.length < 2) continue;
        const above = group.map((p) => {
            const parts = partsOf(p.root);
            return parts.at(-1)?.toLowerCase() === names.get(p.key).toLowerCase() ? parts.slice(0, -1) : parts;
        });
        const labels = group.map((p, i) => {
            const mine = above[i];
            const whole = (parts) => parts.join('/').toLowerCase();
            const tail = (k) => whole(mine.slice(-k));
            // Told apart from the others in other folders; one in the same folder only by its key.
            const others = above.filter((other, j) => j !== i && whole(other) !== whole(mine));
            let k = 1;
            while (k < mine.length && others.some((other) => whole(other.slice(-k)) === tail(k))) k++;
            const sep = String(p.root ?? '').includes('\\') ? '\\' : '/';
            const where = (cut) => (mine.length ? `${k < mine.length ? `…${sep}` : ''}${mine.slice(-k).map(cut).join(sep)}` : '');
            const twin = others.length < group.length - 1;
            const key = twin || !mine.length ? `key ${String(p.key).slice(0, 6)}` : '';

            return (cut) => [where(cut), key].filter(Boolean).join(', ');
        });
        const cut = labels.map((label) => label(short));
        group.forEach((p, i) => {
            // Cut short only where that still tells it from the others.
            const label = cut.some((other, j) => j !== i && other === cut[i]) ? labels[i]((part) => part) : cut[i];
            names.set(p.key, `${names.get(p.key)} · ${label}`);
        });
    }

    return names;
}
