import { expect, it } from 'vitest'
import { Simulation, seededRandom } from '../src/game/simulation'
import { SKILLS, computePlayerStats, getNodeCost, purchaseSkill } from '../src/game/skills'
import { defaultSave } from '../src/game/storage'
import type { Levels } from '../src/game/types'

// A novice sweeps across the field with a two-second charge/release rhythm.
// Visible comets become the priority after the player learns the ecology branch.
function play(levels: Levels, seed: number, cores = 0) {
  const s = new Simulation(computePlayerStats(levels), 1280, 720, seededRandom(seed), cores)
  for (let frame = 0; s.phase !== 'done'; frame++) {
    const a = frame / 60
    const comet = s.crystals.find(c => c.type === 'comet')
    if (comet) s.setPointer(comet.x, comet.y)
    else s.setPointer(640 + Math.sin(a * .55) * 450, 360 + Math.sin(a * .88) * 220)
    if (frame % 120 === 0) s.setCharging(true)
    if (frame % 120 === 100 || (comet && frame % 32 === 25)) s.setCharging(false)
    if (comet && frame % 32 === 0) s.setCharging(true)
    s.update(1 / 60)
    s.drainEvents()
  }
  return s.summary()
}
it('makes the first session pay for two or more immediately available upgrades', () => {
  for (const seed of [5, 27, 42, 74]) {
    const result = play({ core_wake: 1 }, seed)
    console.info('Starter harvest', seed, result.dust)
    expect(result.duration).toBeCloseTo(20)
    expect(result.dust).toBeGreaterThanOrEqual(40)
    expect(result.dust).toBeLessThan(900)
  }
})
it('scales advanced builds substantially while preserving finite run totals', () => {
  const full = Object.fromEntries(SKILLS.map(node => [node.id, node.maxLevel]))
  const initial = play({ core_wake: 1 }, 42), late = play(full, 42, 12)
  console.info('Late harvest', late)
  expect(late.dust).toBeGreaterThan(initial.dust * 15)
  expect(late.cores).toBeGreaterThan(0)
  expect(Object.values(late).every(Number.isFinite)).toBe(true)
})
it.each([7, 42, 91])('paces broad exploration with earned comet cores (seed %i)', seed => {
  const save = defaultSave()
  let activeSeconds = 0, runs = 0
  // Spend on two starter upgrades, then up to four affordable upgrades per visit.
  // Once a capstone path opens, the pilot banks currency for the ending.
  while (!save.endless && runs < 40) {
    const result = play(save.levels, seed + runs, save.cores)
    save.dust += result.dust; save.cores += result.cores
    activeSeconds += result.duration; runs++
    const ending = SKILLS.find(n => n.id === 'capstone_big_crunch')!
    if (ending.parents.some(id => save.levels[id])) {
      purchaseSkill(save, ending.id)
      continue
    }
    for (let i = 0; i < (runs === 1 ? 2 : 4); i++) {
      const cheapest = SKILLS.filter(n => n !== ending)
        .sort((a, b) => getNodeCost(a, save.levels[a.id] ?? 0).dust - getNodeCost(b, save.levels[b.id] ?? 0).dust)
      if (!cheapest.some(n => purchaseSkill(save, n.id))) break
    }
  }
  const secondsWithChart = activeSeconds + runs * 10
  console.info('Campaign pilot', { seed, runs, activeSeconds: Math.round(activeSeconds), secondsWithChart: Math.round(secondsWithChart) })
  expect(save.endless).toBe(true)
  expect(secondsWithChart).toBeGreaterThanOrEqual(600)
  expect(secondsWithChart).toBeLessThanOrEqual(900)
})
