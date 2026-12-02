import { expect, it } from 'vitest'
import { Simulation, seededRandom, comboFor, overdriveBonuses } from '../src/game/simulation'
import { SKILLS, computePlayerStats } from '../src/game/skills'
const frames = (sim: Simulation, count: number) => {
  for (let i = 0; i < count; i++) sim.update(1 / 60)
}
function field(levels: Record<string, number> = {}) {
  const sim = new Simulation(computePlayerStats({ core_wake: 1, ...levels }), 1280, 720, seededRandom(13))
  sim.crystals = []
  return sim
}

it('converges toward an orbit while imparting clockwise angular momentum', () => {
  const s = field(), c = s.spawnCrystal('cyan', s.x + 106, s.y)!
  c.vx = 0; c.vy = 0
  s.setCharging(true); frames(s, 10)
  expect(c.x).toBeLessThan(s.x + 106); expect(c.y).toBeGreaterThan(s.y)
  frames(s, 130)
  expect(Math.hypot(c.x - s.x, c.y - s.y)).toBeCloseTo(34 + (c.id % 5) * 6, -1)
})
it('charges for 140 ms before applying area damage and nonlinear loot', () => {
  const s = field()
  for (let i = 0; i < 5; i++) s.spawnCrystal('cyan', s.x + i * 10, s.y)
  s.collapse(); frames(s, 8); expect(s.kills).toBe(0)
  frames(s, 1)
  const expectedCombo = 1 + .18 * 5 ** 1.35
  expect(s.kills).toBe(5); expect(s.lastCombo).toBeCloseTo(expectedCombo, 9)
  expect(s.hitstop).toBeGreaterThanOrEqual(.025)
  frames(s, 155)
  expect(s.dust).toBe(5 * Math.round(4 * expectedCombo))
})
it('records the frozen orbit only after the collapse lands', () => {
  const s = field()
  for (let i=0;i<12;i++) s.spawnCrystal('cyan',s.x+i,s.y)
  s.setCharging(true)
  frames(s,2)
  expect(s.effectiveCaptured).toBe(12)
  s.cancelCharge()
  frames(s,12)
  expect(s.collapseCount).toBe(0)
  expect(s.observations.maxCaptured).toBe(0)
  s.setCharging(true)
  s.setCharging(false)
  s.pause()
  s.resume()
  frames(s,12)
  expect(s.observations.maxCaptured).toBe(0)
  s.collapse()
  s.crystals.length=0
  frames(s,12)
  expect(s.observations.maxCaptured).toBe(12)
  expect(s.drainEvents().filter(e=>e.type==='collapse')).toEqual([{type:'collapse', value:12, manual:true}])
})
it('propagates delayed secondary blasts between adjacent red nuclei', () => {
  const s = field({ core_wake: 3, eco_volatile: 1 })
  s.spawnCrystal('volatile', s.x + 95, s.y)
  s.spawnCrystal('volatile', s.x + 208, s.y)
  s.spawnCrystal('cyan', s.x + 359, s.y)
  s.collapse(); frames(s, 9); expect(s.kills).toBe(1)
  frames(s, 4); expect(s.kills).toBe(1)
  frames(s, 1); expect(s.kills).toBe(2)
  expect(s.shockwaves.find(w => w.kind === 'volatile')?.maxLife).toBe(.62)
  frames(s, 5); expect(s.kills).toBe(3)
})
it('warns before the first comet enters and awards its cores on collection', () => {
  const s = field({ eco_comet: 1, core_wake: 5 })
  frames(s, 984)
  expect(s.warnings.length).toBe(1)
  expect(s.crystals.some(c => c.type === 'comet')).toBe(false)
  frames(s, 38)
  const comet = s.crystals.find(c => c.type === 'comet')!
  expect(comet).toBeDefined()
  comet.x = s.x + 10; comet.y = s.y; comet.vx = 0; comet.vy = 0
  for (let i = 0; i < 4; i++) s.spawnCrystal('cyan', s.x + i * 6, s.y)
  s.collapse(); frames(s, 155)
  expect(s.cores).toBeGreaterThanOrEqual(1); expect(s.cores).toBeLessThanOrEqual(3)
})
it('settles remaining loot exactly once through the 450 ms outro', () => {
  const s = field()
  frames(s, 1199)
  s.orbs.push({ x: 1100, y: 620, vx: 0, vy: 0, dust: 321, cores: 3, age: 0, color: '#fff' })
  s.update(1 / 60); expect(s.phase).toBe('settling')
  frames(s, 26); expect(s.phase).toBe('settling')
  frames(s, 1); expect(s.phase).toBe('done')
  frames(s, 20); expect(s.summary()).toMatchObject({ duration: 20, dust: 321, cores: 3 })
  expect(s.drainEvents().filter(e => e.type === 'end')).toHaveLength(1)
})
it('merges overflow loot without losing dust and preserves effect caps', () => {
  const s = field({ eco_gold: 4, core_wake: 5 })
  for (let i = 0; i < 185; i++) s.spawnCrystal('gold', s.x + i % 35, s.y)
  expect(s.crystals).toHaveLength(180)
  s.collapse(); frames(s, 9)
  expect(s.orbs).toHaveLength(140)
  expect(s.particles.length).toBeLessThanOrEqual(450)
  expect(s.orbs.reduce((total, o) => total + o.dust, 0)).toBe(180 * Math.round(22 * s.lastCombo))
})
it('retains charging through an automatic collapse and supports linked late-game weapons', () => {
  const s = field({ grav_auto_nova: 3, grav_binary: 2, grav_aftershock: 1, wpn_supernova: 2,
    wpn_shrapnel: 1, wpn_lightning: 1, wpn_double_ring: 1, auto_drone: 1 })
  for (let i = 0; i < 12; i++) s.spawnCrystal('cyan', s.x + i * 2, s.y)
  s.setCharging(true); frames(s, 12)
  expect(s.charging).toBe(true)
  expect(s.kills).toBeGreaterThanOrEqual(8)
  expect(s.wells).toHaveLength(1); expect(s.binaries).toHaveLength(2)
  expect(s.satellites).toHaveLength(1); expect(s.projectiles).toHaveLength(4)
  expect(s.arcs.filter(a => a.beam)).toHaveLength(8)
  expect(s.arcs.find(a => a.beam)?.maxLife).toBe(.24)
  expect(s.arcs.find(a => !a.beam)?.maxLife).toBe(.14)
  frames(s, 18)
  expect(s.shockwaves.filter(w => w.color === '#FFD15C')).toHaveLength(1)
})
it('produces identical outcomes across rendering rates and clamps suspended frames', () => {
  const run = (hz: number) => {
    const s = field()
    s.spawnCrystal('cyan', s.x + 10, s.y); s.setCharging(true)
    for (let i = 0; i < hz; i++) s.update(1 / hz)
    s.setCharging(false)
    for (let i = 0; i < 3 * hz; i++) s.update(1 / hz)
    return s.summary()
  }
  expect(run(30)).toEqual(run(60)); expect(run(60)).toEqual(run(120))
  const s = field(); s.update(1000); expect(s.elapsed).toBeCloseTo(.05)
})

