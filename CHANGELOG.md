# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.21] - 2026-12-31 (prerelease)

### Fixed

- `ctk_goal start` was refused for the rest of the session once a goal was abandoned with teammate completions the lead had not acknowledged, and a reload or resume did not help. Those tasks no longer block the next goal; `start` names them in a note so they are not reported as verified. Sessions already stuck can start again after the update. Open tasks, unacknowledged tasks of no goal, and live workers still block.
- Claude Code clears its task list once every task is completed, so the lead's `TaskUpdate(completed)` answered "Task not found" and the goal could never be verified or closed. That answer now counts as the lead's acknowledgement; a teammate's call or any other error does not.
- Going back to a session left with `/clear` restored its open tasks to CTK's board, but Claude Code had moved its own list on, so no call could finish or drop them and `ctk_goal start` stayed refused. The lead's `TaskUpdate(deleted)` now drops such a task even when it answers "Task not found".

- After one teammate spawn was refused because the cap could not be checked, the guard read `ERR` for the rest of the session and the team skill asked again before every run. The next spawn whose check works now clears it; `/ctk-stats` keeps the count.

### Changed

- A `ctk_goal` refusal about tasks lists the task ids and what clears each kind, and says when a goal can only be abandoned.

## [0.1.20] - 2026-12-24 (prerelease)

### Fixed

- `/model` now does update the lead model in the band and Mission Control at once. In 0.1.19 the event was heard, but `$.session.model()` still answered the old model while it ran, so an interactive session kept showing it until the next turn. CTK takes the new model from the event itself.

## [0.1.19] - 2026-12-24 (prerelease)

### Fixed

- `/model` updates the lead model in the band and Mission Control at once, and clears the old model's cache figure. 0.1.18 waited for the next turn to end and said Claude Code gave a mod no event for a switch; it does (`classic.PostModelSwitch`).
- After a restart, `ctk_team_status` and the Workers view said "No teammate has started this session" although the counters showed accepted teammates; they now say how many started earlier.

## [0.1.18] - 2026-12-13 (prerelease)

### Fixed

- A model switch no longer counts as a cache lapse: the first turn on the new model reads as a first write, not a cold cache in the friction counts.
- Mission Control's Usage view names the lead model as the band does (`Sonnet 5.5`), not the raw id.
- A `shutdown_request` sent while the goal is still active, with no verify, review or close recorded, now gets a note telling the lead to record them first.

## [0.1.17] - 2026-12-11 (prerelease)

### Fixed

- The goal ledger and the task board survive a plugin reload or update, a resume and a compaction: they are kept in session state with the transcript and checked field by field when they come back. Before, `/reload-plugins` dropped an active goal with its verify and review records (`ctk_goal close` then said "no current goal"), and the Tasks view said "No task list yet" while tasks existed.
- `ctk_team_status` could report more tasks completed than created (271 of 91 after a reload): each completion event counted, the worker's and then the lead's acknowledgement of the same task. A task id now counts once, completed never exceeds created, and a board CTK has not seen since it loaded says so instead of "No task list yet".

## [0.1.16] - 2026-12-11 (prerelease)

### Changed

- `ctk_goal`'s schema says `goalId` is required for verify, review, close and abandon, and a refusal for a missing one names the id to pass. Across recent sessions 32 calls were refused for leaving it out.
- A teammate Claude Code reports as `waiting` (held on background work it started) is no longer flagged stalled for silence; an `idle` one whose task is still in progress is, with the reason `idle with its task still in progress`. Reported from a 34-hour team where a worker watching a queued GPU job showed `no activity` for 87 minutes.
- A teammate Claude Code reports as `waiting` that completed its own task, owns no open one and has made no call since is flagged stalled after 10 minutes with the reason `waiting with no open task (background work left running?)`: in the same report a finished worker's server held GPU memory for two hours and failed later jobs.
- A `task_assignment` reaching the teammate that itself completed the task is dropped; a reopened or reassigned task is still delivered (`/ctk-report` counts them). In the reported session the lead set owners after the work was done, and each such wake made the worker restate its finished report into the lead's context.
- `ctk:implementer` owns the background jobs it starts (watches them, reports a failure at once, cleans up), and ends its turn with one line when a `SendMessage` already carried its report, so the lead's idle notifications stop repeating it.

### Docs

