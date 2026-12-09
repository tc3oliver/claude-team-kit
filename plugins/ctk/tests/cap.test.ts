import { describe, expect } from 'claude-code/testing'

import { agentInfo, engine, fresh, live, spawnInput, test } from './world'

const spawnSix = ($: any, from = 0, teammate = true) =>
  Promise.all(Array.from({ length: 6 }, (_, i) => $.agent.spawn(spawnInput(from + i, teammate))))

describe('teammate cap (default 3)', () => {
  test('6 concurrent teammate spawns: exactly 3 start, 3 refused, peak never above 3', async ($, on) => {
    const w = fresh()
    engine(on, w)
    const results = await spawnSix($)
    const denied = results.filter(r => r.deny !== undefined)
    expect(w.started).toBe(3)
    expect(denied.length).toBe(3)
    expect(w.peak).toBeLessThanOrEqual(3)
    expect(String(denied[0].deny)).toMatch(/^TEAM_CAPACITY_REACHED: live=\d+ starting=\d+ max=3\./)
  })

  test('2 already live + 6 concurrent: exactly 1 more starts', async ($, on) => {
    const w = fresh()
    w.agents.push(
      agentInfo({ id: 'x1', teammateId: 'a@t', description: '', type: 'teammate', status: 'idle' }),
      agentInfo({ id: 'x2', teammateId: 'b@t', description: '', type: 'teammate', status: 'running' }),
    )
    engine(on, w)
    await spawnSix($)
    expect(w.started).toBe(1)
    expect(live(w)).toBe(3)
  })

  test('finished teammates free their slot; idle ones do not', async ($, on) => {
    const w = fresh()
    w.agents.push(
      agentInfo({ id: 'x1', teammateId: 'a@t', description: '', type: 'teammate', status: 'completed' }),
      agentInfo({ id: 'x2', teammateId: 'b@t', description: '', type: 'teammate', status: 'killed' }),
      agentInfo({ id: 'x3', teammateId: 'c@t', description: '', type: 'teammate', status: 'idle' }),
    )
    engine(on, w)
    await spawnSix($)
    expect(w.started).toBe(2)
  })

  test('plain subagents are never capped', async ($, on) => {
    const w = fresh()
    engine(on, w)
    const results = await spawnSix($, 0, false)
    expect(results.every(r => r.deny === undefined)).toBe(true)
    expect(w.spawnCalls).toBe(6)
  })

  test('sequential spawns after a teammate finishes are allowed again', async ($, on) => {
    const w = fresh()
    engine(on, w)
    for (let i = 0; i < 3; i++) await $.agent.spawn(spawnInput(i))
    expect((await $.agent.spawn(spawnInput(3))).deny).toBeDefined()
    w.agents[0]!.status = 'completed'
    expect((await $.agent.spawn(spawnInput(4))).deny).toBeUndefined()
    expect(live(w)).toBe(3)
  })

  test('fails closed when the roster cannot be read', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { listFails: true })
    const r = await $.agent.spawn(spawnInput(0))
    expect(String(r.deny)).toMatch(/^TEAM_GUARD_FAILED:/)
    expect(w.spawnCalls).toBe(0)
  })

  test('the same roster failure never blocks a plain subagent', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { listFails: true })
    const r = await $.agent.spawn(spawnInput(0, false))
    expect(r.deny).toBeUndefined()
    expect(w.spawnCalls).toBe(1)
  })
})

describe('teammate cap (configured)', () => {
  test('maxWorkers 5: 6 concurrent spawns start 5', { options: { maxWorkers: 5 } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await spawnSix($)
    expect(w.started).toBe(5)
    expect(w.peak).toBeLessThanOrEqual(5)
  })

  test('maxWorkers 1: serialises to one teammate', { options: { maxWorkers: 1 } }, async ($, on) => {
    const w = fresh()
    engine(on, w)
    await spawnSix($)
    expect(w.started).toBe(1)
  })
})

describe('race stress', () => {
  // Varying startup latency per spawn reorders when each reaches the roster.
  for (const [label, delay] of [
    ['instant', () => 0],
    ['slow first', (n: number) => (n === 1 ? 40 : 1)],
    ['slow last', (n: number) => (n >= 3 ? 40 : 1)],
    ['alternating', (n: number) => (n % 2 ? 25 : 2)],
    ['pseudo-random', (n: number) => (n * 7919) % 31],
  ] as const) {
    test(`6 concurrent, ${label}: never above cap, never below cap`, async ($, on) => {
      const w = fresh()
      engine(on, w, delay)
      const results = await spawnSix($)
      expect(w.peak).toBeLessThanOrEqual(3)
      expect(w.started).toBe(3)
      expect(results.filter(r => r.deny !== undefined).length).toBe(3)
    })
  }
})

describe('double-count window', () => {
  // Teammate visible in the roster for a while before next() resolves: the
  // cap may count it twice. The hard limit must still hold.
  for (const late of [5, 50]) {
    test(`roster-before-return ${late} ticks: peak never above cap`, async ($, on) => {
      const w = fresh()
      engine(on, w, n => n * 3, { lateReturn: late })
      await spawnSix($)
      expect(w.peak).toBeLessThanOrEqual(3)
    })
  }
})