it('preserves coordinates when a hidden viewport reports zero pixels', () => {
  const s = field()
  const c = s.spawnCrystal('cyan', 420, 260)!
  s.resize(0, 0); s.resize(640, 360)
  expect([s.x, s.y, c.x, c.y]).toEqual([320, 180, 210, 130])
})
it('clears targets destroyed by a release on the final playable frame', () => {
  const s = field()
  frames(s, 1199)
  s.crystals = []
  const c = s.spawnCrystal('cyan', s.x, s.y)!
  s.collapse(); frames(s, 1)
  expect(s.phase).toBe('settling')
  expect(s.crystals).not.toContain(c)
  frames(s, 27)
  expect(s.summary()).toMatchObject({ kills: 1, dust: 5 })
})
it('bounds overlapping gravity wells during a high-overdrive sweep', () => {
  const levels = Object.fromEntries(SKILLS.map(node => [node.id, node.maxLevel]))
  const s = new Simulation(computePlayerStats(levels), 1280, 720, seededRandom(1709), 100, 100)
  let maxSpeed = 0
  const peaks = [0, 0, 0, 0, 0]
  for (let f = 0; s.phase !== 'done'; f++) {
    const a = f / 60
    s.setPointer(640 + 600 * Math.sin(a * 2.35), 360 + 314 * Math.cos(a * 1.8))
    s.setCharging(f % 16 !== 0)
    s.update(1 / 60)
    const objects = [s.crystals, s.particles, s.projectiles, s.arcs, s.orbs]
    objects.forEach((pool, i) => { peaks[i] = Math.max(peaks[i], pool.length) })
    for (const c of s.crystals) maxSpeed = Math.max(maxSpeed, Math.hypot(c.vx, c.vy))
    s.drainEvents()
  }
  const limits = [180, 450, 120, 40, 140]
  peaks.forEach((peak, i) => expect(peak).toBeLessThanOrEqual(limits[i]))
  expect(maxSpeed).toBeLessThanOrEqual(2400.000001)
})

