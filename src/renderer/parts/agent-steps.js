// Connecting and disconnecting agents, as the welcome and Home show it: enable's and disable's events, one line per
// agent, and the closing notes worth reading.
import { agentName, esc, icon } from '../lib/html.js';
import { render } from '../core.js';

/** enable's and disable's events, one line per agent. */
export function onAgentEvent(e, list) {
    if (e.event !== 'step') return;
    let step = list.find((s) => s.agent === e.agent);
    if (!step) list.push((step = { agent: e.agent }));
    step.status = e.status;
    step.off = /take KeepPlain off|uninstall/.test(e.text);
    step.message = e.status === 'failed' ? e.message : null;
    step.details = e.status === 'failed' ? e.details : null;
    render();
}

function stepHtml(s) {
    const name = agentName(s.agent);
    const verb = s.off ? ['Disconnecting', 'disconnected', 'disconnect'] : ['Adding KeepPlain to', 'ready', 'add KeepPlain to'];
    const text = s.status === 'running' ? `${verb[0]} ${name}…` : s.status === 'done' ? `${name} ${verb[1]}` : `Could not ${verb[2]} ${name}`;
    const ico = s.status === 'running' ? '<span class="spinner"></span>' : icon(s.status === 'done' ? 'check' : 'x', 'sm');

    return `<li class="${s.status}"><span class="ico">${ico}</span><div class="grow">${esc(text)}
        ${s.message ? `<div class="faint small">${esc(s.message)}</div>` : ''}
        ${s.details ? `<details><summary>What ${esc(name)} said</summary><pre>${esc(s.details)}</pre></details>` : ''}</div></li>`;
}

export function agentSteps(list) {
    return list.length ? `<ul class="mini">${list.map(stepHtml).join('')}</ul>` : '';
}

/** An agent's note: its first sentence, and the rest (often a command and a long path) a click away. */
export function noteHtml(note) {
    const [first, ...rest] = String(note).split(/(?<=\.)\s+/);

    return `<div class="agent-note">${icon('alert', 'sm')}<div class="grow">${esc(first)}${rest.length ? `<details><summary>How to add it by hand</summary><p class="breakable">${esc(rest.join(' '))}</p></details>` : ''}</div></div>`;
}

/** The outcomes (setup.js, agentOutcomes) as the welcome shows them when no agent was connected: one line each, with what it said. */
export function outcomesHtml(list) {
    if (!list.length) return '';

    return `<ul class="mini outcomes">${list
        .map((o) => (o.status === 'skipped' ? `<li class="skipped"><span class="ico">${icon('x', 'sm')}</span><div class="grow">Not added to ${esc(o.name)}${o.note ? noteHtml(o.note) : ''}</div></li>` : stepHtml(o)))
        .join('')}</ul>`;
}

/** The closing notes of enable worth reading: restart, trust the hooks, steps by hand. */
export function todo(done) {
    const restart = (done?.installed ?? []).map((a) => `${a.restart} to load the plugin.`);
    // The import of past sessions has its own line on the welcome.
    const notes = (done?.notes ?? []).filter((n) => !/is installed\. /.test(n) && !/^Not signed in/.test(n) && !/past sessions? (to your private drafts|will go)/.test(n));

    return [...restart, ...notes];
}
