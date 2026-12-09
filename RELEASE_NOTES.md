# Claude Team Kit 0.1.14 (prerelease)

Mission Control now tells you when a finished team is still holding its slots and when a teammate
may be waiting on a permission prompt, and CTK catches up with Claude Code 2.1.334 to 2.1.340. No new
runtime dependencies (still only `zod`), no new plugin options, and the worker cap, model routing and
sync behaviour are unchanged.

This is still a **public preview**. Agent Teams are experimental in Claude Code and Mods (which carry
the cap and the team line) are early access, so it can break when Claude Code changes. Read "Known
limitations" before you rely on it.

## A finished team left idle

When every observed task is complete and every live teammate is idle, the band shows
`✓ done · N idle: shut down` (with `· K unacked` for teammate completions the lead has not
confirmed). After 10 idle minutes a desktop notification says so once, and the lead gets one hidden
line on your next prompt with the way out: confirm the tasks, close the goal, shut the teammates down.
Found in a real session where eight idle teammates held the cap for three days and blocked
`/restart`. CTK still shuts nothing down itself.

## A teammate that may be waiting on permission

When the engine's verdict on a teammate's call is an ask, the band shows `⚠ name may need
permission`, Workers shows `WAITING`, and `ctk_team_status` lists it; such a worker is not reported
as stalled. Teammates under `bypassPermissions`, `dontAsk` or `auto` are never marked, because a
person is rarely asked there. CTK cannot see the prompt itself, so it says "may". Not yet run live.

## Claude Code 2.1.334 to 2.1.340

- **Ctx** in the band and the status line is again context used against the whole window. Claude
  Code 2.1.336 moved the status line's `used_percentage` to the smaller auto-compact window, so the
  status line read higher than the band for the same tokens.
- A pane Claude Code opens over the **whole window** (2.1.334) gets the docked layout.
- `session.start` can fire **twice** since 2.1.334; the second no longer drops recent counts.
- `ctk_team_status` registers as **read-only**, and CTK's toast uses the one-line bar so a new one
  replaces the last. Both fall back on an older Claude Code.

## How you hear about updates

Claude Code turns plugin auto-update on by default only for Anthropic's official marketplaces. For
`ctk-kit`, turn it on under `/plugin`, **Marketplaces**, or watch the GitHub releases.

## Upgrade

`/plugin marketplace update ctk-kit`, then `/plugin update ctk@ctk-kit`. **An update only arrives
when the plugin `version` changes** (the manifest pins it), and it did — 0.1.13 to 0.1.14 — so a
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

This is the GitHub **prerelease** `v0.1.14` with the npm tarball attached. The earlier prereleases
`v0.1.13`, `v0.1.12`, `v0.1.11`, `v0.1.10`, `v0.1.9`, `v0.1.8`, `v0.1.7`, `v0.1.6`, `v0.1.5`, `v0.1.4`, `v0.1.3`, `v0.1.2`, `v0.1.1` and `v0.1.0` are unchanged. Not published to npm and not in any official Claude
Code plugin directory. The repository works as a plugin marketplace as it is, and installing from the
tag is what `/plugin marketplace add tc3oliver/claude-team-kit#v0.1.14` does. `npm publish` stays a
manual step after review.