it('rotates nova beam endpoints and cuts only the sector each beam traverses', () => {
  const s = field({ wpn_supernova: 1 })
  for (let i = 0; i < 8; i++) s.spawnCrystal('cyan', s.x + i * 4, s.y)
  s.collapse(); frames(s, 9)
  const beam = s.arcs.find(a => a.beam)!
  const angle = () => Math.atan2(beam.to.y - beam.from.y, beam.to.x - beam.from.x)
  const initial = angle()
  const target = (offset: number) => {
    const c = s.spawnCrystal('gold', s.x + Math.cos(initial + offset) * 450, s.y + Math.sin(initial + offset) * 450)!
    c.vx = 0; c.vy = 0
    return c
  }
  const inside = target(.19), outside = target(.58)
  frames(s, 1)
  expect(inside.hp).toBe(inside.maxHp)
  frames(s, 11)
  expect(angle() - initial).toBeCloseTo(.25, 6)
  expect(inside.hp).toBeLessThanOrEqual(0)
  expect(outside.hp).toBe(outside.maxHp)
  frames(s, 8)
  expect(s.arcs.some(a => a.beam)).toBe(false)
  expect(angle() - initial).toBeCloseTo(.30, 6)
  expect(outside.hp).toBe(outside.maxHp)
})

it('retains direct saw kills as effective captures at release, without increasing cutter DPS', () => {
  const s = field({ wpn_saw: 1 })
  const crystals = Array.from({ length: 5 }, (_, i) => s.spawnCrystal('cyan', s.x + 48 + i, s.y)!)
  s.setCharging(true); frames(s, 1)
  expect(crystals[0].hp).toBeCloseTo(10 - 8 / 60)
  for (const c of crystals) c.hp = .01
  frames(s, 1)
  const combo = comboFor(5, s.stats)
  expect(s.chargeSawKills).toBe(5)
  expect(s.capturedCount).toBe(0)
  expect(s.effectiveCaptured).toBe(5)
  expect(s.projectedCombo).toBeCloseTo(combo)
  expect(s.orbs.reduce((sum, o) => sum + o.dust, 0)).toBe(5 * Math.round(4 * combo))
  s.setCharging(false)
  expect(s.drainEvents().find(e => e.type === 'anticipation')?.value).toBeCloseTo(combo)
  frames(s, 4)
  expect(s.implosionProgress).toBeGreaterThan(.4); expect(s.implosionProgress).toBeLessThan(.5)
  frames(s, 5)
  expect(s.chargeSawKills).toBe(0); expect(s.collapseCount).toBe(1)
  expect(s.lastCombo).toBeCloseTo(combo)
  expect(s.shockwaves[0].maxRadius).toBeCloseTo(s.stats.captureRadius * (1.22 + .032 * 5))
  const label = s.texts.find(t => t.kind === 'combo')!
  expect(label.y).toBeCloseTo(s.y - 44); expect(label.maxLife).toBe(.65)
})
it('triggers automatic nova from the combined live and saw-cut count', () => {
  const s = field({ wpn_saw: 1, grav_auto_nova: 3 })
  s.setCharging(true)
  for (let i = 0; i < 7; i++) s.spawnCrystal('cyan', s.x + i, s.y)!.hp = .01
  frames(s, 1); expect(s.chargeSawKills).toBe(7)
  s.spawnCrystal('gold', s.x + 40, s.y)
  frames(s, 1); expect(s.effectiveCaptured).toBe(8)
  expect(s.implosion).toBeCloseTo(.14)
  frames(s, 9); expect(s.lastCombo).toBeCloseTo(comboFor(8, s.stats))
  expect(s.charging).toBe(true); expect(s.chargeSawKills).toBe(0)
})
it('merges nearby dust labels only within a tick and caps screen labels at sixteen', () => {
  const s = field({ core_wake: 5 })
  for (let i = 0; i < 12; i++) s.spawnCrystal('gold', s.x, s.y)
  s.collapse(); frames(s, 9)
  const dust = s.texts.filter(t => t.kind === 'dust')
  expect(dust).toHaveLength(1)
  expect(dust[0].value).toBe(s.orbs.reduce((sum, o) => sum + o.dust, 0))
  const other = field({ core_wake: 5, grav_horizon: 5 })
  for (let y = -180; y <= 180; y += 60) for (let x = -180; x <= 180; x += 60) {
    other.spawnCrystal('gold', other.x + x, other.y + y)
  }
  other.collapse(); frames(other, 9)
  expect(other.texts.length).toBe(16)
  expect(other.texts.some(t => t.kind === 'combo')).toBe(true)
})
it('introduces roaming gold from run two and guarantees its timed entry without a mine', () => {
  const st = computePlayerStats({ core_wake: 1 })
  const first = new Simulation(st, 1280, 720, () => .034, 0, 0, 1)
  const second = new Simulation(st, 1280, 720, () => .034, 0, 0, 2)
  expect(first.crystals.some(c => c.type === 'gold')).toBe(false)
  expect(second.crystals.every(c => c.type === 'gold')).toBe(true)
  const guarantee = new Simulation(st, 1280, 720, () => .8, 0, 0, 2)
  frames(guarantee, 8 * 60 - 1)
  expect(guarantee.crystals.some(c => c.type === 'gold')).toBe(false)
  frames(guarantee, 6 * 60 + 1)
  expect(guarantee.crystals.filter(c => c.type === 'gold')).toHaveLength(1)
  const ordinary = new Simulation(computePlayerStats({ eco_gold: 1 }), 1280, 720, () => .08, 0, 0, 1)
  expect(ordinary.crystals.every(c => c.type === 'gold')).toBe(true)
})
it('collects into the current HUD anchor and exposes tier bonuses', () => {
  const s = field()
  s.setCollectTarget(960, 75)
  s.orbs.push({ x: 960, y: 75, age: 1, cores: 1, dust: 25, vx: 0, vy: 0, color: '#fff' })
  frames(s, 1); expect(s.orbs).toHaveLength(0); expect(s.dust).toBe(25)
  expect(overdriveBonuses(3).hpMultiplier).toBeCloseTo(1.42)
  expect(overdriveBonuses(3).dustMultiplier).toBeCloseTo(1.36)
})

