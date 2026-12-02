import { ANOMALY_DURATION, Simulation, createAnomaly, seededRandom } from './simulation'
import { computePlayerStats } from './skills'
import type { SaveData } from './types'

export const FOCUS_GOAL = 6
export const FOCUS_PLATE = '双影合印'
export const FOCUS_RULE = '5.5 秒内，带至少 ' + FOCUS_GOAL + ' 颗星骸进入青金环，手动松开一次。'
const size = 960

class FocusExposure extends Simulation {
  recorded = false

  constructor() {
    const stats = computePlayerStats({core_wake:1, grav_horizon:1})
    // The exposure uses the live focus physics. Its plate, equipment, duration
    // and random stream belong to this attempt, independently of the campaign.
    super({...stats, duration:ANOMALY_DURATION, spawnRate:0}, size, size, seededRandom(0x661c))
    this.anomaly = createAnomaly('focus', size * .66, size / 2)
    this.observations.anomaly = 'focus'
  }
}

export function createFocusExposure(): Simulation { return new FocusExposure() }

export function beginFocusExposure(save: SaveData) {
  save.focusExposure.attempts = Math.min(Number.MAX_SAFE_INTEGER, save.focusExposure.attempts + 1)
}

export function finishFocusExposure(run: Simulation, save: SaveData): boolean {
  if (!(run instanceof FocusExposure) || run.phase !== 'done' || run.recorded || run.endedEarly) return false
  run.recorded = true
  const capture = run.bestFocusedManualCapture
  const record = save.focusExposure
  const improved = capture > record.bestCapture
  if (improved) record.bestCapture = capture
  if (capture < FOCUS_GOAL) return improved
  record.successes = Math.min(Number.MAX_SAFE_INTEGER, record.successes + 1)
  return true
}

export function focusHud(run: Simulation): string {
  if (run.bestFocusedManualCapture >= FOCUS_GOAL) return '曝光达标 · ' + run.bestFocusedManualCapture + ' 颗已套准'
  if (!run.inFocus) return '把奇点移入青金环 · 目标 ' + FOCUS_GOAL + ' 颗'
  return run.effectiveCaptured >= FOCUS_GOAL ? '已在环内 · 现在松手' : '已在环内 · 再吸积至 ' + FOCUS_GOAL + ' 颗'
}

export function focusResult(run: Simulation): string {
  if (run.endedEarly) return '已提前收片。本次尝试未计成绩。'
  if (run.bestFocusedManualCapture >= FOCUS_GOAL) {
    return '环内一次捕获 ' + run.bestFocusedManualCapture + ' 颗。特别底片《' + FOCUS_PLATE + '》已显影，可在观测档案重读。'
  }
  return '环内单次最高 ' + run.bestFocusedManualCapture + ' / ' + FOCUS_GOAL + ' 颗。下次先收拢一团，再拖入移动的青金环松手。'
}
