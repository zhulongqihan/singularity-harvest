import { SKILLS } from './skills'
import { ARCHIVES, MEDALS, emptyObservations, syncArchive } from './archive'
import type { SaveData } from './types'

export const SAVE_KEY = 'singularity-harvest:v1'

export function defaultSave(): SaveData {
  return { version: 2, levels: { core_wake: 1 }, dust: 0, cores: 0, totalKills: 0, totalTime: 0,
    bestCombo: 1, bestRunDust: 0, runs: 0, overdriveRuns: 0, endless: false, muted: false, volume: .45,
    ambience:true, highestTier:1, selectedTier:1, archiveIds:[], medalIds:[], readArchive:[], observations:emptyObservations() }
}

const safeNumber = (value: unknown, fallback: number, max = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback

export function loadSave(): SaveData {
  const save = defaultSave()
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return save
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || (data.version !== 1 && data.version !== 2)) return save
    for (const key of ['dust', 'cores', 'totalKills', 'runs', 'overdriveRuns', 'bestRunDust'] as const) {
      save[key] = Math.floor(safeNumber(data[key], save[key]))
    }
    for (const key of ['totalTime', 'bestCombo'] as const) save[key] = safeNumber(data[key], save[key])
    if (data.levels && typeof data.levels === 'object') {
      for (const node of SKILLS) {
        const level = Math.floor(safeNumber(data.levels[node.id], 0, node.maxLevel))
        if (level > 0) save.levels[node.id] = level
      }
    }
    if (data.endless === true) save.levels.capstone_big_crunch = 1
    save.endless = (save.levels.capstone_big_crunch || 0) > 0
    save.muted = data.muted === true
    save.volume = safeNumber(data.volume, save.volume, 1)
    save.ambience = data.ambience !== false
    const legacyTier=save.endless ? Math.min(Number.MAX_SAFE_INTEGER,save.overdriveRuns+1) : 1
    save.highestTier=save.endless ? Math.max(1,Math.floor(safeNumber(data.highestTier,legacyTier))) : 1
    save.selectedTier=Math.max(1,Math.floor(safeNumber(data.selectedTier,save.highestTier,save.highestTier)))
    const knownIds=(raw:unknown,allowed:string[])=>Array.isArray(raw)?allowed.filter(id=>raw.includes(id)):[]
    save.archiveIds=knownIds(data.archiveIds,ARCHIVES.map(page=>page.id))
    save.medalIds=knownIds(data.medalIds,MEDALS.map(medal=>medal.id))
    const observations=data.observations
    for(const type of ['cyan','gold','volatile','comet'] as const) {
      save.observations.killsByType[type]=Math.floor(safeNumber(observations?.killsByType?.[type],0))
    }
    save.observations.maxCaptured=Math.floor(safeNumber(observations?.maxCaptured,0))
    save.observations.maxRedChain=Math.floor(safeNumber(observations?.maxRedChain,0))
    if(['rewind','focus','leak'].includes(observations?.anomaly))save.observations.anomaly=observations.anomaly
    // Before observation tracking, dark cores were exclusive to comets. Their
    // balance or a paid dark-core node proves one catch, never two in one run.
    if(!observations && (save.cores>0 || SKILLS.some(n=>n.baseCores>0 && save.levels[n.id]>0))) {
      save.observations.killsByType.comet=1
    }
    syncArchive(save)
    save.readArchive=knownIds(data.readArchive,save.archiveIds)
  } catch {
    // In privacy-restricted contexts the current session still works in memory.
  }
  return save
}

export function writeSave(save: SaveData): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save))
    return true
  } catch {
    return false
  }
}
export function resetSave(): SaveData {
  try {
    localStorage.removeItem(SAVE_KEY)
  } catch {
    // Always reset the live session, even when persistent storage is unavailable.
  }
  return defaultSave()
}

