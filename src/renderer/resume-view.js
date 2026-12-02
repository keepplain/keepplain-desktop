// The Session screen's way back into the session's agent (src/main/resume.mjs makes the way, in the app, from the
// index and this computer):
//   - "Open in Claude" / "Open in Codex": its conversation in the agent's own app, where the app is installed and knows it;
//   - "Continue in Claude Code" (or, beside the app's, "In a terminal"): a terminal in its folder with the resume command;
//   - "Copy command": the line for a terminal of one's own.
// Where it has both, the one the person used last for this agent goes first (main keeps it), the other beside it,
// quieter. No way (an agent without one): nothing. A way that cannot work here: why, in words.
import { esc, icon } from './lib/html.js';

/** The head's buttons and note for $way (resumeWay's answer, or null), busy while one is being opened. */
export function resumeHtml(way, { busy = false } = {}) {
    if (!way) return '';
    const off = busy ? 'disabled aria-busy="true"' : '';
    const kind = (place) => (place === way.first ? 'btn sm' : 'btn sm ghost');
    const inApp = way.app
        ? `<button class="${kind('app')}" type="button" data-action="sv-resume-app" ${off} title="${esc(`Opens this conversation in the ${way.app.name} app`)}">${icon('out', 'sm')}Open in ${esc(way.app.name)}</button>`
        : '';
    // Beside the app's: the terminal says what it is, and that the two would write to one conversation.
    const terminalTitle = way.app
        ? `Opens a terminal in ${way.folder} and runs: ${way.line}. If it is still open in the ${way.app.name} app, both would write to it.`
        : `Opens a terminal in ${way.folder} and runs: ${way.line}`;
    const inTerminal = way.open
        ? `<button class="${kind('terminal')}" type="button" data-action="sv-resume" ${off} title="${esc(terminalTitle)}">${icon('terminal', 'sm')}${way.app ? 'In a terminal' : `Continue in ${esc(way.name)}`}</button>`
        : '';
    const copy = way.line
        ? `<button class="btn sm ghost" type="button" data-action="sv-resume-copy" title="${esc(`The command for a terminal of your own: ${way.line}`)}">${icon('copy', 'sm')}Copy command</button>`
        : '';
    const buttons = (way.first === 'terminal' ? [inTerminal, inApp] : [inApp, inTerminal]).join('') + copy;
    const why = way.why ? `<p class="sv-resume-why small muted">${esc(way.why)}</p>` : '';

    return `<div class="sv-resume">${buttons ? `<div class="sv-resume-row">${buttons}</div>` : ''}${why}</div>`;
}
