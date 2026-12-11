import { describe, expect, test } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'
import { agentInfo } from './world'

import { formatBand } from '../hooks/band'
import { buildMission, collisionLine, newCollisionNote, newMissionState, noteFileChange, noteSpawn, noteTaskCall, noteWorkerActive, noteWorkerAsk, noteWorkerToolCall, noteWorkerTurnEnd, signalsOf, stalledOf, STALL_MS, taskRows, waitingOf } from '../hooks/mission'
import { stallNotices } from '../hooks/notify'
import { snapshotOf } from '../hooks/team'
import { emptyStats } from '../shared/stats'

const NOW = Date.UTC(2026, 9, 9, 3)
const MIN = 60_000

const agent = (id: string, name: string, status: AgentInfo['status']): AgentInfo => agentInfo({ id, teammateId: `${name}@t`, description: '', type: 'teammate', status })

// One worker "w1" owning in-progress task 1, spawned at NOW.
const team = (status: AgentInfo['status'] = 'running') => {
  const m = newMissionState()
  noteSpawn(m, 'a1', 'w1', null, NOW)
  noteTaskCall(m, 'TaskCreate', { subject: 's' }, { task: { id: '1', subject: 's' } })
  noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'in_progress', owner: 'w1' }, { success: true })
  return { m, snap: snapshotOf([agent('a1', 'w1', status)], null, NOW) }
}

describe('stalled workers', () => {
  test('no activity for 10 minutes while owning an in-progress task', () => {
    const { m, snap } = team()
    expect(stalledOf(m, snap, NOW + STALL_MS - 1)).toEqual([])
    expect(stalledOf(m, snap, NOW + 12 * MIN)).toEqual([{ name: 'w1', reason: 'no activity', forMs: 12 * MIN }])
  })

  test('waiting on its own background work is not a stall; idle with the task open says so', () => {
    expect(stalledOf(team('waiting').m, team('waiting').snap, NOW + 90 * MIN)).toEqual([])
    const { m, snap } = team('idle')
    expect(stalledOf(m, snap, NOW + 12 * MIN)).toEqual([{ name: 'w1', reason: 'idle with its task still in progress', forMs: 12 * MIN }])
  })

  test('waiting with no open task is background work left running', () => {
    const { m } = team()
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1', NOW + 5 * MIN)
    const snap = snapshotOf([agent('a1', 'w1', 'waiting')], null, NOW)
    expect(stalledOf(m, snap, NOW + 5 * MIN + STALL_MS - 1)).toEqual([])
    // Measured from the completion, not from its last call before it.
    expect(stalledOf(m, snap, NOW + 35 * MIN)).toEqual([{ name: 'w1', reason: 'waiting with no open task (background work left running?)', forMs: 30 * MIN }])
    expect(stalledOf(m, snapshotOf([agent('a1', 'w1', 'idle')], null, NOW), NOW + 35 * MIN)).toEqual([])
    // Working since (a new task by message, a plan being drafted): not a leftover.
    noteWorkerActive(m, 'a1', NOW + 8 * MIN)
    expect(stalledOf(m, snap, NOW + 60 * MIN)).toEqual([])
  })

  test('waiting with no task of its own done is not flagged (plan approval before claiming, lead-closed task)', () => {
    const { m } = team()
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }) // the lead closed it
    expect(stalledOf(m, snapshotOf([agent('a1', 'w1', 'waiting')], null, NOW), NOW + 60 * MIN)).toEqual([])
    const fresh = newMissionState()
    noteSpawn(fresh, 'a1', 'w1', null, NOW)
    expect(stalledOf(fresh, snapshotOf([agent('a1', 'w1', 'waiting')], null, NOW), NOW + 60 * MIN)).toEqual([])
  })

  test('a call that has started is activity, so a long-running tool is not a stall', () => {
    const { m, snap } = team()
    noteWorkerActive(m, 'a1', NOW + 11 * MIN)
    expect(stalledOf(m, snap, NOW + 15 * MIN)).toEqual([])
  })

  test('three failed calls in a row, reset by one success', () => {
    const { m, snap } = team()
    for (let i = 0; i < 3; i++) noteWorkerToolCall(m, 'a1', NOW + i * 1000, 'Bash', true)
    expect(stalledOf(m, snap, NOW + 5000)).toMatchObject([{ name: 'w1', forMs: 5000 }])
    noteWorkerToolCall(m, 'a1', NOW + 6000, 'Bash', false)
    expect(stalledOf(m, snap, NOW + 7000)).toEqual([])
  })

  test('not reported without an in-progress task, or once finished', () => {
    const { m } = team()
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true })
    expect(stalledOf(m, snapshotOf([agent('a1', 'w1', 'running')], null, NOW), NOW + 20 * MIN)).toEqual([])
    const again = team('completed')
    expect(stalledOf(again.m, again.snap, NOW + 20 * MIN)).toEqual([])
  })

  test('one notice per episode; a new one after the worker is active again', () => {
    const noticed = new Set<string>()
    const s = [{ name: 'w1', reason: 'no activity', forMs: 1 }]
    expect(stallNotices(s, noticed)).toHaveLength(1)
    expect(stallNotices(s, noticed)).toEqual([])
    expect(stallNotices([], noticed)).toEqual([])
    expect(stallNotices(s, noticed)).toHaveLength(1)
  })

  test('the band shows one cell, and the ready/idle hint only when both are above zero', () => {
    const { m, snap } = team()
    const opts = { stalled: stalledOf(m, snap, NOW + 12 * MIN), ready: 2, idleWorkers: 1 }
    const line = formatBand(emptyStats('s', 3, NOW), snap, 200, opts)
    expect(line).toContain('⚠ w1 stalled 12m')
    expect(line).toContain('2 ready · 1 idle')
    expect(formatBand(emptyStats('s', 3, NOW), snap, 200, { ready: 2, idleWorkers: 0 })).not.toContain('ready')
  })
})

