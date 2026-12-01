import { expect, it } from 'vitest'
import { Simulation, seededRandom } from '../src/game/simulation'
import { SKILLS, computePlayerStats, getNodeCost, isUnlocked, purchaseSkill } from '../src/game/skills'
import { defaultSave } from '../src/game/storage'
import type { Levels } from '../src/game/types'

// A novice sweeps across the field with a two-second charge/release rhythm.
// Visible comets become the priority after the player learns the ecology branch.
function play(levels: Levels, seed: number, cores = 0, runNumber = 1) {
  const s = new Simulation(computePlayerStats(levels), 1280, 720, seededRandom(seed), cores, 0, runNumber)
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
  const summary = s.summary()
  const observed = s.observations
  expect(Object.values(observed.killsByType).reduce((a, b) => a + b, 0)).toBe(summary.kills)
  expect(observed.maxRedChain).toBeLessThanOrEqual(observed.killsByType.volatile)
  expect(observed.anomaly === null).toBe(runNumber < 3)
  return summary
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
    const result = play(save.levels, seed + runs, save.cores, runs + 1)
    save.dust += result.dust; save.cores += result.cores
    activeSeconds += result.duration; runs++
    const ending = SKILLS.find(n => n.id === 'capstone_big_crunch')!
    if (isUnlocked(ending, save.levels)) {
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
  expect(secondsWithChart).toBeGreaterThanOrEqual(660)
  expect(secondsWithChart).toBeLessThanOrEqual(960)
})

it.each([7, 42, 91])('measures a focused ecology and gravity rush with earned currency (seed %i)', seed => {
  const save = defaultSave()
  const route = ['eco_time', 'eco_density', 'eco_volatile', 'eco_gold', 'eco_comet', 'core_wake',
    'auto_magnet', 'auto_drone', 'eco_chain_feast', 'grav_horizon', 'grav_vortex', 'grav_well_mult',
    'grav_auto_nova', 'grav_aftershock', 'grav_binary', 'capstone_big_crunch']
  let runs = 0, active = 0
  while (!save.endless && runs < 40) {
    const result = play(save.levels, seed + runs, save.cores, runs + 1)
    save.cores += result.cores; save.dust += result.dust
    runs++; active += result.duration
    for (const id of route) {
      if ((save.levels[id] ?? 0) < (id === 'core_wake' ? 2 : 1)) purchaseSkill(save, id)
    }
  }
  console.info('Ecology rush', { seed, runs, active: Math.round(active), secondsWithChart: Math.round(active + runs * 10) })
  expect(save.endless).toBe(true)
  expect(save.levels.eco_chain_feast).toBe(1)
  expect(save.levels.grav_binary).toBe(1)
})
