# Known limitations and unverified items

This page lists what CTK cannot do, what depends on experimental Claude Code features, and what
has not been verified. Read it before you depend on CTK for something expensive.

Evidence levels used below:

- **Live**: run against a real Claude Code (2.1.294) with a scratch config directory, in this
  documentation pass.
- **Reported**: observed live by the project's maintainers (for example in the proof of
  concept) but not reproduced here.
- **Tests**: covered by CTK's automated tests (stub `claude`, simulated host, temporary
  directories), not against real agents.
- **Code only**: read in the source, never executed.
- **Not verified**: nobody has run it.

## Claude Code features CTK depends on

| Limit | Detail |
|---|---|
| Agent Teams are experimental | They are enabled by `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`. Claude Code allows **one team per session** (Reported). Behaviour can change in any Claude Code release. |
| There is no official worker cap | Claude Code has no setting that limits live teammates (Reported). CTK's cap is a **mod** (a function hook on `agent.spawn`) shipped in the plugin. |
| Mods are early access | The mod API and the version floor (`2.1.287`) can change. A Claude Code update can break the cap, the band or `/ctk-stats` without any change to CTK. |
| Mods do not exist everywhere | On Claude Code builds older than 2.1.287 the mod is not available: the cap and the band are inactive, while skills, agents and the status line script still work. Mods are also reported unsupported in WSL sessions; that was not tested. `ctk doctor` decides this from the Claude Code **version only**, except under WSL, where it reports the mods check as unknown and says why; `ctk install` still decides from the version alone. |
| `doctor` does not prove the mod is running | "this Claude Code can load mods" is a version comparison, not a check that the mod loaded. `doctor` does fail when `claude plugin list --json` reports load errors (Live: after the install directory was moved, Claude Code reported `failed to load`, `/ctk-stats` disappeared and `ctk doctor` failed). Confirm with `claude -p "/ctk-stats"`. If that command is unknown, **the cap is not enforced**. |
| The cap is by teammate, not by plugin | It gates every teammate spawn in the session, including ones another plugin (for example OMC) starts. See [MIGRATION-FROM-OMC](MIGRATION-FROM-OMC.md). Live: a built-in `general-purpose` teammate was refused like a CTK one ([probe](REVIEW.md#hard-limit-coverage-probe)); the gate reads `isTeammate`, not who defined the agent. Another plugin's teammate spawn itself was not run. |

## The native install

The plugin installs with `/plugin marketplace add tc3oliver/claude-team-kit` and
`/plugin install ctk@ctk-kit` and needs no CLI ([INSTALLATION](INSTALLATION.md)). What that means
in practice:

- **A stranger-style install from the public repository was verified once, with a narrow scope.**
  The repository is public. On one macOS machine with Claude Code 2.1.294, in a scratch config
  directory with an empty `HOME`, a clean environment, `GIT_CONFIG_GLOBAL=/dev/null` and ssh blocked
  (`GIT_SSH_COMMAND=/usr/bin/false`; `git ls-remote` over ssh failed there, over https worked),
  `claude plugin marketplace add tc3oliver/claude-team-kit` cloned over HTTPS on its own,
  `claude plugin install ctk@ctk-kit` succeeded (3 skills, 4 agents at that time) and
  `claude -p "/ctk-doctor"` ran with no model call. Not covered: other machines, operating systems
  or Claude Code versions; anything that calls a model; typing `/plugin install` in an interactive
  session (the CLI form was run). A local-directory marketplace is also covered by
  `test/native-install.integration.test.ts`.
- **Nothing in a native install turns Agent Teams on.** You add
  `{"env":{"CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS":"1"}}` to `settings.json` once. Until then
  `/ctk:team` spawns nothing and says so; `/ctk-doctor` shows the one exact fix (Live for
  `/ctk-doctor`; the skill's preflight is skill text, not run with a live model).
- **A plugin cannot install a status line or edit settings.** The status line, the flag edit,
  profiles and sync are CLI-only. The skill edits `settings.json` only if you say yes, through the
  Edit tool, so you approve it.
- **Task tools cannot be detected reliably.** On Claude 5.x models Claude Code omits the Task
  tools by default, and a deferred tool is not in the mod's tool list. `/ctk-doctor` therefore
  reports them as `ok` or `unknown`, never `missing`. The team skill creates the task list whenever
  `TaskCreate` exists; the maintainers report a recorded run in which a lead skipped it while the wording allowed, which
  is why the wording is now unconditional (Reported). Whether a lead model now always follows it is
  not verified.
- **Options are defaults until you configure them.** `claude plugin install` prints
  `<N> userConfig options not yet set`; that is harmless. `/plugin configure ctk@ctk-kit` was not run
  (it is interactive); `--config KEY=VALUE` at install was (Live).
- **Updating** is `/plugin update ctk@ctk-kit`. A real version bump through it was run ([INSTALLATION](INSTALLATION.md#what-was-exercised-for-update-recovery-and-rollback)).
- **Removal leaves traces.** After `/plugin uninstall` and `/plugin marketplace remove`,
  `settings.json` keeps empty `enabledPlugins` and `extraKnownMarketplaces` objects, and the mod's
  counters stay in `<config>/ctk/stats/` until you delete them (Live).
- **`/team` costs more than the always-on estimate.** The fixed cost is +479 tokens measured (+425 before the designer agent); invoking `team`
  adds about 850, `review` 330, `debug` 280 (`claude plugin details`, estimates).

## The hard cap

- **Reported**: observed live on Claude Code 2.1.294 in the project's proof of concept (six
  concurrent teammate spawns with the cap at 3: three started, three refused). Not reproduced in
  the independent verification, which covered the cap with simulated-host tests and mutation
  checks only.
- **Tests**: the same logic against a simulated host: reservation of slots before the first
  `await`, refusal text, fail-closed behaviour, and an accepted spawn that lacks ids not being
  counted.
- A refused spawn can still be drawn as **"Done"** in the transcript (Reported). That is why the mod
  answers with `TEAM_CAPACITY_REACHED: live=N starting=M max=K ...` and the `/ctk:team` skill
  treats that text, a missing teammate id, or a bare "Done" row as **not started** and keeps the
  task `pending`. A model can still misread it; the skill reduces that risk, it cannot remove it.
- The slot reservation can count a spawn twice for a moment, so the cap errs towards refusing,
  never towards exceeding.
- If the roster cannot be read, the spawn is refused with `TEAM_GUARD_FAILED` (fails closed).
- Only teammate spawns are gated. Ordinary subagents are neither counted nor limited.
- The cap limits how many teammates are alive, not how much they spend.

## The HUD

- **Rate-limit figures are subscriber-only.** Claude Code reports the 5-hour and weekly windows
  (percentage and reset time) only for subscription plans, after the first API response. With an API
  key the band and status line show `5h –` and `Wk –`. CTK does not estimate them, call a usage
  API or read credentials to fill the gap.
- **The lead model updates at the end of a turn, not at `/model`.** Claude Code gives a mod no event for a model
  switch (only a settings hook), so the band and Mission Control keep the old model until the next turn ends. The first
  turn on a new model is not counted as a cache lapse.
- **A reset countdown is only as fresh as the last redraw.** It is the reported reset time minus
  the clock at the last update, which happens on events, not on a timer.
- **Tool calls are counted by the mod, so only the band shows them.** Claude Code's status line
  JSON has no tool-call count and CTK does not read the transcript. The count is every call the
  model made this session (lead, subagents and teammates), once per `tool_use_id`, including
  calls a hook later denied. It starts from zero when the mod starts, and continues from the
  session's stats file when the same session starts the mod again.
- **The status line is not redrawn on resize.** Claude Code runs it again on its next update;
  until then it shows its own cut (`…`) of the old line. The band is redrawn at once.
- **Terminals that draw `│` and `…` two cells wide** need `CTK_AMBIGUOUS_WIDTH=2`; CTK cannot
  detect that.
- **Both lines use Claude Code's own widths.** The band is terminal − 5 columns, the status line
  terminal − 4 (measured on 2.1.295); another Claude Code version may differ.
- **Claude Code's own task list (`Ctrl+T`) can push the band and the status line off screen.** With a
  long task list open, the host's list takes the rows and the CTK lines disappear until it is closed
  (reported on a session with more than 20 tasks; closing the list brings them back). The list is not
  drawn by a plugin and CTK has no hook on it, so CTK cannot shorten it. Close it with `Ctrl+T`, or open
  Mission Control (`/ctk-mission`), whose Tasks page keeps to its own row budget.

## Mission Control

- **It shows only what was observed.** Task detail needs `TaskCreate`/`TaskUpdate` calls, which Claude
  Code leaves out on current models unless `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`; per-worker figures need the
  worker's loop to run in this process (not a tmux or iTerm2 pane); "current task" is the in-progress task
  whose owner is the worker's name. Everything else reads *unavailable*. Details:
  [MISSION-CONTROL](MISSION-CONTROL.md#what-it-shows).
- **Ordinary subagents are listed, not tracked.** An `Agent` call without a `name` is not a teammate: Mission Control
  lists it from the roster (type, status, description) and counts it, but keeps no model, tool calls or cost for it,
  and the worker cap does not limit it. Whether the lead starts a team or plain subagents is the model's choice: the
  `ctk:team` skill guides it and nothing forces it. A plain request to "use CTK" loaded `ctk:team` in one paired run,
  not a measured rate.
- **The natural-language team hint is a phrase check.** A fixed list of English and Chinese phrases in the person's
  own prompt (Enter or Remote Control) adds one hidden hint line telling the model to invoke `ctk:team`. No model call,
  no always-on context, not a classifier: a phrasing outside the list gets no hint, and a match only advises, since the
  model decides and the skill's intent gate still applies. The plugin option `teamHint` turns it off. One real
  session showed the hint reaching the model and `ctk:team` loading; that is not a measured rate.
- **Keyboard entry takes two chords.** Opening the pane from the focused band does not give the pane the
  keys (Claude Code refuses focus while the band holds it). `/ctk-mission` opens it already focused.
- **An option change reloads the mod.** Claude Code reloads the module a moment after `$.config.set`, so
  per-worker detail and the task board start over (counters continue from the stats file). CTK refuses to
  apply a change while a teammate is starting, because a reload forgets spawns still in flight.
- **The HUD form button is session-only.** There is no way to save it from the pane: a saved choice would
  be a settings write, and CTK writes settings only through the confirmed option change.
- **Pane placement is Claude Code's.** Docked beside the transcript in the fullscreen layout, above the
  prompt otherwise. Claude Code 2.1.334 added a full-window seat (`placement: full`), which CTK draws with the
  docked layout. A pane opened by a person's own press or command is placed at any width.

## Cost, effort and routing

- **Per-worker cost is not available; per-worker tokens are.** Claude Code reports cost only per
  session. Mission Control's Workers page adds up each teammate's input, output and cache-read tokens
  from the turns the engine reports for it; it never turns them into a price.
- **Effort per role comes from the agent files and cannot be set from a profile.** The spawn
  hook can set a model but not an effort. `explorer`, `implementer` and `reviewer` are `medium`,
  `high-risk-reviewer` is `high`, as written in `plugins/ctk/agents/*.md`. A profile with
  `routing.<role>.effort` is rejected (Live: `error: routing.implementer.effort:
  routing.implementer: Unrecognized key: "effort"`). To change effort, edit or fork the agent
  files. A `turn.step` hook can rewrite a step's effort (probed on 2.1.310: the hook sees each
  subagent's steps with their `agentId` and accepts the rewrite), but nothing showed that the engine
  then sends that effort, and a changing effort would likely cost a loop its prompt cache, so CTK
  does not do it.
- **Model routing** applies only to `ctk:*` agents that give no model, and never overrides an
  explicit one. Tests cover the resolution. **Not verified live:** that the resolved model is
  the one each teammate actually runs on, in every team mode (in-process, tmux, iTerm2) and
  with `inherit`.

## Workflows not run end to end

- **`/ctk:team` on a real task** was run live in the recorded demos (Runs C, D and E, removed from the tree: `git show cbf785d:docs/DEMO.md`; Run F is in `docs/DEMO.md`):
  the lead cut slices, created dependent tasks, spawned up to three workers, and the cap held.
  What stayed unverified is whether the lead follows every step of the skill (verify command before
  closing a task, shutdown requests); the skill only instructs, and a recorded run showed tasks
  marked done before the lead verified them.
- **`/ctk:review` and `/ctk:debug`** have been validated as plugin components (frontmatter,
  size, description budget), not exercised on real changes.
- **`isolation: worktree` and the cap exclude each other.** Observed live on 2.1.295: a named agent that passes
  `isolation` is not a teammate, so the cap neither counts nor refuses it. The team skill never sets `isolation`;
  overlapping file scopes are handled by ordering the slices (`addBlockedBy`) or narrowing them. A user who asks for
  worktree workers gets workers CTK does not limit, and Mission Control shows how many started outside the cap.
  Whether a later Claude Code changes which calls are teammates is not something CTK can know in advance.
- **An unnamed subagent woken again with `SendMessage` may go unseen.** The cap counts named teammates only, by
  design. Reported from a real session (2026-12-09): after a refusal at the cap, the lead woke an earlier unnamed
  `ctk:reviewer` with `SendMessage` five times, and `ctk_team_status` showed `subagents.total: 0` and Mission
  Control nothing. CTK lists subagents from the roster (`$.agent.list`) and counts spawns at `agent.spawn`; a
  resumed agent raises no spawn, and whether the roster lists it while it runs is not yet probed.
- **CTK's `tool.call` hooks and worktree subagents.** [anthropics/claude-code#92533](https://github.com/anthropics/claude-code/issues/92533)
  reported that a Bash `tool.call` hook, or one with no matcher (CTK registers one), makes `isolation: "worktree"`
  subagents refuse every Bash call. It was closed on 2026-11-15 as fixed in Claude Code 2.1.288, so only 2.1.287, the
  oldest build CTK supports, is affected; update Claude Code if you use worktree subagents there. Not reproduced with
  CTK at default options on 2.1.319 (`-p`, Haiku, one run with the issue's flags).
- **Code Mode and the cap.** Since Claude Code 2.1.326 a session with Agent Teams can start in Code Mode, where a
  script makes the tool calls. On 2.1.330 (Haiku, `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`, one run) a single REPL
  script made six `Agent` calls at the default cap of 5: five teammates started and the sixth was refused with
  `TEAM_CAPACITY_REACHED`, as with six parallel calls outside Code Mode. Code Mode is experimental and may change.
- **Shutdown bookkeeping still wakes the lead.** A teammate's `shutdown_approved` reaches the lead as a new prompt and
  wakes it for a turn. No mod hook sees that delivery: on 2.1.330 a probe mod logged `session.receive`,
  `prompt.submit` and `prompt.attachment` through a team run, and none was raised for it (on 2.1.319 `session.receive`
  was not either). CTK's filter for it never ran, so 0.1.10 removed it. The `task_assignment` echo filter does work:
  in a live run the teammate's own claim echo was dropped (`/ctk-report`: 1 echo dropped).
- **Model routing in recordings:** the lead and the implementers were both Sonnet in the recorded
  runs, so routing to different models was not shown live.
- **The band** is verified by rendering tests (80-column truncation, missing figures as `–`),
  not by watching a live multi-worker session.

## Platforms

Three levels, never blurred: **live** (run by hand in a real Claude Code session), **CI only** (automated tests on that
operating system; the mod runs against a simulated host and `claude plugin test`, not a person at a terminal) and
**not verified**. A passing CI run is not interactive support.

| Platform | Mods and the guard | Clickable band, Mission Control | Width, UTF-8, ANSI | Plugin install and update |
|---|---|---|---|---|
| macOS | **Live**: the cap refused spawns on 2.1.295, guard states and the spawn probe ([REVIEW](REVIEW.md#hard-limit-coverage-probe)) | **Live**, in a tmux pane: real SGR mouse clicks opened it and every view ([Run F](DEMO.md#run-f-the-redesigned-mission-control-docked-beside-a-live-team)); not tried in each terminal emulator by hand | **Live** captures at 200, 130, 100, 80 and 60 columns, UTF-8 locale | **Live**: native install, same-version and version-bump update, a move back to an older ref, uninstall and reinstall ([INSTALLATION](INSTALLATION.md#what-was-exercised-for-update-recovery-and-rollback)), the CLI beside it |
| Linux | CI only (simulated host, `claude plugin test`) | Not verified | CI only (layout tests; no live capture) | CI only (`plugin validate --strict`); no live install |
| Windows native | CI only | Not verified | CI only; an ambiguous-width or legacy console was not seen | CI only; the `.cmd`/`.exe` handling and the Git Bash status line command are covered by unit tests alone. The first Windows runs failed and found real bugs, since fixed ([REVIEW](REVIEW.md#5a-found-by-ci-on-windows)) |
| Windows Terminal | Not verified | Not verified (needs the terminal to pass mouse reports) | Not verified | Not verified |
| VS Code terminal | Not verified | Not verified | Not verified | Not verified |
| WSL | Not tested. Claude Code is reported not to load Mods there, so the cap and the band would be off and `/ctk:team` says so; `ctk doctor` reports the mods check as unknown under WSL | Not applicable if Mods do not load | Not verified | Not verified |

Claude Code's own docs say split-pane teammates are not supported in the VS Code integrated terminal, Windows Terminal
or Ghostty; the default in-process mode works anywhere. CTK's cap counts both. Where the platform is "not verified",
expect the plugin to install (it is Markdown and JSON plus one module) and treat the cap, the band and Mission Control as
unconfirmed until `/ctk-doctor` says the guard is `ON` after a first spawn.

| CI (`.github/workflows`) | The latest run passed all 10 jobs ([run](https://github.com/tc3oliver/claude-team-kit/actions/runs/37829085745), 2026-10-09): tests on ubuntu, macos and windows with Node 22 and 24, plugin validate `--strict` and plugin test on the three systems, and the pack audit. Earlier runs after the move to `plugins/ctk` passed too. They used GitHub-hosted runners only, and Claude Code came from npm `latest` at the time. |

In an interactive session, whether Claude Code asks you to approve the plugin or its mod on
first load was not tested: the interactive check went as far as the login screen, which needs
credentials. In `-p` mode no prompt appeared.

## Files CTK edits

- **`settings.json` rewrites by Claude Code are not stress-tested.** CTK edits by JSON pointer
  and writes atomically (temp file and rename), but Claude Code rewrites the same file while
  it runs, so a change made in that window can be lost. Run `ctk install`, `update`, `rollback`
  and `uninstall` with Claude Code closed. Claude Code also reorders keys and migrates values on
  its own (Live, fresh directory: `"model": "opus"` became `"opus[1m]"` after `claude plugin list`
  alone).
- **A key CTK wrote and Claude Code later changed** is treated as yours from then on.
- **With the CLI's local-directory install, the directory must stay in place.** The marketplace
  `ctk-kit` points at it, and the plugin stops loading if it is moved or deleted (Live). A native
  install from GitHub has no such directory. Fix a move by running `ctk install`
  (or `ctk update`) from the new location; CTK re-points a marketplace it added in one
  transaction (Live). Claude Code removes the plugin and its options along with the
  marketplace, so CTK reinstalls it, and a plugin you had disabled comes back enabled. A
  marketplace registered by another tool is not moved: CTK exits `2` and prints the manual
  command (Live).
- **`uninstall` removes the plugin only if `ctk install` installed it** and the marketplace only if
  `ctk install` added it; a native install is left in place with the command to remove it
  (Live). It deletes `stats/` and `profile.json` (the latter is in the uninstall backup,
  `stats/` is not). It keeps `devices/` and `sync/`. A value you edited under
  `pluginConfigs["ctk@ctk-kit"]` is removed by Claude Code with the plugin; CTK names the backup
  that holds it. Details: [ROLLBACK](ROLLBACK.md#uninstall).
- **`rollback` reverts `settings.json` only**, not `profile.json` or the device layer, so the
  next `ctk update` can re-apply what you rolled back. CTK prints a note with the
  `ctk config unset` command when that applies.
- **Edits you make to CTK-managed files are never overwritten.** An edited
  `<config>/ctk/bin/ctk-statusline.mjs` is a reported conflict (exit `2`) on `install` and
  `update`, and makes `uninstall` stop (`uninstall incomplete`, ledger kept). A key you deleted
  stays deleted until you uninstall and install again. A plugin you disabled stays disabled.
  All Live.
- **Backups are never pruned** and are not encrypted. A `settings.json` backup can hold secrets
  from your `env`. They are mode 0600 on macOS and Linux; Windows permissions are not verified.
- **`ctk doctor`'s onboarding check is weak.** It tests that `.claude.json` exists. It looks
  before running any `claude` command, but any `claude plugin` command (including
  `ctk install`) creates the file, so after an install it passes on a directory where you
  never launched `claude`.

## Sync

- Cross-device merge and conflict handling are verified against **local bare git repositories
  only**. No hosted remote, no authentication flow and no network failure was exercised. CTK
  stores no credentials; git's own helpers do the authentication.
- Sync is git only, never force-pushes, and refuses to publish anything the secret scanner
  flags. The scanner is pattern and entropy based and will miss secrets in forms it does not
  recognise; see [THREAT-MODEL](THREAT-MODEL.md#known-limitations).
- The device layer is never published.

## Updates and versions

- **Plugin updates were exercised on macOS only.** A same-version update, a real version bump
  and a move back to an older ref through `claude plugin update` were run
  ([INSTALLATION](INSTALLATION.md#what-was-exercised-for-update-recovery-and-rollback)).
- **Rolling back to an older CTK release (git tag or older tarball) is not verified.** The
  expected path is `ctk uninstall`, install the old version, `ctk install`.
- CTK is not published to npm or a marketplace host. Install is through Claude Code's Plugin
  Manager from the public GitHub repository ([INSTALL](../INSTALL.md)).

## Reporting a gap

If something here is wrong for your setup, run `ctk doctor`, `ctk doctor --json` and
`claude -p "/ctk-stats"` and include the output.
