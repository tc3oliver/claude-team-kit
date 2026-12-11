// The goal ledger and the task board, kept in the host's session state so a plugin reload or update, a resume
// and a compaction do not lose them. The kept copy sits in the transcript file, which can be edited: every
// field is checked on the way back, and anything malformed is dropped rather than trusted.
import type { GoalLedger, GoalRecord, GoalWorker } from './goal'
import type { MissionState, TaskRec, TaskStatus } from './mission'

// The kept shapes are declared in the plugin's types contract (types/index.d.ts), as `claude plugin validate` requires.
export type KeptGoal = { next: number; current: (Omit<GoalRecord, 'workers' | 'taskIds'> & { workers: GoalWorker[]; taskIds: string[] }) | null }
export type KeptBoard = { tasks: TaskRec[]; unverified: string[]; taskCallsSeen: boolean }

/** Tasks kept, the current goal's first; with every field clipped this stays under the host's 100,000 characters a value. */
export const KEPT_TASKS = 300
const SUBJECT_MAX = 80
const FIELD_MAX = 120
const EDGES_MAX = 20
/** Under the host's 100,000 characters a value, with room for the JSON the host adds. */
export const KEPT_CHARS = 90_000

export const keepGoal = (l: GoalLedger): KeptGoal => ({
  next: l.next,
  current: l.current === null ? null : { ...l.current, workers: [...l.current.workers.values()], taskIds: [...l.current.taskIds] },
})

/**
 * The board to keep. Every task of the current goal is kept (a goal whose task went missing could never close),
 * then the most recent others up to KEPT_TASKS, in board order.
 */
export const keepBoard = (m: MissionState, goalTasks: ReadonlySet<string> = new Set()): KeptBoard => {
  const all = [...m.tasks.values()]
  const mine = all.filter(t => goalTasks.has(t.id)).slice(-KEPT_TASKS)
  const room = KEPT_TASKS - mine.length
  const others = room > 0 ? all.filter(t => !goalTasks.has(t.id)).slice(-room) : []
  const keep = new Set([...mine, ...others])
  const tasks = all.filter(t => keep.has(t)).map(t => ({
    ...t,
    id: t.id.slice(0, FIELD_MAX),
    subject: t.subject.slice(0, SUBJECT_MAX),
    owner: t.owner === null ? null : t.owner.slice(0, FIELD_MAX),
    blockedBy: t.blockedBy.slice(0, EDGES_MAX).map(id => id.slice(0, FIELD_MAX)),
    blocks: t.blocks.slice(0, EDGES_MAX).map(id => id.slice(0, FIELD_MAX)),
  }))
  // Long names can still pass the limit: the oldest tasks go first, others before the goal's own.
  let size = JSON.stringify(tasks).length
  while (size > KEPT_CHARS && tasks.length > 0) {
    const i = tasks.findIndex(t => !goalTasks.has(t.id))
    size -= JSON.stringify(tasks.splice(i === -1 ? 0 : i, 1)[0]).length + 1
  }
  return { tasks, unverified: [...m.unverified].filter(id => tasks.some(t => t.id === id)), taskCallsSeen: m.taskCallsSeen }
}

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const str = (v: unknown): v is string => typeof v === 'string'
const strs = (v: unknown): string[] | null => (Array.isArray(v) && v.every(str) ? v : null)
const oneOf = <T extends string>(v: unknown, all: readonly T[]): v is T => all.includes(v as T)
const PHASES = ['active', 'closing', 'closed'] as const
const STATUSES: readonly TaskStatus[] = ['pending', 'in_progress', 'completed', 'deleted', 'unknown']

const workerOf = (v: unknown): GoalWorker | null => {
  const w = obj(v)
  if (w === null || !str(w.agentId) || !str(w.teammateId) || !str(w.name) || typeof w.confirmed !== 'boolean' || typeof w.everSeen !== 'boolean' || typeof w.missingReads !== 'number') return null
  // Seen, once restored: in a new process its teammate is gone, and the roster must be able to confirm that.
  return { agentId: w.agentId, teammateId: w.teammateId, name: w.name, confirmed: w.confirmed, everSeen: true, missingReads: 0 }
}

/** Puts a kept ledger back into an empty one. False when there is nothing valid to restore or the ledger is in use. */
export const restoreGoal = (l: GoalLedger, kept: unknown): boolean => {
  const k = obj(kept)
  if (k === null || typeof k.next !== 'number' || l.current !== null || l.next !== 0) return false
  if (k.current === null) {
    l.next = k.next
    return true
  }
  const g = obj(k.current)
  const workers = Array.isArray(g?.workers) ? g.workers.map(workerOf) : null
  const taskIds = strs(g?.taskIds)
  if (g === null || !str(g.id) || !oneOf(g.phase, PHASES) || workers === null || workers.includes(null) || taskIds === null) return false
  if (typeof g.unknownTasks !== 'boolean' || !oneOf(g.verification, ['unknown', 'acknowledged'] as const) || !oneOf(g.review, ['unknown', 'passed', 'failed'] as const) || typeof g.abandoned !== 'boolean') return false
  l.next = k.next
  l.current = {
    id: g.id,
    phase: g.phase,
    workers: new Map((workers as GoalWorker[]).map(w => [w.agentId, w])),
    taskIds: new Set(taskIds),
    unknownTasks: g.unknownTasks,
    verification: g.verification,
    review: g.review,
    abandoned: g.abandoned,
  }
  return true
}

const taskOf = (v: unknown): TaskRec | null => {
  const t = obj(v)
  const blockedBy = strs(t?.blockedBy)
  const blocks = strs(t?.blocks)
  if (t === null || !str(t.id) || !str(t.subject) || !oneOf(t.status, STATUSES) || !(t.owner === null || str(t.owner)) || blockedBy === null || blocks === null) return null
  const rec: TaskRec = { id: t.id, subject: t.subject, status: t.status, owner: t.owner, blockedBy, blocks }
  if (t.seenByUpdateOnly === true) rec.seenByUpdateOnly = true
  const done = obj(t.doneBy)
  if (done !== null && str(done.agentId) && typeof done.at === 'number') rec.doneBy = { agentId: done.agentId, at: done.at }
  return rec
}

/** Puts a kept board back into an empty one. False when there is nothing valid to restore or the board is in use. */
export const restoreBoard = (m: MissionState, kept: unknown): boolean => {
  const k = obj(kept)
  const tasks = Array.isArray(k?.tasks) ? k.tasks.map(taskOf) : null
  const unverified = strs(k?.unverified)
  if (k === null || tasks === null || tasks.includes(null) || unverified === null || typeof k.taskCallsSeen !== 'boolean' || m.tasks.size > 0 || m.taskCallsSeen) return false
  for (const t of tasks as TaskRec[]) m.tasks.set(t.id, t)
  for (const id of unverified) if (m.tasks.has(id)) m.unverified.add(id)
  m.taskCallsSeen = k.taskCallsSeen
  return true
}