it('does not count lightning-assisted kills as direct cutter kills', () => {
  const s = field({ core_wake: 5, wpn_saw: 1, wpn_lightning: 1 })
  s.spawnCrystal('cyan', s.x + 24, s.y)!.hp = .01
  s.spawnCrystal('cyan', s.x + 40, s.y)
  s.spawnCrystal('cyan', s.x + 60, s.y)
  s.setCharging(true); frames(s, 1)
  expect(s.kills).toBe(3); expect(s.chargeSawKills).toBe(1)
  expect(s.effectiveCaptured).toBe(1)
})

function anomalyRun(roll: number, run: number, levels: Record<string, number> = {}) {
  return new Simulation(computePlayerStats({ core_wake: 1, ...levels }), 1280, 720, () => roll, 0, 0, run)
}
it('schedules one eligible anomaly in the middle of the third and subsequent exposures', () => {
  for (const run of [1, 2, 3, 4]) {
    const s = anomalyRun(.8, run)
    let start = 0, end = 0, starts = 0
    while (s.phase !== 'done') {
      s.update(1 / 60)
      for (const e of s.drainEvents()) {
        if (e.type === 'anomalyStart') {
          starts++; start = s.elapsed
          expect(e.anomaly).toBe('focus')
          expect(s.remaining / s.stats.duration).toBeGreaterThanOrEqual(.55 - 1 / 1200)
          expect(s.remaining / s.stats.duration).toBeLessThanOrEqual(.65)
        }
        if (e.type === 'anomalyEnd') end = s.elapsed
      }
    }
    expect(starts).toBe(run < 3 ? 0 : 1)
    if (run >= 3) expect(end - start).toBeCloseTo(5.5, 6)
    expect(s.observations.anomaly).toBe(run < 3 ? null : 'focus')
  }
})
it('rewinds peripheral debris toward the center and doubles replacement spawning', () => {
  const active = anomalyRun(.1, 3), baseline = anomalyRun(.1, 1)
  while (!active.anomaly) { frames(active, 1); frames(baseline, 1) }
  expect(active.anomaly.kind).toBe('rewind')
  for (const s of [active, baseline]) {
    s.crystals.length = 0
    const c = s.spawnCrystal('cyan', 50, 50)!
    c.vx = c.vy = 0
  }
  frames(active, 140); frames(baseline, 140)
  expect(active.crystals[0].x).toBeGreaterThan(baseline.crystals[0].x + 10)
  expect(active.crystals.length).toBeGreaterThanOrEqual(baseline.crystals.length + 2)
})
it('locks a moving focus bonus at shutter release even if the field expires during windup', () => {
  const s = anomalyRun(.8, 3)
  while (!s.anomaly) frames(s, 1)
  const start = { x: s.anomaly.x, y: s.anomaly.y }
  while (s.anomaly!.remaining > .07) {
    s.setPointer(s.anomaly!.x, s.anomaly!.y); frames(s, 1)
  }
  expect(Math.hypot(start.x - s.anomaly!.x, start.y - s.anomaly!.y)).toBeGreaterThan(10)
  expect(s.inFocus).toBe(true)
  s.crystals.length = 0; s.spawnCrystal('cyan', s.x, s.y)
  s.collapse()
  const expected = comboFor(1, s.stats) * 1.5
  expect(s.projectedCombo).toBeCloseTo(expected)
  s.setPointer(10, 10); frames(s, 9)
  expect(s.anomaly).toBe(null); expect(s.lastCombo).toBeCloseTo(expected)
  expect(s.drainEvents().filter(e => e.type === 'focusedCollapse')).toHaveLength(1)
  expect(s.shockwaves.some(w => w.kind === 'focused')).toBe(true)
})
it('offers light leaks only after red or gold unlock and raises their spawn weights temporarily', () => {
  let roll = .95
  const s = new Simulation(computePlayerStats({ eco_volatile: 1, eco_gold: 1 }), 1280, 720, () => roll, 0, 0, 3)
  while (!s.anomaly) frames(s, 1)
  expect(s.anomaly.kind).toBe('leak')
  s.crystals.length = 0; roll = .14
  expect(s.spawnCrystal()?.type).toBe('volatile')
  roll = .30; expect(s.spawnCrystal()?.type).toBe('gold')
  while (s.anomaly) frames(s, 1)
  s.crystals.length = 0; roll = .14
  expect(s.spawnCrystal()?.type).toBe('gold')
  roll = .30; expect(s.spawnCrystal()?.type).toBe('cyan')
})
it('freezes every simulation clock, discards a primed collapse and resumes without latent input', () => {
  const s = anomalyRun(.7, 3)
  while (!s.anomaly) frames(s, 1)
  s.setCharging(true); frames(s, 6); s.setCharging(false); frames(s, 1)
  expect(s.implosion).toBeGreaterThan(0)
  s.pause(); expect(s.implosion).toBe(0)
  const snapshot = JSON.stringify([s.elapsed, s.anomaly, s.crystals, s.orbs, s.warnings, s.x, s.y, s.target])
  s.setPointer(4, 20); s.collapse(); s.setCharging(true); frames(s, 200)
  expect(JSON.stringify([s.elapsed, s.anomaly, s.crystals, s.orbs, s.warnings, s.x, s.y, s.target])).toBe(snapshot)
  s.resume(); frames(s, 15)
  expect(s.collapseCount).toBe(0); expect(s.charging).toBe(false)
  expect(s.elapsed).toBeGreaterThan(8)
})
it('early extraction credits uncollected dust and cores once and discards pending damage', () => {
  const s = field()
  s.spawnCrystal('cyan', s.x, s.y)
  s.orbs.push({ x: 1100, y: 600, vx: 0, vy: 0, age: 0, dust: 42, cores: 2, color: '#fff' })
  s.collapse(); s.pause(); s.endEarly(); s.endEarly(); frames(s, 45)
  expect(s.phase).toBe('done'); expect(s.endedEarly).toBe(true)
  expect(s.summary()).toMatchObject({ dust: 42, cores: 2, kills: 0, duration: 0 })
  expect(s.orbs).toHaveLength(0); expect(s.drainEvents().filter(e => e.type === 'end')).toHaveLength(1)
})
it('counts only connected volatile kills in a chain and tracks crystal species independently', () => {
  const s = field({ core_wake: 5, eco_volatile: 1, eco_comet: 1 })
  // Left and right root blasts are independent; only the right blast has descendants.
  for (const offset of [-185, 185, 322, 465]) s.spawnCrystal('volatile', s.x + offset, s.y)
  s.spawnCrystal('cyan', s.x, s.y); s.spawnCrystal('comet', s.x + 5, s.y)
  s.spawnCrystal('gold', s.x + 9, s.y)
  s.collapse(); frames(s, 26)
  expect(s.observations.killsByType).toEqual({ cyan: 1, volatile: 4, comet: 1, gold: 1 })
  expect(s.observations.maxRedChain).toBe(3)
  expect(s.observations.maxCaptured).toBeGreaterThanOrEqual(3)
})
it('resumes a frozen chain at the same point and ignores early extraction after a full finish', () => {
  const s = field({ core_wake: 3, eco_volatile: 1 })
  s.spawnCrystal('volatile', s.x + 95, s.y); s.spawnCrystal('volatile', s.x + 208, s.y)
  s.collapse(); frames(s, 9)
  s.pause(); frames(s, 150)
  expect(s.observations.maxRedChain).toBe(1)
  s.resume(); frames(s, 5)
  expect(s.observations.maxRedChain).toBe(2)
  frames(s, 1300); expect(s.phase).toBe('done')
  s.endEarly(); expect(s.endedEarly).toBe(false)
})
