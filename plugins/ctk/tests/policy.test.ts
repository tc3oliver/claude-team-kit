import { describe, expect, test } from 'claude-code/testing'

import { STATUS_TOOL } from '../hooks/team'
import { engine, fresh, norm, spawnInput, statusOf } from './world'

const STATS = '/cfg/ctk/stats/sess_1.json'

const END = { reason: 'other', sessionId: 'sess/1' } as never

const written = (w: ReturnType<typeof fresh>) => JSON.parse(w.files.get(norm(STATS)) ?? 'null')

describe('model routing', () => {
  test('a CTK role without a model gets its configured alias', async ($, on) => {
    const w = fresh()
    engine(on, w)
    for (const [i, type] of ['ctk:explorer', 'ctk:implementer', 'ctk:reviewer', 'ctk:high-risk-reviewer', 'ctk:designer'].entries()) {
      await $.agent.spawn(spawnInput(i, false, { subagentType: type }))
    }
    expect(w.models).toEqual(['haiku', 'sonnet', 'sonnet', 'opus', 'opus'])
  })

  test('configured models apply, teammates included', { options: { explorerModel: 'claude-haiku-5-5' } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.agent.spawn(spawnInput(0, true, { subagentType: 'ctk:explorer' }))
    expect(w.models).toEqual(['claude-haiku-5-5'])
  })

  test('an explicit model is never overridden', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.agent.spawn(spawnInput(0, false, { subagentType: 'ctk:explorer', model: 'opus' }))
    expect(w.models).toEqual(['opus'])
  })

  test('agents that are not CTK roles are untouched', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.agent.spawn(spawnInput(0, false, { subagentType: 'Explore' }))
    await $.agent.spawn(spawnInput(1, true))
    expect(w.models).toEqual([undefined, undefined])
  })

  test('inherit passes the spawn through unchanged', { options: { implementerModel: 'inherit' } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.agent.spawn(spawnInput(0, false, { subagentType: 'ctk:implementer' }))
    expect(w.models).toEqual([undefined])
  })
})

describe('verified acceptance and stats', () => {
  test('an accepted spawn without agentId and teammateId is not counted', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { noIds: true })
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    const r = await $.agent.spawn(spawnInput(0))
    expect(r.deny).toBeUndefined()
    await $.session.end(END)
    const s = written(w)
    expect(s.spawnsAccepted).toBe(0)
    expect(s.workerModels).toEqual({})
  })

  test('an accepted spawn is counted with the model Claude Code reports', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { modelOf: e => (e.subagentType === 'ctk:explorer' ? 'claude-haiku-5-5' : 'sonnet') })
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, true, { subagentType: 'ctk:explorer' }))
    await $.agent.spawn(spawnInput(1))
    await $.session.end(END)
    const s = written(w)
    expect(s).toMatchObject({
      schemaVersion: 1,
      sessionId: 'sess/1',
      maxWorkers: 5,
      spawnsAccepted: 2,
      spawnsRejected: 0,
      workerModels: { 'claude-haiku-5-5': 1, sonnet: 1 },
    })
  })

  test('an ordinary subagent is counted apart from teammates, by the model it started on', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { modelOf: e => (e.isTeammate ? 'claude-opus-5-5' : 'claude-sonnet-5-5') })
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, false))
    await $.agent.spawn(spawnInput(1, false))
    await $.agent.spawn(spawnInput(2))
    await $.session.end(END)
    const s = written(w)
    expect(s.subagentModels).toEqual({ 'claude-sonnet-5-5': 2 })
    expect(s.workerModels).toEqual({ 'claude-opus-5-5': 1 })
  })

  test('refusals and peak live are counted; the file holds counters only', { options: { maxWorkers: 3 } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    for (let i = 0; i < 5; i++) await $.agent.spawn(spawnInput(i))
    await $.session.end(END)
    const s = written(w)
    expect(s).toMatchObject({ spawnsAccepted: 3, spawnsRejected: 2, peakLive: 3, tasks: null })
    expect(Object.keys(s).sort()).toEqual(
      ['maxWorkers', 'measured', 'peakLive', 'schemaVersion', 'sessionId', 'spawnsAccepted', 'spawnsBudgetStopped', 'spawnsFailedClosed', 'spawnsOutsideCap', 'spawnsRejected', 'spawnsSeen', 'startedAt', 'subagentModels', 'tasks', 'toolCalls', 'updatedAt', 'workerModels'],
    )
    expect(JSON.stringify(s)).not.toMatch(/work item|worker-|\/w/)
  })

  test('writes are throttled to one per 2 s and flushed at session end', async ($, on) => {
    const w = fresh()
    const clock = engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    expect(written(w).spawnsAccepted).toBe(0)
    await $.agent.spawn(spawnInput(0))
    expect(written(w).spawnsAccepted).toBe(0)
    await clock.advance(2000)
    await $.turn.complete({ reason: 'answer', answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1' })
    expect(written(w).spawnsAccepted).toBe(1)
    await $.agent.spawn(spawnInput(1))
    expect(written(w).spawnsAccepted).toBe(1)
    await $.session.end(END)
    expect(written(w).spawnsAccepted).toBe(2)
  })

  test('recordStats=false writes nothing', { options: { recordStats: false } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0))
    expect(w.files.size).toBe(0)
  })

  test('a failing stats write never affects a spawn', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { writeFails: true })
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    const r = await $.agent.spawn(spawnInput(0))
    expect(r.deny).toBeUndefined()
    expect(w.started).toBe(1)
  })
})

