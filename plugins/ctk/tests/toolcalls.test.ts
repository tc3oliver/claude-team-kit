import { describe, expect } from 'claude-code/testing'

import { isNewToolCall, STATUS_TOOL, TOOL_SEEN_LIMIT } from '../hooks/team'
import { engine, fresh, norm, test } from './world'

const STATS = '/cfg/ctk/stats/sess_1.json'
const END = { reason: 'other', sessionId: 'sess/1' } as never
const written = (w: ReturnType<typeof fresh>) => JSON.parse(w.files.get(norm(STATS)) ?? 'null')
const START = { cwd: '/w', surface: null, isInteractive: false }

const call = ($: any, tool: string, id?: string, extra: object = {}) =>
  $.tool.call({ tool, ...(id === undefined ? {} : { tool_use_id: id }), ...extra })

const toolCalls = async ($: any): Promise<number> => {
  const out = await $.command.run({ command: 'ctk-stats', args: '' })
  return Number(/tool calls: (\d+)/.exec(out.text)?.[1])
}

describe('de-duplication', () => {
  test('a tool_use_id counts once, however often its event arrives', () => {
    const seen = new Set<string>()
    expect([isNewToolCall(seen, 'a'), isNewToolCall(seen, 'a'), isNewToolCall(seen, 'b')]).toEqual([true, false, true])
  })

  test('an event with no id cannot be recognised again and counts each time', () => {
    const seen = new Set<string>()
    expect([undefined, null, '', 7].map(id => isNewToolCall(seen, id))).toEqual([true, true, true, true])
    expect(seen.size).toBe(0)
  })

  test('the memory is bounded and keeps the newest ids', () => {
    const seen = new Set<string>()
    for (let i = 0; i < TOOL_SEEN_LIMIT + 10; i++) isNewToolCall(seen, `t${i}`)
    expect(seen.size).toBeLessThanOrEqual(TOOL_SEEN_LIMIT)
    expect(seen.has(`t${TOOL_SEEN_LIMIT + 9}`)).toBe(true)
    expect(seen.has('t0')).toBe(false)
    expect(isNewToolCall(seen, `t${TOOL_SEEN_LIMIT + 9}`)).toBe(false)
  })
})

describe('tool call counter', () => {
  test('every call counts once and the call is answered by the engine, untouched', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    const a = await call($, 'Read', 'toolu_1', { file_path: '/w/a.txt' })
    const b = await call($, 'Bash', 'toolu_2', { command: 'ls' })
    expect(a).toMatchObject({ result: 'ok' })
    expect(b).toMatchObject({ result: 'ok' })
    expect(await toolCalls($)).toBe(2)
  })

  test('the same call seen twice counts once', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, 'Read', 'toolu_1')
    await call($, 'Read', 'toolu_1')
    await call($, 'Read', 'toolu_2')
    expect(await toolCalls($)).toBe(2)
  })

  test('calls made inside subagents and teammates count with the lead’s, each by its own id', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, 'Read', 'toolu_lead')
    await call($, 'Read', 'toolu_w1', { agentId: 'a1' })
    await call($, 'Bash', 'toolu_w2', { agentId: 'a2' })
    await call($, 'Edit', 'toolu_w1b', { agentId: 'a1' })
    expect(await toolCalls($)).toBe(4)
  })

  test('the plugin’s own status tool is a tool call the model made, so it counts', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, STATUS_TOOL, 'toolu_s')
    expect(await toolCalls($)).toBe(1)
  })

  test('the count is written to the stats file with counters only', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, 'Read', 'toolu_1', { file_path: '/secret/path' })
    await $.session.end(END)
    const s = written(w)
    expect(s.toolCalls).toBe(1)
    expect(JSON.stringify(s)).not.toContain('/secret/path')
  })

  test('a session that starts again continues the count from its stats file', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, 'Read', 'toolu_1')
    await call($, 'Read', 'toolu_2')
    await $.session.end(END)
    await $.session.start(START)
    await call($, 'Read', 'toolu_3')
    expect(await toolCalls($)).toBe(3)
  })

  test('a stats file from an earlier version, without the count, starts it at zero', async ($, on) => {
    const w = fresh()
    engine(on, w)
    w.files.set(
      norm(STATS),
      JSON.stringify({
        schemaVersion: 1,
        sessionId: 'sess/1',
        startedAt: 1,
        updatedAt: 1,
        maxWorkers: 3,
        spawnsAccepted: 1,
        spawnsRejected: 0,
        spawnsFailedClosed: 0,
        peakLive: 1,
        workerModels: {},
        tasks: null,
        measured: { costUsd: 0.1, contextPct: 1, fiveHourPct: 5, sevenDayPct: 6 },
      }),
    )
    await $.session.start(START)
    expect(await toolCalls($)).toBe(0)
    const out = await $.command.run({ command: 'ctk-stats', args: '' } as never)
    expect(out.text).toContain('teammate spawns: 1 accepted')
  })

  test('a failing stats write never changes what a tool call returns', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { writeFails: true })
    await $.session.start(START)
    const r = await call($, 'Read', 'toolu_1')
    expect(r).toMatchObject({ result: 'ok' })
    expect(await toolCalls($)).toBe(1)
  })

  test('recordStats=false still counts for the band but writes nothing', { options: { recordStats: false } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    await call($, 'Read', 'toolu_1')
    await $.session.end(END)
    expect(w.files.size).toBe(0)
    expect(await toolCalls($)).toBe(1)
  })
})

