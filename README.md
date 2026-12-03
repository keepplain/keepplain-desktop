# KeepPlain app

A window over the `keepplain` CLI ([keepplain/keepplain-plugin](https://github.com/keepplain/keepplain-plugin)) for macOS and Windows: it
connects the coding agents, reads their sessions on this computer into a local index and shows them (every session and
its turns, search, the tasks they make up, where each line of a file came from, the memory the agents are given, the
tokens spent, the disk used), changes the settings, and sends a session to the site only after a confirmation screen.
Every screen reads the CLI (a command's `--json` output or `keepplain serve --stdio`), and every change is a command or
a `serve` method, so the app does nothing the CLI cannot do and keeps nothing of its own but its window's size, its
theme and the person's answers to its two questions, cloud sync and usage reports (`settings.json`, src/main/prefs.mjs).

## What it looks like

Everything works on this computer, without an account: the app reads the sessions Claude Code, Codex, Cursor, Pi and
Antigravity leave on disk, and the index and the memory stay in `~/.keepplain`. Signing in is only for what needs the
site: sending a session you pick to your private drafts and getting your coding rules from there. The pictures show
invented demo projects.

![Home](docs/screenshots/home.png)
Home: what is on this computer, what waits for you, the latest sessions.

![Sessions](docs/screenshots/sessions.png)
Sessions: every session of every agent, by day, project or agent.

![One session](docs/screenshots/session.png)
One session: the prompts, the agent's answers and each change it made.

![Search](docs/screenshots/search.png)
Search: the words in every session, best tasks first, the turn a click away.

![Blame](docs/screenshots/blame.png)
Blame: each line of a file with the request and the session behind it, and the Why panel for the lines picked.

![Memory](docs/screenshots/memory.png)
Memory: what agents proposed to remember, who it would be given to, and Accept or Reject.

![Tasks](docs/screenshots/tasks.png)
Tasks: sessions gathered into the tasks they belong to.

![Statistics](docs/screenshots/statistics.png)
Statistics: the tokens the agents spent and their API-price equivalent, by day, model, agent and project.

![Storage](docs/screenshots/storage.png)
Storage: what KeepPlain keeps on this computer, by part, and what can be cleared.

## Screens and the commands behind them

| Screen | Commands |
| --- | --- |
| Welcome (three steps) | `status --json` (the agents found), `login --json --client=desktop` (opens the browser, waits for Connect), `enable --yes --agent=<found> --json`; connecting also turns on the index of this computer's sessions and starts reading them in the background (`serve --stdio`'s `index.enable`, `index.run`: the button says so, nothing waits on it); last, whether sessions also go to the cloud, no by default, as `auto off\|on --agent=<id>` for the connected agents. Someone signed in and connected before never sees it |
| The index, in the sidebar | `index.status`, `index.run` and its notifications, `index.count`: how far a run is (it outlives the app: after a restart the real state shows), the details a click away, a short summary that goes by itself; a run that stopped or failed, an old program and a window that takes no decisions are explained with their button. For someone set up before, the index starts by itself when the app starts |
| Home | `status --json` (account, agents, last session sent), `whoami --json` (does the sign-in still work), `enable` / `disable --yes --agent=<id> --json` per switch; this computer's index (`index.status`); what waits in Memory; once, for someone set up before the local version, the cloud question |
| Memory | `serve --stdio`, the `memory.*` methods: what the agents proposed to remember in every project (accept, reject, skip; a replacement beside the record it switches off, with Undo), the site's rules as one group, records marked "check" and agents' archive requests; the records in force by project and status, one record with its history (a decision not taken in the app is marked), a record of one's own, the counters (the number on the sidebar) and confirming in the agent's chat. Each decision names the version shown: one that changed meanwhile is shown again, never decided unseen |
| Sessions | `serve --stdio`'s `sessions.projects`, `sessions.list`: every session of the local index, grouped by day, a project or all, an agent or all, found by its name, each with its prompts (a session another one ran: "Run by a session" and the messages it was sent); a row opens the session, Back returns to the same place, Send… stays beside it. While the index is built the list says so and shows what is in it; without one (none yet, or a program without `serve`) it says why, and lists `sessions --all --json` (the last 30 days) to send |
| Tasks | `serve --stdio`'s `tasks.list` (every task of a project or all, the latest first: a long list drawn as it is seen and read a page at a time as it is scrolled to), `tasks.get` (one task's page: all its sessions, how each came into it, the doubts it is in) and `tasks.doubts` / `tasks.decide`: the sessions the grouping was unsure of, each with the task it may belong to (its latest sessions), the score and what the two visibly share, both sides to open; "The same task" (Y) or "No, separate" (N) in one action; Undo (U) on the line the answer leaves takes it back (`tasks.withdraw`: grouped as before, the question waiting again in its place), and so do "Take back my answer" on a task's page and "Take back" in a session's head for a session you put in its task. The sidebar shows how many wait (quietly). Opened from the sidebar, from a session's head (its task) and from a Search result ("Open the task"); Back returns to the same place. ↑ ↓ move, Enter opens, Esc goes back |
| Search | `serve --stdio`'s `search.query` as you type (one request out at a time, the newest waiting, an answer to older words never drawn), in a project or in all of them (`sessions.projects`): tasks best first, each with the sessions the words are in, where (title, text, a change), an excerpt with the typed words marked and whose turn it was when not yours; a click or Enter opens the Session screen at that turn, Back returns to the same results and place; more as you scroll (`next_cursor`). Without words, a project's latest tasks (`tasks.get` opens the latest session of one). Ctrl/Cmd+K or / opens it from any screen; ↑ ↓ move, Esc clears or returns to the field |
| Session | `sessions.get` (the head: agent, project, when, how long, prompts, tool calls, files changed; the messages other sessions sent; what the privacy check replaced; the prompts and those messages to jump by) and `sessions.turns`, a part at a time: the turns drawn by the site's own code (`src/renderer/lib/site/`, written by `npm run desktop:sync` in the site's repository: never edit them here), only what is in view in the page. Jumps to a prompt, to turn N (g), to the start and the end (Home, End) read their part first; j and k go to the next and previous prompt. Opened from Sessions, from Search (the turn found), from a task's page and from a Memory record (its source turn); its task opens from its head, and Back from there returns to the same turn |
| Confirmation | `preview <id> --whole --agent=<id> [--private \| --team=<slug>] --json` (who can see it, the secrets found and hidden, what is included), then `send <id> --json` or `discard <id> --json`; Esc cancels, Ctrl/Cmd+Enter sends |
| Statistics | `serve --stdio`'s `stats.usage`: the tokens the agents spent and their cost at the API's list prices (said on sight: not what a subscription costs), for 7, 30, 90 days or all time in this computer's days (`tz`), by day (cost or tokens), by model (each with its whole price per million tokens and its long-prompt rates; "No price" for a model the table lacks, never $0, and a total missing some marked incomplete with how many tokens), by agent and by project; a click on a model, agent or project narrows everything to it. The kinds of tokens (input, cache written for 5 minutes and an hour apart, cache read, output) and the tokens of long-prompt calls; the notes a figure carries, in words; the sessions without token counts. `stats.prices`: where the table is from (the site, saved, the program's own), "Check now" (answered by the `stats.prices` notification) and the switch that lets the program ask the site at all, with what that request carries. Read again on each index run's end and every 10 s while one goes |
| Storage (a page of Settings) | `serve --stdio`'s `storage.usage`: what KeepPlain takes on this computer and where (the folder's path), by part in plain words (the index of sessions, the memory, snapshots, copies for readers, other), the index's and the copies' agents and projects (the five biggest, every project a click away in its own scroll); `storage.clear` one part at a time (index, snapshots, readers' copies), each after the window's own confirmation (Cancel is its default: Enter does not clear) that says what comes back, what does not (the index's sessions whose files are gone, by number) and what stays, then how much came back and what could not be removed; the memory is never cleared. `index.run {rebuild}` ("Read every session again…", confirmed) and, after a clear, "Read my sessions back". `storage.keep`: everything, 1 year, 90 or 30 days, each saying what it takes out now, a shorter one confirmed, applied in the background (`storage.pruned`). Opened from the Settings card and from Home's card of this computer; Esc goes back |
| Settings | `auto off\|on\|team --agent=<id>` for each connected agent, `rules on\|off`, `nudge on\|off`, `privacy set` (the words as chips, saved as each is added or removed), `disable --yes` then `logout` |

Nothing is sent without the confirmation screen: the main process (`src/main/api.mjs`) runs `send` only for a session
it previewed for that screen, once, within the half hour keepplain keeps a preview. Cancel or leaving the screen runs
`discard`. The window has no Node and no network: it asks the main process through `preload.cjs` for the methods
`api.mjs` has, each of which builds its command itself from checked values. Links open in the browser, and only the
site's.

## Look

The site's own: its palette (`resources/css/app.css` on KeepPlain), dark by default and light when the system is, Geist
Sans and Geist Mono (in `src/renderer/fonts`, SIL Open Font License, `LICENSE-Geist.txt`), the brand kit's mark drawn the
way the site's `BrandMark.vue` draws it, and the site's two-letter agent glyphs. `build/icon.png` is the brand kit's
`icon.svg` on its light background (#F8F7F3), 1024 px. The window works from 760 × 520: below 900 px wide the sidebar
keeps its icons only.

## The CLI inside

The app carries the single `keepplain` file of the plugin's release that `package.json` names (`keepplainCli`):
`scripts/stage-cli.mjs` downloads it from that release, checks it against the release's `SHA256SUMS` and puts it in
`resources/bin`. At start the app puts it in `~/.keepplain/bin`, where `install.sh` and `install.ps1` do, when that file is missing or older,
and runs that one. The agents' hooks call the file by its path, so they keep working without the app. A newer file there
(`keepplain update`) is kept. An app opened from the Dock gets launchd's short PATH: `src/main/cli.mjs` asks the
login shell for its PATH, so `claude`, `codex` and `pi` are found. A session whose folder is gone (a removed worktree) is
still sent: keepplain finds it by its id, run from the home folder.

A VPN that takes all traffic needs nothing. One in system-proxy mode (v2rayN, Clash, Hiddify and the like) sets a proxy in
the system settings. The standalone CLI reads Windows manual settings itself; the app also resolves PAC/WPAD. Before each
command the main process asks Chromium which proxy the site goes through (`session.resolveProxy`) and passes it on as
`HTTPS_PROXY`/`HTTP_PROXY` (`src/main/proxy.mjs`), an HTTP or SOCKS5 one. A proxy named in the environment stays.

## Develop

```bash
npm install
npm run stage-cli
npm start
```

`npm run stage-cli` downloads the CLI for this computer (kept in `resources/cli` while it matches the release's
`SHA256SUMS`). `KEEPPLAIN_CLI_FILE=<path> npm run stage-cli` stages a file of your own instead, such as one that
`npm run build` made in a checkout of the plugin (`dist/keepplain-<platform>-<arch>`), to try a CLI not released yet. To try the
app beside your real setup, point it somewhere else: `KEEPPLAIN_HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`,
`CURSOR_CONFIG_DIR`, `PI_CODING_AGENT_DIR`, `KEEPPLAIN_URL` and `KEEPPLAIN_APP_DATA` (the app's own settings folder)
all pass through. `KEEPPLAIN_APP_CLI=<path>` runs that keepplain instead of installing one.

`npm test` runs the main process's tests under Node (no Electron needed). `npm run dist` builds the installer for this
computer into `out/`.

The window's page is built from `src/renderer` into `dist/renderer` by `scripts/build-renderer.mjs` (esbuild: one
`app.js`, one `app.css`, the fonts and `index.html`); `npm start` and `npm run dist` build it first, `npm run build` builds
it alone, and `npm run watch` builds it again on every change (reload the window with Ctrl+R). The code stays plain
JavaScript. The installer carries `dist/renderer` and `src/main`, not the renderer's sources or source maps.

The page: `app.js` starts it; `core.js` holds the state the screens share, the bridge to the app (`call`, and `serve`
for `keepplain serve`) and the loaders; `shell.js` draws the frame and hands the page's events to the screen that owns
them; each screen is one file in `screens/`. A new screen: a file in `screens/` that calls `registerScreen({id, view,
nav, enter, actions…})` (the fields are described at the top of `shell.js`), and one line in `screens/index.js`, where
the order is the sidebar's. Its own state, styles (`import './memory.css'`) and icons (`addIcons`) stay in its file. A
long list goes through `lib/vlist.js`: `virtualList(id, {count, key, estimate, html})` in the screen's HTML draws only
the items in view.

`keepplain serve --stdio` (the plugin's `scripts/local/serve.mjs`) is the one long-lived process the screens of this
computer's data read through: `src/main/serve.mjs` starts it on the first request, speaks JSON-RPC to it a line at a
time and starts it again when it stopped (not in a loop). The page calls `window.ct.call('serve', {method, params})`,
and only the methods `SERVE_METHODS` in `src/main/api.mjs` lists get through: a screen adds the ones it needs there.

## Windows

`npm run dist` on Windows makes `out/KeepPlain-Setup-<version>.exe` (about 135 MB: Electron and the keepplain file).
It installs for the current user without admin rights into `%LOCALAPPDATA%\Programs\keepplain-desktop`, with Start
menu and desktop shortcuts and a "KeepPlain" entry in Settings → Apps; `/S` installs silently, and the uninstaller
takes all of that away again. `~/.keepplain` stays: the agents' hooks use the keepplain file there. Unsigned, the
installer meets SmartScreen ("Windows protected your PC" → More info → Run anyway) until a code-signing certificate signs it.

The app's keepplain carries the plugin's version number, which an older build may share (an unreleased one in
development, or the release before `--json`): a file in `~/.keepplain/bin` that does not answer `nudge --json` is
replaced by the app's own when that one does (`speaksJson` in `src/main/cli.mjs`), whatever the numbers say.

## Microsoft Store

The Store takes an MSIX package and signs it itself, so the Store copy needs no code-signing certificate (the `.exe`
from the website stays unsigned until one exists). `npm run dist:store` (on Windows, with the Windows SDK) builds
`out/KeepPlain-<version>-store.appx`: `scripts/dist-store.mjs` stages the CLI and runs electron-builder's `appx`
target with the SDK's `makeappx.exe`, because electron-builder's own copy may not start on a newer Windows. The tag
workflow builds the same as the `store-msix` artifact, kept out of the GitHub release; upload it in Partner Center.

- The package identity in `package.json` (`build.appx`: `identityName`, `publisher`, `publisherDisplayName`) must be
  Partner Center's, from Product management → Product identity. The placeholders there are refused by both builds.
- The package is a full-trust desktop app (`runFullTrust`): Partner Center asks why; it is an Electron app that runs
  the coding agents' own command-line tools to add its plugin to them.
- The Store copy does not update itself: the Store does (`process.windowsStore`, `src/main/updater.mjs` "store").
- MSIX gives the app and the processes it starts their own view of AppData (writes go to the package's folder, reads
  fall through to the real files). Nothing the agents read later lives there: `~/.keepplain` and the agents' folders
  (`~/.claude`, `~/.codex`, `~/.cursor`, `~/.pi`) are outside AppData. Checked with the package registered for
  development and the app run inside it (`Invoke-CommandInDesktopPackage`): the CLI, the laid-out plugin and the
  agents' changes were the real files, and the CLI read the Claude app's real AppData.

## Updates

The installed app updates itself (`src/main/updater.mjs`, electron-updater). At start (after 15 s) and every six hours it
lists the repository's releases, takes the newest `desktop--vX.Y.Z` one that has `latest.yml` (`src/main/updates.mjs`:
not GitHub's "latest release", since one still uploading has no `latest.yml` yet), and downloads the installer from that release in the background,
only the changed blocks when the `.blockmap` of the installed version is there too. The sidebar then says "Update ready:
restart"; the installer also goes in by itself when the app quits. Settings shows the state and has "Check for updates".
The new version brings its own keepplain, which replaces the one in `~/.keepplain/bin` unless that one is newer.

So a release needs, beside the installer, its `latest.yml` and `.blockmap` (the workflow uploads them). The installer
keeps a copy of itself in `%LOCALAPPDATA%\keepplain-desktop-updater` as the base for the next update;
`build/installer.nsh` removes it on uninstall (not on an update). `KEEPPLAIN_APP_NO_UPDATE=1` turns the checks off;
`KEEPPLAIN_APP_RELEASES_URL`, `KEEPPLAIN_APP_DOWNLOADS_URL`, `KEEPPLAIN_APP_UPDATE_DELAY_MS` and
`KEEPPLAIN_APP_NO_RELAUNCH=1` point a test at a stand-in for GitHub. A copy that is not installed (`npm start`) never checks.

## Release

Tag `desktop--vX.Y.Z` (matching `package.json`): `.github/workflows/release.yml` builds the `.dmg` (Apple silicon and
Intel) and the Windows `.exe` with the `keepplainCli` release inside, and publishes them as a release here. To ship a
newer CLI, raise `keepplainCli` to a released version (a `keepplain--vX.Y.Z` release of the plugin) first. Without signing secrets the macOS app is
signed ad hoc and the Windows installer is unsigned; the workflow says which secrets sign and notarize them.

The CLI now also reads Windows manual Internet Settings when run without the app (including agent hooks), if no proxy environment variable is set. The app still resolves PAC/WPAD with Chromium; standalone CLI supports manual settings only. See the [plugin README](https://github.com/keepplain/keepplain-plugin#readme) for precedence and bypass rules.
