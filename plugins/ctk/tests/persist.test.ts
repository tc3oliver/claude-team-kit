import { describe, expect, test as unit } from 'claude-code/testing'
import { applyGoalAction, newGoalLedger, noteGoalSpawn, noteGoalTask, reconcileGoal } from '../hooks/goal'
import { newMissionState, noteTaskCall } from '../hooks/mission'
import { keepBoard, keepGoal, KEPT_TASKS, restoreBoard, restoreGoal } from '../hooks/persist'
import { snapshotOf } from '../hooks/team'
import { agentInfo, engine, fresh, spawnInput, test } from './world'

const none = snapshotOf([], null, 1)
const roster = (status: 'idle' | 'completed' = 'idle') => snapshotOf([agentInfo({ id: 'a1', teammateId: 'w1@team', description: '', type: 'teammate', status })], null, 1)

describe('kept goal and board', () => {
  unit('a round trip through JSON keeps a goal closable after a reload', () => {
    const ledger = newGoalLedger()
    const mission = newMissionState()
    applyGoalAction(ledger, mission, none, { action: 'start' })
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    noteTaskCall(mission, 'TaskCreate', { subject: 's' }, { task: { id: '1', subject: 's' } })
    noteGoalTask(ledger, '1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1', 5)
    const again = newGoalLedger()
    const board = newMissionState()
    expect(restoreGoal(again, JSON.parse(JSON.stringify(keepGoal(ledger))))).toBe(true)
    expect(restoreBoard(board, JSON.parse(JSON.stringify(keepBoard(mission))))).toBe(true)
    expect(board.tasks.get('1')).toMatchObject({ status: 'completed', doneBy: { agentId: 'a1', at: 5 } })
    expect(board.unverified.has('1')).toBe(true)
    noteTaskCall(board, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }) // the lead's ack
    expect(applyGoalAction(again, board, roster(), { action: 'verify', goalId: 'goal-1' }).ok).toBe(true)
    expect(applyGoalAction(again, board, roster(), { action: 'review', goalId: 'goal-1', result: 'passed' }).ok).toBe(true)
    const closed = applyGoalAction(again, board, roster(), { action: 'close', goalId: 'goal-1' })
    expect(closed).toMatchObject({ ok: true, goal: { phase: 'closing', verification: 'acknowledged', review: 'passed' } })
  })

  unit('a session kept while stuck behind an abandoned goal can start again', () => {
    const ledger = newGoalLedger()
    const mission = newMissionState()
    applyGoalAction(ledger, mission, none, { action: 'start' })
    noteTaskCall(mission, 'TaskCreate', { subject: 's' }, { task: { id: '1', subject: 's' } })
    noteGoalTask(ledger, '1')
    noteTaskCall(mission, 'TaskUpdate', { taskId: '1', status: 'completed' }, { success: true }, 'a1', 5)
    applyGoalAction(ledger, mission, none, { action: 'abandon', goalId: 'goal-1' })
    const again = newGoalLedger()
    const board = newMissionState()
    restoreGoal(again, JSON.parse(JSON.stringify(keepGoal(ledger))))
    restoreBoard(board, JSON.parse(JSON.stringify(keepBoard(mission, ledger.current?.taskIds))))
    expect(board.unverified.has('1')).toBe(true)
    expect(applyGoalAction(again, board, none, { action: 'start' })).toMatchObject({ ok: true, goal: { id: 'goal-2' } })
  })

  unit('never overwrites state in use, and drops a malformed copy', () => {
    const ledger = newGoalLedger()
    applyGoalAction(ledger, newMissionState(), none, { action: 'start' })
    expect(restoreGoal(ledger, keepGoal(newGoalLedger()))).toBe(false)
    expect(restoreGoal(newGoalLedger(), { next: 1, current: { id: 'goal-1', phase: 'open' } })).toBe(false)
    expect(restoreGoal(newGoalLedger(), 'goal-1')).toBe(false)
    expect(restoreBoard(newMissionState(), { tasks: [{ id: 1 }], unverified: [], taskCallsSeen: true })).toBe(false)
    const used = newMissionState()
    noteTaskCall(used, 'TaskCreate', { subject: 's' }, { task: { id: '9', subject: 's' } })
    expect(restoreBoard(used, keepBoard(newMissionState()))).toBe(false)
  })

  unit('keeps every task of the current goal, then the most recent others', () => {
    const m = newMissionState()
    for (let i = 0; i < KEPT_TASKS + 50; i++) noteTaskCall(m, 'TaskCreate', { subject: 's' }, { task: { id: String(i), subject: 's' } })
    const kept = keepBoard(m, new Set(['0', '1']))
    expect(kept.tasks).toHaveLength(KEPT_TASKS)
    expect(kept.tasks.slice(0, 2).map(t => t.id)).toEqual(['0', '1'])
    expect(kept.tasks.at(-1)!.id).toBe(String(KEPT_TASKS + 49))
  })

  unit('a restored worker can be confirmed gone by the roster (a new process)', () => {
    const ledger = newGoalLedger()
    applyGoalAction(ledger, newMissionState(), none, { action: 'start' })
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    const again = newGoalLedger()
    restoreGoal(again, keepGoal(ledger))
    expect(again.current!.workers.get('a1')).toMatchObject({ everSeen: true, confirmed: false })
  })

  unit('long names stay under the host limit, the goal tasks kept last to go', () => {
    const m = newMissionState()
    const long = (i: number) => `${'w'.repeat(110)}-${i}`
    for (let i = 0; i < KEPT_TASKS; i++) {
      noteTaskCall(m, 'TaskCreate', { subject: 's' }, { task: { id: String(i), subject: 'x'.repeat(200) } })
      noteTaskCall(m, 'TaskUpdate', { taskId: String(i), owner: long(i), addBlockedBy: Array.from({ length: 20 }, (_, j) => long(j)) }, { success: true })
    }
    const kept = keepBoard(m, new Set(['0']))
    expect(JSON.stringify(kept).length).toBeLessThan(100_000)
    expect(kept.tasks[0]!.id).toBe('0')
  })

  unit('a restored closing goal closes once the roster no longer lists its workers', () => {
    const ledger = newGoalLedger()
    const mission = newMissionState()
    applyGoalAction(ledger, mission, none, { action: 'start' })
    noteGoalSpawn(ledger, 'a1', 'w1@team', 'w1')
    applyGoalAction(ledger, mission, roster(), { action: 'verify', goalId: 'goal-1' })
    applyGoalAction(ledger, mission, roster(), { action: 'review', goalId: 'goal-1', result: 'passed' })
    expect(applyGoalAction(ledger, mission, roster(), { action: 'close', goalId: 'goal-1' }).ok).toBe(true)
    const again = newGoalLedger()
    restoreGoal(again, JSON.parse(JSON.stringify(keepGoal(ledger))))
    reconcileGoal(again, none)
    expect(again.current!.phase).toBe('closing')
    reconcileGoal(again, none)
    expect(again.current!.phase).toBe('closed')
  })

  unit('keeps only the most recent tasks', () => {
    const m = newMissionState()
    for (let i = 0; i < KEPT_TASKS + 70; i++) noteTaskCall(m, 'TaskCreate', { subject: 'x'.repeat(500) }, { task: { id: String(i), subject: 'x'.repeat(500) } })
    const kept = keepBoard(m)
    expect(kept.tasks).toHaveLength(KEPT_TASKS)
    expect(kept.tasks[0]!.id).toBe('70')
    expect(JSON.stringify(kept).length).toBeLessThan(100_000)
  })
})

describe('session state', () => {
  test('the goal is written to session state, kept with the transcript', async ($, on) => {
    const w = fresh()
    engine(on, w)
    const writes: unknown[] = []
    on('state.set', ($$, e, next) => {
      writes.push(e)
      return next(e)
    })
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.tool.call({ tool: 'mcp__ctk__ctk_goal', action: 'start' } as never)
    await $.agent.spawn(spawnInput(0, true, { name: 'w1' }))
    const goals = writes.filter(e => (e as { key?: string }).key === 'goal') as { value: unknown }[]
    expect(goals.at(-1)?.value).toMatchObject({ current: { id: 'goal-1', phase: 'active', workers: [{ agentId: 'a1', name: 'w1' }] } })
    expect(JSON.stringify(goals.at(-1))).toContain('transcript')
  })
})
