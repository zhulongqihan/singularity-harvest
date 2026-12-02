export * from './entities'

export type SkillBranch = 'core' | 'gravity' | 'weapon' | 'ecology' | 'automation'
export type Levels = Record<string, number>
export type GamePhase = 'title' | 'playing' | 'summary' | 'tree' | 'ending' | 'endless'
export interface SkillNodeDef {
  id: string
  name: string
  english: string
  flavor: string
  branch: SkillBranch
  parents: string[]
  requiredParents?: number
  maxLevel: number
  baseDust: number
  baseCores: number
  factor: number
  x: number
  y: number
  effect: (next: number) => string
}

export interface PlayerStats {
  captureRadius: number
  collapseDamage: number
  gravity: number
  swirl: number
  comboCoefficient: number
  comboMultiplier: number
  autoNovaThreshold: number
  aftershockDuration: number
  binaryCount: number
  sawDps: number
  shrapnelCount: number
  lightningJumps: number
  doubleRingRatio: number
  arcOverloadChance: number
  supernovaRays: number
  duration: number
  spawnRate: number
  density: number
  dustMultiplier: number
  volatileLevel: number
  goldLevel: number
  cometLevel: number
  chainFeastChance: number
  magnetLevel: number
  droneCount: number
  feverMultiplier: number
  darkAmp: number
  endless: boolean
}

export interface RunSummary {
  dust: number
  cores: number
  kills: number
  maxCombo: number
  duration: number
}

export const coreMilestoneNames = ['costSeen', 'cometUnlocked', 'cometCaught', 'coreEarned'] as const
export type CoreMilestone = typeof coreMilestoneNames[number]
export interface SaveData {
  coreMilestones: Partial<Record<CoreMilestone, number>>
  endingExposure?: {stage: 'shutter' | 'developing'; elapsed: number}
  version: 3
  levels: Levels
  dust: number
  cores: number
  totalKills: number
  totalTime: number
  bestCombo: number
  bestRunDust: number
  runs: number
  overdriveRuns: number
  endless: boolean
  muted: boolean
  volume: number
  ambience: boolean
  highestTier: number
  selectedTier: number
  archiveIds: string[]
  readArchive: string[]
  medalIds: string[]
  observations: import('./entities').RunObservations
  focusExposure: { attempts: number; successes: number; bestCapture: number }
}

