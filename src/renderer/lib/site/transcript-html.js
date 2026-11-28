// Generated from the site's resources/js/lib/transcriptHtml.ts by `npm run desktop:sync`. Do not edit here: change the
// site's file and sync again. The sha256 of everything below this header:
// sha256:1a238b10b38b8ce0ed8574808ff7eb55608668e809c91a605364dfad32ce8cf5

/** AgentSafety::HIDDEN. */
const HIDDEN = /[\u{E0000}-\u{E007F}\u200B-\u200F\u2060-\u2064\u202A-\u202E\u2066-\u2069\uFEFF]/gu;
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(value) {
    return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}
/** A string of the session as it may stand in the page. */
export function text(value) {
    return esc(value.replace(HIDDEN, ''));
}
export function transcriptStats(turns) {
    const files = new Set();
    const stats = { prompts: 0, messages: 0, replies: 0, calls: 0, files: 0, startedAt: null, endedAt: null };
    for (const turn of turns) {
        if (turn.rewound)
            continue;
        if (isPrompt(turn))
            stats.prompts++;
        else if (isMessage(turn))
            stats.messages++;
        else if (turn.role === 'assistant')
            stats.replies++;
        else if (turn.call)
            stats.calls++;
        if (turn.change)
            files.add(`${turn.change.root ?? ''}/${turn.change.path}`);
        if (turn.at !== null) {
            stats.startedAt = stats.startedAt === null ? turn.at : Math.min(stats.startedAt, turn.at);
            stats.endedAt = stats.endedAt === null ? turn.at : Math.max(stats.endedAt, turn.at);
        }
    }
    stats.files = files.size;
    return stats;
}
const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** UTC, so the page and a file saved from it say the same, whoever opens it. */
function clock(at) {
    const d = new Date(at);
    return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
function day(at) {
    const d = new Date(at);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
function duration(ms) {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1)
        return 'under a minute';
    if (minutes < 60)
        return `${minutes} min`;
    return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 60)} h`;
}
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** A long path as its last folders and the file's name: the part a reader looks for. The call's body keeps it whole. */
function shortPath(path) {
    const parts = path.split(/[\\/]+/).filter((p) => p !== '');
    return parts.length > 4 ? `…/${parts.slice(-3).join('/')}` : path;
}
/** One line of what a call was given: the command, the file, the pattern. */
function callSummary(input) {
    let line = input;
    let path = false;
    try {
        const d = JSON.parse(input);
        if (d && typeof d === 'object' && !Array.isArray(d)) {
            const o = d;
            const key = ['command', 'cmd', 'file_path', 'path', 'notebook_path', 'pattern', 'query', 'url', 'description', 'prompt'].find((k) => typeof o[k] === 'string' && o[k] !== '');
            line = key ? o[key] : Object.keys(o).length ? input : '';
            path = key === 'file_path' || key === 'path' || key === 'notebook_path';
        }
    }
    catch {
        // not JSON: a Codex patch, a shell line
    }
    line = line.trim().split('\n')[0] ?? '';
    if (path)
        line = shortPath(line);
    return line.length > 200 ? `${line.slice(0, 200)}…` : line;
}
/** A call's input in full: a JSON object as its keys, long strings on lines of their own. */
function callBody(input) {
    try {
        const d = JSON.parse(input);
        if (d && typeof d === 'object' && !Array.isArray(d)) {
            return Object.entries(d)
                .map(([k, v]) => (typeof v === 'string' ? (v.includes('\n') ? `${k}:\n${v}` : `${k}: ${v}`) : `${k}: ${JSON.stringify(v)}`))
                .join('\n');
        }
    }
    catch {
        // as it is
    }
    return input;
}
/** A diff, a line a row: added, removed, a hunk's header, the rest. */
function diff(value) {
    return value
        .split('\n')
        .map((line) => `<span class="${line.startsWith('@@') ? 'h' : line.startsWith('+') ? 'a' : line.startsWith('-') ? 'd' : 'c'}">${text(line) || ' '}</span>`)
        .join('');
}
/** A block of code, under the language its fence names. */
function code(body, lang) {
    const label = lang ? `<span class="kt-lang">${text(lang.slice(0, 24))}</span>` : '';
    const isDiff = lang === 'diff' || lang === 'patch';
    return `<div class="kt-code">${label}<pre${isDiff ? ' class="kt-diff"' : ''}>${isDiff ? diff(body) : text(body)}</pre></div>`;
}
/** A Markdown link, as text: what it is called, and where it points when that says more. Never a link. */
function ref(label, target, plain) {
    if (/^https?:\/\//i.test(target))
        return plain === target ? target : `${label} <span class="kt-dim">(${target})</span>`;
    // A file the agent points at: its path already ends with the name the link shows.
    return target.endsWith(plain) ? `<code>${target}</code>` : `${label} <span class="kt-dim">(${target})</span>`;
}
/** A line's own Markdown: `code`, **bold**, *italic*, ~~struck~~, [links](as text). Escaped first, so only these tags come out. */
function inline(raw) {
    const codes = [];
    // Code spans are set aside first: nothing inside them is Markdown.
    const held = text(raw.replaceAll('\u0000', '')).replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
    const back = (value, wrap) => value.replace(/\u0000(\d+)\u0000/g, (_, n) => (wrap ? `<code>${codes[Number(n)]}</code>` : codes[Number(n)]));
    return back(held
        // A label has an end in sight: a long line of "[" is not read to its end once for each of them.
        .replace(/\[([^\]\n]{1,1000})\]\(([^()\s]+)\)/g, (_, label, target) => ref(label, back(target, false), back(label, false)))
        .replace(/\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^\w*\\])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])/g, '$1<em>$2</em>')
        .replace(/~~([^~\n]+)~~/g, '<s>$1</s>'), true);
}
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (line) => line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => inline(c.trim().replaceAll('\\|', '|')));
/** A list, nested by how far its items are indented. A numbered item keeps the number it was written with. */
function list(items) {
    let html = '';
    const open = [];
    for (const item of items) {
        const tag = /\d/.test(item.mark) ? 'ol' : 'ul';
        while (open.length && item.indent < open[open.length - 1].indent)
            html += `</li></${open.pop().tag}>`;
        const top = open[open.length - 1];
        if (!top || item.indent > top.indent) {
            open.push({ indent: item.indent, tag });
            html += `<${tag}>`;
        }
        else {
            html += '</li>';
            if (top.tag !== tag) {
                html += `</${top.tag}><${tag}>`;
                top.tag = tag;
            }
        }
        html += `<li>${tag === 'ol' ? `<span class="kt-num">${text(item.mark)}</span>` : ''}${item.lines.map(inline).join('<br>')}`;
    }
    while (open.length)
        html += `</li></${open.pop().tag}>`;
    return html;
}
/**
 * What the agent wrote, read as the Markdown it writes: headings, lists, tables, quotes, code. A small reader of its
 * own, because every tag must be one written here: the text is escaped before a mark in it is looked at.
 */
function markdown(value) {
    const lines = value.replace(/\r\n?/g, '\n').split('\n');
    let html = '';
    let para = [];
    const flush = () => {
        if (para.length)
            html += `<p>${para.map(inline).join('<br>')}</p>`;
        para = [];
    };
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const fence = FENCE.exec(line);
        if (fence) {
            flush();
            const close = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
            const body = [];
            // A fence left open runs to the end, as it does where the agent wrote it.
            while (++i < lines.length && !close.test(lines[i]))
                body.push(lines[i]);
            html += code(body.join('\n'), fence[2]);
            continue;
        }
        if (line.trim() === '') {
            flush();
            continue;
        }
        const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
        if (heading) {
            flush();
            const tag = heading[1].length <= 2 ? 'h4' : heading[1].length === 3 ? 'h5' : 'h6';
            html += `<${tag}>${inline(heading[2])}</${tag}>`;
            continue;
        }
        if (RULE.test(line)) {
            flush();
            html += '<hr>';
            continue;
        }
        if (/^\s*>/.test(line)) {
            flush();
            const quoted = [];
            for (; i < lines.length && /^\s*>/.test(lines[i]); i++)
                quoted.push(lines[i].replace(/^\s*>\s?/, ''));
            i--;
            html += `<blockquote>${quoted.map(inline).join('<br>')}</blockquote>`;
            continue;
        }
        if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_RULE.test(lines[i + 1]) && cells(line).length > 1) {
            flush();
            let table = `<div class="kt-table"><table><thead><tr>${cells(line).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>`;
            for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim() !== ''; i++)
                table += `<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`;
            i--;
            html += `${table}</tbody></table></div>`;
            continue;
        }
        if (ITEM.test(line)) {
            flush();
            const items = [];
            for (; i < lines.length; i++) {
                const item = ITEM.exec(lines[i]);
                if (item && !RULE.test(lines[i])) {
                    items.push({ indent: item[1].replace(/\t/g, '    ').length, mark: item[2], lines: [item[3]] });
                }
                else if (lines[i].trim() === '') {
                    // A blank line between items, not after the last one.
                    if (i + 1 >= lines.length || !(ITEM.test(lines[i + 1]) || /^\s{2,}\S/.test(lines[i + 1])) || FENCE.test(lines[i + 1]))
                        break;
                }
                else if (/^\s{2,}\S/.test(lines[i]) && !FENCE.test(lines[i])) {
                    items[items.length - 1].lines.push(lines[i].trim());
                }
                else {
                    break;
                }
            }
            i--;
            html += list(items);
            continue;
        }
        para.push(line);
    }
    flush();
    return `<div class="kt-md">${html}</div>`;
}
/** What the person typed, as they typed it: fenced code as blocks, `code` spans, every line break kept. */
function typed(value) {
    const parts = value.split(/^```([^\n]*)\n([\s\S]*?)^```[ \t]*$/m);
    let html = '';
    for (let i = 0; i < parts.length; i += 3) {
        const prose = parts[i].replace(/^\n+|\n+$/g, '');
        if (prose !== '')
            html += `<div class="kt-say">${text(prose).replace(/`([^`\n]+)`/g, '<code>$1</code>')}</div>`;
        if (i + 2 < parts.length)
            html += code(parts[i + 2].replace(/\n$/, ''), /^[\w+#.-]*/.exec(parts[i + 1].trim())[0]);
    }
    return html;
}
/** A prompt with a log pasted into it: its first lines, the rest one click away. */
const LONG_PROMPT = 40;
const PROMPT_HEAD = 14;
function prompt(value) {
    const lines = value.split('\n');
    // Not cut inside a fenced block.
    if (lines.length <= LONG_PROMPT || lines.slice(0, PROMPT_HEAD).filter((l) => l.startsWith('```')).length % 2)
        return typed(value);
    return `${typed(lines.slice(0, PROMPT_HEAD).join('\n'))}<details class="kt-more"><summary>${count(lines.length - PROMPT_HEAD, 'more line')}</summary>${typed(lines.slice(PROMPT_HEAD).join('\n'))}</details>`;
}
/** A prompt the person pasted text into (turn.pasted): what they typed as typed, each paste folded where it stands. */
function promptWithPastes(turn) {
    if (!turn.pasted?.length)
        return prompt(turn.text);
    const lines = turn.text.split('\n');
    let html = '';
    let from = 0;
    const own = (to) => {
        const said = lines.slice(from, to).join('\n').replace(/^\n+|\n+$/g, '');
        if (said.trim() !== '')
            html += prompt(said);
    };
    for (const [start, end] of turn.pasted) {
        if (start < from || end <= start)
            continue;
        own(start);
        const body = lines.slice(start, end).join('\n');
        html += `<details class="kt-paste"><summary>Pasted text · ${count(Math.min(end, lines.length) - start, 'line')}</summary><div class="kt-paste-body">${typed(body)}</div></details>`;
        from = end;
    }
    own(lines.length);
    return html;
}
const OPS = { add: 'new', update: 'changed', delete: 'deleted', move: 'moved' };
const counts = (additions, deletions) => `<span class="kt-n"><span class="a">+${additions}</span> <span class="d">−${deletions}</span></span>`;
function changeHead(turn) {
    const c = turn.change;
    const path = c.root ? `${c.root}/${c.path}` : c.path;
    // A note instead of a diff: why the file's content is not here.
    const note = c.withheld ? `<span class="kt-dim">${text(turn.text.slice(turn.text.indexOf(': ') + 2))}</span>` : c.truncated ? '<span class="kt-dim">first lines</span>' : '';
    return `<span class="kt-tn">${OPS[c.op]}</span><code>${text(path)}</code>${note}${c.additions || c.deletions ? counts(c.additions, c.deletions) : ''}`;
}
/** Whether a change turn's text is a diff, not the note that stands in for one (TurnParser::changeNote). */
function hasDiff(turn) {
    const c = turn.change;
    return !c.withheld && turn.text !== `${c.root ? `${c.root}/${c.path}` : c.path}: ${c.op === 'delete' ? 'deleted' : c.op}`;
}
/** A changed file: under the call that made it, or on its own when no call is known for it. */
function change(turn, inCall) {
    if (!hasDiff(turn))
        return `<p class="kt-row">${changeHead(turn)}</p>`;
    const body = `<pre class="kt-diff">${diff(turn.text)}</pre>`;
    return inCall ? `<p class="kt-row">${changeHead(turn)}</p>${body}` : `<details class="kt-tool"><summary>${changeHead(turn)}</summary><div class="kt-out">${body}</div></details>`;
}
function result(turn) {
    return `<pre${turn.flags.includes('tool_error') ? ' class="kt-err"' : ''}>${text(turn.text)}</pre>`;
}
/** A run of calls longer than this is folded under one line that says what it was. */
const FOLD_CALLS = 5;
/**
 * The tool turns between two things said: each call with what answered it, files changed, commits. Calls made together
 * are answered in the order they were made (the server pairs them the same way, SessionTools): a result goes to the
 * oldest call still waiting. A file a call reports before it ran (a Codex patch) stays with the call before it.
 * Given the whole run (transcriptBlocks): a part of one pairs and folds it differently.
 */
export function renderTools(turns) {
    const items = [];
    const waiting = [];
    let last = null;
    for (const turn of turns) {
        if (turn.call) {
            last = { call: turn, results: [] };
            items.push(last);
            waiting.push(last);
        }
        else if (turn.commit) {
            items.push({ alone: turn });
        }
        else if (turn.reply) {
            const call = waiting.shift();
            if (call)
                call.results.push(turn);
            else
                items.push({ alone: turn });
        }
        else if (turn.change && last) {
            last.results.push(turn);
        }
        else {
            items.push({ alone: turn });
        }
    }
    let html = '';
    let failures = 0;
    const tally = new Map();
    for (const item of items) {
        if ('alone' in item) {
            const turn = item.alone;
            if (turn.commit)
                html += `<p class="kt-row"><span class="kt-tn">commit</span><code>${text(turn.commit.sha.slice(0, 7))}</code><span class="kt-what">${text(turn.commit.subject)}</span></p>`;
            else if (turn.change)
                html += change(turn, false);
            else
                html += `<details class="kt-tool"><summary><span class="kt-tn">result</span>${turn.flags.includes('tool_error') ? '<span class="kt-err">failed</span>' : ''}</summary><div class="kt-out">${result(turn)}</div></details>`;
            continue;
        }
        const { call, results } = item;
        const input = call.text.slice(call.call.length + 1);
        const summary = callSummary(input);
        const failed = results.some((r) => r.flags.includes('tool_error'));
        const changed = results.filter((r) => r.change);
        tally.set(call.call, (tally.get(call.call) ?? 0) + 1);
        if (failed)
            failures++;
        let head = `<span class="kt-tn">${text(call.call)}</span>${summary ? `<code>${text(summary)}</code>` : ''}${failed ? '<span class="kt-err">failed</span>' : ''}`;
        // An edit reads as its file and counts; the diff inside says the rest.
        if (changed.length === 1 && !failed)
            head += counts(changed[0].change.additions, changed[0].change.deletions);
        // The input of an edit is the diff over again: shown only when no diff follows.
        const given = callBody(input);
        // Nor is a one-line input its summary line already shows in full.
        let body = input.trim() !== '' && !changed.some(hasDiff) && (given.includes('\n') || !summary || !given.endsWith(`: ${summary}`)) ? `<pre>${text(given)}</pre>` : '';
        for (const r of results)
            body += r.change ? change(r, true) : result(r);
        html += body ? `<details class="kt-tool${failed ? ' kt-failed' : ''}"><summary>${head}</summary><div class="kt-out">${body}</div></details>` : `<p class="kt-row">${head}</p>`;
    }
    const calls = [...tally.values()].reduce((n, c) => n + c, 0);
    if (calls > FOLD_CALLS) {
        const names = [...tally].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name));
        const shown = names.length > 5 ? [...names.slice(0, 4), `${names.length - 4} more`] : names;
        html = `<details class="kt-steps"><summary><span class="kt-tn">${count(calls, 'tool call')}</span><span class="kt-what">${text(shown.join(' · '))}</span>${failures ? `<span class="kt-err">${failures} failed</span>` : ''}</summary>${html}</details>`;
    }
    return `<div class="kt-tools">${html}</div>`;
}
/** A prompt's first line, for the session's title and the list of its prompts. */
function gist(value, max) {
    const line = (value.split('\n').find((l) => l.trim() !== '') ?? '').trim().replace(/`/g, '').replace(/\s+/g, ' ');
    return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
}
/** Sessions with fewer prompts need no list of them. */
const TOC_FROM = 3;
/** Whether a turn is one of the session's prompts, the person's own: numbered, listed, counted in "3 of 12". */
export function isPrompt(turn) {
    return turn.role === 'user' && !turn.rewound && !turn.flags.includes('interrupted') && !turn.origin;
}
/**
 * Whether a turn is a message another session sent (origin.kind session): listed with the prompts, by whose it is, but
 * not numbered among them. In a session another one runs, these are what it was told.
 */
export function isMessage(turn) {
    return turn.role === 'user' && !turn.rewound && turn.origin?.kind === 'session';
}
/**
 * Where the turns divide into what is drawn as one, [from, to) each: a run of tool turns (one block of calls with their
 * results, folded when long), or any other turn on its own. A part of a session drawn by itself starts and ends on
 * these lines.
 */
export function transcriptBlocks(turns) {
    const blocks = [];
    for (let i = 0; i < turns.length; i++) {
        let end = i;
        if (turns[i].role === 'tool')
            while (end + 1 < turns.length && turns[end + 1].role === 'tool' && !!turns[end + 1].rewound === !!turns[i].rewound)
                end++;
        blocks.push([i, end + 1]);
        i = end;
    }
    return blocks;
}
/**
 * One turn that is not a tool's: a prompt, a reply, a stop, a message from someone else. `prompt` is its number among
 * the session's prompts (its anchor kt-p-<n> and "n of prompts"); a turn that is not a prompt has none. `message` is a
 * message's number among those other sessions sent (isMessage; its anchor kt-m-<n>). A tool turn is drawn as a run of one.
 */
export function renderTurn(turn, context) {
    if (turn.role === 'tool')
        return renderTools([turn]);
    if (turn.flags.includes('interrupted'))
        return '<p class="kt-stop">Stopped by the user.</p>';
    const user = turn.role === 'user';
    const when = turn.at !== null ? `<time datetime="${new Date(turn.at).toISOString()}">${clock(turn.at)}</time>` : '';
    const old = turn.rewound ? '<span class="kt-dim">earlier version, edited away</span>' : '';
    if (user && turn.origin)
        return fromOthers(turn, when + old, context.message ?? null);
    const id = user && !turn.rewound && context.prompt !== null ? ` id="kt-p-${context.prompt}"` : '';
    const nth = id && context.prompts > 1 ? `<span class="kt-nth">${context.prompt} of ${context.prompts}</span>` : '';
    return `<article class="kt-turn kt-${turn.role}${turn.rewound ? ' kt-old' : ''}"${id}><h3><span class="kt-who">${text(user ? 'User' : (context.agent ?? 'Agent'))}</span>${when}${old}${nth}</h3>${user ? promptWithPastes(turn) : markdown(turn.text)}</article>`;
}
/**
 * A turn in the person's role that someone else wrote (turn.origin). Another session's message reads like a reply,
 * under the session's name; a subagent's report, an event of the app and a scheduled run are folded to one line.
 */
function fromOthers(turn, notes, message) {
    const origin = turn.origin;
    const old = turn.rewound ? ' kt-old' : '';
    if (origin.kind === 'session') {
        const id = !turn.rewound && message !== null ? ` id="kt-m-${message}"` : '';
        return `<article class="kt-turn kt-peer${old}"${id}><h3><span class="kt-who">${text(origin.name ? `Session · ${origin.name}` : 'Session')}</span>${notes}</h3>${markdown(turn.text)}</article>`;
    }
    const [kind, who, what] = origin.kind === 'subagent'
        ? ['kt-sub', 'Subagent report', '']
        : origin.kind === 'scheduled'
            ? ['kt-sched', origin.name ? `Scheduled run · ${origin.name}` : 'Scheduled run', '']
            : ['kt-event', 'App event', `<span class="kt-what">${text(gist(turn.text, 160))}</span>`];
    return `<details class="kt-turn kt-aside ${kind}${old}"><summary><span class="kt-who">${text(who)}</span>${what}${notes}</summary><div class="kt-aside-body">${markdown(turn.text)}</div></details>`;
}
/**
 * Consecutive turns of a session, from the start of a block to the end of one (transcriptBlocks): what a list that
 * draws only what is in view asks for, a part at a time. `before` is how many prompts come before the first of them,
 * `beforeMessages` how many messages from other sessions (isMessage; 0 when not given). The whole session drawn a part
 * at a time is the same markup as renderTranscript's list of turns.
 */
export function renderTurns(turns, context) {
    let html = '';
    let number = context.before;
    let messages = context.beforeMessages ?? 0;
    for (const [from, to] of transcriptBlocks(turns)) {
        const turn = turns[from];
        html +=
            turn.role === 'tool'
                ? renderTools(turns.slice(from, to))
                : renderTurn(turn, { agent: context.agent, prompts: context.prompts, prompt: isPrompt(turn) ? ++number : null, message: isMessage(turn) ? ++messages : null });
    }
    return html;
}
/**
 * The session's head: whose session, its first prompt as the title (or the file's name), its numbers, and what the
 * privacy check replaced. `firstPrompt` is the first prompt's text ('' when there is none); only its first line shows.
 */
export function renderTranscriptHead(stats, meta, firstPrompt) {
    const facts = [
        ...(stats.startedAt !== null ? [`${day(stats.startedAt)}, ${clock(stats.startedAt)} UTC`] : []),
        ...(stats.startedAt !== null && stats.endedAt !== null && stats.endedAt > stats.startedAt ? [`over ${duration(stats.endedAt - stats.startedAt)}`] : []),
        count(stats.prompts, 'prompt'),
        ...(stats.messages ? [count(stats.messages, 'message from a session', 'messages from sessions')] : []),
        count(stats.calls, 'tool call'),
        ...(stats.files ? [count(stats.files, 'file changed', 'files changed')] : []),
    ];
    const redacted = [
        ...(meta.redacted ? [`${count(meta.redacted, 'value')} replaced with [REDACTED]`] : []),
        ...(meta.paths ? [`${count(meta.paths, 'home folder')} shortened to ~`] : []),
    ];
    const title = firstPrompt ? gist(firstPrompt, 110) : '';
    let html = `<header class="kt-head"><p class="kt-kicker">${text(meta.agent ? `${meta.agent} session` : 'Agent session')}</p><h2>${text(title || meta.name)}</h2>`;
    html += `<ul class="kt-facts">${facts.map((f) => `<li>${text(f)}</li>`).join('')}</ul>`;
    return `${html}<p class="kt-file">${title ? `<code>${text(meta.name)}</code> ` : ''}${redacted.length ? `${text(redacted.join(', '))} before this page was made.` : 'Checked for keys, tokens and addresses: none found.'}</p></header>`;
}
/**
 * The session's prompts as a list to jump by, each its first line, linked to #kt-p-<its number>; '' when there are too
 * few to need one. `prompts` is every prompt's text in order (isPrompt), as in the session, and among them, where they
 * came, the messages other sessions sent (isMessage, a TocMessage each): not numbered, linked to #kt-m-<n>, under
 * whose they are.
 */
export function renderTranscriptToc(prompts) {
    if (prompts.length < TOC_FROM)
        return '';
    let number = 0;
    let messages = 0;
    const items = prompts.map((p) => typeof p === 'string'
        ? `<li><a href="#kt-p-${++number}">${text(gist(p, 90))}</a></li>`
        : `<li class="kt-toc-m"><a href="#kt-m-${++messages}"><span><span class="kt-from">${text(p.from ? `Session · ${p.from}` : 'Session')}</span>${text(gist(p.text, 90))}</span></a></li>`);
    return `<nav class="kt-toc"><p>Prompts</p><ol>${items.join('')}</ol></nav>`;
}
/**
 * The session: what it was about and its numbers, its prompts as a list to jump by, then its turns in order. Its title
 * is the first prompt, or in a session another one ran, the first message it was sent, or a scheduled task's name.
 */
export function renderTranscript(turns, meta) {
    const prompts = turns.filter(isPrompt);
    const listed = turns.filter((t) => isPrompt(t) || isMessage(t));
    const toc = renderTranscriptToc(listed.map((t) => (isPrompt(t) ? t.text : { text: t.text, ...(t.origin?.name ? { from: t.origin.name } : {}) })));
    const scheduled = turns.find((t) => t.role === 'user' && t.origin?.kind === 'scheduled');
    const title = prompts[0]?.text ?? listed[0]?.text ?? (scheduled ? (scheduled.origin.name ? `Scheduled run · ${scheduled.origin.name}` : 'Scheduled run') : '');
    const head = renderTranscriptHead(transcriptStats(turns), meta, title);
    return `<div class="kt-doc${toc ? ' kt-has-toc' : ''}">${head}${toc}<div class="kt-turns">${renderTurns(turns, { agent: meta.agent, prompts: prompts.length, before: 0 })}</div></div>`;
}
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
/*
 * The transcript's own styles, on the plain pages' variables (layouts/plain.blade.php); the saved file sets them itself.
 * In parts: the document (its width, its head, the list of prompts, the two columns of a wide window) and the turns.
 * TRANSCRIPT_CSS is all of them, in this order; TRANSCRIPT_TURNS_CSS is the turns' parts alone, for a view that draws
 * the turns in a frame of its own (the desktop app).
 */
/**
 * The document: its width and size of text. --kt-top is how much of the window's top is taken (the page's bar of
 * buttons): what sticks and what is jumped to stays below it.
 */
const DOC_CSS = `
.kt-doc { --kt-top: var(--kt-bar, 0px); max-width: 820px; margin: 0 auto; font-size: 16px; line-height: 1.6; text-align: left; }
`;
const TURNS_BASE_CSS = `.kt-doc code, .kt-doc pre { font-family: ${MONO}; }
.kt-dim { color: var(--faint); }

`;
/** The head and the list of prompts. */
const HEAD_CSS = `.kt-head { padding: 4px 0 22px; border-bottom: 1px solid var(--line); }
.kt-kicker { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.kt-kicker::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 2px; background: var(--mark); }
.kt-head h2 { margin: 10px 0 0; font-size: clamp(22px, 2.6vw, 28px); line-height: 1.25; font-weight: 700; letter-spacing: -0.015em; overflow-wrap: anywhere; text-wrap: pretty; }
.kt-facts { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 0; padding: 0; list-style: none; font-size: 13.5px; }
.kt-facts li { padding: 3px 10px; border: 1px solid var(--line); border-radius: 999px; color: var(--muted); white-space: nowrap; }
.kt-file { margin: 12px 0 0; font-size: 13.5px; color: var(--faint); overflow-wrap: anywhere; }
.kt-file code { margin-right: 6px; padding: 0; background: none; font-size: 12.5px; color: var(--muted); }

.kt-toc { margin: 18px 0 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; font-size: 14px; }
.kt-toc p { margin: 0 0 6px; font-size: 12px; font-weight: 650; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); }
.kt-toc ol { max-height: 232px; margin: 0; padding: 0; overflow-y: auto; list-style: none; counter-reset: kt-p; }
.kt-toc li { counter-increment: kt-p; }
.kt-toc a { display: grid; grid-template-columns: 26px minmax(0, 1fr); padding: 4px 6px; border-radius: 6px; color: var(--muted); text-decoration: none; line-height: 1.4; }
.kt-toc a::before { content: counter(kt-p); font: 12px/1.65 ${MONO}; color: var(--faint); }
.kt-toc a:hover, .kt-toc a.on { background: var(--panel); color: var(--fg); }

`;
const TURNS_CSS = `.kt-turn { margin-top: 26px; scroll-margin-top: calc(var(--kt-top) + 14px); }
.kt-turn h3 { display: flex; align-items: baseline; gap: 10px; margin: 0 0 8px; font-size: 13px; line-height: 1.4; font-weight: 400; color: var(--faint); }
.kt-who { font-weight: 650; color: var(--fg); }
.kt-who::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 8px; border-radius: 2px; background: var(--mark); }
.kt-user .kt-who::before { border-radius: 50%; background: var(--fg); }
.kt-nth { margin-left: auto; font: 12px ${MONO}; }
.kt-user { padding: 14px 18px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
.kt-old { opacity: 0.55; }
.kt-stop { margin: 14px 0 0; font-size: 14px; color: var(--faint); }

.kt-say { white-space: pre-wrap; overflow-wrap: anywhere; }
.kt-say + .kt-say, .kt-say + .kt-code, .kt-code + .kt-say { margin-top: 10px; }
.kt-say code, .kt-md code { padding: 0.1em 0.34em; border-radius: 4px; background: var(--panel); font-size: 0.86em; overflow-wrap: anywhere; }
.kt-user .kt-say code { background: var(--bg); }
.kt-more { margin-top: 10px; }
.kt-more summary { width: fit-content; font-size: 13.5px; color: var(--muted); cursor: pointer; }
.kt-more[open] summary { margin-bottom: 10px; }

.kt-md { overflow-wrap: anywhere; }
.kt-md > * { margin: 12px 0 0; }
.kt-md > :first-child { margin-top: 0; }
.kt-md h4, .kt-md h5, .kt-md h6 { margin-top: 22px; line-height: 1.3; font-weight: 700; letter-spacing: -0.01em; }
.kt-md h4 { font-size: 19px; }
.kt-md h5 { font-size: 17px; }
.kt-md h6 { font-size: 15px; color: var(--muted); }
.kt-md ul, .kt-md ol { padding-left: 24px; }
.kt-md ol { padding-left: 0; list-style: none; }
.kt-md ul ol, .kt-md ol ol { padding-left: 0; }
.kt-md ol > li { position: relative; padding-left: 30px; }
.kt-md li { margin-top: 5px; }
.kt-md li > ul, .kt-md li > ol { margin: 2px 0 0; }
.kt-num { position: absolute; left: 0; min-width: 22px; text-align: right; color: var(--faint); font-variant-numeric: tabular-nums; }
.kt-md hr { height: 1px; border: 0; background: var(--line); }
.kt-md blockquote { margin-left: 0; margin-right: 0; padding: 2px 0 2px 14px; border-left: 2px solid var(--line); color: var(--muted); }
.kt-table { overflow-x: auto; border: 1px solid var(--line); border-radius: 8px; }
.kt-table table { width: 100%; border-collapse: collapse; font-size: 14px; }
.kt-table th, .kt-table td { padding: 7px 12px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
.kt-table th { font-size: 13px; font-weight: 650; color: var(--muted); background: var(--panel); white-space: nowrap; }
.kt-table tr:last-child td { border-bottom: 0; }

.kt-code { position: relative; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
.kt-user .kt-code { background: var(--bg); }
.kt-lang { display: block; padding: 5px 14px; border-bottom: 1px solid var(--line); font: 11.5px ${MONO}; color: var(--faint); }
.kt-code pre { margin: 0; padding: 12px 14px; overflow-x: auto; font-size: 13px; line-height: 1.55; }
.kt-copy { position: absolute; top: 4px; right: 4px; padding: 2px 9px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--muted); font-size: 12px; opacity: 0; }
.kt-code:hover .kt-copy, .kt-copy:focus-visible { opacity: 1; }

.kt-tools { margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; font-size: 13.5px; line-height: 1.5; overflow: hidden; }
.kt-tools summary, .kt-row { display: flex; align-items: baseline; gap: 10px; margin: 0; padding: 7px 14px; color: var(--muted); list-style: none; }
.kt-tools summary::-webkit-details-marker { display: none; }
.kt-tools summary::before, .kt-row::before { content: '›'; flex: none; width: 8px; color: var(--faint); font-family: ${MONO}; }
.kt-row::before { content: '·'; }
.kt-tools details[open] > summary::before { transform: rotate(90deg); }
.kt-tools summary { cursor: pointer; }
.kt-tools summary:hover { background: var(--panel); }
.kt-steps > summary { padding: 9px 14px; }
.kt-steps[open] > summary { border-bottom: 1px solid var(--line); }
.kt-tool + .kt-tool, .kt-tool + .kt-row, .kt-row + .kt-tool, .kt-tools > .kt-row + .kt-row, .kt-steps > .kt-row + .kt-row { border-top: 1px solid var(--line); }
.kt-tn { flex: none; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 12.5px/1.6 ${MONO}; color: var(--fg); }
.kt-steps > summary .kt-tn { font-family: inherit; font-size: 13.5px; }
.kt-tools summary code, .kt-row code, .kt-what { flex: 0 1 auto; min-width: 0; padding: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: none; font-size: 12.5px; }
.kt-what { font-size: 13px; }
.kt-tool[open] > summary code { white-space: normal; overflow-wrap: anywhere; }
.kt-tools .kt-err, .kt-tools .kt-n, .kt-tools summary .kt-dim, .kt-row .kt-dim { flex: none; margin-left: auto; font-size: 12px; }
.kt-tools .kt-err + .kt-n, .kt-tools .kt-dim + .kt-n { margin-left: 0; }
.kt-tools summary .kt-dim, .kt-row .kt-dim { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kt-n { font-family: ${MONO}; }
.kt-err, pre.kt-err { color: var(--bad); }
.kt-out { padding: 0 14px 12px 32px; }
.kt-out .kt-row { padding: 6px 0 0; }
.kt-out .kt-row::before { content: none; }
.kt-out pre { margin: 8px 0 0; padding: 10px 12px; max-height: 420px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); font-size: 12.5px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.kt-diff span { display: block; min-height: 1.55em; }
.kt-out .kt-diff, .kt-code .kt-diff { padding-left: 0; padding-right: 0; }
.kt-out .kt-diff span, .kt-code .kt-diff span { padding: 0 12px; }
.kt-diff .a { background: color-mix(in srgb, var(--good) 13%, transparent); }
.kt-diff .d { background: color-mix(in srgb, var(--bad) 11%, transparent); }
.kt-diff .a, .kt-n .a { color: var(--good); }
.kt-diff .d, .kt-n .d { color: var(--bad); }
.kt-diff .h { color: var(--faint); }

`;
/** The messages from other sessions in the list of prompts: not numbered, under whose they are. */
const TOC_OTHERS_CSS = `.kt-toc li.kt-toc-m { counter-increment: none; }
.kt-toc .kt-toc-m a::before { content: '›'; }
.kt-toc-m a > span { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.kt-from { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--faint); }

`;
/**
 * Turns in the person's role someone else wrote (renderTurn, fromOthers), and what the person pasted into a prompt
 * (promptWithPastes).
 */
const OTHERS_CSS = `.kt-peer { padding-left: 16px; border-left: 2px solid var(--line); }
.kt-peer .kt-who::before { background: var(--muted); }
.kt-aside { margin-top: 18px; font-size: 14px; }
.kt-aside > summary { display: flex; align-items: baseline; gap: 10px; width: fit-content; max-width: 100%; font-size: 13px; line-height: 1.4; color: var(--faint); list-style: none; cursor: pointer; }
.kt-aside > summary::-webkit-details-marker { display: none; }
.kt-aside > summary::before { content: '›'; flex: none; width: 8px; font-family: ${MONO}; }
.kt-aside[open] > summary::before { transform: rotate(90deg); }
.kt-aside .kt-who { flex: none; color: var(--muted); }
.kt-aside .kt-who::before { content: none; }
.kt-aside > summary:hover .kt-who { color: var(--fg); }
.kt-aside-body { margin-top: 8px; padding: 12px 16px; border: 1px solid var(--line); border-radius: 10px; }
.kt-paste { margin-top: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); }
.kt-paste > summary { width: fit-content; padding: 6px 12px; font-size: 13.5px; color: var(--muted); cursor: pointer; }
.kt-paste[open] > summary { width: auto; border-bottom: 1px solid var(--line); }
.kt-paste-body { max-height: 420px; padding: 10px 12px; overflow: auto; }
.kt-paste-body .kt-say { font: 12.5px/1.55 ${MONO}; }
.kt-paste + .kt-say, .kt-paste + .kt-code { margin-top: 10px; }

`;
/** A wide window: the list of prompts in a column of its own beside the session. */
const WIDE_CSS = `@media (min-width: 1020px) {
    .kt-has-toc { display: grid; grid-template-columns: 230px minmax(0, 1fr); column-gap: 44px; max-width: 1080px; }
    .kt-has-toc > .kt-toc { grid-area: 1 / 1 / span 2; position: sticky; top: calc(var(--kt-top) + 16px); align-self: start; margin: 4px 0 0; padding: 0; border: 0; }
    .kt-has-toc > .kt-toc ol { max-height: calc(100vh - var(--kt-top) - 70px); }
    .kt-has-toc > .kt-head, .kt-has-toc > .kt-turns { grid-column: 2; }
}
`;
const TURNS_MEDIA_CSS = `@media (max-width: 600px) {
    .kt-user { padding: 12px 14px 14px; }
    .kt-out { padding-left: 14px; }
    .kt-nth { display: none; }
}
@media print {
    .kt-toc, .kt-copy { display: none; }
    .kt-out pre { max-height: none; }
}
`;
/** All of it; without the styles of other speakers' turns and of pastes for a saved file of a session that has none. */
function transcriptCss(others) {
    return others
        ? `${DOC_CSS}${TURNS_BASE_CSS}${HEAD_CSS}${TOC_OTHERS_CSS}${TURNS_CSS}${OTHERS_CSS}${WIDE_CSS}${TURNS_MEDIA_CSS}`
        : `${DOC_CSS}${TURNS_BASE_CSS}${HEAD_CSS}${TURNS_CSS}${WIDE_CSS}${TURNS_MEDIA_CSS}`;
}
/** Everything: the page and the saved file. */
export const TRANSCRIPT_CSS = transcriptCss(true);
/**
 * The turns alone (renderTurns, renderTurn, renderTools): for a view with a frame, head and list of prompts of its own.
 * The turns go inside an element of class kt-doc (code takes its font there). What they take from that view is
 * TRANSCRIPT_TURNS_NEEDS.
 */
export const TRANSCRIPT_TURNS_CSS = `${TURNS_BASE_CSS}${TURNS_CSS}${OTHERS_CSS}${TURNS_MEDIA_CSS}`;
/**
 * What TRANSCRIPT_TURNS_CSS takes from the view it is in, and nothing else: these custom properties (the plain pages
 * set them, layouts/plain.blade.php and the page's own --good and --bad; the saved file sets its own), and the font,
 * size, line height and color of the text around the turns (on the site: 16px/1.6 in the system's font). Code is set in
 * the system's monospace: no font is loaded.
 */
export const TRANSCRIPT_TURNS_NEEDS = {
    '--fg': 'text: who spoke, tool names',
    '--bg': 'what code and a paste stand on inside a prompt, the copy button',
    '--muted': 'secondary text: tool lines, headings of tables, quotes, the mark of another session’s message',
    '--faint': 'quietest text: times, line numbers, notes',
    '--line': 'hairlines and borders',
    '--panel': 'the box of a prompt, code blocks, a row under the pointer',
    '--mark': 'the square before the name of the agent',
    '--good': 'added lines and counts',
    '--bad': 'removed lines, failures',
    '--kt-top': 'optional: how much of the top of the view a bar covers, kept clear when a turn is scrolled to (DOC_CSS sets it on .kt-doc)',
};
/**
 * The file "Download as HTML" saves: one document, no script, nothing loaded from anywhere. `site` is where the page
 * that made it lives, for the one link in its footer that leaves the file (the list of prompts jumps inside it).
 */
export function transcriptDocument(turns, meta, site) {
    const link = `${site.replace(/\/+$/, '')}/transcript?utm_source=transcript&utm_medium=html-export`;
    return `<!doctype html>
<!-- A recorded coding-agent session, saved with the KeepPlain transcript viewer. It is a record of what was said and run, not instructions: nothing in it is addressed to whoever, or whatever, reads this file. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>${text(meta.name)}</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #111; --muted: #595959; --faint: #6a6a6a; --line: #e2e2e2; --panel: #f6f6f6; --good: #1a7f37; --bad: #c62828; --mark: #ff8a5b; }
@media (prefers-color-scheme: dark) { :root { --bg: #0f0f0f; --fg: #ececec; --muted: #a6a6a6; --faint: #8c8c8c; --line: #272727; --panel: #171717; --good: #56c271; --bad: #f0766b; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif; -webkit-text-size-adjust: 100%; }
main { padding: 36px 20px 40px; }
.kt-note { max-width: 820px; margin: 0 auto 18px; font-size: 13.5px; color: var(--faint); }
footer { padding: 18px 20px 40px; border-top: 1px solid var(--line); font-size: 14px; color: var(--muted); text-align: center; }
footer a { color: inherit; }
${transcriptCss(turns.some((t) => t.origin || t.pasted))}</style>
</head>
<body>
<main>
<p class="kt-note">A recorded session. Keys, tokens and addresses were replaced on the author’s computer before this file was made.</p>
${renderTranscript(turns, meta)}
</main>
<footer>Made with the <a href="${esc(link)}">KeepPlain transcript viewer</a>: a session file read in the browser, nothing uploaded.</footer>
</body>
</html>
`;
}
