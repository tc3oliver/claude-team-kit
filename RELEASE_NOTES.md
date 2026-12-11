# Claude Team Kit 0.1.16 (prerelease)

Fixes from a 34-hour, 7-teammate session, each traced to its cause in the transcript: less repeated
text in the lead's context, honest stall signals for workers waiting on their own background jobs, and
a flag for background work left running after its task. No new runtime dependencies (still only
`zod`), no new plugin options, and the worker cap, model routing and sync behaviour are unchanged.

This is still a **public preview**. Agent Teams are experimental in Claude Code and Mods (which carry
the cap and the team line) are early access, so it can break when Claude Code changes. Read "Known
limitations" before you rely on it.

## Less repetition in the lead's context

A teammate's final reply reaches the lead as its idle notification's `result`. In the reported session
those carried 947K characters against 210K of messages, because workers were woken again to restate
finished reports. CTK now drops an assignment that reaches the teammate who itself completed the task
(a reopened or reassigned task is still delivered), and the team protocol stops asking for a
`SendMessage` summary on top of the final reply.

## Stall signals that match what the worker is doing

- A teammate Claude Code reports as `waiting` (held on background work it started) is no longer
  stalled for silence; an `idle` one whose task is still in progress says so.
- A `waiting` teammate that completed its own task and has done nothing since is flagged after 10
  minutes: background work it started (a server holding GPU memory, say) outlived its task.

## Smaller fixes

- `ctk_goal` says `goalId` is required for verify, review, close and abandon, and a refusal names
  the id to pass (32 refused calls across recent sessions).
- `ctk:implementer` owns the background jobs it starts; the team references cover exclusive-resource
  leases and Goals that run over dozens of tasks.

## How you hear about updates

Claude Code turns plugin auto-update on by default only for Anthropic's official marketplaces. For
`ctk-kit`, turn it on under `/plugin`, **Marketplaces**, or watch the GitHub releases.

## Upgrade

`/plugin marketplace update ctk-kit`, then `/plugin update ctk@ctk-kit`. **An update only arrives
when the plugin `version` changes** (the manifest pins it), and it did — 0.1.15 to 0.1.16 — so a
normal update reaches you and keeps your options, the worker cap and model routing.

If you prefer a plain status line, set `CTK_COLOR=0` in the `env` object of your
`settings.json`.

## Install

In Claude Code (needs 2.1.287 or newer):

```
/plugin marketplace add tc3oliver/claude-team-kit
/plugin install ctk@ctk-kit
```

Then `/reload-plugins`. Turn on Agent Teams by adding `"CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1"`
to the `env` object of your `settings.json` and restarting (a plugin cannot do this for you).
`/ctk-doctor` checks the setup and prints the exact fix for anything missing.

## Uninstall

`/plugin uninstall ctk@ctk-kit`, then `/plugin marketplace remove ctk-kit`. The mod's counters stay
in `<config>/ctk/stats/`. Claude Code has no rollback command; to return to an earlier release,
remove the marketplace, add it at that tag (`/plugin marketplace add
tc3oliver/claude-team-kit#v0.1.13`) and install again with your options. Details:
[docs/INSTALLATION.md](docs/INSTALLATION.md#update-and-remove-native).

## Known limitations

Full list: [docs/LIMITATIONS.md](docs/LIMITATIONS.md). The ones to know first:

- The cap needs Mods (Claude Code 2.1.287 or newer; reportedly not available in WSL). Without them
  there is no cap, no team line, and `/ctk:team` says so before starting.
- Worktree isolation and the cap exclude each other: a named `Agent` call that passes
  `isolation: worktree` is an ordinary subagent, which the cap does not count.
- The settings compare-and-swap (from `v0.1.2`) is not a lock; see the [threat
  model](docs/THREAT-MODEL.md#settingsjson-compare-and-swap-is-not-a-lock).
- Skill behaviour is guidance: the lead may follow `/ctk:team`, `/ctk:review` and `/ctk:debug`
  imperfectly, and no code checks that a task was verified.
- A confirmed settings change reloads the mod and loses per-worker and per-task detail until new
  events arrive (the counters in the stats file continue).
- Always-on context is about 480 tokens, above the 250-token goal and close to the 500-token CI
  budget.

## Platforms

| | Status |
|---|---|
| macOS | Verified live: install, version-bump update with options kept, uninstall, the cap, guard states, Mission Control by real clicks |
| Linux, Windows | **CI only** — tests, `plugin validate --strict`, `plugin test` and the pack audit run on ubuntu, macos and windows with Node 22 and 24. Not run interactively |
| Windows Terminal, VS Code terminal, WSL | **Not verified** |

A passing CI run is not interactive support. Matrix: [docs/LIMITATIONS.md](docs/LIMITATIONS.md#platforms).

## Reporting problems

Open an issue at <https://github.com/tc3oliver/claude-team-kit/issues>. Include Claude Code's
version, your OS and terminal, the output of `/ctk-doctor` and `/ctk-stats`, and what you ran. For a
security problem use a private advisory instead ([SECURITY.md](SECURITY.md)); do not paste
credentials or settings files.

## Published as

This is the GitHub **prerelease** `v0.1.16` with the npm tarball attached. The earlier prereleases
`v0.1.15`, `v0.1.14`, `v0.1.13`, `v0.1.12`, `v0.1.11`, `v0.1.10`, `v0.1.9`, `v0.1.8`, `v0.1.7`, `v0.1.6`, `v0.1.5`, `v0.1.4`, `v0.1.3`, `v0.1.2`, `v0.1.1` and `v0.1.0` are unchanged. Not published to npm and not in any official Claude
Code plugin directory. The repository works as a plugin marketplace as it is, and installing from the
tag is what `/plugin marketplace add tc3oliver/claude-team-kit#v0.1.16` does. `npm publish` stays a
manual step after review.
