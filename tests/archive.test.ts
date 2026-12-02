import { afterEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVES, MEDALS, finishTier, markRead, recordObservations, selectTier, syncArchive } from '../src/game/archive'
import { LORE, countLoreHan } from '../src/game/lore'
import { defaultSave, loadSave } from '../src/game/storage'
import { SKILLS } from '../src/game/skills'
import { medalProgressLabel } from '../src/ui/archiveView'

const han=(text:string)=>text.match(/\p{Script=Han}/gu)?.length || 0

describe('contact sheets',()=>{
  it('displays one decimal for multipliers and whole numbers for counted medals',()=>{
    const save=defaultSave()
    const exposure=MEDALS.find(m=>m.id==='exposure')!
    for(const [value,label] of [[2.580818,'2.6 / 10'],[2,'2.0 / 10']] as const) {
      save.bestCombo=value
      expect(medalProgressLabel(exposure,save)).toBe(label)
    }
    save.observations.maxCaptured=8.9
    expect(medalProgressLabel(MEDALS.find(m=>m.id==='aperture')!,save)).toBe('8 / 12')
  })
  it('binds every node and exposure to a distinct length-checked narrative',()=>{
    expect(Object.keys(LORE.flavors).sort()).toEqual(SKILLS.map(n=>n.id).sort())
    for (const n of SKILLS) {
      expect(n.flavor).toBe(LORE.flavors[n.id])
      expect(han(n.flavor)).toBeGreaterThanOrEqual(14)
      expect(han(n.flavor)).toBeLessThanOrEqual(30)
    }
    expect(ARCHIVES.length).toBe(12)
    expect(MEDALS.length).toBe(8)
    expect(new Set([...ARCHIVES,...MEDALS].map(n=>n.id)).size).toBe(20)
    for(const page of ARCHIVES){
      expect(han(page.body)).toBeGreaterThanOrEqual(30)
      expect(han(page.body)).toBeLessThanOrEqual(65)
    }
    expect(countLoreHan()).toBeGreaterThanOrEqual(800)
    expect(countLoreHan()).toBeLessThanOrEqual(1400)
  })
  it('observes combat unlocks once and preserves unread pages',()=>{
    const save=defaultSave()
    expect(syncArchive(save)).toEqual({entries:[],medals:[]})
    recordObservations(save,{killsByType:{cyan:9,gold:1,volatile:6,comet:1},maxCaptured:10,maxRedChain:5,anomaly:'rewind'})
    const unlocked=syncArchive(save)
    expect(unlocked.entries).toEqual(expect.arrayContaining(['gold','red','comet','anomaly']))
    expect(syncArchive(save)).toEqual({entries:[],medals:[]})
    markRead(save,'anomaly')
    markRead(save,'anomaly')
    markRead(save,'ending')
    expect(save.readArchive).toEqual(['anomaly'])
  })
  it('does not add comets or independent chain lengths across observations',()=>{
    const save=defaultSave()
    const record={killsByType:{cyan:7,gold:0,volatile:3,comet:1},maxCaptured:11,maxRedChain:3,anomaly:null}
    recordObservations(save,record)
    recordObservations(save,record)
    syncArchive(save)
    expect(save.medalIds).toEqual([])
    recordObservations(save,{...record,killsByType:{...record.killsByType,comet:2},maxCaptured:12,maxRedChain:4})
    expect(syncArchive(save).medals).toEqual(['aperture','perforation','intercept'])
  })
  it('grants all twelve chapters and eight medals at their own thresholds',()=>{
    const save=defaultSave()
    save.runs=1
    expect(syncArchive(save)).toEqual({entries:['first'],medals:['contact']})
    save.bestCombo=4.99
    expect(syncArchive(save).entries).toEqual([])
    save.bestCombo=5
    expect(syncArchive(save).entries).toEqual(['combo'])
    save.bestCombo=9.99
    expect(syncArchive(save).medals).toEqual([])
    save.bestCombo=10
    expect(syncArchive(save).medals).toEqual(['exposure'])
    save.observations.killsByType.gold=1
    expect(syncArchive(save).entries).toEqual(['gold'])
    save.observations.killsByType.volatile=1
    expect(syncArchive(save).entries).toEqual(['red'])
    save.observations.killsByType.comet=1
    expect(syncArchive(save).entries).toEqual(['comet'])
    save.observations.anomaly='focus'
    expect(syncArchive(save).entries).toEqual(['anomaly'])
    for(let i=1;i<=24;i++) {
      const n=SKILLS[i-1]
      save.levels[n.id]=1
      if(n.id==='capstone_big_crunch')save.endless=true
      const unlocked=syncArchive(save)
      const expected=[...(i===6?['six']:[]),...(i===12?['twelve']:[]),...(i===18?['eighteen']:[]),
        ...(n.id==='grav_binary'?['top']:[]),...(i===24?['ending']:[])]
      expect(unlocked.entries).toEqual(expected)
      expect(unlocked.medals).toEqual(i===24?['atlas','shutter']:[])
    }
    save.overdriveRuns++
    finishTier(save,1)
    expect(syncArchive(save)).toEqual({entries:['endless'],medals:[]})
    save.overdriveRuns++
    finishTier(save,2)
    expect(syncArchive(save).medals).toEqual(['orbit'])
    expect(save.archiveIds).toHaveLength(12)
  })
  it('unlocks the next tier only by completing the highest and clamps selection',()=>{
    const save=defaultSave()
    save.endless=true
    finishTier(save,1)
    expect(save.highestTier).toBe(2)
    expect(save.selectedTier).toBe(2)
    selectTier(save,1)
    finishTier(save,1)
    expect(save.selectedTier).toBe(1)
    expect(save.highestTier).toBe(2)
    selectTier(save,99)
    expect(save.selectedTier).toBe(2)
    finishTier(save,7)
    expect(save.highestTier).toBe(2)
  })
})
describe('historical collection evidence',()=>{
  afterEach(()=>vi.unstubAllGlobals())
  it('derives only proven archives from M2 saves and preserves replay selection',()=>{
    const old={version:1,runs:9,bestCombo:18,overdriveRuns:3,endless:true,cores:0,levels:{core_wake:1,eco_gold:1,wpn_supernova:1,capstone_big_crunch:1}}
    const getItem=vi.fn().mockReturnValueOnce(JSON.stringify(old))
    vi.stubGlobal('localStorage',{getItem})
    const save=loadSave()
    expect(save.version).toBe(2)
    expect(save.highestTier).toBe(4)
    expect(save.selectedTier).toBe(4)
    expect(save.archiveIds).toEqual(expect.arrayContaining(['first','combo','top','ending','endless']))
    expect(save.archiveIds).not.toContain('gold')
    expect(save.readArchive).toEqual([])
    selectTier(save,1)
    markRead(save,'ending')
    save.ambience=false
    getItem.mockReturnValueOnce(JSON.stringify(save))
    const restored=loadSave()
    expect(restored.selectedTier).toBe(1)
    expect(restored.ambience).toBe(false)
    expect(restored.readArchive).toEqual(['ending'])
    expect(syncArchive(restored)).toEqual({entries:[],medals:[]})
  })
})
