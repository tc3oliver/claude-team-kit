import { describe, expect } from 'claude-code/testing'

import { isOwnAssignmentEcho } from '../hooks/notify'
import { engine, fresh, spawnInput, test } from './world'

const msg = (assignedBy: string, wrap = true) => {
  const json = JSON.stringify({ type: 'task_assignment', taskId: '37', subject: 's', assignedBy })
  return wrap ? `<teammate-message teammate_id="${assignedBy}" summary="x">\n${json}\n</teammate-message>` : json
}

describe('isOwnAssignmentEcho', () => {
  test('only a bare task_assignment by the recipient itself, wrapped or not', async () => {
    expect(isOwnAssignmentEcho(msg('w1'), 'w1')).toBe(true)
    expect(isOwnAssignmentEcho(msg('w1', false), 'w1')).toBe(true)
    expect(isOwnAssignmentEcho(msg('team-lead'), 'w1')).toBe(false)
    expect(isOwnAssignmentEcho(`${msg('w1')}\nplease also do X`, 'w1')).toBe(false)
    expect(isOwnAssignmentEcho('{"type":"idle","assignedBy":"w1"}', 'w1')).toBe(false)
    expect(isOwnAssignmentEcho('{not json}', 'w1')).toBe(false)
    expect(isOwnAssignmentEcho('', 'w1')).toBe(false)
  })
})

describe('session.receive', () => {
  test('drops a teammate’s own echo and delivers everything else', async ($, on) => {
    const w = fresh()
    engine(on, w)
    on('session.receive', (_$, e) => ({ text: e.text }))
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, true, { name: 'w1' }))
    const own = await $.session.receive({ origin: { kind: 'peer' }, text: msg('w1'), agentId: 'a1' } as never)
    expect(own.consumed).toBe('ctk: own task_assignment echo')
    const lead = await $.session.receive({ origin: { kind: 'coordinator' }, text: msg('team-lead'), agentId: 'a1' } as never)
    expect(lead.text).toBe(msg('team-lead'))
    const main = await $.session.receive({ origin: { kind: 'peer' }, text: msg('w1') } as never)
    expect(main.text).toBe(msg('w1'))
    // The main conversation is the lead: its own claim comes back as assignedBy team-lead.
    const leadEcho = await $.session.receive({ origin: { kind: 'peer' }, text: msg('team-lead') } as never)
    expect(leadEcho.consumed).toBe('ctk: own task_assignment echo')
    const report = String(((await $.command.run({ command: 'ctk-report' } as never)) as { text?: string }).text)
    expect(report).toContain('2 own task_assignment echo(es) dropped')
  })
})

describe('assignment of a finished task', () => {
  const taskResult = (e: Record<string, unknown>): unknown =>
    e.tool === 'TaskCreate' ? { task: { id: '37', subject: 's' } } : e.tool === 'TaskUpdate' ? { success: true } : 'ok'
  test('dropped for a completed task; delivered while the task is open', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: taskResult })
    on('session.receive', (_$, e) => ({ text: e.text }))
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, true, { name: 'w1' }))
    await $.tool.call({ tool: 'TaskCreate', tool_use_id: 'tc1', subject: 's', description: '' } as never)
    await $.tool.call({ tool: 'TaskUpdate', tool_use_id: 'tu1', taskId: '37', owner: 'w1', status: 'in_progress' } as never)
    const open = await $.session.receive({ origin: { kind: 'peer' }, text: msg('team-lead'), agentId: 'a1' } as never)
    expect(open.text).toBe(msg('team-lead'))
    await $.tool.call({ tool: 'TaskUpdate', tool_use_id: 'tu2', agentId: 'a1', taskId: '37', status: 'completed' } as never)
    const late = await $.session.receive({ origin: { kind: 'peer' }, text: msg('team-lead'), agentId: 'a1' } as never)
    expect(late.consumed).toBe('ctk: assignment of a finished task')
    // Reopened for the same worker, or handed to another one: delivered.
    await $.agent.spawn(spawnInput(1, true, { name: 'w2' }))
    const other = await $.session.receive({ origin: { kind: 'peer' }, text: msg('team-lead'), agentId: 'a2' } as never)
    expect(other.text).toBe(msg('team-lead'))
    // The lead's own deliveries are never judged by task state.
    const lead = await $.session.receive({ origin: { kind: 'peer' }, text: msg('w1') } as never)
    expect(lead.text).toBe(msg('w1'))
    const report = String(((await $.command.run({ command: 'ctk-report' } as never)) as { text?: string }).text)
    expect(report).toContain('1 assignment(s) of a finished task dropped')
    await $.tool.call({ tool: 'TaskUpdate', tool_use_id: 'tu3', taskId: '37', owner: 'w1', status: 'in_progress' } as never)
    const reopened = await $.session.receive({ origin: { kind: 'peer' }, text: msg('team-lead'), agentId: 'a1' } as never)
    expect(reopened.text).toBe(msg('team-lead'))
  })
})

describe('assignment during the TaskUpdate that reopens the task', () => {
  test('is delivered although the board still says completed', async ($, on) => {
    const w = fresh()
    let during: Promise<{ text?: string; consumed?: string }> | null = null
    const assignment = `<teammate-message teammate_id="team-lead" summary="x">\n${JSON.stringify({ type: 'task_assignment', taskId: '37', subject: 's', assignedBy: 'team-lead' })}\n</teammate-message>`
    engine(on, w, undefined, {
      toolResult: e => {
        if (e.tool === 'TaskUpdate' && e.tool_use_id === 'reopen') during = $.session.receive({ origin: { kind: 'peer' }, text: assignment, agentId: 'a1' } as never) as never
        return e.tool === 'TaskCreate' ? { task: { id: '37', subject: 's' } } : e.tool === 'TaskUpdate' ? { success: true } : 'ok'
      },
    })
    on('session.receive', (_$, e) => ({ text: e.text }))
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    await $.agent.spawn(spawnInput(0, true, { name: 'w1' }))
    await $.tool.call({ tool: 'TaskCreate', tool_use_id: 'tc1', subject: 's', description: '' } as never)
    await $.tool.call({ tool: 'TaskUpdate', tool_use_id: 'tu1', agentId: 'a1', taskId: '37', owner: 'w1', status: 'completed' } as never)
    await $.tool.call({ tool: 'TaskUpdate', tool_use_id: 'reopen', taskId: '37', owner: 'w1', status: 'in_progress' } as never)
    expect(during).not.toBeNull()
    expect((await during!).text).toBe(assignment)
  })
})