describe('ready and idle', () => {
  test('lists ready task ids and idle worker names', () => {
    const { m } = team()
    noteTaskCall(m, 'TaskCreate', { subject: 'b' }, { task: { id: '2', subject: 'b' } })
    const s = signalsOf(m, snapshotOf([agent('a1', 'w1', 'idle')], null, NOW), NOW)
    expect(s.ready).toEqual(['2'])
    expect(s.idleWorkers).toEqual(['w1'])
  })
})

describe('unverified completion', () => {
  test('a teammate completion stays unverified until explicit lead acknowledgement', () => {
    const { m, snap } = team()
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1')
    expect(signalsOf(m, snap, NOW).unverified).toEqual(['1'])
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true })
    expect(signalsOf(m, snap, NOW).unverified).toEqual([])
  })

  test('a lead completion is not unverified, and reopening clears it', () => {
    const { m, snap } = team()
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true })
    expect(signalsOf(m, snap, NOW).unverified).toEqual([])
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1')
    noteTaskCall(m, 'TaskUpdate', { taskId: '1', status: 'in_progress' }, { success: true })
    expect(signalsOf(m, snap, NOW).unverified).toEqual([])
  })

  test('the mission carries the signals', () => {
    const { m, snap } = team()
    const mission = buildMission({ stats: emptyStats('s', 3, NOW), snap, state: m, nowMs: NOW + 12 * MIN, teamsEnabled: true, ready: true })
    expect(mission.signals.stalled).toHaveLength(1)
    expect(mission.workers[0]?.stalled?.name).toBe('w1')
  })
})

describe('file collisions', () => {
  const two = () => {
    const m = newMissionState()
    noteSpawn(m, 'a1', 'w1', null, NOW)
    noteSpawn(m, 'a2', 'w2', null, NOW)
    return { m, snap: snapshotOf([agent('a1', 'w1', 'running'), agent('a2', 'w2', 'running')], null, NOW) }
  }

  test('a second live writer is told once per path', () => {
    const { m, snap } = two()
    const path = noteFileChange(m, 'Edit', { file_path: '/r/a.ts' }, 'a1') as string
    expect(newCollisionNote(m, snap, path)).toBeNull()
    noteFileChange(m, 'Write', { file_path: '/r/a.ts' }, 'a2')
    expect(newCollisionNote(m, snap, path)).toContain('w1 and w2')
    noteFileChange(m, 'Edit', { file_path: '/r/a.ts' }, 'a1')
    expect(newCollisionNote(m, snap, path)).toBeNull()
    expect(signalsOf(m, snap, NOW).collisions).toEqual([{ path: '/r/a.ts', writers: ['w1', 'w2'] }])
    expect(collisionLine(signalsOf(m, snap, NOW).collisions)).toBe('⚠ a.ts written by w1 + w2')
  })

  test('the lead counts, and a finished writer does not', () => {
    const { m } = two()
    noteFileChange(m, 'Edit', { file_path: '/r/b.ts' }, 'a1')
    noteFileChange(m, 'Edit', { file_path: '/r/b.ts' })
    expect(signalsOf(m, snapshotOf([agent('a1', 'w1', 'running')], null, NOW), NOW).collisions[0]?.writers).toEqual(['w1', 'lead'])
    expect(signalsOf(m, snapshotOf([agent('a1', 'w1', 'completed')], null, NOW), NOW).collisions).toEqual([])
  })
})

