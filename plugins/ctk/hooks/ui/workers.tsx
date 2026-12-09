import { DASH, displayWidth, fmtPct } from '../../shared/hudline'
import { modelLabel } from '../band'
import { BACK_KEY, collisionLine, fmtAge, fmtCount, fmtSpan, fmtTokens, UNAVAILABLE, workerKey } from '../mission'
import type { McState, Mission, WorkerRow } from '../mission'
import { moreText } from './ctx'
import type { Ctx } from './ctx'
import { glyphProps } from './motion'
import { COLOR, GLYPH, pressureColor, statusColor, statusOf } from './theme'
import type { Status } from './theme'
import type { Extras, Kit } from './types'

/** Press id of a worker's "Open transcript" button; the host answers it with `$.ui.view({ agentId })`. */
export const TRANSCRIPT_PREFIX = 'mc:transcript:'
export const transcriptKey = (agentId: string): string => `${TRANSCRIPT_PREFIX}${agentId}`

const ACT_W = 4
const RAMP = '▁▃▅▇'
/** Most ordinary subagents listed; the rest are counted. Few when workers share the page. */
const SUBAGENT_ROWS = 8
const SUBAGENT_ROWS_BESIDE_WORKERS = 2
const NAME_MIN = 10
const NAME_MAX = 28
const TASK_MIN = 12