- Team protocol: a teammate's final reply already reaches the lead as its idle notification's `result`, so the handoff no longer asks for a `SendMessage` summary, and a task is handed one way only. In the reported 34-hour session idle notifications carried 947K characters against 210K of messages, largely restated reports.
- Team references: leasing an exclusive resource (GPU, port, test database) in the handoff (parallel fit), and asking a stalled idle worker about its job (protocol). Goal lifecycle: running a Goal over dozens of tasks and rotating teammates whose context grows.

## [0.1.15] - 2026-12-09 (prerelease)

### Fixed

- `ctk_goal close` refused for good when a goal worker sat in `waiting` (held on background work it started, such as a shell left running, or on a plan approval) although every task was done: `waiting` counted as busy and the worker was never a shutdown candidate. A worker `waiting` with no open task no longer blocks close and is listed in `shutdownCandidates` with a note that its shutdown stops that work. One that still owns an open task blocks, as before. Reported from a 52-hour, 56-task session.

### Changed

- A refusal at the cap names the teammates not working now (`idle` or `waiting`) and says to reuse one or shut down one whose work is done.
- A file written by two live agents is announced once (desktop notice and terminal toast), and when a teammate's write caused it the lead hears it on the person's next prompt; before, only the second writer was told.
- `/ctk:review`: the lead runs the tests and hands the reviewer their output file with the diff, since reviewers are read-only.

### Docs

- `confirmedWorkerIds` lists confirmed exits, so it stays empty while goal workers live (goal lifecycle reference).
- LIMITATIONS: an unnamed subagent woken again with `SendMessage` may not appear in `ctk_team_status` or Mission Control (reported, not yet probed).

## [0.1.14] - 2026-12-09 (prerelease)

### Added

- A finished team left idle is surfaced. When every observed task is complete and every live teammate is idle, the band shows `✓ done · N idle: shut down` (and `· K unacked` for teammate completions the lead has not confirmed); after 10 idle minutes a desktop notification says so once and the lead gets one hidden line on the next prompt with the unacknowledged task ids and the close-then-shutdown path. Reported from a real session where eight idle teammates held the cap for three days and blocked `/restart`, with five completions never acknowledged.

- Mission Control shows a teammate that may be waiting on a permission prompt: `⚠ name may need permission` in the band, `WAITING` in Workers, and a `waiting` list in `ctk_team_status`. It is marked when the engine's verdict on the teammate's call is an ask, and cleared when the call returns or the turn ends; such a worker is not reported as stalled. Teammates under `bypassPermissions`, `dontAsk` or `auto` are never marked. CTK cannot see the prompt itself, so it says "may".

### Changed

- Ctx in the band and the status line is context used against the model's whole window (input tokens over window size). Claude Code 2.1.336 moved the status line's `used_percentage` to the smaller auto-compact window, so the two Ctx figures could disagree and the status line jumped higher for the same tokens; the reported percentage is now only a fallback.
- `ctk_team_status` registers as read-only and concurrency-safe (Claude Code 2.1.333 tool traits), with a retry without them on an older Claude Code.
- CTK's terminal toast uses the one-line notification bar with a fixed key, so a new one replaces the last instead of stacking; an older Claude Code gets the plain toast.

### Fixed

- `session.start` can fire twice since Claude Code 2.1.334. The second one reloaded the counters from the stats file and could drop the last two seconds of counts; a repeat for the same session now keeps the live counters.
- The band built the task rows twice per draw.
- Mission Control: Claude Code 2.1.334 can seat a pane over the whole window (`placement: full`). CTK drew it with the 11-row inline budget, and `claude plugin validate --strict` failed on the new value. A seat other than `inline` or `widget` now gets the docked layout, as the engine asks.

### Docs

- How a person learns of an update: auto-update is off by default for a marketplace other than Anthropic's official ones; turn it on under `/plugin`, Marketplaces, or watch the GitHub releases (INSTALL.md, docs/INSTALLATION.md).
- THREAT-MODEL and COMPARISON say which release they were written for and that they were not re-audited since; LIMITATIONS names the full-window pane seat.

### Internal

- One percentage formatter (`fmtPct`) and one `DASH`; `pct` and the duplicate in `shared/format.ts` are gone.

### CI

- CI installs Claude Code 2.1.334. The real-claude uninstall test ignores the built-in plugins (`<name>@builtin`) that 2.1.334 adds to `claude plugin list --json`.

## [0.1.13] - 2026-11-24 (prerelease)

### Fixed

- Mission Control: a short pane that had been scrolled kept its place when a setting was proposed, so only Refresh and Close showed and there was no Confirm button to find. A proposal, opening Mission Control and Refresh now go to the Config page and bring the Confirm row into view while a change waits.
- `ctk_config show` reported a proposal older than 10 minutes as still waiting although the pane no longer offered it.