describe('worker tokens', () => {
  test('each turn.complete adds its own counts; none reported stays null', () => {
    const { m, snap } = team()
    expect(buildMission({ stats: emptyStats('s', 3, NOW), snap, state: m, nowMs: NOW, teamsEnabled: true, ready: true }).workers[0]?.usage).toBeNull()
    noteWorkerTurnEnd(m, 'a1', NOW, { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5, cache_creation_input_tokens: 7 })
    noteWorkerTurnEnd(m, 'a1', NOW, { input_tokens: 50, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })
    expect(buildMission({ stats: emptyStats('s', 3, NOW), snap, state: m, nowMs: NOW, teamsEnabled: true, ready: true }).workers[0]?.usage).toEqual({ input: 150, output: 30, cacheRead: 5, cacheWrite: 7 })
  })
})

describe('large boards', () => {
  test('500 tasks with dependencies build rows in linear time', () => {
    const m = newMissionState()
    for (let i = 1; i <= 500; i++) {
      noteTaskCall(m, 'TaskCreate', { subject: `t${i}` }, { task: { id: String(i), subject: `t${i}` } })
      if (i > 1) noteTaskCall(m, 'TaskUpdate', { taskId: String(i), addBlockedBy: [String(i - 1)] }, { success: true })
    }
    const start = performance.now()
    for (let k = 0; k < 20; k++) signalsOf(m, snapshotOf([], null, NOW), NOW)
    expect(performance.now() - start).toBeLessThan(1000)
    const rows = taskRows(m)
    expect(rows).toHaveLength(500)
    expect(rows[0]?.blocks).toEqual(['2'])
    expect(rows[1]?.blockedBy).toEqual(['1'])
  })
})

describe('a call that may wait on a permission prompt', () => {
  test('is waiting, not stalled, and clears when the call returns', () => {
    const { m, snap } = team()
    noteWorkerAsk(m, 'a1', 'Bash', NOW)
    expect(waitingOf(m, snap, NOW + 12 * MIN)).toEqual([{ name: 'w1', tool: 'Bash', forMs: 12 * MIN }])
    expect(stalledOf(m, snap, NOW + 12 * MIN)).toEqual([])
    expect(signalsOf(m, snap, NOW + 12 * MIN).waiting).toHaveLength(1)
    expect(formatBand(emptyStats('s', 3, NOW), snap, 200, { waiting: waitingOf(m, snap, NOW) })).toContain('⚠ w1 may need permission')
    noteWorkerAsk(m, 'a1', null, NOW + 13 * MIN)
    expect(waitingOf(m, snap, NOW + 13 * MIN)).toEqual([])
    expect(stalledOf(m, snap, NOW + 13 * MIN)).toHaveLength(1)
  })

  test('a call that returns clears only its own mark; a mark over an hour old stops hiding a stall', () => {
    const { m, snap } = team()
    noteWorkerAsk(m, 'a1', 'Bash', NOW, 'u1')
    noteWorkerAsk(m, 'a1', 'Edit', NOW + 1, 'u2')
    noteWorkerAsk(m, 'a1', null, NOW + 2, 'u1')
    expect(waitingOf(m, snap, NOW + 3)).toMatchObject([{ tool: 'Edit' }])
    noteWorkerAsk(m, 'a1', null, NOW + 4, 'u2')
    expect(waitingOf(m, snap, NOW + 5)).toEqual([])
    noteWorkerAsk(m, 'a1', 'Bash', NOW, 'u3')
    expect(stalledOf(m, snap, NOW + 59 * MIN)).toEqual([])
    expect(stalledOf(m, snap, NOW + 61 * MIN)).toHaveLength(1)
  })

  test('a worker in bypassPermissions, dontAsk or auto is never marked; an unknown mode is', () => {
    for (const [mode, marked] of [['bypassPermissions', 0], ['dontAsk', 0], ['auto', 0], ['default', 1], [null, 1]] as const) {
      const m = newMissionState()
      noteSpawn(m, 'a1', 'w1', null, NOW, mode)
      noteWorkerAsk(m, 'a1', 'Bash', NOW)
      expect(waitingOf(m, snapshotOf([agent('a1', 'w1', 'running')], null, NOW), NOW)).toHaveLength(marked)
    }
  })
})
