import { describe, expect, it, vi, afterEach } from 'vitest'
import { SKILLS, computePlayerStats, getNodeCost, getVisibleNodes, isUnlocked, purchaseSkill } from '../src/game/skills'
import { defaultSave, loadSave, resetSave, writeSave } from '../src/game/storage'

describe('skill chart', () => {
  it('connects 24 unique, acyclic nodes to the starting core', () => {
    expect(SKILLS).toHaveLength(24)
    const nodes = new Map(SKILLS.map(n => [n.id, n]))
    expect(nodes.size).toBe(24)
    function walk(id: string, ancestors: string[]): void {
      expect(ancestors).not.toContain(id)
      const node = nodes.get(id)!
      expect(node).toBeDefined()
      if (!node.parents.length) expect(id).toBe('core_wake')
      for (const parent of node.parents) walk(parent, [...ancestors, id])
    }
    for (const node of SKILLS) walk(node.id, [])
  })
  it('charges strictly increasing dust prices at every purchasable level', () => {
    for (const node of SKILLS) {
      expect(getNodeCost(node, 0)).toEqual({ dust: node.baseDust, cores: node.baseCores })
      for (let level = 1; level < node.maxLevel; level++) {
        expect(getNodeCost(node, level).dust).toBeGreaterThan(getNodeCost(node, level - 1).dust)
        expect(getNodeCost(node, level).cores).toBeGreaterThanOrEqual(getNodeCost(node, level - 1).cores)
      }
    }
  })
  it('stacks capture, duration, orbit and independent economy sources', () => {
    const stats = computePlayerStats({ core_wake: 3, grav_horizon: 2, grav_vortex: 2, eco_time: 5, eco_density: 2, auto_magnet: 3 })
    expect(computePlayerStats({}).captureRadius).toBe(125)
    expect(stats.captureRadius).toBe(125 + 24 + 36)
    expect(stats.duration).toBe(40)
    expect(stats.swirl).toBe(1.5)
    expect(stats.comboCoefficient).toBeCloseTo(.24)
    expect(stats.dustMultiplier).toBeCloseTo(1.30 * 1.36)
  })
  it('reveals only the adjacent frontier and requires both binary prerequisites', () => {
    expect(getVisibleNodes(defaultSave().levels)).toHaveLength(5)
    const binary = SKILLS.find(n => n.id === 'grav_binary')!
    expect(getVisibleNodes({ grav_auto_nova: 1 })).toContain(binary)
    expect(isUnlocked(binary, { grav_auto_nova: 1 })).toBe(false)
    expect(isUnlocked(binary, { grav_auto_nova: 1, grav_aftershock: 1 })).toBe(true)
  })
  it('deducts currencies once and rejects unaffordable or maximized purchases', () => {
    const save = defaultSave()
    save.dust = 20
    expect(purchaseSkill(save, 'grav_horizon')).toBe(true)
    expect(save.dust).toBe(0)
    expect(purchaseSkill(save, 'grav_horizon')).toBe(false)
    expect(save.levels.grav_horizon).toBe(1)
  })
  it('requires any two distinct top branches plus 6,000 dust and 12 cores for the finale', () => {
    const ending = SKILLS.find(n => n.id === 'capstone_big_crunch')!
    expect(getNodeCost(ending, 0)).toEqual({dust:6000,cores:12})
    for (const first of ending.parents) {
      const save = defaultSave()
      save.dust = 6000
      save.cores = 12
      save.levels[first] = 2
      expect(isUnlocked(ending,save.levels)).toBe(false)
      expect(purchaseSkill(save,ending.id)).toBe(false)
      for (const second of ending.parents.filter(id=>id!==first)) {
        const pair = {...save, levels:{...save.levels,[second]:1}}
        expect(isUnlocked(ending,pair.levels)).toBe(true)
        expect(purchaseSkill({...pair,dust:5999},ending.id)).toBe(false)
        expect(purchaseSkill({...pair,cores:11},ending.id)).toBe(false)
        expect(purchaseSkill(pair,ending.id)).toBe(true)
        expect(pair).toMatchObject({dust:0,cores:0,endless:true})
        expect(purchaseSkill({...pair,dust:6000,cores:12},ending.id)).toBe(false)
      }
    }
  })
})

describe('versioned storage', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('keeps the M1 ending and resources without inventing a prior run record', () => {
    const legacy={version:1,runs:12,levels:{core_wake:3,eco_chain_feast:1,capstone_big_crunch:1},dust:570,cores:3,endless:true}
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify(legacy)})
    expect(loadSave()).toMatchObject({...legacy,version:2,bestRunDust:0})
  })
  it('restores the M2 personal stardust record', () => {
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({...defaultSave(),bestRunDust:982})})
    expect(loadSave().bestRunDust).toBe(982)
  })
  it('recovers from a malformed or future-version save', () => {
    const getItem = vi.fn().mockReturnValueOnce('{').mockReturnValueOnce('{"version":5}')
    vi.stubGlobal('localStorage', { getItem })
    expect(loadSave()).toEqual(defaultSave())
    expect(loadSave()).toEqual(defaultSave())
  })
  it('preserves legitimate upgrades and clamps malformed numeric values', () => {
    const records = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => records.get(k), setItem: (k: string, v: string) => records.set(k,v), removeItem: (k: string) => records.delete(k) })
    const save = defaultSave()
    save.volume = -1
    save.levels = { core_wake: -7, grav_binary: 10, imaginary: 1 }
    expect(writeSave(save)).toBe(true)
    expect(loadSave()).toMatchObject({ levels: { core_wake: 1, grav_binary: 2 }, volume: 0 })
    expect(loadSave().levels.imaginary).toBeUndefined()
    resetSave()
    expect(loadSave()).toEqual(defaultSave())
  })
})
