import { expect, it } from 'vitest'
import { catalystPreview, flightAdvice, nextCometNode, noteCoreMilestone } from '../src/game/coreProgress'
import { SKILLS, purchaseSkill } from '../src/game/skills'
import { defaultSave, decodeSave } from '../src/game/storage'

it('locates only the next revealed, researchable comet prerequisite', () => {
  const save=defaultSave()
  save.dust=10000
  for (const id of ['eco_time','eco_density','eco_volatile','eco_gold','eco_comet']) {
    expect(nextCometNode(save.levels)?.id).toBe(id)
    expect(purchaseSkill(save,id)).toBe(true)
  }
  expect(nextCometNode(save.levels)).toBeUndefined()
  expect(Object.keys(flightAdvice).sort()).toEqual(SKILLS.map(n=>n.id).sort())
})

it('calculates the actual held-core bonus on both sides of a purchase, including catalyst upgrades', () => {
  const save=defaultSave()
  Object.assign(save,{cores:8,levels:{core_wake:1,auto_dark_amp:1}})
  expect(catalystPreview(save,SKILLS.find(n=>n.id==='grav_aftershock')!)).toContain('+120% → +105%')
  // Level 2 costs ceil(2 × 2.2) = 5 cores. Three cores remain at 28% each.
  expect(catalystPreview(save,SKILLS.find(n=>n.id==='auto_dark_amp')!)).toContain('+120% → +84%')
})

it('retains only observed milestone numbers and charges once across a pending finale reload', () => {
  const save=defaultSave()
  Object.assign(save,{runs:9,cores:12,dust:6000,levels:{core_wake:1,grav_binary:1,eco_chain_feast:1}})
  expect(noteCoreMilestone(save,'costSeen',4)).toBe(true)
  expect(noteCoreMilestone(save,'costSeen',7)).toBe(false)
  expect(purchaseSkill(save,'capstone_big_crunch')).toBe(true)
  expect(save.endingExposure).toEqual({stage:'shutter',elapsed:0})
  const restored=decodeSave(JSON.stringify(save))!
  expect(restored.coreMilestones).toEqual({costSeen:4})
  expect(purchaseSkill(restored,'capstone_big_crunch')).toBe(false)
  expect(restored).toMatchObject({cores:0,dust:0,endless:true,endingExposure:{stage:'shutter'}})
  const old=decodeSave(JSON.stringify({version:2,endless:true,runs:9,cores:1}))!
  expect(old.coreMilestones).toEqual({})
  expect(old.endingExposure).toBeUndefined()
})
