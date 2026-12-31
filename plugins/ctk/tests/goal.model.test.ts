import { describe, expect, test } from 'claude-code/testing'
import type { AgentInfo } from 'claude-code'
import { agentInfo } from './world'
import { applyGoalAction, goalStatus, newGoalLedger, noteGoalSpawn, noteGoalTask, noteGoalTaskUpdate, reconcileGoal } from '../hooks/goal'
import { newMissionState, noteTaskCall } from '../hooks/mission'
import { snapshotOf } from '../hooks/team'

const NOW = 100_000
const worker = (id: string, name: string, status: AgentInfo['status']): AgentInfo =>
  agentInfo({ id, teammateId: `${name}@team`, description: '', type: 'teammate', status })
const snap = (...workers: AgentInfo[]) => snapshotOf(workers, null, NOW)
const empty = () => ({ ledger: newGoalLedger(), mission: newMissionState() })
const start = (ledger: ReturnType<typeof newGoalLedger>, mission: ReturnType<typeof newMissionState>, roster = snap()) =>
  applyGoalAction(ledger, mission, roster, { action: 'start' })

describe('goal ownership', () => {
  test('starts only with a readable roster and no unowned live worker', () => {
    const { ledger, mission } = empty()
    expect(start(ledger, mission, snapshotOf(null, null, NOW))).toMatchObject({ ok: false, error: expect.stringContaining('roster unavailable') })
    expect(start(ledger, mission, snap(worker('old', 'w1', 'idle')))).toMatchObject({ ok: false, error: expect.stringContaining('live workers') })
    expect(start(ledger, mission)).toMatchObject({ ok: true, goal: { id: 'goal-1', phase: 'active' } })
    expect(start(ledger, mission)).toMatchObject({ ok: false, error: expect.stringContaining('not closed') })
  })

  test('only observed spawns acquire ownership; no implicit adoption after reload', () => {
    const { ledger, mission } = empty()
    expect(start(ledger, mission).ok).toBe(true)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    expect(goalStatus(ledger, snap(worker('a1', 'w1', 'idle')), mission)?.workerIds).toEqual(['a1'])
    const reloaded = newGoalLedger()
    expect(start(reloaded, mission, snap(worker('a1', 'w1', 'idle'))).ok).toBe(false)
    expect(goalStatus(reloaded, snap(worker('a1', 'w1', 'idle')), mission)).toBeNull()
  })

  test('lead attestation and review permit close without native Task tools; no automatic shutdown', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    const idle = snap(worker('a1', 'w1', 'idle'))
    expect(applyGoalAction(ledger, mission, idle, { action: 'close', goalId: 'goal-1' }).ok).toBe(false)
    expect(applyGoalAction(ledger, mission, idle, { action: 'verify', goalId: 'goal-1' }).ok).toBe(true)
    expect(applyGoalAction(ledger, mission, idle, { action: 'review', goalId: 'goal-1', result: 'passed' }).ok).toBe(true)
    const closing = applyGoalAction(ledger, mission, idle, { action: 'close', goalId: 'goal-1' })
    expect(closing).toMatchObject({ ok: true, goal: { phase: 'closing', shutdownCandidates: [{ agentId: 'a1', teammateId: 'w1@team', status: 'idle' }] } })
    expect(ledger.current?.workers.get('a1')?.confirmed).toBe(false)
    reconcileGoal(ledger, snap(worker('a1', 'w1', 'completed')))
    expect(goalStatus(ledger, snap(), mission)?.phase).toBe('closed')
    expect(start(ledger, mission)).toMatchObject({ ok: true, goal: { id: 'goal-2' } })
  })

  test('a worker left waiting on its own background work does not block close once it owns no open task', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(mission, 'TaskCreate', { subject: 'build' }, { task: { id: '1', subject: 'build' } })
    noteGoalTask(ledger, '1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', owner: 'w1', status: 'in_progress' }, { success: true })
    const waiting = snap(worker('a1', 'w1', 'waiting'))
    applyGoalAction(ledger, mission, waiting, { action: 'verify', goalId: 'goal-1' })
    expect(applyGoalAction(ledger, mission, waiting, { action: 'close', goalId: 'goal-1' }).ok).toBe(false) // review not yet, task open
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true })
    applyGoalAction(ledger, mission, waiting, { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, waiting, { action: 'review', goalId: 'goal-1', result: 'passed' })
    const closing = applyGoalAction(ledger, mission, waiting, { action: 'close', goalId: 'goal-1' })
    expect(closing).toMatchObject({ ok: true, goal: { phase: 'closing', shutdownCandidates: [{ agentId: 'a1', status: 'waiting', note: expect.stringContaining('background work') }] } })
  })

  test('a waiting worker that still owns an open task keeps the goal from closing', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(mission, 'TaskCreate', { subject: 'outside the goal' }, { task: { id: '9', subject: 'x' } })
    noteTaskCall(mission, 'TaskUpdate', { taskId: '9', owner: 'w1@team', status: 'in_progress' }, { success: true }) // owner as the teammate id
    const waiting = snap(worker('a1', 'w1', 'waiting'))
    applyGoalAction(ledger, mission, waiting, { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, waiting, { action: 'review', goalId: 'goal-1', result: 'passed' })
    expect(applyGoalAction(ledger, mission, waiting, { action: 'close', goalId: 'goal-1' })).toMatchObject({ ok: false, error: expect.stringContaining('still busy') })
  })

  test('TaskUpdate must finish and be acknowledged before Goal verification', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(mission, 'TaskCreate', { subject: 'build' }, { task: { id: '1', subject: 'build' } })
    noteGoalTask(ledger, '1')
    const roster = snap(worker('a1', 'w1', 'idle'))
    expect(applyGoalAction(ledger, mission, roster, { action: 'verify', goalId: 'goal-1' }).ok).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1')
    noteGoalTaskUpdate(ledger, '1', 'a1')
    expect(applyGoalAction(ledger, mission, roster, { action: 'verify', goalId: 'goal-1' }).ok).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true })
    noteGoalTaskUpdate(ledger, '1')
    expect(applyGoalAction(ledger, mission, roster, { action: 'verify', goalId: 'goal-1' }).ok).toBe(true)
    expect(applyGoalAction(ledger, mission, roster, { action: 'review', goalId: 'goal-1', result: 'passed' }).ok).toBe(true)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'in_progress' }, { success: true })
    noteGoalTaskUpdate(ledger, '1')
    expect(goalStatus(ledger, roster, mission)).toMatchObject({ verification: 'unknown', review: 'unknown', unverifiedOrOpen: ['1'] })
  })

  test('a deleted goal task no longer blocks verification', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteTaskCall(mission, 'TaskCreate', { subject: 'build' }, { task: { id: '1', subject: 'build' } })
    noteGoalTask(ledger, '1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'deleted' }, { success: true })
    noteGoalTaskUpdate(ledger, '1')
    expect(goalStatus(ledger, snap(), mission)?.unverifiedOrOpen).toEqual([])
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' }).ok).toBe(true)
  })

  test('a worker from another goal or an unseen Task blocks attestation', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    const own = snap(worker('a1', 'w1', 'idle'))
    const foreign = snap(worker('a1', 'other', 'running'))
    expect(applyGoalAction(ledger, mission, foreign, { action: 'verify', goalId: 'goal-1' }).ok).toBe(false)
    noteGoalTaskUpdate(ledger, 'old-task')
    expect(goalStatus(ledger, own, mission)?.unknownTasks).toBe(true)
    expect(applyGoalAction(ledger, mission, own, { action: 'verify', goalId: 'goal-1' }).ok).toBe(false)
  })

  test('the lead cleaning up a pre-goal task does not block a finished goal', () => {
    const { ledger, mission } = empty()
    noteTaskCall(mission, 'TaskCreate', { subject: 'old' }, { task: { id: '9', subject: 'old' } })
    noteTaskCall(mission, 'TaskUpdate', { taskId: '9', status: 'deleted' }, { success: true })
    start(ledger, mission)
    // Deleted again (or completed) after start, as the lead did in the reported session.
    noteGoalTaskUpdate(ledger, '9', undefined, 'deleted')
    noteGoalTaskUpdate(ledger, '9', undefined, 'completed')
    noteTaskCall(mission, 'TaskCreate', { subject: 'build' }, { task: { id: '10', subject: 'build' } })
    noteGoalTask(ledger, '10')
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '10', status: 'completed' }, { success: true })
    noteGoalTaskUpdate(ledger, '10', undefined, 'completed')
    const roster = snap(worker('a1', 'w1', 'idle'))
    expect(goalStatus(ledger, roster, mission)?.unknownTasks).toBe(false)
    expect(applyGoalAction(ledger, mission, roster, { action: 'verify', goalId: 'goal-1' }).ok).toBe(true)
    expect(applyGoalAction(ledger, mission, roster, { action: 'review', goalId: 'goal-1', result: 'passed' }).ok).toBe(true)
    expect(applyGoalAction(ledger, mission, roster, { action: 'close', goalId: 'goal-1' })).toMatchObject({ ok: true, goal: { phase: 'closing' } })
  })

  test('other changes to a task outside the goal still block attestation', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalTaskUpdate(ledger, 'old', undefined, 'in_progress')
    expect(goalStatus(ledger, snap(), mission)?.unknownTasks).toBe(true)
    const other = empty()
    start(other.ledger, other.mission)
    noteGoalTaskUpdate(other.ledger, 'old', 'stranger', 'deleted')
    expect(goalStatus(other.ledger, snap(), other.mission)?.unknownTasks).toBe(true)
  })

  test('failed review requires a new verification attestation; wrong goal id never mutates', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'other' }).ok).toBe(false)
    applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' })
    expect(applyGoalAction(ledger, mission, snap(), { action: 'review', goalId: 'goal-1', result: 'failed' })).toMatchObject({ ok: true, goal: { verification: 'unknown', review: 'failed' } })
    expect(applyGoalAction(ledger, mission, snap(), { action: 'review', goalId: 'goal-1', result: 'passed' }).ok).toBe(false)
  })

  test('a busy goal worker cannot be closed; unreadable roster never confirms exit', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    const busy = snap(worker('a1', 'w1', 'running'))
    applyGoalAction(ledger, mission, busy, { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, busy, { action: 'review', goalId: 'goal-1', result: 'passed' })
    expect(applyGoalAction(ledger, mission, busy, { action: 'close', goalId: 'goal-1' }).ok).toBe(false)
    const idle = snap(worker('a1', 'w1', 'idle'))
    reconcileGoal(ledger, idle)
    expect(applyGoalAction(ledger, mission, idle, { action: 'close', goalId: 'goal-1' }).ok).toBe(true)
    reconcileGoal(ledger, snapshotOf(null, null, NOW))
    reconcileGoal(ledger, snap())
    expect(goalStatus(ledger, snap(), mission)).toMatchObject({ phase: 'closing', unconfirmedWorkerIds: ['a1'] })
    reconcileGoal(ledger, snap())
    expect(goalStatus(ledger, snap(), mission)?.phase).toBe('closed')
  })

  test('a worker never observed in the roster cannot be treated as exited', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, snap(), { action: 'review', goalId: 'goal-1', result: 'passed' })
    applyGoalAction(ledger, mission, snap(), { action: 'close', goalId: 'goal-1' })
    for (let i = 0; i < 5; i++) reconcileGoal(ledger, snap())
    expect(goalStatus(ledger, snap(), mission)).toMatchObject({ phase: 'closing', unconfirmedWorkerIds: ['a1'] })
  })

  test('abandon releases a goal stuck in closing but never bypasses live workers', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, snap(), { action: 'review', goalId: 'goal-1', result: 'passed' })
    applyGoalAction(ledger, mission, snap(), { action: 'close', goalId: 'goal-1' })
    expect(applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'other' }).ok).toBe(false)
    expect(applyGoalAction(ledger, mission, snapshotOf(null, null, NOW), { action: 'abandon', goalId: 'goal-1' }).ok).toBe(false)
    expect(applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' }))
      .toMatchObject({ ok: true, goal: { phase: 'closed', abandoned: true, unconfirmedWorkerIds: ['a1'] } })
    expect(applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' }).ok).toBe(false)
    expect(start(ledger, mission, snap(worker('a1', 'w1', 'idle'))).ok).toBe(false)
    expect(start(ledger, mission)).toMatchObject({ ok: true, goal: { id: 'goal-2', abandoned: false } })
  })

  test('existing session tasks or unverified completions block new goal ownership', () => {
    const { ledger, mission } = empty()
    noteTaskCall(mission, 'TaskCreate', { subject: 'old' }, { task: { id: 'old', subject: 'old' } })
    expect(start(ledger, mission).ok).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: 'old', status: 'completed' }, { success: true }, 'worker')
    expect(start(ledger, mission).ok).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: 'old', status: 'completed' }, { success: true })
    expect(start(ledger, mission).ok).toBe(true)
  })

  const NOT_FOUND = { success: false, taskId: '1', updatedFields: [], error: 'Task not found' }
  /** goal-1 with task 1 completed by its teammate and not acknowledged. */
  const unacked = () => {
    const s = empty()
    start(s.ledger, s.mission)
    noteGoalSpawn(s.ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(s.mission, 'TaskCreate', { subject: 't' }, { task: { id: '1', subject: 't' } })
    noteGoalTask(s.ledger, '1')
    noteTaskCall(s.mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1')
    return s
  }

  test('an abandoned goal leaves nothing that blocks this start or a later one', () => {
    const { ledger, mission } = unacked()
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' })).toMatchObject({ ok: false, error: expect.stringContaining('#1') })
    applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' })
    expect(start(ledger, mission, snap(worker('a1', 'w1', 'idle'))).ok).toBe(false)
    expect(mission.unverified.has('1')).toBe(true) // a refused start changes nothing
    expect(start(ledger, mission)).toMatchObject({ ok: true, note: expect.stringContaining('#1'), goal: { id: 'goal-2', taskIds: [] } })
    applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-2' })
    expect(start(ledger, mission)).toMatchObject({ ok: true, goal: { id: 'goal-3' } })
  })

  test('open tasks of the old goal and unacknowledged tasks of no goal still block, by id', () => {
    const { ledger, mission } = unacked()
    noteTaskCall(mission, 'TaskCreate', { subject: 'open' }, { task: { id: '2', subject: 'open' } })
    noteGoalTask(ledger, '2')
    applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' })
    noteTaskCall(mission, 'TaskCreate', { subject: 'loose' }, { task: { id: '3', subject: 'loose' } })
    noteGoalTask(ledger, '3')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '3', status: 'completed' }, { success: true }, 'a1')
    const { error } = start(ledger, mission) as { error: string }
    expect(error).toContain('Not finished: #2;')
    expect(error).toContain('not acknowledged: #3;')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '2', status: 'deleted' }, { success: true })
    expect(start(ledger, mission).ok).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '3', status: 'completed' }, NOT_FOUND)
    expect(start(ledger, mission).ok).toBe(true)
  })

  test('a task id reused after the goal closed is not the old goal\'s', () => {
    const { ledger, mission } = unacked()
    applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' })
    noteTaskCall(mission, 'TaskCreate', { subject: 'new' }, { task: { id: '1', subject: 'new' } })
    noteGoalTask(ledger, '1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1')
    expect(start(ledger, mission).ok).toBe(false)
  })

  test('only the lead completing a cleared task ("Task not found") acknowledges it', () => {
    const { ledger, mission } = unacked()
    const verify = () => applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' }).ok
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, NOT_FOUND, 'a1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: false, error: 'Blocked by hook' })
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'deleted' }, NOT_FOUND)
    expect(verify()).toBe(false)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, NOT_FOUND)
    expect(verify()).toBe(true)
  })
})

