// What CTK keeps in session state ($.state), kept with the transcript so a reload, an update, a resume or a
// compaction does not lose the goal ledger or the task board. Values are checked when they come back.

export type KeptGoalWorker = { agentId: string; teammateId: string; name: string; confirmed: boolean; everSeen: boolean; missingReads: number }

export type KeptGoal = {
  next: number
  current: {
    id: string
    phase: 'active' | 'closing' | 'closed'
    workers: KeptGoalWorker[]
    taskIds: string[]
    unknownTasks: boolean
    verification: 'unknown' | 'acknowledged'
    review: 'unknown' | 'passed' | 'failed'
    abandoned: boolean
  } | null
}

export type KeptTask = {
  id: string
  subject: string
  status: 'pending' | 'in_progress' | 'completed' | 'deleted' | 'unknown'
  owner: string | null
  blockedBy: string[]
  blocks: string[]
  seenByUpdateOnly?: boolean
  doneBy?: { agentId: string; at: number }
}

export type KeptBoard = { tasks: KeptTask[]; unverified: string[]; taskCallsSeen: boolean }

declare module 'claude-code' {
  interface PluginState {
    ctk: { goal: KeptGoal; board: KeptBoard }
  }
}