describe('roster lags behind an accepted spawn', () => {
  const seq = async ($: any, from: number, n: number) => {
    const out = []
    for (let i = 0; i < n; i++) out.push(await $.agent.spawn(spawnInput(from + i)))
    return out
  }

  test('a teammate the roster has not listed yet still holds its slot', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { rosterLag: 50 })
    await seq($, 0, 3)
    const r = await $.agent.spawn(spawnInput(3))
    expect(String(r.deny)).toMatch(/^TEAM_CAPACITY_REACHED: live=3 starting=0 max=3\./)
    expect(w.started).toBe(3)
    expect(w.peak).toBeLessThanOrEqual(3)
  })

  for (const lag of [1, 2, 3, 7]) {
    test(`roster lags ${lag} list calls: sequential spawns never pass the cap`, async ($, on) => {
      const w = fresh()
      engine(on, w, undefined, { rosterLag: lag })
      const results = await seq($, 0, 6)
      expect(results.filter(r => r.deny === undefined).length).toBe(3)
      expect(w.peak).toBeLessThanOrEqual(3)
    })
  }

  test('once listed, the roster governs: a teammate listed as completed frees its slot', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { rosterLag: 50 })
    await seq($, 0, 3)
    w.agents[0]!.status = 'completed'
    // Finished but not listed yet: the slot is held.
    expect((await $.agent.spawn(spawnInput(3))).deny).toBeDefined()
    // The roster lists it, as completed: the slot is free.
    w.lag.delete(w.agents[0]!.teammateId as string)
    expect((await $.agent.spawn(spawnInput(4))).deny).toBeUndefined()
    expect((await $.agent.spawn(spawnInput(5))).deny).toBeDefined()
  })

  test('never listed within 10 s: the slot is released', async ($, on) => {
    const w = fresh()
    const clock = engine(on, w, undefined, { rosterLag: Number.POSITIVE_INFINITY })
    await seq($, 0, 3)
    expect((await $.agent.spawn(spawnInput(3))).deny).toBeDefined()
    await clock.advance(9_000)
    expect((await $.agent.spawn(spawnInput(3))).deny).toBeDefined()
    await clock.advance(1_000)
    expect((await $.agent.spawn(spawnInput(4))).deny).toBeUndefined()
  })

  for (const [label, delay] of [
    ['instant', () => 0],
    ['slow first', (n: number) => (n === 1 ? 40 : 1)],
    ['pseudo-random', (n: number) => (n * 7919) % 31],
  ] as const) {
    test(`6 concurrent with a lagging roster, ${label}: exactly 3 start`, async ($, on) => {
      const w = fresh()
      engine(on, w, delay, { rosterLag: 12 })
      await spawnSix($)
      expect(w.started).toBe(3)
      expect(w.peak).toBeLessThanOrEqual(3)
    })
  }

  test('a spawn that is refused leaves nothing pending', async ($, on) => {
    const w = fresh()
    engine(on, w, undefined, { rosterLag: 50 })
    await seq($, 0, 3)
    await seq($, 3, 3)
    w.agents.forEach(a => (a.status = 'completed'))
    w.lag.clear()
    expect((await seq($, 6, 3)).every(r => r.deny === undefined)).toBe(true)
  })
})

describe('early reservation', () => {
  // Every roster read answers after the same number of microtasks, so all six spawns read
  // live=0 at the same moment and resume in call order. Each reserves before its read, so
  // the first to check sees all six reservations (starting=5), the next five, and so on;
  // the first three are refused and the last three start. A reservation made after the
  // read would let the first three start and refuse the rest, with starting=3,4,5.
  for (const listDelay of [0, 1, 3, 10]) {
    for (const spawnDelay of [0, 3, 20]) {
      test(`6 concurrent, roster answers after ${listDelay} ticks, spawn takes ${spawnDelay}: each sees the others' reservations`, async ($, on) => {
        const w = fresh()
        engine(on, w, () => spawnDelay, { listDelay })
        const results = await spawnSix($)
        expect(w.started).toBe(3)
        expect(w.peak).toBeLessThanOrEqual(3)
        expect(results.map(r => r.deny !== undefined)).toEqual([true, true, true, false, false, false])
        expect(results.slice(0, 3).map(r => String(r.deny))).toEqual([
          expect.stringMatching(/^TEAM_CAPACITY_REACHED: live=0 starting=5 max=3\./),
          expect.stringMatching(/^TEAM_CAPACITY_REACHED: live=0 starting=4 max=3\./),
          expect.stringMatching(/^TEAM_CAPACITY_REACHED: live=0 starting=3 max=3\./),
        ])
      })
    }
  }
})

describe('a refusal names who is not working', () => {
  test('idle and waiting teammates are listed so the lead can free a slot', async ($, on) => {
    const w = fresh()
    engine(on, w)
    await $.session.start({ cwd: '/w', surface: null, isInteractive: false })
    for (let i = 0; i < 3; i++) await $.agent.spawn(spawnInput(i))
    w.agents[0]!.status = 'idle'
    w.agents[1]!.status = 'waiting'
    const r = await $.agent.spawn(spawnInput(9))
    expect(String(r.deny)).toMatch(/Not working now: .+ \(idle\), .+ \(waiting\); reuse an idle one, or send a shutdown_request/)
  })
})