describe('bash filter', () => {
  const noisy = `${Array.from({ length: 300 }, (_, i) => `ok ${i} - passes`).join('\n')}\nnot ok 301 - breaks\n`
  const bash = (stdout: string, runs: { n: number }) => (e: Record<string, unknown>) => {
    if (e.tool !== 'Bash') return undefined
    runs.n++
    return { stdout, stderr: '' }
  }
  const recalls = (w: ReturnType<typeof fresh>) => [...w.files.keys()].filter(k => k.startsWith('/cfg/ctk/recall/sess_1/'))

  test('on: a long test output is cut to its failures and the full text is written for Read', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    const runs = { n: 0 }
    engine(on, w, undefined, { toolResult: bash(noisy, runs) })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(runs.n).toBe(1)
    expect(r.result.stdout.length).toBeLessThan(noisy.length)
    expect(r.result.stdout).toContain('not ok 301 - breaks')
    expect(r.result.stdout).toContain('[ctk: output shortened; the full output is in /cfg/ctk/recall/sess_1/')
    const [path] = recalls(w)
    expect(w.files.get(path!)).toContain(noisy)
    expect(w.files.get(path!)!.startsWith('ctk recall ')).toBe(true)
  })

  test('off by default: the output is untouched and nothing is written', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: bash(noisy, { n: 0 }) })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(r.result.stdout).toBe(noisy)
    expect(recalls(w)).toEqual([])
  })

  test('a failed recall write leaves the output untouched and runs the command once', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    const runs = { n: 0 }
    engine(on, w, undefined, { toolResult: bash(noisy, runs), writeFails: true })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(r.result.stdout).toBe(noisy)
    expect(runs.n).toBe(1)
  })

  test('a short or non-test output passes through', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: bash(noisy, { n: 0 }) })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'cat notes.txt' })
    expect(r.result.stdout).toBe(noisy)
  })

  test('a failing command (isError) is shortened through a deny, the same error to the model', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolError: e => (e.tool === 'Bash' ? `Error: Exit code 1\n${noisy}` : undefined) })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(r.deny).toContain('Error: Exit code 1')
    expect(r.deny).toContain('not ok 301 - breaks')
    expect(r.deny.length).toBeLessThan(noisy.length)
    expect(recalls(w).length).toBe(1)
  })

  test('stderr-only output is keyed by both streams, and session end empties every recall', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: e => (e.tool === 'Bash' ? { stdout: '', stderr: `${String(e.command)}\n${noisy}` } : undefined) })
    await $.session.start(START)
    await call($, 'Bash', 'toolu_1', { command: 'npm test -- a' })
    await call($, 'Bash', 'toolu_2', { command: 'npm test -- b' })
    const heads = recalls(w).map(k => w.files.get(k)!.split('\n')[0])
    expect(new Set(heads).size).toBe(2)
    await $.session.end(END)
    expect(recalls(w).every(k => w.files.get(k) === '')).toBe(true)
  })

  test('a persisted output is only a preview and passes through untouched', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: e => (e.tool === 'Bash' ? { stdout: noisy, stderr: '', persistedOutputPath: '/p/out.txt' } : undefined) })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(r.result.stdout).toBe(noisy)
    expect(recalls(w)).toEqual([])
  })

  test('outputs get distinct slots in the session dir, however their hashes fall', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: e => (e.tool === 'Bash' ? { stdout: `${String(e.command)}\n${noisy}`, stderr: '' } : undefined) })
    await $.session.start(START)
    for (let i = 0; i < 5; i++) await call($, 'Bash', `toolu_${i}`, { command: `npm test -- ${i}` })
    expect(recalls(w).sort()).toEqual([0, 1, 2, 3, 4].map(i => `/cfg/ctk/recall/sess_1/${i}.txt`))
  })

  test('bashFilter on: session start empties only stale files of other sessions; session end only its own', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    w.files.set('/cfg/ctk/recall/old/0.txt', 'dead session')
    w.mtimes.set('/cfg/ctk/recall/old/0.txt', 1_000_000 - 25 * 3600 * 1000)
    w.files.set('/cfg/ctk/recall/live/0.txt', 'parallel session')
    w.mtimes.set('/cfg/ctk/recall/live/0.txt', 1_000_000)
    engine(on, w, undefined, { toolResult: e => (e.tool === 'Bash' ? { stdout: noisy, stderr: '' } : undefined) })
    await $.session.start(START)
    expect(w.files.get('/cfg/ctk/recall/old/0.txt')).toBe('')
    expect(w.files.get('/cfg/ctk/recall/live/0.txt')).toBe('parallel session')
    await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    await $.session.end(END)
    expect(w.files.get('/cfg/ctk/recall/sess_1/0.txt')).toBe('')
    expect(w.files.get('/cfg/ctk/recall/live/0.txt')).toBe('parallel session')
  })

  test('the rewrite keeps the context the call carried', { options: { bashFilter: true } }, async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { toolResult: e => (e.tool === 'Bash' ? { stdout: noisy, stderr: '' } : undefined), toolContext: ['hint'] })
    await $.session.start(START)
    const r: any = await call($, 'Bash', 'toolu_1', { command: 'npm test' })
    expect(r.result.stdout).toContain('[ctk: output shortened')
    expect(r.context).toEqual(['hint'])
  })

  test('off at session start: a slot left by an earlier session is emptied', async ($, on) => {
    const w = fresh()
    w.files.set('/cfg/ctk/recall/3.txt', 'ctk recall old\nsecret')
    engine(on, w)
    await $.session.start(START)
    expect(w.files.get('/cfg/ctk/recall/3.txt')).toBe('')
  })
})