describe('stats path', () => {
  const START = { cwd: '/w', surface: null, isInteractive: false } as const
  // Windows and POSIX config dirs, with and without trailing separators and a drive letter.
  const CASES: [string, Record<string, string>, string][] = [
    ['a Windows config dir', { CLAUDE_CONFIG_DIR: 'C:\\Users\\x\\.claude' }, 'C:/Users/x/.claude/ctk/stats/sess_1.json'],
    ['a Windows config dir with a trailing backslash', { CLAUDE_CONFIG_DIR: 'C:\\Users\\x\\.claude\\' }, 'C:/Users/x/.claude/ctk/stats/sess_1.json'],
    ['a POSIX config dir with trailing slashes', { CLAUDE_CONFIG_DIR: '/cfg//' }, '/cfg/ctk/stats/sess_1.json'],
    ['HOME', { HOME: '/home/x' }, '/home/x/.claude/ctk/stats/sess_1.json'],
    ['USERPROFILE', { USERPROFILE: 'C:\\Users\\x' }, 'C:/Users/x/.claude/ctk/stats/sess_1.json'],
  ]
  for (const [label, env, expected] of CASES) {
    test(`${label} gives one valid path`, async ($, on) => {
      const w = fresh()
      engine(on, w, undefined, { env })
      await $.session.start(START)
      await $.session.end(END)
      // The kit resolves a path that is not rooted on this platform against its working
      // directory (a Windows path on POSIX, a drive-less one on Windows): compare the tail.
      const paths = [...new Set(w.rawPaths.map(p => p.replace(/\\/g, '/')))]
      expect(paths.length).toBe(1)
      expect(paths[0]!.endsWith(expected)).toBe(true)
      expect(paths[0]).not.toMatch(/\/\//)
    })
  }

  test('no config dir at all writes nothing', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { env: {} })
    await $.session.start(START)
    await $.session.end(END)
    expect(w.rawPaths).toEqual([])
  })
})

describe('session.start again (enable, respawn, reload)', () => {
  const START = { cwd: '/w', surface: null, isInteractive: false } as const

  test('counters continue from the stats file', { options: { maxWorkers: 3 } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    for (let i = 0; i < 4; i++) await $.agent.spawn(spawnInput(i))
    await $.classic.TaskCreated({ task_id: '1', task_subject: 'a' })
    await $.session.end(END)
    const startedAt = written(w).startedAt
    await $.session.start(START)
    const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
    expect(out.text).toContain('teammate spawns: 3 accepted, 1 refused at capacity')
    expect(out.text).toContain('tasks created/completed: 1/0')
    await $.session.end(END)
    expect(written(w).startedAt).toBe(startedAt)
  })

  for (const [label, text] of [
    ['another session', JSON.stringify({ schemaVersion: 1, sessionId: 'other', spawnsAccepted: 9, spawnsRejected: 9 })],
    ['a broken file', '{not json'],
  ] as const) {
    test(`a stats file of ${label} is ignored`, async ($, on) => {
      const w = fresh()
      w.files.set(norm(STATS), text)
      engine(on, w)
      await $.session.start(START)
      const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
      expect(out.text).toContain('teammate spawns: 0 accepted, 0 refused at capacity')
    })
  }

  test('a failed write is retried by the forced write at session end', async ($, on) => {
    const w = fresh()
    engine(on, w)
    w.failWrites = true
    await $.session.start(START)
    await $.agent.spawn(spawnInput(0))
    expect(w.files.size).toBe(0)
    w.failWrites = false
    await $.session.end(END)
    expect(written(w).spawnsAccepted).toBe(1)
  })
})