### Security

- `zod` is now at least 4.6.7: versions before 4.6.6 can exhaust memory while validating oversized constrained collections (GHSA-mrhx-c7xc-m3w5).

## [0.1.12] - 2026-11-23 (prerelease)

### Fixed

- `ctk_goal`: a lead that deleted or completed a task from before the goal (cleaning up an earlier team's list) marked the goal's tasks as of unknown origin for good, so `verify`, `review` and `close` were refused after every goal task was done and only `abandon` got out. That cleanup is now ignored; any other change to a task outside the goal, or a change by a worker the goal does not own, still blocks attestation.

### CI

- The integration tests that drive the real `claude` binary (install, uninstall, native install then adopt) now run in CI on Linux and macOS; they had always skipped. Superseded PR runs are cancelled and every job has a timeout.

## [0.1.11] - 2026-11-23 (prerelease)

### Added

- A team can take several Backlog `BL-` tasks at once when the user names them or asks to run the ready queue: each task keeps its own file scope, tasks with overlapping files are ordered with `addBlockedBy`, and each closes on its own verified evidence.
- `/ctk-doctor` shows CTK's own version (`ctk: 0.1.11`), read from its `plugin.json`, so an update can be confirmed there.

### Changed

- Team skill: after a failed goal the lead keeps the workers for a fix, reports the live ones and asks the user. Only if the user drops the fix does it record the handoff, shut the owned workers down, mark the open tasks deleted and `abandon` the goal. Before, `close` was refused and shutdown was forbidden, so the workers stayed live and the next goal could not start. Several BL tasks form one goal and take the same path when one fails.
- `ctk_team_status` rounds a worker's context percentage. The release workflow names a release `Claude Team Kit <version>`.

### Docs

- Contributor notes: `tsc -p plugins/ctk` is clean on `main`, and a stale local `claude-code-mcp` types snapshot can make validate reject a real tool name. `subagentStatusLine`, removed in Claude Code 2.1.323, is no longer described as something a plugin may ship. `/ctk-doctor` reports the types version as 2.1.330.

## [0.1.10] - 2026-11-23 (prerelease)

### Security

- The status line could run a command from a repository's own config: in a partial clone, `git status` may fetch a missing blob, and that fetch runs the remote's `uploadpack` command. The repo-config gate now also skips `uploadpack`, `promisor`, `partialclone` and `gitproxy`, and the git call sets `GIT_NO_LAZY_FETCH=1`. Same class as claude-hud's GHSA-f7gq-pcm8-rxr4.

### Added

- `ctk doctor --report` prints a Markdown bug report with secrets and your home directory removed, for pasting into an issue.
- Mission Control Workers (list and detail) and `ctk_team_status` show each teammate's effort and context fill, read from the roster (`effort`, `tokenCount` / `contextWindowSize`); a dash when the roster does not report it. Seen live on Claude Code 2.1.330: a `ctk:explorer` teammate reported effort `medium` and its context fill.

### Changed

- The cap notice names spawns that are still starting (`0 live, 5 starting, cap 5`); parallel spawns fill the cap before any is in the roster.
- Relative imports in the hooks module and its tests are extensionless, and 33 type errors they hid are fixed, so `claude plugin validate --strict` passes on Claude Code 2.1.323 and later. CI runs 2.1.330.

### Removed

- The 0.1.8 filter for `shutdown_approved` and `teammate_terminated`, and its always-zero `/ctk-report` line. No mod hook is raised for those deliveries (checked on 2.1.319 and 2.1.330), so it never ran; the lead is still woken by them. The `task_assignment` echo filter stays.

### Docs

- The cap holds for spawns from a Code Mode script (one live run on 2.1.330). anthropics/claude-code#92533 was fixed in 2.1.288, so only the 2.1.287 floor is affected.

## [0.1.9] - 2026-11-13 (prerelease)

### Added

- `ctk_goal` (lead only): `start`, `verify`, `review`, `close`, `abandon` and `status` for one team goal at a time. Teammate spawns and observed `TaskCreate` calls are recorded against the active goal, and `close` is refused while a worker is busy, a task is open or unacknowledged, ownership is ambiguous or the roster cannot be read. It returns the workers to shut down and marks the goal closed only once they have left the roster. It never sends a shutdown or kills a worker, and the ledger is held in memory. `abandon` closes a goal whose worker never showed up in the roster.
- `ctk explore enable|disable|status [--user]` (off by default): writes an override for Claude Code's built-in Explore agent so it runs on Haiku with read-only search tools. The file carries a hash of its own body, so a later release can tell an untouched file from an edited one; an edited file is reported as a conflict and left alone.
- Workers shows each worker's cache writes beside its cache reads.
- `ctk_team_status` lists `cleanupCandidates` (agent id, teammate id, name) when every observed task is complete and the live teammates are idle. Advisory only.
- The team skill asks whether the work suits a team before cutting slices, and suggests a single session or subagent for overlapping, sequential or tightly coupled work. It warns and never refuses.

### Changed

- A teammate's completed task stays unverified until the lead marks the same task completed with `TaskUpdate` after checking it. Any Bash call used to clear the flag.
- The team skill reuses idle teammates only within the current goal and checks the roster after shutting teammates down, reporting any that are still live.
- Idle notices are matched to a teammate by agent id, or by a unique live roster match; ambiguous same-name histories are left untouched.

### Fixed

- A goal task removed with `TaskUpdate status=deleted` no longer blocks verify, review and close for the rest of the session.
- Docs: option, skill and agent counts, install paths and other stale facts corrected. The shutdown filter added in 0.1.8 has no effect on Claude Code 2.1.319, because the `session.receive` hook is not raised for shutdown messages; the lead is still woken by them. The `task_assignment` echo filter was seen working in a live run.

## [0.1.8] - 2026-10-26 (prerelease)

### Fixed

- `ctk_team_status` no longer hands the model the 5h and weekly usage, reset times and cost on every call. In a long team run the lead read them and stopped opening workers to "wrap up" on its own ([#8](https://github.com/tc3oliver/claude-team-kit/issues/8)). The figures come back only with `includeUsage: true`, which `/ctk` uses when the person asks about usage; the band and Mission Control still show them to the person.

- A teammate that claimed a task got its own `task_assignment` back, which woke it for a whole extra turn and sent the lead a duplicate report. CTK now drops that echo (only when `assignedBy` is the recipient itself; the lead's assignments always arrive), and `/ctk-report` counts the dropped ones.
- The lead's own task claims came back the same way and were let through; the main conversation now counts as `team-lead`. A delivery to the lead that is only `shutdown_approved` or `teammate_terminated` without released tasks no longer wakes it for a turn (the band and Mission Control show the exit; a termination that unassigned tasks still arrives).
- The implementer agent no longer loads the Artifact and Workflow tools it never uses (`disallowedTools`) and reports a failure outside its file scope as such instead of waiting on other workers, and reviewers report at most 8 findings, most severe first. The team skill hands each worker a verify command that covers only its slice.

### Added

- Stalled teammates: one that owns an in-progress task and has made no tool call for 10 minutes, or whose last three tool calls failed, shows in the band, on Workers and in `ctk_team_status`, with one desktop notice per stall.
- `N ready · M idle` in the band when tasks are ready and teammates are idle; `ready` and `idleWorkers` in `ctk_team_status`. Display only: CTK never assigns.
- Unverified completions: a task a teammate completed stays `unverified` until the lead runs a Bash command, and completing the last open task while some are unverified adds a one-line reminder.
- File collisions: two live agents writing the same file are shown on Workers and Overview, with one informational line on that tool result.
- Per-teammate tokens (input, output, cache read) on Workers.
- `team.stopAtFiveHourPct` and `team.stopAtCostUsd` (0 = off, the default): your own limit, past which a teammate spawn is refused with `TEAM_BUDGET_REACHED`, counted apart from cap refusals and announced like them.
- A 5h burn-rate forecast on the Usage page.
- `/ctk-report` lists friction (refused spawns, compactions, cold cache, failed teammates); the prompt suggests `/ctk-report` when the team finishes; notices are also shown as an in-terminal toast; `/ctk-doctor` shows the engine version; `ctk doctor` reports the mods check as unknown under WSL; team presets in `skills/team/references/presets.md`.

## [0.1.7] - 2026-10-25 (prerelease)

### Added

- `output.bashFilter` (off by default): a Bash call whose step runs a test, build, lint or log program and prints 2000+ characters reaches the model as its head, tail and failure lines with five lines of context, repeats folded into one line. The full output goes to `<config>/ctk/recall/<session>/`, which the note names; a session empties its own directory at the end.
- A `Cache` cell in the band (warns under 70%, `Cache cold` under 30%) and a cache line in Usage, from the main loop's own usage; no API is polled. Usage also lists calls per role.
- Desktop notices: every teammate finished, a teammate failed or was killed (once each), and the cap refusing a spawn (at most one a minute).
- `/ctk-report`: tasks, spawns, cost, models and files changed this session. Paths are relative to the working directory; paths outside it are only counted.
- An `Open transcript` button on a worker's detail page in Mission Control (Claude Code 2.1.300 or newer).
- The main session's compaction keeps a short team summary (live teammates, open tasks), so the lead still knows the team afterwards. A subagent's compaction is left alone.

### Changed

- Team skill: a high-risk slice (as `review/references/risk.md` defines it) waits for the user's approval before its worker starts. Review findings go to the slice's live owner for one fix round and a re-review, and `/ctk:review` runs before teammates are shut down.
- Agent definitions: a worker reports once, within a word limit, and leaves a `task_assignment` for a finished task unanswered. A four-worker team used to report two or three times per worker.
- The engine's reminder to use the task tools is dropped once the session has created a task.

## [0.1.6] - 2026-10-15 (prerelease)

### Fixed

- The band's `Ctx` was never coloured, although 0.1.5 said it was: the colour was computed but the band was drawn as one dim text. The band is now drawn piece by piece, so a figure under pressure is yellow (from 60%) or bold red (from 80%) and the rest stays dim. `5h` and `Wk` follow the same rule in the band and the status line.

### Changed

- Mission Control's header shows a badge for each figure under pressure (`Ctx 82%`, `5h 61%`, `Wk 70%`, from 60%), so it is visible on every page. The header stays one line: `read-only`, then weekly and 5h, then the long title give way, context last.
- One rule for pressure everywhere: quiet below 60%, yellow from 60%, red from 80%. The Overview and Usage bars for context, 5h and weekly used 70/90 and drew a healthy bar green; they now follow the band. Task progress bars are unchanged. Usage lists `CTX` first.
- Overview lists the workers (up to four, each a button that opens its detail, then `+N · 2: Workers`) instead of the duplicate WORKERS and REFUSED cards, and keeps the context line visible down to 50 columns. The session line (tool calls, ordinary subagents) moved out of the Overview; Usage has the tool calls.
- Workers shows how long an idle teammate has been idle (`idle 4m`, or a dash when not observed).
- Doctor keeps to the page's row budget and ends with `+N more` when there are many fixes.

## [0.1.5] - 2026-10-15 (prerelease)

### Changed

- The status line puts `Ctx` right after the model, keeps it longest on a narrow terminal, and colours it as a reminder: yellow from 60% and bold red from 80%, plain below. The band was meant to do the same when the CTK status line is not configured, but 0.1.5 did not draw it (the band was one dim text); fixed in the next release.
- The status line shows the name of the working directory (the last path component, cut at 24 cells) before the git branch.
- The band writes tool calls and live agents as `🔧 153` and `🤖 2/3 (1 busy)` instead of `Tools 153` and `Agents 2/3 (1 busy)`. The guard is named (`Guard ERR`, `Guard unavailable`, `Guard –`) only when it needs attention; `ON` and `ready` are no longer spelled out, and `hud.idle: minimal` shows just the `CTK ▸` entry while the guard is fine.
- The band has one blank line above it, so it reads apart from the conversation.
- `scripts/demo/team-demo.sh` aborts on `🤖 N/` instead of `Agents N/`; a recording that starts more teammates than the cap still stops.

## [0.1.4] - 2026-10-13 (prerelease)

### Fixed

- Mission Control's Usage view showed only the lead's model, so a session that also ran Sonnet subagents looked Opus-only. Ordinary subagents' models were never recorded at all — only teammates' were. They are now kept in the stats file as `subagentModels`, and the view labels the card "Lead model" and adds an `Agents` line with every subagent and teammate model this session started (for example `Sonnet 5.5×3 Haiku 5.5×1`). The status tool's usage line carries the same figures.

### Changed

- The status line is coloured by default — the model in bold cyan, the separators dim — so it reads apart from the band above the prompt. `CTK_COLOR=0` or any non-empty `NO_COLOR` turns it off; before, it was plain unless `CTK_COLOR=1`.
- The band's `CTK ▸` entry is drawn in the theme's accent colour and underlined, so it reads as the button it is.

## [0.1.3] - 2026-10-10 (prerelease)

### Fixed

- The 0.1.2 userinfo change left a stored `http(s)` remote unusable with no way out: `sync init` refused to switch an already-initialized remote, so "re-run `ctk sync init`" did not work. `sync init --remote <the same URL without the userinfo>` now migrates the existing clone in place — the profile, the clone, its git history and any unpushed commits are kept, nothing is re-cloned or deleted. Only that exact URL is accepted, so sync can never be silently repointed at another repo, and the stored credential is never handed to `git` or printed. Every other sync command keeps failing closed and now names that command. `ctk sync status` stays usable and prints the remote redacted.
- A rollback or uninstall verified a backup copy only by its recorded SHA and its existence, then wrote the bytes it read — a tampered, truncated or corrupted copy was restored over a live user file and the transaction reported success. The bytes are now hashed before the write; on a mismatch nothing is written, the file stays byte-identical, a conflict names it and the exit code is 2.
- `collectSkill` treated every failure to stat a skill root as "the directory is not there", so an unreadable one (EACCES on a parent, ENOTDIR, ELOOP) published and applied as an empty skill. Only ENOENT keeps that behaviour; anything else is a problem that makes the skill unusable for publish and pull.
- `--json` was ignored when the CLI had no command to run: `ctk --json --profile` printed the text help, and an unknown command printed text on stderr. Both now emit the same JSON failure shape as the rest of the CLI. The v0.1.2 fix stays: a flag-shaped value still cannot hijack the command.

### Changed

- The demo recorder test waits for the shell prompt as an event instead of a fixed 300 ms warm-up, so a slow runner waits for the shell rather than racing a wall clock.

## [0.1.2] - 2026-10-10 (prerelease)

### Added

- The band shows the git branch (`git:main`, a short commit id when HEAD is detached) when the CTK status line is not configured, which already shows it. It reads `.git/HEAD` through `fs.read` from the session's directory (new host call `session.cwd`), refreshes on each turn and each prompt, is cut to 28 cells, and is left out below 80 columns.

### Security

- `ctk sync publish` no longer deletes a skill another profile still references. A tracked sibling profile that is missing, unreadable, invalid JSON or schema-invalid now refuses the whole publish (exit 1, nothing deleted, committed or pushed) instead of being treated as "references nothing", which used to silently remove the skills it vouched for from the shared repo.
- `ctk sync` refuses **any** userinfo in an `http`/`https` remote URL, not only one that looks like a password or high-entropy token. The URL is stored in `sync/config.json` as plaintext, and with `GIT_TERMINAL_PROMPT=0` a username-only http(s) URL cannot authenticate anyway, so a plain `https://user@host` PAT is no longer accepted and written to disk. Percent-encoded userinfo is decoded before the check. SCP-style (`git@host:org/repo.git`) and plain `https://host/org/repo.git` remotes are unchanged. **Breaking:** re-run `ctk sync init` without userinfo if you had stored such a URL.
- The secret scanner's JSON key deny-list now covers authorization-style spellings (`authorizationHeader`, `authorization_header`, `AuthorizationValue`, `authHeader`, …) via a prefix match, not just the exact key `authorization`. A denied key is refused whatever its value looks like, including a placeholder. Plain `auth*` keys that are not credentials (`author`, `authority`, `authentication`, `authorizedKeysFile`) are still not flagged.
- Reading a skill directory fails safe: a file or subdirectory that is unreadable (EACCES) or disappears mid-walk (ENOENT) is recorded as a problem that makes the whole skill unusable for publish and pull, instead of throwing a raw filesystem error that bypassed the refusal path.
- Every tracked path a publish would delete is validated with `isSafeRelPath` before it can reach `rmSync`; a crafted `../`, `.git`, absolute or control-character entry in the git index refuses the publish rather than deleting something outside the clone. This matches the check `publish` already applied to unpushed commits.

### Fixed

- `settings.json` writes are now a compare-and-swap: CTK records a content hash when it reads the file and refuses the write (nothing on disk changes) if the file changed underneath it before the atomic rename, so a concurrent edit by Claude Code or another tool is never silently overwritten — re-run to pick up the new content. This is not a lock; a narrow race remains between the re-read and the rename (documented in the threat model).
- A single-line (minified) `settings.json` is written back single-line. The indentation heuristic used to fall through to a two-space default on a minified file, silently reformatting the whole user file on CTK's next write.
- A rollback of several transactions saves the ledger after each one, not once at the end. A crash mid-rollback no longer leaves reverted files against a ledger with no `undoneAt` (which re-reverted on the next run); the re-run is idempotent and a value the user changed after the crash is kept as a conflict, never overwritten.
- `createBackup` hashes the exact bytes it wrote to the backup copy. A source file changed between the copy and the hash used to yield a manifest SHA that matched neither, so `verifyBackup` later reported "backup copy differs" and rollback/uninstall refused to restore.
- `ctk uninstall` restores an out-of-CTK-dir file that has a prior version and a backup copy, instead of forcing the delete branch.
- A flag-shaped value can no longer hijack the CLI: `ctk config set outputStyle --version` is now a config usage error, not a version print. `--version`/`-v` count only before the command word; `--help` and `--json` are decided from parsed tokens, not raw `argv`.
- `ctk doctor` parses `ledger.json` once per run (was twice) and reports a skills path that exists but is not a directory instead of crashing with `ENOTDIR`.

### Changed

- Mission Control builds its model once per pane frame instead of three times, and runs one pending-change sweep per frame instead of three, so a frame's motion, rows and pending state all read one snapshot. `buildMission` runs its O(n²) task rows once per draw (measured: 3 → 1 per frame); host calls per draw are unchanged.
- A burst of task events no longer triggers one full host refresh each. `TaskCreated`/`TaskCompleted` counters now go through the same throttled path as tool calls; a burst of 50 events costs bounded host calls (measured: 300 → 150) with no counter lost and no added delay to the task board.
- Past 500 remembered tasks, eviction refreshes recency on update and prefers terminal, unreferenced tasks, so an actively-updated task or one another retained task depends on is not evicted while a finished one survives.
- The cap, the band and Mission Control now read one live-status predicate. An unrecognised agent status counts as live (the cap refuses rather than over-admits, and no view hides a possibly-running agent); previously the three definitions diverged on unknown statuses.

### Removed

- Dead code: `listFiles` (fsx), the `unchanged` field on `merge3`'s result, `busyStatuses` (mission), the never-read `Change.to` field (config), and a duplicated `priorEq` (now one definition in `core/ledger`).

## [0.1.1] - 2026-10-09 (prerelease)

### Added

- `ctk:designer`, a read-only Opus agent for UI/UX and interface design that returns one design brief (hierarchy, layout per width, every state, colour rules, acceptance checks, risks) for the lead to hand to implementers. Model option `designerModel` (default `opus`, profile field `routing.designer.model`). Skill-guided: the team skill's model-routing note names it, but nothing forces the lead to call it. A named designer is a native teammate and counts against the cap.

### Changed

- README rewritten as a product page: the real Run F recording first, three reasons to use CTK, the install (agent prompt and manual) before the workflow, and a short gallery of Mission Control stills. Recording logistics stay in `docs/DEMO.md`.
- Mission Control at the real docked width (about 48 cells): the tabs stack in two lines of full labels instead of a digits-only row, the last-resort tab tier keeps a three-letter name, and a fan-in in the task graph shares one trunk; the graph's row budget follows the pane height.

- The default worker cap is now 5 (was 3), still 1 to 12. An explicit setting is never touched: an installed plugin that was configured to a value keeps it, and one that was never configured follows the new default after it updates.
- Mission Control, the band and the status tool now tell ordinary subagents apart from native teammates. An `Agent`
  call without a `name` is an ordinary subagent: it is listed in its own "Ordinary subagents" section (type, status,
  description from the roster), counted as `Subagents` / `Sub n`, and still not counted or limited by the worker cap.
  Found in a real session where the lead ran three `ctk:*` agents without names: the guard saw three spawns, and the
  Workers and Tasks pages were empty with no explanation.
- The empty Workers and Tasks pages say why they are empty and what to do; `ctk_team_status` returns the same text as
  `explain`. The `Guard ON` reason now says how many of the spawns it saw were teammates.
- The `ctk:team` description and intent gate recognise a plain request to use CTK ("use ctk's flow", ctk 流程). In one
  paired run of that sentence, the old description loaded `ctk:ctk` and spawned an unnamed `ctk:implementer`; the new one
  loaded `ctk:team`. One sample each: not a measured rate.
- Proposing a setting change now tells the lead to say "press Confirm in Mission Control", and the band shows
  `Confirm setting: click here` until the change is answered.

### Mission Control

- Overview redesigned: a state pill in the header (`ACTIVE`, `READY`, `CAPACITY`, `ERROR`, unavailable), a slot meter, WORKERS, TASKS, REFUSED and COST cards, 5-hour and weekly quota bars, and a short guard sentence. A full team reads `CAPACITY` (amber, red after a refusal) instead of plain `ACTIVE`.
- Workers: two lines per worker when there is room, an activity bar (tool calls relative to the busiest worker, not progress), and a worker's last tool calls on its detail page (tool name and file base name only).
- Tasks: a progress bar, the ready frontier and a layered graph drawn only from declared dependencies; a completed task reads "marked complete (TaskUpdate; not verified)".
- Usage, Config (pending change first, options grouped), Stats (counted and measured) and Doctor (fixes first) reorganised.
- Text is wrapped instead of cut mid-sentence, the tabs shrink in steps instead of wrapping, and every view stays inside a row budget (11 rows above the prompt, more when docked); what is left out says how to see it. After six tasks the band adds `full list: Mission Control`.
- Event-driven motion: a running worker's glyph pulses once a second and new workers, completed tasks and refusals are highlighted for three seconds, only while the pane is open and something runs. `CTK_REDUCED_MOTION=1` or `NO_COLOR` turns it off; no timer runs with the pane closed.
- The Mission Control code is split into `hooks/ui/` modules, one per view.

### Added

- Natural-language team hint: a fixed English and Chinese phrase check on the person's own prompt (Enter or Remote Control) adds one hidden line asking the model to invoke `ctk:team` when the request is for several agents, a team or parallel work. No model call, no always-on context, not a classifier; the model and the skill's intent gate still decide. The new option `teamHint` (default on) turns it off; the list asks for agents or a team by name, so a bare "parallel" or "in parallel" does not match. One real session showed it working; not a measured rate.
- `INSTALL.md`, an install checklist for coding agents, and an "Install with your AI Agent" prompt in the README. Both use only the native Plugin Manager.

## [0.1.0] - 2026-10-09 (prerelease)

### Added

- Plugin skills `/ctk:team`, `/ctk:review` and `/ctk:debug`.
- Four role agents: `explorer`, `implementer`, `reviewer` and `high-risk-reviewer`.
- Team cap: spawns beyond the limit are refused with `TEAM_CAPACITY_REACHED`.
- Team band above the prompt, with a status line fallback. Both show model, 5-hour and weekly
  usage with reset countdowns, context, cost, and (band only) tool calls, agents and tasks, laid out
  for the terminal width: full, abbreviated and essentials-only forms, whole figures dropped by rank,
  CJK and ANSI aware. When CTK's status line is configured the band drops what it shows.
- Mission Control: the band is one clickable button (`CTK ▸ …`) that opens a read-only pane with the
  team's guard state, workers, tasks and usage; also `/ctk-mission`. Anything not observed reads
  "unavailable". See docs/MISSION-CONTROL.md.
  In a docked pane (about 50 cells) the Workers and Tasks tables use a compact form.
- A recording of Mission Control opened by a click after a plain-words request (docs/DEMO.md, Run E).
- docs/WORKFLOW.md and an animated illustration of the workflow (one goal, a task graph, the ready frontier, three
  workers, a handoff, a verification), labelled as an illustration; each step says whether Claude Code, a skill or
  the mod is responsible. Source and checks in scripts/media/how-it-works.
- `ctk_config` tool: the model can propose an option change in plain words; only the user's Confirm
  button in Mission Control applies it. Option `hudIdle` (full, minimal, hidden) sets what the band shows
  before a team has started.
- `ctk` CLI commands: `install`, `doctor`, `update`, `rollback`, `uninstall`,
  `stats` and `config`.
- `ctk sync` for git-based profile sync, with a secrets scan before publish.

### Fixed

- The demo recorder's masking test could fail on Linux: it recorded a command that exits at once, which tmux 3.3/3.4 can lose.
  The test now ends on an event, the recorder counts mask replacements per stored frame, and an empty recording exits 5.
- The team skill no longer advises `isolation: worktree`. A live probe on Claude Code 2.1.295 showed that a named
  agent that passes `isolation` is not a teammate, so the worker cap neither counted nor refused it: the skill's
  own advice let workers escape the limit. The skill now says never to set `isolation` and to name every worker.
- Guard health is judged from evidence: `ON` only after a spawn has reached the guard in the session and Agent
  Teams are confirmed on; `ready` when loaded but not yet exercised (or the flag cannot be read); `unavailable` or
  `error` otherwise, including when more teammates are live than the cap. Shown in the band, Mission Control,
  `/ctk-doctor`, `/ctk-stats` and the status tool; the team skill's preflight reads it and asks before starting a
  team without a confirmed cap. Named agents that start outside the cap are counted and shown.
- The team skill bounds retries (one retry, then stop), keeps one owner per task, reuses idle teammates before
  spawning, and says the goal is not complete when a task failed or was never verified.

See RELEASE_NOTES.md for details and docs/LIMITATIONS.md for known limitations.