describe('cache warm-up', () => {
  const turn = ($: any, usage: Record<string, number> | undefined, agentId?: string) =>
    $.turn.complete({ reason: 'answer', answer: 'ok', durationMs: 1, isAborted: false, turnId: 't1', ...(agentId ? { agentId } : {}), ...(usage ? { usage: { model: 'm', output_tokens: 1, ...usage } } : {}) })
  const bandText = async (band: any) => JSON.stringify(await band.drawn())
  const mount = ($: any) => $.ui.mount({ plugin: 'ctk', surface: 'terminal', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, bodyColumns: 200 } })

  test('a creation-only response shows no cache cell; a cold read counts only after a warm one', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    const band = await mount($)
    await turn($, { input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 90 })
    expect(await bandText(band)).not.toContain('Cache')
    await turn($, { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 })
    expect(await bandText(band)).toContain('Cache 90%')
    await turn($, { input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 90 })
    expect(await bandText(band)).toContain('Cache cold')
  })

  test('a model switch empties the cache: that turn reads as a first write, not a lapse', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    const band = await mount($)
    await turn($, { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 })
    await turn($, { model: 'n', input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 90 } as never)
    expect(await bandText(band)).not.toContain('Cache cold')
    await turn($, { model: 'n', input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 } as never)
    await turn($, { model: 'n', input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 90 } as never)
    expect(await bandText(band)).toContain('Cache cold')
  })

  test('/model updates the band at once and drops the old model’s cache figure', async ($, on) => {
    const w = fresh()
    w.model = 'claude-opus-5-5'
    engine(on, w)
    await $.session.start(START)
    const band = await mount($)
    await turn($, { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 })
    expect(await bandText(band)).toContain('Opus 5.5')
    // w.model stays the old one: the live host answers it until the event is over.
    await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: 'claude-sonnet-5-6', requested_model: 'sonnet', source: 'command', context_tokens: 0, prompt_cache_warm: true, cache_ttl: '1h' } as never)
    expect(await bandText(band)).toContain('Sonnet 5.6')
    expect(await bandText(band)).not.toContain('Cache')
  })

  test('a subagent turn is ignored, and a new session starts cold again', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start(START)
    const band = await mount($)
    await turn($, { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 }, 'a1')
    expect(await bandText(band)).not.toContain('Cache')
    await turn($, { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 })
    expect(await bandText(band)).toContain('Cache 90%')
    await $.session.start(START)
    await turn($, { input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 90 })
    expect(await bandText(band)).not.toContain('Cache')
  })
})