describe('task counters', () => {
  test('TaskCreated and TaskCompleted count and never block', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    expect(written(w).tasks).toBeNull()
    const created = await $.classic.TaskCreated({ task_id: '1', task_subject: 'a' })
    await $.classic.TaskCreated({ task_id: '2', task_subject: 'b' })
    const done = await $.classic.TaskCompleted({ task_id: '1', task_subject: 'a' })
    expect(created.block).toBeUndefined()
    expect(done.block).toBeUndefined()
    const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
    expect(out.text).toMatch(/tasks created\/completed: 2\/1/)
  })

  test('a task completed twice (worker, then the lead acknowledging) counts once; the status never shows more done than created', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.classic.TaskCreated({ task_id: '1', task_subject: 'a' })
    await $.classic.TaskCompleted({ task_id: '1', task_subject: 'a' })
    await $.classic.TaskCompleted({ task_id: '1', task_subject: 'a' })
    const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
    expect(out.text).toMatch(/tasks created\/completed: 1\/1/)
    const s = JSON.parse((await $.tool.call({ tool: 'mcp__ctk__ctk_team_status' } as never)).result as string)
    expect(s.tasks).toMatchObject({ detailed: false, total: 1, completed: 1 })
    expect(s.explain.tasks).toMatch(/^CTK has not seen this session's Task calls/)
  })
})

describe('status tool and command', () => {
  test('session start registers the status tool and the command', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    expect(w.registeredTools).toEqual(['ctk_team_status', 'ctk_config', 'ctk_goal'])
    expect(w.registeredCommands).toEqual(['ctk-stats', 'ctk-doctor', 'ctk-mission', 'ctk-report'])
  })

  test('ctk_team_status reports the real roster and counters', { options: { maxWorkers: 3 } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    for (let i = 0; i < 4; i++) await $.agent.spawn(spawnInput(i))
    w.agents[0]!.status = 'idle'
    const r: any = await $.tool.call({ tool: STATUS_TOOL })
    const status = statusOf(r)
    expect(status).toMatchObject({
      live: 3,
      max: 3,
      workers: [
        { name: 'worker-0', teammateId: 'worker-0@session-test', agentId: 'a1', status: 'idle' },
        { name: 'worker-1', teammateId: 'worker-1@session-test', agentId: 'a2', status: 'running' },
        { name: 'worker-2', teammateId: 'worker-2@session-test', agentId: 'a3', status: 'running' },
      ],
      rejected: 1,
      accepted: 3,
      cap: 3,
      teamsEnabled: false,
      taskTools: null,
    })
  })

  test('ctk_team_status shows live as null when the roster is unreadable', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { listFails: true })
    const r: any = await $.tool.call({ tool: STATUS_TOOL })
    expect(statusOf(r)).toMatchObject({ live: null, workers: [] })
  })

  test('ctk-stats labels counted vs measured and admits no per-worker cost', async ($, on) => {
    const w = fresh()
    w.usage = { startedAt: 1_000_000 - 90_000, context: { window: 200000, percent: 42 }, rateLimits: [], cost: { usd: 0.42 } }
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, true, { subagentType: 'ctk:implementer' }))
    const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
    expect(out.text).toContain('counted by CTK:')
    expect(out.text).toContain('measured (reported by Claude Code):')
    expect(out.text).toContain('teammate spawns: 1 accepted, 0 refused at capacity, 0 failed closed')
    expect(out.text).toContain('model: –  cost: $0.42  context: 42%')
    expect(out.text).toContain('5h limit: –  7d limit: –')
    expect(out.text).toContain('tool calls: 0')
    expect(out.text).toContain('worker models: sonnet×1')
    expect(out.text).toContain('per-worker cost: not available from Claude Code')
  })
})

describe('status tool result shape', () => {
  test('the result is a plain string of JSON, never an MCP-style object', async ($, on) => {
    const w = fresh()
    engine(on, w)
    const r: any = await $.tool.call({ tool: STATUS_TOOL })
    expect(typeof r.result).toBe('string')
    expect(Object.keys(JSON.parse(r.result)).sort()).toEqual(
      ['accepted', 'budgetStopped', 'cap', 'cleanupCandidates', 'collisions', 'completed', 'explain', 'failed', 'goal', 'guard', 'idle', 'idleWorkers', 'live', 'max', 'outsideCap', 'ready', 'rejected', 'running', 'stalled', 'subagents', 'taskTools', 'tasks', 'teamElapsedMs', 'teamsEnabled', 'unverified', 'waiting', 'workers'],
    )
    const withUsage: any = await $.tool.call({ tool: STATUS_TOOL, includeUsage: true })
    expect(JSON.parse(withUsage.result)).toHaveProperty('usage.cost')
  })

  test('statusOf rejects the shape Claude Code refused', () => {
    const mcpStyle = { result: { content: [{ type: 'text', text: '{}' }], isError: false } }
    expect(() => statusOf(mcpStyle)).toThrow(/not a string or content blocks/)
  })
})
