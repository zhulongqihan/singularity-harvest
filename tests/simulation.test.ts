import { expect, it } from 'vitest'
import { Simulation, seededRandom } from '../src/game/simulation'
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
it('charges for three fixed ticks before applying area damage and nonlinear loot', () => {
  const s = field()
  for (let i = 0; i < 5; i++) s.spawnCrystal('cyan', s.x + i * 10, s.y)
  s.collapse(); frames(s, 2); expect(s.kills).toBe(0)
  frames(s, 1)
  const expectedCombo = 1 + .18 * 5 ** 1.35
  expect(s.kills).toBe(5); expect(s.lastCombo).toBeCloseTo(expectedCombo, 9)
  expect(s.hitstop).toBeGreaterThanOrEqual(.025)
  frames(s, 155)
  expect(s.dust).toBe(5 * Math.round(4 * expectedCombo))
})
it('propagates delayed secondary blasts between adjacent red nuclei', () => {
  const s = field({ core_wake: 3, eco_volatile: 1 })
  s.spawnCrystal('volatile', s.x + 95, s.y)
  s.spawnCrystal('volatile', s.x + 235, s.y)
  s.spawnCrystal('cyan', s.x + 380, s.y)
  s.collapse(); frames(s, 3); expect(s.kills).toBe(1)
  frames(s, 4); expect(s.kills).toBe(1)
  frames(s, 1); expect(s.kills).toBe(2)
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
  s.collapse(); frames(s, 3)
  expect(s.orbs).toHaveLength(140)
  expect(s.particles.length).toBeLessThanOrEqual(450)
  expect(s.orbs.reduce((total, o) => total + o.dust, 0)).toBe(180 * Math.round(22 * s.lastCombo))
})
it('retains charging through an automatic collapse and supports linked late-game weapons', () => {
  const s = field({ grav_auto_nova: 3, grav_binary: 2, grav_aftershock: 1, wpn_supernova: 2,
    wpn_shrapnel: 1, wpn_lightning: 1, wpn_double_ring: 1, auto_drone: 1 })
  for (let i = 0; i < 12; i++) s.spawnCrystal('cyan', s.x + i * 2, s.y)
  s.setCharging(true); frames(s, 7)
  expect(s.charging).toBe(true)
  expect(s.kills).toBeGreaterThanOrEqual(8)
  expect(s.wells).toHaveLength(1); expect(s.binaries).toHaveLength(2)
  expect(s.satellites).toHaveLength(1); expect(s.projectiles).toHaveLength(4)
  expect(s.arcs.filter(a => a.beam)).toHaveLength(8)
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
  s.collapse(); frames(s, 3)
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
  expect(angle() - initial).toBeCloseTo(.35, 6)
  expect(outside.hp).toBe(outside.maxHp)
})
