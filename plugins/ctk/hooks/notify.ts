import type { Stalled, TaskRec } from './mission'
import { isLiveStatus } from './team'
import type { Snapshot } from './team'

// Pure decisions for desktop notifications and for the team summary kept across a compaction.
// No host calls here (those are in register.tsx).

export const NOTIFY_TITLE = 'CTK'

const FAILED = new Set(['failed', 'killed'])

/**
 * What to tell the person about the change from `prev` to `cur`. `seen` holds the teammates already
 * reported as failed; it is updated here so a failure is announced once. A snapshot without a roster
 * (live null) says nothing, and the first readable one only seeds `seen`: teammates that were already
 * dead when CTK loaded are not news.
 */
export const teamNotices = (prev: Snapshot, cur: Snapshot, seen: Set<string>): string[] => {
  if (cur.live === null) return []
  const failed = cur.workers.filter(w => FAILED.has(w.status) && !seen.has(w.teammateId))
  for (const w of failed) seen.add(w.teammateId)
  if (prev.live === null) return []
  const out = failed.map(w => `Teammate ${w.name} ${w.status}.`)
  if (prev.live > 0 && cur.live === 0 && failed.length === 0) out.push('All teammates finished.')
  return out
}

/**
 * One notice per stall episode. `noticed` holds the workers already announced as stalled; a worker that
 * is no longer stalled is dropped from it, so its next stall is news again.
 */
export const stallNotices = (stalled: Stalled[], noticed: Set<string>): string[] => {
  for (const n of noticed) if (!stalled.some(s => s.name === n)) noticed.delete(n)
  const fresh = stalled.filter(s => !noticed.has(s.name))
  for (const s of fresh) noticed.add(s.name)
  return fresh.map(s => `Teammate ${s.name} looks stalled: ${s.reason}.`)
}

type DoneIdle = { idle: string[]; unacked: string[] }

const teammates = (n: number): string => `${n} teammate${n === 1 ? '' : 's'}`

/** The desktop notice once a done team has sat idle for a while. */
export const doneIdleNotice = (d: DoneIdle): string =>
  `Team work done: ${teammates(d.idle.length)} idle${d.unacked.length > 0 ? `, ${d.unacked.length} completion(s) not acknowledged` : ''}. Ask the lead to close the goal and shut them down.`

/** The one hidden line for the lead on the person's next prompt, so a finished team is closed, not left holding slots. */
export const doneIdleHint = (d: DoneIdle): string =>
  `CTK: every observed task is complete and ${teammates(d.idle.length)} ${d.idle.length === 1 ? 'is' : 'are'} idle (${d.idle.slice(0, 8).join(', ')}${d.idle.length > 8 ? ', …' : ''}).` +
  (d.unacked.length > 0 ? ` Completed by a teammate and not yet acknowledged: ${d.unacked.map(id => `#${id}`).join(' ')}; verify, then confirm each with TaskUpdate.` : '') +
  ' Unless the user wants more work from them, close the goal (ctk_goal) if one is open, then send each a shutdown_request: idle teammates hold cap slots and block /restart.'

/** Once per file, when a second live agent writes it. */
export const collisionNotice = (path: string): string => `File written by two live agents: ${path.split(/[\\/]/).filter(Boolean).pop() ?? path}. Mission Control shows who.`

export const budgetNotice = (why: string): string => `Teammate spawn stopped: ${why}.`

/** The name Agent Teams gives the main conversation in teammate messages (`assignedBy`, `to`). */
export const LEAD_NAME = 'team-lead'

const WRAPPER = /<\/?teammate-message\b[^>]*>/g

/**
 * The `task_assignment` a delivery is, when it is nothing but that JSON (inside the optional
 * `<teammate-message>` wrapper); null for any other text or on parse doubt, so such text always arrives.
 */
export const assignmentOf = (text: string): { taskId: string | null; assignedBy: unknown } | null => {
  try {
    const body = text.replace(WRAPPER, '').trim()
    if (!body.startsWith('{') || !body.endsWith('}')) return null
    const m: unknown = JSON.parse(body)
    if (typeof m !== 'object' || m === null || (m as { type?: unknown }).type !== 'task_assignment') return null
    const id = (m as { taskId?: unknown }).taskId
    return { taskId: typeof id === 'string' || typeof id === 'number' ? String(id) : null, assignedBy: (m as { assignedBy?: unknown }).assignedBy }
  } catch {
    return null
  }
}

/** True only for a `task_assignment` whose `assignedBy` is the recipient itself: the echo of its own claim. */
export const isOwnAssignmentEcho = (text: string, name: string): boolean => assignmentOf(text)?.assignedBy === name

// Parallel spawns fill the cap before any is live, so `starting` is named too.
export const capNotice = (live: number, starting: number, max: number): string =>
  `Teammate spawn refused: ${live} live${starting > 0 ? `, ${starting} starting` : ''}, cap ${max}.`

const OPEN = new Set(['pending', 'in_progress', 'unknown'])
/** Most entries of each list in the summary; the rest is a count. */
const LIST_MAX = 8
export const SUMMARY_MAX = 600

const list = (items: string[]): string => (items.length <= LIST_MAX ? items.join(', ') : `${items.slice(0, LIST_MAX).join(', ')} +${items.length - LIST_MAX} more`)

/** A short account of the live team and open tasks, or null when there is neither. */
export const teamSummary = (snap: Snapshot, tasks: Iterable<TaskRec>, cap: number): string | null => {
  const workers = snap.workers.filter(w => isLiveStatus(w.status)).map(w => `${w.name} ${w.status}`)
  const open = [...tasks].filter(t => OPEN.has(t.status)).map(t => `#${t.id} ${t.status}${t.owner === null ? '' : ` (${t.owner})`}`)
  if (workers.length === 0 && open.length === 0) return null
  const text = `CTK team state, keep it in the summary: cap ${cap} live teammates. Workers: ${workers.length === 0 ? 'none' : list(workers)}. Open tasks: ${open.length === 0 ? 'none' : list(open)}.`
  return text.length <= SUMMARY_MAX ? text : `${text.slice(0, SUMMARY_MAX - 1)}…`
}
