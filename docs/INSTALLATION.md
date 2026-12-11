# Installation

CTK is a Claude Code **plugin** (skills, agents, and a "mod" that enforces the team cap and
draws the team band). You can install it with Claude Code alone, with no build and no
command line tool. An optional `ctk` **command line tool** adds a status line, edits the
Agent Teams flag for you, syncs a profile between machines and keeps an undo ledger.

| Path | You need | You get |
|---|---|---|
| [Native install](#install-the-plugin-native) (recommended) | Claude Code 2.1.287 or newer, and access to the GitHub repository | Skills (4), agents (5), the mod with default options (cap 5), `/ctk-doctor`, `/ctk-stats` |
| [Optional CLI](#the-optional-ctk-cli) | Node 22 or newer and a checkout or tarball | Everything above registered from a local directory, plus the status line, the teams-flag edit, profiles and sync, rollback |

## Prerequisites

| Need | Version | Check |
|---|---|---|
| Claude Code | 2.1.287 or newer for the mod (the cap and the band). Older builds still get the skills and agents. | `claude --version` |
| git | for the native install (Claude Code clones the repository) and for `ctk sync` | `git --version` |
| Node.js | only for the optional CLI: 22 or newer (CI tests 22 and 24) | `node --version` |

To see what is already installed before you change anything, run `claude plugin list` and `claude plugin marketplace list`.
The install commands below are safe to repeat: they answer "already on disk" and "already installed".

Installing needs no login: every command on this page was run against a logged-out Claude
Code in a scratch config directory. You do need to log in to use a team.

## Install the plugin (native)

In Claude Code, three steps:

1. `/plugin marketplace add tc3oliver/claude-team-kit`
2. `/plugin install ctk@ctk-kit`
3. `/reload-plugins` (or restart Claude Code)

The same from a shell, which is what was run for this page:

```sh
claude plugin marketplace add tc3oliver/claude-team-kit
claude plugin install ctk@ctk-kit
```

```
Clone complete, validating marketplace…
✔ Successfully added marketplace: ctk-kit (declared in user settings)
Installing plugin "ctk@ctk-kit"...✔ Successfully installed plugin: ctk@ctk-kit (scope: user)
10 userConfig options not yet set — run /plugin configure ctk@ctk-kit in Claude Code, or pass --config KEY=VALUE.
```

The "10 userConfig options not yet set" line (captured on an older build; the current plugin declares 13 options, so it reads 13) is harmless: every option has a default (cap 5,
models `haiku`, `sonnet`, `sonnet`, `opus`, band on, stats on). Change them later, see
[Options](#options). The install writes only what Claude Code writes for any plugin:

```json
{
  "extraKnownMarketplaces": { "ctk-kit": { "source": { "source": "github", "repo": "tc3oliver/claude-team-kit" } } },
  "enabledPlugins": { "ctk@ctk-kit": true }
}
```

The plugin cache lives at `<config>/plugins/cache/ctk-kit/ctk/<version>` — the last path segment is the plugin version
(`0.1.17`; the 0.1.8 cache measured about 890 KB).
`claude plugin details ctk@ctk-kit` listed the skills `debug, review, team`, 4 agents, and an
always-on estimate (about 187 tokens on Claude Code 2.1.294; the estimator has a floor of about 40
per component since, so it prints about 40 for each of the 8 components now). The measured cost is in
[NATURAL-LANGUAGE](NATURAL-LANGUAGE.md#always-on-cost).

**The repository is public**, so no credentials are needed. A stranger-style run (empty `HOME`,
clean environment, ssh blocked, one macOS machine, Claude Code 2.1.294) cloned it over HTTPS on its
own, installed the plugin and ran `/ctk-doctor` through `claude -p`. That run did not call a model and
did not type `/plugin install` interactively; see [LIMITATIONS](LIMITATIONS.md#the-native-install).

## One-time setup: Agent Teams

Nothing in a native install turns Agent Teams on. They are experimental and are switched on
by an environment variable that you add once to `settings.json` (`~/.claude/settings.json`, or
`$CLAUDE_CONFIG_DIR/settings.json` if you use that variable), then restart Claude Code:

```json
{ "env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" } }
```

Optional: on Claude 5.x models Claude Code omits the Task tools by default, so `/ctk:team`
coordinates by messages and the band shows no task counts. To get the shared task list, also
add `"CLAUDE_CODE_ENABLE_TODO_TOOLS": "1"` to the same `env` object. It adds tool definitions to
every session, which is why it is off by default.

If you run `/ctk:team` before this, the skill checks first (its preflight): if the status tool
`ctk_team_status` is missing it says the mod is inactive and that the cap, band and stats are
off; if teams are not enabled it spawns nothing and prints the line above. It edits
`settings.json` only if you say yes, and then through the Edit tool, so you approve the change.

## Verify

Run `/ctk-doctor` in Claude Code. It is read-only and prints one exact fix for the only thing
that needs action. Before the setting above:

```
$ claude -p "/ctk-doctor"
ctk: CTK readiness (read-only; nothing is changed):
[ok]     mod: active (it answered this command)
[ok]     cap: 3 live teammates (default)
[action] agent teams: not enabled (CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is not set to 1)
         fix: Add {"env":{"CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS":"1"}} to ~/.claude/settings.json, then restart Claude Code.
[info]   task tools: unknown (TaskCreate is not in the listed tools; deferred tools are not listed)
[info]   statusLine: none configured (optional)
[ok]     team band: on
[ok]     stats recording: on
1 action(s) needed
```

After it:

```
[ok]     agent teams: enabled (CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS)
...
ready
```

- A command that answers at all proves the mod loaded. If `/ctk-doctor` is not recognised, the mod
  is not active and **the team cap is not enforced**.
- Task tools are reported `ok` or `unknown`, never "missing": Claude Code lists only the tools
  that are not deferred, so absence from that list proves nothing.
- The `statusLine` row is information. A plugin cannot install a status line (see below).

`/ctk-stats` prints the counters of the current session:

```
ctk: CTK session 59a4292c-7b66-44e8-9f98-c71f8700beba
counted by CTK:
  teammate spawns: 0 accepted, 0 refused at capacity, 0 failed closed
  peak live teammates: 0 (cap 3); now 0
  worker models: –
  tasks created/completed: – (no task event seen)
measured (reported by Claude Code):
  cost: $0.00  context: –  5h limit: –  7d limit: –
  elapsed: 0s
  per-worker cost: not available from Claude Code
```

## Options

The mod reads thirteen options. Set them with `/plugin configure ctk@ctk-kit` (interactive; not
run for this page) or at install time with `--config KEY=VALUE`:

```sh
claude plugin install ctk@ctk-kit --config maxWorkers=2
```

That wrote `"pluginConfigs": { "ctk@ctk-kit": { "options": { "maxWorkers": 2 } } }` and the
cap became 2 (Claude Code then reports `6 userConfig options not yet set`). Names, defaults and
limits are in [CONFIGURATION](CONFIGURATION.md#how-fields-reach-the-plugin). `/ctk-doctor`
labels the cap's source `default` or `set in plugin options`:

```
[ok]     cap: 2 live teammates (set in plugin options)
```

## Update and remove (native)

- Update: `/plugin update ctk@ctk-kit` (shell: `claude plugin marketplace update ctk-kit`, then
  `claude plugin update ctk@ctk-kit`), then `/reload-plugins` or restart. **An update arrives only when the plugin's
  `version` changes.** CTK's manifest pins `version`, so a commit that does not bump it is not an update: the
  marketplace clone moves, but `claude plugin update` answers "already at the latest version". (Seen live; it is
  Claude Code's rule for a manifest that pins `version`.) If you installed an earlier preview commit that has the
  same version as the one you want, use the recovery below.
- Auto-update: it is not on for this marketplace: Claude Code turns it on by default only for
  its official marketplaces, and leaves it off for every other one, including a marketplace you added yourself
  ([Keep plugins updated](https://code.claude.com/docs/en/discover-plugins#keep-plugins-updated)). To get updates
  automatically, open `/plugin`, go to the **Marketplaces** tab, select `ctk-kit` and turn auto-update on; otherwise
  watch <https://github.com/tc3oliver/claude-team-kit/releases> and update by hand as above.
- Remove: `/plugin uninstall ctk@ctk-kit`, then `/plugin marketplace remove ctk-kit`.

```
$ claude plugin uninstall ctk@ctk-kit
✔ Successfully uninstalled plugin: ctk (scope: user)
$ claude plugin marketplace remove ctk-kit
✔ Successfully removed marketplace: ctk-kit
```

### What was exercised for update, recovery and rollback

In a dedicated, logged-in config directory (never `~/.claude`), on Claude Code 2.1.295 with the real Plugin Manager
and a GitHub-hosted marketplace:

| Step | Result |
|---|---|
| Install an earlier commit, set non-default options (`maxWorkers` 2, `reviewerModel`, `hudIdle`) with `--config` | installed; `/ctk-doctor` read the cap as 2, "set in plugin options" |
| Push a newer commit with the same `version`, `marketplace update`, `plugin update` | marketplace clone moved; `plugin update`: "already at the latest version (0.1.0)"; installed copy unchanged |
| Push a newer commit with `version` bumped, `marketplace update`, `plugin update` | "updated from 0.1.0 to 0.1.1"; new skill text installed; the old version directory is marked `.orphaned_at` (kept 14 days); the three options kept; `/ctk-doctor` showed the same cap and the mod loaded |
| Move the marketplace ref back to the older commit, `marketplace update`, `plugin update` | "updated from 0.1.1 to 0.1.0": Claude Code follows the marketplace in either direction; the options kept |
| Uninstall, then reinstall | the latest commit is installed, **but uninstall deletes the plugin's options** from `settings.json` (with or without `--keep-data`); reinstall with `--config KEY=VALUE` to restore them |
| Install pinned to a Git tag (`marketplace add tc3oliver/claude-team-kit#gate-a`, a throwaway tag, since deleted), options with `--config` | `plugin list`: 0.1.0; the marketplace clone sat on the tag's commit; `settings.json` recorded `ref`; in a live session the mod loaded, the band read `Agents 0/2`, `/ctk-doctor` read `mod: loaded` and the cap as 2 from the plugin options |
| `marketplace add` at a second tag while the first is registered | refused: "its source doesn't match its extraKnownMarketplaces entry"; the registered ref stays |
| `marketplace remove`, then add at another tag | works, but the plugin and its options are removed with the marketplace: install again with `--config` |
| Install from a tag that is later moved to a commit with `version` 0.1.1, `marketplace update`, `plugin update` | "updated from 0.1.0 to 0.1.1"; options kept (`maxWorkers` 2, `reviewerModel`); the mod loaded in a live session and `/ctk-doctor` still read the cap as 2 |
| Move the tag back, `marketplace update`, `plugin update` | "updated from 0.1.1 to 0.1.0"; options kept |
| `ctk doctor`, `ctk update`, `ctk uninstall`, `ctk install` (dry runs) beside the native install | the CLI recognises the install as native: it reports `installed natively`, keeps the marketplace as it is, does not update, reinstall or remove the plugin, and says "nothing to uninstall: ctk owns nothing here" |

Claude Code has no rollback command of its own and CTK does not add one for it. To go back to a known version:
note your options (`/ctk-doctor` shows the cap), run `/plugin uninstall ctk@ctk-kit` and
`/plugin marketplace remove ctk-kit`, add the marketplace at a release tag
(`/plugin marketplace add tc3oliver/claude-team-kit#<tag>`; exercised with throwaway tags), install again and pass your options as
`claude plugin install ctk@ctk-kit --config maxWorkers=2 ...`. Every release tag exists as a GitHub prerelease (the latest
is [`v0.1.17`](https://github.com/tc3oliver/claude-team-kit/releases/tag/v0.1.17)), so pinning one is the supported way to a
known version. A prerelease is **not** promoted to a stable "latest" automatically, and a tag-pinned marketplace stays on
that tag: `plugin update` follows the pinned ref, so it will not carry you to a different release. What was **not** exercised: an update that fails partway (a network error, say), and Windows or Linux.

Two things stay behind, both Claude Code's or the mod's, neither CTK's: empty `enabledPlugins`
and `extraKnownMarketplaces` objects in `settings.json`, and the mod's per-session counters in
`<config>/ctk/stats/`. Delete the counters with `rm -rf <config>/ctk/stats` (Windows:
`rmdir /s /q <config>\ctk\stats`). Your own `env` settings are untouched.

## The optional `ctk` CLI

The CLI is not needed for the plugin. It adds what a plugin cannot do:

- **A status line.** A plugin cannot set `statusLine`. The CLI copies a status line script to a stable path and sets
  `statusLine` to it, if you have none.
- **The Agent Teams flag**, written for you instead of by hand (and, if you ask, the task tools flag).
- **Profiles and sync** between machines through a git repository you own.
- **An undo ledger**: backups before every change, `ctk rollback`, `ctk uninstall`.

`ctk install` over a native install **adopts** it: no reinstall, a marketplace registered from
GitHub is never re-pointed or removed, and it writes only its own keys:

```
$ ctk install
install: darwin, Claude Code 2.1.294, config /Users/you/.claude
  marketplace ctk-kit: already registered from github tc3oliver/claude-team-kit (a native install; kept as is)
  plugin ctk@ctk-kit: already installed
  status line script: copy
  settings.json: 8 key(s): /pluginConfigs/ctk@ctk-kit/options/maxWorkers, ... /statusLine
installed.
```

Afterwards `ctk update` says `installed natively: update it with /plugin update ctk@ctk-kit`
and leaves the plugin alone, and `ctk uninstall` removes only the keys and files CTK wrote:

```
uninstalled ctk (backups kept in <config>/ctk/backups)
  removed /statusLine
  removed /pluginConfigs/ctk@ctk-kit/options/maxWorkers
  ...
  note: left plugin ctk@ctk-kit installed: ctk did not install it. Remove it in Claude Code with: /plugin uninstall ctk@ctk-kit (and /plugin marketplace remove ctk-kit)
```

On a native install with no ledger at all, `ctk uninstall` prints `nothing to uninstall: ctk owns
nothing here` (exit 0, `status: nothing` with `--json`), changes nothing, and prints how to remove the
plugin by hand and the `rm -rf` line for `<config>/ctk/stats`. It prints `uninstall incomplete` (exit 2)
only when a step failed or left a conflict. `ctk doctor` reports such an install as
`installed natively (no ctk ledger)` and `ledger: info`, not as a failure.

The rest of this page covers the CLI; Windows and WSL at the end apply to both paths.

### From a checkout

```sh
cd claude-team-kit          # your checkout of this repository
npm ci
npm run build               # writes dist/, which is not committed
node dist/src/cli/bin.js --version
```

```
0.1.17
```

From the checkout, `npm run ctk -- <args>` runs the built CLI (`npm run ctk -- doctor`,
`npm run ctk -- install --dry-run`). Everywhere else, use
`node /path/to/claude-team-kit/dist/src/cli/bin.js` wherever this page says `ctk`, or make
yourself an alias or a wrapper script. (`npm link` should also expose `ctk`; it was not tested.)

**Keep the checkout where it is.** `ctk install` on a machine with no native install registers
the checkout directory with Claude Code as a plugin marketplace named `ctk-kit`. If you move or delete it, the plugin
stops loading. See [Moving or deleting the install directory](#moving-or-deleting-the-install-directory).

### From an npm tarball

Build once, pack, then install the tarball anywhere:

```sh
npm ci
npm run build               # optional here: a prepack script runs it during npm pack anyway
npm pack                    # writes claude-team-kit-0.1.17.tgz (about 363 kB, 181 files)
npm install -g ./claude-team-kit-0.1.17.tgz
ctk --version
```

The same tarball was also installed with a local prefix instead of `-g`:
`npm install --prefix <dir> ./claude-team-kit-0.1.17.tgz`, then `<dir>/node_modules/.bin/ctk`.
That `ctk install` registered `<dir>/node_modules/claude-team-kit` as the marketplace and the
plugin loaded from it. The same directory-must-stay-put rule applies, so install into a
location you will keep.

Once the package is published to npm, `npm install -g claude-team-kit` replaces the tarball
step. It is not published yet, which is why CTK's own hints say to clone the repository and
build it.

### Install with the CLI

Always look first:

```sh
ctk install --dry-run
```

```
plan: darwin, Claude Code 2.1.294, config /Users/you/.claude
  marketplace ctk-kit: add /path/to/claude-team-kit
  plugin ctk@ctk-kit: install
  status line script: copy
  settings.json: 9 key(s): /pluginConfigs/ctk@ctk-kit/options/maxWorkers, /pluginConfigs/ctk@ctk-kit/options/explorerModel, ... /env/CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS, /statusLine
```

(Paths shortened and the key list abbreviated here; the real output lists all nine.)
`--dry-run` makes CTK write nothing. One side effect is not CTK's: on a config directory
Claude Code has never touched, the `claude plugin list` that CTK runs to build the plan makes
Claude Code create `<config>/.claude.json` and `<config>/backups/` itself.

Then install:

```sh
ctk install
```

```
install: darwin, Claude Code 2.1.294, config /Users/you/.claude
  marketplace ctk-kit: add /path/to/claude-team-kit
  plugin ctk@ctk-kit: install
  status line script: copy
  settings.json: 9 key(s): ...
installed.
Restart Claude Code (or run /reload-plugins).
Try: /ctk:team <goal>   (status: /ctk-stats)
Undo any time: ctk uninstall
```

The last three lines are the next steps; they are also in the `nextSteps` field of `--json`
output. Running it again changes nothing:

```
  marketplace ctk-kit: already registered
  plugin ctk@ctk-kit: already installed
  status line script: up to date
  settings.json: no key changes
already installed; nothing to change.
```

#### Help

```sh
ctk --help               # all commands and the global options
ctk install --help       # one command
ctk help install         # same thing
ctk sync --help          # sync prints its own usage
```

Each command's help states what it changes and its options.

#### If install cannot start

These are the messages for the failures a first run can hit. Each one stops before CTK
changes anything (exit `1`):

| Situation | Message |
|---|---|
| `claude` not on `PATH` | `error: Claude Code was not found. Install it from https://code.claude.com/docs/en/quickstart, then run ctk install again.` |
| Config directory not writable | `error: the Claude config dir <dir> is not writable (EACCES); fix its permissions or pick another with --config-dir.` |
| `settings.json` is not valid JSON | `error: <config>/settings.json is not valid JSON (...); refusing to modify it` then a second line saying that CTK will not modify `<config>/settings.json` and to fix it by hand (or move it aside) and run the command again |
| The CTK package is incomplete (for example `dist/` copied without `plugin/`) | `error: the ctk package at <dir> is incomplete (missing .claude-plugin/marketplace.json, plugins/ctk/.claude-plugin/plugin.json); get a complete copy (clone the repository, then run "npm ci && npm run build") and run ctk from there.` |

A failing `claude plugin ...` step prints Claude's own message and then says that nothing
else was changed and that whatever CTK had added is in its ledger, so running the command
again is safe.

Options:

| Option | Effect |
|---|---|
| `--no-statusline` | Do not install or set the status line script. Stored in this machine's device layer, so later `ctk update` and `ctk sync` keep honouring it. |
| `--no-enable-teams` | Do not set the Agent Teams environment flag (see below). Stored the same way. |
| `--config-dir <dir>` | Install into that Claude config directory instead of `$CLAUDE_CONFIG_DIR` or `~/.claude`. |
| `--json` | One JSON document instead of text. |

To undo `--no-statusline` later: `ctk config set hud.statusLine auto --device-layer`, then
`ctk update`. For teams: `ctk config set claude.enableAgentTeams true --device-layer`.

Exit codes: `0` done, `1` error, `2` finished but something needs your attention (a conflict
or a registered-elsewhere marketplace). Details are in the output.

## Multiple config directories

Claude Code reads `CLAUDE_CONFIG_DIR`. CTK follows the same rule (`--config-dir`, then
`$CLAUDE_CONFIG_DIR`, then `~/.claude`) and passes the directory to every `claude` command it
runs. Each directory is a separate installation with its own plugin registry, settings,
ledger, backups and profile:

```sh
CLAUDE_CONFIG_DIR=~/.claude-work ctk install
CLAUDE_CONFIG_DIR=~/.claude-work ctk doctor
ctk doctor --config-dir ~/.claude-personal
```

Install once per directory. One checkout can serve many directories. The marketplace name
`ctk-kit` is registered per directory, but within one directory it can point at only one
checkout (next section).

## First launch and approval prompts

A config directory Claude Code has never run in starts with its onboarding. In a fresh
directory (`claude` 2.1.294) the interactive session showed a text-style (theme) choice, then the
login method screen. The check went no further, because that needs a login.

Not tested: whether the interactive session asks you to approve or trust the
plugin or its mod the first time it loads. In non-interactive mode
(`claude -p "/ctk-stats"`) no prompt appeared and the mod loaded. If you are asked, approve
the `ctk` plugin; then confirm the mod is live as described under [Verify](#verify).

`ctk doctor` has an "onboarding" check, but it only tests that `.claude.json` exists. On a
directory Claude Code has never touched, `doctor` looks before it runs any `claude` command and
warns (`Claude Code not started yet (no .claude.json)`). But every `claude plugin` command,
including the ones `ctk install` and `ctk update` run, creates that file, so after `ctk install`
the check passes even if you have never launched `claude`. Launch `claude` yourself and log in;
do not rely on that line.

## Agent Teams flag through the CLI

`ctk install` writes the flag from [One-time setup](#one-time-setup-agent-teams) for you:

```json
"env": { "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" }
```

Only if the key is absent. A value you already set is never replaced. Skip it with
`ctk install --no-enable-teams`, or set the flag yourself. `ctk doctor` reports it
("agent teams flag set" counts either `settings.json` or your shell environment). The task tools
flag (`CLAUDE_CODE_ENABLE_TODO_TOOLS=1`) is written only when you opt in:
`ctk config set claude.enableTaskTools true`.

## Verify with `ctk doctor`

```sh
ctk doctor
```

```
[ok  ] node: Node 24.21.0
[ok  ] claude: Claude Code 2.1.294
[ok  ] mods: this Claude Code can load mods (>= 2.1.287); a version check only, /ctk-doctor in Claude Code reports whether the guard is on
[ok  ] wsl: platform darwin
[ok  ] settings: settings.json parses
[ok  ] plugin: ctk@ctk-kit 0.1.17 installed and enabled
[ok  ] marketplace: marketplace ctk-kit registered
[ok  ] profile: profile layers valid
[ok  ] agent-teams: agent teams flag set
[ok  ] statusline: CTK status line active
[ok  ] onboarding: Claude Code has been started once
[ok  ] ledger: ledger matches settings.json (11 entries, 1 transactions)
[ok  ] skills: no synced skills
[ok  ] backups: 1 backup(s) restorable
all checks passed
```

To report a problem, run `ctk doctor --report`: it prints a Markdown block (CTK, Node, OS and Claude
Code versions, the checks, the plugin options) with secret-looking keys and values masked at any
depth and your home directory shown as `~`. Read it before pasting it into an issue. With `--json` it
prints the same data as JSON.

Exit `0` all passed, `2` warnings, `1` failures. A warning or failure prints a `fix:` line
under it. `doctor` fails when `claude plugin list --json` reports load errors for the plugin
(after the install directory was moved: `plugin: ctk@ctk-kit failed to load: Marketplace
ctk-kit failed to load: cache-miss` and `marketplace: ... registered at <path>, which does not
exist`), and warns when the plugin is installed but disabled.

What `doctor` still does **not** prove: "this Claude Code can load mods" is a version comparison, not a check
that the mod loaded. So also run the real check, the mod's own command, in a project
directory:

```sh
claude -p "/ctk-stats"
```

```
ctk: CTK session 23ad5256-00a1-41ca-9e43-12bcdb2a6897
counted by CTK:
  teammate spawns: 0 accepted, 0 refused at capacity, 0 failed closed
  peak live teammates: 0 (cap 3); now 0
  worker models: –
  tasks created/completed: – (no task event seen)
measured (reported by Claude Code):
  cost: $0.00  context: –  5h limit: –  7d limit: –
  elapsed: 0s
  per-worker cost: not available from Claude Code
```

If `/ctk-stats` is not recognised, the mod is not loaded and **the team cap is not enforced**.
(In interactive Claude Code the same command is `/ctk-stats`.) `ctk stats` prints the saved
per-session files from outside Claude Code.

Plugin footprint, as Claude Code itself estimates it:

```sh
claude plugin details ctk@ctk-kit
```

```
  Skills (3)  debug, review, team
  Agents (4)  reviewer, explorer, high-risk-reviewer, implementer
  Always-on:   ~187 tok   added to every session
```

The skills are invoked as `/ctk:team`, `/ctk:review` and `/ctk:debug`.

## What install changes

Everything `ctk install` does is recorded in `<config>/ctk/ledger.json` so it can be undone
([ROLLBACK](ROLLBACK.md)). Before the first write it copies the files it is about to change
into `<config>/ctk/backups/<timestamp>-install/`.

**Claude Code's own registry** (written by `claude plugin ...`, which CTK runs, not by CTK):

- marketplace `ctk-kit` pointing at the CTK directory, plugin `ctk@ctk-kit` installed at user
  scope (skipped when a native install is already there: the GitHub-sourced marketplace is
  adopted and left as it is);
- as a result Claude Code adds `extraKnownMarketplaces.ctk-kit` and
  `enabledPlugins["ctk@ctk-kit"]` to `settings.json`, and writes `<config>/plugins/*`.

**`settings.json` keys CTK writes** (by JSON pointer, other keys and their order untouched):

| Key | Written when |
|---|---|
| `pluginConfigs["ctk@ctk-kit"].options.{maxWorkers, explorerModel, implementerModel, reviewerModel, highRiskModel, designerModel, hudBand, hudIdle, recordStats}` | each one absent. Defaults are in [CONFIGURATION](CONFIGURATION.md). |
| `env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` = `"1"` | absent, and `claude.enableAgentTeams` is true |
| `env.CLAUDE_CODE_ENABLE_TODO_TOOLS` = `"1"` | absent, and `claude.enableTaskTools` is true (default false) |
| `statusLine` = `'<node>' '<config>/ctk/bin/ctk-statusline.mjs'` on macOS and Linux (each path single-quoted) | absent, and `hud.statusLine` is `auto` |

**Files under `<config>/ctk/`**: `ledger.json`, `bin/ctk-statusline.mjs`, `backups/`; later
`profile.json`, `devices/<device>.json`, `stats/<session>.json` (written by the mod) and
`sync/` (only if you use `ctk sync`). On macOS and Linux the backups and ledger are mode 0600.

If a key already holds a different value that CTK did not write, CTK leaves it and reports a
`conflict:` line (exit `2`). The same goes for `<config>/ctk/bin/ctk-statusline.mjs` if you
edited it: `install` and `update` report `edited since CTK wrote it; not overwritten`
(exit `2`); restore or delete the file and run `ctk install` again. A key CTK wrote and you
then **deleted** stays deleted: you get a note (`removed by you since CTK wrote it; not
re-added`, exit `0`) until you `ctk uninstall` and `ctk install` again. A plugin you disabled
with `claude plugin disable` stays disabled through `install`, `update` and a marketplace
re-point (note: `installed but disabled, left disabled`), and `ctk doctor` warns. A `statusLine` of your own is kept without a conflict. Example
from a settings file that already had `pluginConfigs["ctk@ctk-kit"].options.maxWorkers = 5`
and an OMC-style `statusLine`:

```
  note: statusLine: your own status line is kept; the HUD runs via the mod band only
  conflict: /pluginConfigs/ctk@ctk-kit/options/maxWorkers: a different value is set that CTK did not write; left unchanged
conflicting keys were left untouched; make them match your profile (see "ctk config list") or remove them, then re-run "ctk install".
```

The status line command contains the absolute path of the `node` that ran `ctk install`
(for example a version-manager path). After you change or remove that Node, run `ctk update`,
which re-points the command at the Node running `ctk`.

## What install never touches

- Any `settings.json` key not listed above, including `permissions`, `hooks`, `model`, and the
  rest of `env`.
- `enabledPlugins` by hand (always through `claude plugin`), and any other plugin.
- Credentials. `~/.claude.json` is checked for existence and never read. CTK code makes no
  network calls; `ctk sync` runs your `git` and nothing else.
- `CLAUDE.md` or any memory or instruction file.
- OMC or any other plugin's files or settings. See [MIGRATION-FROM-OMC](MIGRATION-FROM-OMC.md).
- A `settings.json` that is not a valid JSON object. CTK refuses to continue and exits `1`.

Claude Code itself rewrites `settings.json` when you run any `claude` command, which can
reorder keys. In one fresh config directory it also changed `"model": "opus"` to
`"opus[1m]"` on the first `claude plugin list`, with no CTK involved. Expect a diff you did
not make.

## Updating

```sh
ctk update --dry-run
ctk update
```

On a native install, `ctk update` leaves the plugin alone and prints
`installed natively: update it with /plugin update ctk@ctk-kit`. Otherwise it
refreshes the marketplace and plugin when the packaged plugin version differs,
re-copies the status line script if it changed, and re-applies your profile. A plugin you
disabled stays disabled. It never changes the `ctk` package itself. Its closing hint, because
the package is not published to npm yet, is `To upgrade ctk itself, pull the latest checkout and
rebuild (git pull && npm ci && npm run build), then run "ctk update" again.` Only the no-change path was exercised (the package and
the installed plugin were both 0.1.0); a real version bump was not.

## Moving or deleting the install directory

Claude Code copies the plugin into its cache at install time, but the marketplace it keeps
refers to the original directory. After that directory was moved, Claude Code reported:

```
  ctk@ctk-kit
    Version: 0.1.0
    Scope: user
    Status: ✘ failed to load
    Error: Marketplace ctk-kit failed to load: cache-miss
```

and `/ctk-stats` was no longer a command, so the cap was not enforced. `ctk doctor` fails
with `fix: run "ctk install" from the checkout you want to keep`. Do exactly that, from the new
location:

```
$ ctk install
  marketplace ctk-kit: re-point from <old>/claude-team-kit to <new>/claude-team-kit (Claude removes the plugin with the marketplace, so it is reinstalled)
  plugin ctk@ctk-kit: reinstall
  status line script: up to date
  settings.json: no key changes
installed.
Restart Claude Code (or run /reload-plugins).
...
```

`ctk update` does the same (`plugin ctk@ctk-kit: reinstall`). After it, `doctor` passed and
`claude -p "/ctk-stats"` worked. Claude Code removes a marketplace together with its plugin
and the plugin's options, so CTK removes and re-adds both in one transaction and writes the
options again. A plugin you had disabled is disabled again afterwards:
`plugin ctk@ctk-kit: reinstall, then disable it again (it was disabled)`.

If `ctk-kit` was registered by something other than CTK and the old directory still exists,
CTK will not move it. It exits `2` and prints the manual command
(`claude plugin marketplace remove ctk-kit`, which also uninstalls `ctk@ctk-kit`, then
`ctk install` from the checkout you want to keep).

## Windows and WSL

What the code does for Windows, and what has and has not been tested:

- `claude` is looked up as `claude.exe`, then as `claude.cmd`. `.cmd` shims have to run
  through a shell, so CTK quotes each argument and refuses an argument containing a double
  quote.
- On Windows the status line command is written with forward slashes and both paths in double
  quotes, because Claude Code runs it through Git Bash, which eats backslashes. A path containing
  `"`, `$`, a backtick or `%` is refused. This is from the code and its comments; it was not run
  on Windows.
- CTK's tests and the plugin validation and plugin test jobs ran on `windows-latest` in GitHub
  Actions and passed ([CI run](https://github.com/tc3oliver/claude-team-kit/actions/runs/37829085745), 2026-10-09). That is automated coverage only.
- **Not verified interactively:** a real `ctk install`, the mod, or `/ctk:team` on native Windows,
  Windows Terminal, VS Code's terminal, or WSL.
- WSL: install CTK and Claude Code inside the Linux distribution and keep
  `CLAUDE_CONFIG_DIR` on the Linux filesystem. `ctk doctor` warns when it is under `/mnt/`.
  Mods are reported unsupported in WSL sessions, so there the cap and band would not be
  active and the status line script would be the HUD; WSL was not tested.
  `ctk install` does not detect this: it checks only the Claude Code version and still
  reports that mods can load in WSL.

## Uninstall

Native install: see [Update and remove (native)](#update-and-remove-native). For the CLI,
`ctk uninstall` and `ctk rollback` remove only what CTK caused. `settings.json` returns to its
original content, and a fresh config directory returns to `{}`: the `enabledPlugins` and
`extraKnownMarketplaces` objects that `claude plugin` creates are removed again when they did not
exist before and are empty. Claude Code may reorder keys when it rewrites the file. Details and
the real output are in [ROLLBACK](ROLLBACK.md).
