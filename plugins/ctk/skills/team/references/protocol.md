# Team protocol

Read this when a spawn is refused, unclear, or a worker misbehaves.

## Spawn confirmation

| Signal | Meaning | Action |
|---|---|---|
| Result has `teammate_id` / agent id | Started | Record name and id; set task owner |
| `ctk_team_status` lists the worker | Confirmed live | Count it against the cap |
| Text contains `TEAM_CAPACITY_REACHED` | Refused, at cap | Not started. Keep task/slice pending. `SendMessage` an idle teammate, else wait |
| Text contains `TEAM_BUDGET_REACHED` | Refused, usage limit (`stopAtFiveHourPct` or `stopAtCostUsd`) reached | Not started. Keep the task pending, do not retry, tell the person; they can raise the limit or finish with the workers already live |
| Text contains `TEAM_GUARD_FAILED` | Refused, guard error | Not started. Retry once after a live-worker check; else work the task yourself |
| Row shows only "Done", no id | Never started | Treat as refused |

The refusal text reads `Subagent spawn denied by a plugin: TEAM_CAPACITY_REACHED: live=N starting=M max=K ...`.
That text is the authority. Claude Code's own panel can show a refused spawn as "finished ... Done";
do not read that as a started worker. Trust the refusal text over the panel and over your own count.
Idle teammates count as live; reuse them with `SendMessage` rather than spawning.

## Reusing capacity

1. List workers with `ctk_team_status`.
2. Reuse an idle worker **only within the current Goal** via `SendMessage` (task id + pointers).
3. A worker with no further tasks gets a shutdown request after integration and review. Capacity frees only after it exits.

## Verification acknowledgement

A worker's `TaskUpdate(completed)` remains unverified until the lead runs the assigned verify command, checks its result, and explicitly calls `TaskUpdate` on the same task with `status: completed`. A Bash command by itself, including `git status` or a failed test run, does **not** clear unverified state. Claude Code clears its task list once every task is completed; the lead's `TaskUpdate(completed)` then answers "Task not found" and still counts. If native Task tools are unavailable or the acknowledgement fails in another way, leave verification unconfirmed. The mod records the acknowledgement, not proof of the test result; review remains required.

## Goal boundaries

When available, use `ctk_goal` and follow `references/goal-lifecycle.md` for ownership, lead attestations, Close and roster reconciliation. A Goal Close request does not stop a teammate.

Each independent `/ctk:team` request is a new Goal unless the user explicitly continues the same unfinished work. At the start of a new Goal, inspect the roster before spawning. Old live teammates are **not** a pool for the new Goal. If the prior Goal has open or unverified tasks, or its review state is unknown, leave those workers and tasks alone and report the conflict. Otherwise, retire the old team first, then verify exit before starting a fresh one. An unreadable roster is not proof that workers are gone.

`cleanupCandidates` in `ctk_team_status` is only a hint: all **observed** tasks are marked complete and live teammates are idle. Entries include `agentId`, `teammateId`, and `name`; use IDs to distinguish repeated names. It does not prove review succeeded, that unobserved work is absent, or that shutdown is safe.

## Handoff message (copy the shape)

```
Task <id>: <one-line title>
Spec: <path>   Scope: <files/dirs you may edit>   Base: <commit sha>
Verify: <command>   Report (final reply only): files changed, command result, risks
```

Its final reply reaches you as the idle notification's `result`: ask for no `SendMessage` summary, and set no `TaskUpdate`
owner (the worker claims it); each extra wake makes it restate the report to you.

## Model routing

Roles map to agents: build -> `ctk:implementer`, scout -> `ctk:explorer`, review -> `ctk:reviewer`
or `ctk:high-risk-reviewer`, design -> `ctk:designer` (read-only, returns a brief). Models come from plugin options; do not pass `model` unless the user asked.

## Conflicts

Two workers touching one file: stop the second, narrow its scope, or hold it until the first is done
(`addBlockedBy`). Do not use `isolation: worktree` for team workers: Claude Code starts a named agent that
passes `isolation` as an ordinary subagent, not a teammate (seen live on 2.1.295), so it is outside the team
and outside the cap, and `ctk_team_status` may not list it. If the user asks for worktree isolation anyway,
say that those workers are not limited by CTK, and count them yourself.

## Shutting a teammate down

`SendMessage` with `message` as an **object**: `{"type":"shutdown_request","reason":"work verified"}`. The same JSON as a
string is refused ("message text must not be a teammate protocol frame", seen live: five wasted calls before the object
form). The result says `Shutdown request sent` when the request was accepted; **that is not confirmation of exit**.

After sending each request, read `ctk_team_status` and match the original teammate (not just its name) against the live roster. Its status must be terminal (`completed`, `failed`, `killed`) or it must be absent. Shutdown can lag while a tool call finishes: allow a turn for the response, then recheck once, without tight polling or repeated shutdown requests. If the status tool is unavailable or a teammate remains live, report that worker as unconfirmed and do not reuse it for another Goal. Never kill the underlying process or delete native team files as a workaround.

## Failures and retries

| Situation | Action |
|---|---|
| Worker reports failure or an error | Read the report. One retry: same worker with the failure, or another idle worker |
| Second failure of the same task | Stop. Mark it blocked; do it yourself or ask the user |
| Worker silent for long | Message it once; if still silent, treat it as failed |
| `idle` with its task `in_progress` (stalled) | Ask it about the async job it owns; do not poll the job's log for it |
| Spawn refused | Keep the task pending. Retry only after a teammate finishes or goes idle, never in a loop |
| Task already has an owner | Do not assign it to another worker unless that owner failed or exited |