describe('a task the host no longer has', () => {
  const GONE = { success: false, taskId: '1', updatedFields: [], error: 'Task not found' }

  test('the lead can drop an open one; completing it, a teammate or another error does not', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteTaskCall(mission, 'TaskCreate', { subject: 't' }, { task: { id: '1', subject: 't' } })
    noteGoalTask(ledger, '1')
    applyGoalAction(ledger, mission, snap(), { action: 'abandon', goalId: 'goal-1' })
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, GONE)
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'deleted' }, GONE, 'a1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'deleted' }, { success: false, error: 'Blocked by hook' })
    expect(start(ledger, mission)).toMatchObject({ ok: false, error: expect.stringContaining('Not finished: #1;') })
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'deleted' }, GONE)
    expect(start(ledger, mission).ok).toBe(true)
  })

  test('a goal an outside agent touched says it can only be abandoned', () => {
    const { ledger, mission } = empty()
    start(ledger, mission)
    noteGoalTask(ledger, '1', 'stranger')
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify', goalId: 'goal-1' })).toMatchObject({ ok: false, error: expect.stringContaining('abandon it') })
  })
})

describe('goal id', () => {
  test('a missing goalId is refused with the id to pass; no goal says to start', () => {
    const ledger = newGoalLedger()
    const mission = newMissionState()
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify' })).toMatchObject({ ok: false, error: 'no current goal; call start first' })
    applyGoalAction(ledger, mission, snap(), { action: 'start' })
    expect(applyGoalAction(ledger, mission, snap(), { action: 'verify' })).toMatchObject({ ok: false, error: 'goalId required and must match the current goal: pass "goalId":"goal-1"' })
  })
})