/** `m:ss`, or `h:mm:ss` past an hour. */
export const fmtClock = (ms: number): string => {
  const t = Math.floor(ms / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor((t % 3600) / 60))}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`
}

export const renderWorkers = (kit: Kit, m: Mission, mc: McState, _extras: Extras, ctx: Ctx) => {
  const { Text } = kit
  const { line, field, para, pad, compact, room, ambiguous } = ctx

  const BODY_ROWS = ctx.rows
  const subTotal = m.subagents.total
  const subMax = m.workers.length === 0 ? SUBAGENT_ROWS : SUBAGENT_ROWS_BESIDE_WORKERS
  const collision = collisionLine(m.signals.collisions)
  const subRows = (collision === null ? 0 : 1) + (subTotal === 0 ? 0 : 1 + Math.min(subTotal, subMax) + (subTotal > subMax ? 1 : 0))
  // Two lines per worker at any width while they fit under the hint (so the task is always visible); past that, one line each with a TASK column.
  const twoLine = m.workers.length * 2 <= BODY_ROWS - 1 - subRows

  const gw = displayWidth(GLYPH.running, ambiguous) + 1
  const widest = (xs: string[], min = 0) => Math.max(min, ...xs.map(x => displayWidth(x, ambiguous)))
  const pill = (w: WorkerRow) => (w.waiting ? 'WAITING' : w.stalled !== null ? 'STALLED' : statusOf(w.status) === 'done' ? 'DONE' : w.status.toUpperCase())
  const modelOf = (w: WorkerRow) => modelLabel(w.model) ?? DASH
  // Activity is observed tool calls relative to the busiest worker, never progress.
  const busiest = Math.max(0, ...m.workers.map(w => w.toolCalls ?? 0))
  const act = (w: WorkerRow) => (w.toolCalls === null ? DASH.repeat(ACT_W) : [...RAMP].map((g, i) => (w.toolCalls! > 0 && i < Math.ceil((ACT_W * w.toolCalls!) / busiest) ? g : '·')).join(''))
  const cellOf: Record<string, (w: WorkerRow) => string> = {
    status: pill,
    activity: act,
    tools: w => (w.toolCalls === null ? DASH : String(w.toolCalls)),
    idle: w => (w.idleMs === null ? DASH : fmtSpan(w.idleMs)),
    time: w => (w.elapsedMs === null ? DASH : fmtClock(w.elapsedMs)),
    model: modelOf,
    last: w => (w.lastActivityMs === null ? DASH : fmtAge(w.lastActivityMs)),
    tokens: w => (w.usage === null ? DASH : fmtCount(w.usage.input + w.usage.output)),
    effort: w => w.effort ?? DASH,
    ctx: w => fmtPct(w.contextPct),
  }
  const heads: Record<string, string> = { status: 'STATUS', activity: 'ACTIV', tools: 'TOOLS', idle: 'IDLE', time: 'TIME', model: 'MODEL', last: 'LAST', tokens: 'TOKENS', effort: 'EFFORT', ctx: 'CTX' }
  // Columns after the name, in the order they are given up when the room is short; widths follow the content.
  const cols = ['status', 'activity', 'tools', 'idle', ...(compact || twoLine ? [] : ['time']), 'model', 'last', 'tokens', 'effort', 'ctx'].map(id => ({ id, head: heads[id]!, w: widest([heads[id]!, ...m.workers.map(w => cellOf[id]!(w))]) }))
  // A one-line row keeps the TASK column in preference to the optional columns.
  const reserve = twoLine ? 0 : TASK_MIN
  let left = room - gw - reserve
  const shown = cols.filter(c => (left - c.w - 1 >= NAME_MIN ? ((left -= c.w + 1), true) : false))
  const longest = widest(m.workers.map(w => w.name), 4)
  const pillW = widest(m.workers.map(pill))
  const modelW = widest(m.workers.map(modelOf))
  const nameW = twoLine ? Math.min(NAME_MAX, longest, Math.max(NAME_MIN, room - gw - pillW - modelW - 2 - (compact ? 0 : ACT_W + 1))) : Math.min(NAME_MAX, longest, left)
  const taskW = twoLine ? 0 : Math.min(left + reserve - nameW - 1, widest(m.workers.map(w => w.currentTask ?? DASH), 4))
  const rest = (get: (id: string) => string) => shown.map(c => ` ${pad(get(c.id), c.w)}`).join('')

  const oneLine = (w: WorkerRow) => {
    const st = statusOf(w.status)
    return (
      <kit.Button key={workerKey(w.agentId)} plain label={`Worker ${w.name}`} onPress={() => {}}>
        <Text wrap="truncate-end">
          <Text color={statusColor(st)} {...glyphProps(ctx.motion, st === 'running', `worker:${w.agentId}`)}>{GLYPH[st]} </Text>
          <Text bold>{pad(w.name, nameW)}</Text>
          <Text dimColor={w.currentTask === null}>{taskW <= 0 ? '' : ` ${pad(w.currentTask ?? DASH, taskW)}`}</Text>
          {shown.map(c => (
            <Text key={c.id} color={c.id === 'status' || c.id === 'activity' ? statusColor(st) : c.id === 'ctx' ? pressureColor(w.contextPct) : undefined} dimColor={cellOf[c.id]!(w) === DASH}>{` ${pad(cellOf[c.id]!(w), c.w)}`}</Text>
          ))}
        </Text>
      </kit.Button>
    )
  }
  // Wide: name, status pill, model and activity on one row; the task, tool calls and times under it. Only observed values; the rest are a dash.
  const twoLines = (w: WorkerRow) => {
    const st = statusOf(w.status)
    // The numbers are never cut: from the narrowest room, 'last' and 'ago' go first, then the time since spawn, then the tool count; the task is what gets the ellipsis.
    const task = w.currentTask ?? DASH
    // An idle worker shows how long it has been idle (from TeammateIdle), a dash when not observed; any other shows its last activity.
    const idle = w.status === 'idle'
    const age = idle ? (w.idleMs === null ? DASH : fmtSpan(w.idleMs)) : w.lastActivityMs === null ? DASH : fmtAge(w.lastActivityMs)
    const word = idle ? 'idle' : 'last'
    const tools = `${w.toolCalls ?? DASH} tools${w.usage === null ? '' : ` · ${fmtCount(w.usage.input + w.usage.output)} tok`}`
    const clock = w.elapsedMs === null ? DASH : fmtClock(w.elapsedMs)
    const extra = [w.effort === null ? null : `effort ${w.effort}`, w.contextPct === null ? null : `ctx ${fmtPct(w.contextPct)}`].filter((x): x is string => x !== null)
    // Effort and context go first when the room is short: the first form is the only one that carries them.
    const tails = [[tools, clock, ...extra, `${word} ${age}`], [tools, clock, `${word} ${age}`], [tools, clock, age.replace(/ ago$/, '')], [tools, age.replace(/ ago$/, '')], [age.replace(/ ago$/, '')]].map(t => t.join(' · '))
    const need = Math.min(displayWidth(task, ambiguous), TASK_MIN)
    const tail = tails.find(t => room - gw - displayWidth(t, ambiguous) - 3 >= need) ?? tails[tails.length - 1]!
    const detail = `${ctx.clip(task, Math.max(1, room - gw - displayWidth(tail, ambiguous) - 3))} · ${tail}`
    return [
      <kit.Button key={workerKey(w.agentId)} plain label={`Worker ${w.name}`} onPress={() => {}}>
        <Text wrap="truncate-end">
          <Text color={statusColor(st)} {...glyphProps(ctx.motion, st === 'running', `worker:${w.agentId}`)}>{GLYPH[st]} </Text>
          <Text bold>{pad(w.name, nameW)}</Text>
          <Text color={statusColor(st)} bold>{` ${pad(pill(w), pillW)}`}</Text>
          <Text dimColor={w.model === null}>{` ${pad(modelOf(w), modelW)} `}</Text>
          {compact ? null : <Text color={w.toolCalls === null ? COLOR.muted : statusColor(st)}> {act(w)}</Text>}
        </Text>
      </kit.Button>,
      // A Button holds only Text, so the second row sits beside it, not inside.
      line(`${workerKey(w.agentId)}-d`, `${' '.repeat(gw)}${detail}`, { dim: true }),
    ]
  }

  const picked = mc.selected?.kind === 'worker' ? m.workers.find(w => w.agentId === mc.selected?.id) : undefined
  if (picked !== undefined) {
    return [
      line('w-name', picked.name, { bold: true }),
      field('w-id', 'Agent id', picked.agentId),
      field('w-model', 'Model', `${picked.model ?? `${UNAVAILABLE} (the spawn did not report one)`} · effort ${picked.effort ?? DASH}`),
      field('w-status', 'Status', picked.waiting ? `${picked.status}, may be waiting on a permission prompt for ${picked.waiting.tool} (${fmtSpan(picked.waiting.forMs)})` : picked.stalled === null ? picked.status : `${picked.status}, stalled: ${picked.stalled.reason} for ${fmtSpan(picked.stalled.forMs)}`),
      field('w-task', 'Current task', picked.currentTask ?? `${UNAVAILABLE} (no in-progress task owned by this worker was observed)`),
      field('w-tools', 'Tool calls', picked.toolCalls === null ? UNAVAILABLE : `${picked.toolCalls} (its own loop)`),
      field('w-recent', 'Recent', picked.recent.length === 0 ? `${UNAVAILABLE} (no tool call of its own loop was seen)` : picked.recent.join(' ‹ ')),
      field('w-tokens', 'Tokens', picked.usage === null ? `${UNAVAILABLE} (no turn of its own was reported)` : `${fmtTokens(picked.usage)} · ${fmtCount(picked.usage.cacheRead)} cache read / ${fmtCount(picked.usage.cacheWrite)} cache write`),
      field('w-ctx', 'Context', picked.contextPct === null ? `${UNAVAILABLE} (the roster did not report a window)` : fmtPct(picked.contextPct), pressureColor(picked.contextPct)),
      field('w-last', 'Last activity', `${fmtAge(picked.lastActivityMs)}${picked.status === 'idle' ? ` · idle for ${fmtSpan(picked.idleMs)}` : ' · not idle'}`),
      <kit.Box key="w-actions" flexDirection="row" columnGap={2}>
        {ctx.button(BACK_KEY, 'Back')}
        {ctx.button(transcriptKey(picked.agentId), 'Open transcript')}
      </kit.Box>,
    ]
  }
  const subagents = () =>
    subTotal === 0
      ? []
      : [
          line('sa-head', `SUBAGENTS (${subTotal}) · outside the cap`, { bold: true }),
          ...m.subagents.rows.slice(-subMax).map((a, i) => line(`sa-${i}`, `${pad(a.type, Math.min(compact ? 12 : 20, widest(m.subagents.rows.map(r => r.type))))} ${pad(a.status, 9)} ${a.description}`, { dim: true })),
          ...(subTotal > subMax ? [line('sa-more', `+${subTotal - subMax} earlier`, { dim: true })] : []),
        ]
  if (m.workers.length === 0) return [...para('w-none', m.empty.workers ?? 'No teammate has started this session.'), ...subagents()]

  // The hint (and in the compact table a header) take rows; the subagent block keeps what it needs; workers get the rest.
  const per = twoLine ? 2 : 1
  const avail = BODY_ROWS - (twoLine ? 1 : 2) - subRows
  const over = m.workers.length * per > avail
  const visible = over ? m.workers.slice(0, Math.max(1, Math.floor((avail - 1) / per))) : m.workers
  const hidden = m.workers.slice(visible.length)
  const hiddenBy = (st: Status) => hidden.filter(w => statusOf(w.status) === st).length
  const summary = (['running', 'idle', 'failed'] as const)
    .map(st => [hiddenBy(st), st] as const)
    .filter(([n]) => n > 0)
    .map(([n, st]) => `${n} ${st}`)
    .join(', ')
  const hints = ['Select a worker for details · bars: tool calls vs the busiest (activity)', 'Select a worker for details', 'Select for details']
  const hint = hints.find(h => displayWidth(h, ambiguous) <= room) ?? hints[2]!
  return [
    ...(!twoLine ? [line('w-head', `${' '.repeat(gw)}${pad('NAME', nameW)}${taskW <= 0 ? '' : ` ${pad('TASK', taskW)}`}${rest(id => shown.find(c => c.id === id)?.head ?? '')}`, { dim: true })] : []),
    ...visible.flatMap(twoLine ? twoLines : w => [oneLine(w)]),
    ...(hidden.length > 0 ? [line('w-more', `${moreText(hidden.length, room)}${summary === '' ? '' : ` (${summary})`}`, { dim: true })] : []),
    ...(collision === null ? [] : [line('w-coll', collision, { color: COLOR.ready })]),
    line('w-hint', hint, { dim: true }),
    ...subagents(),
  ]
}
