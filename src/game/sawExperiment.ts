export type SawMode = 'immediate' | 'release'

export const SAW_SEED = 42
export const sawModeNames: Record<SawMode,string> = {
  immediate:'即时切割',
  release:'释放兑现',
}

/** Counts direct cutter kills only. Chain explosions, lightning and satellites own their own rewards. */
export class SawHarvest {
  earned = 0
  pending = 0

  constructor(readonly mode:SawMode) {}

  cut(fullDust:number, baseDust:number) {
    const drop=this.mode==='release' ? Math.min(baseDust,fullDust) : fullDust
    this.earned+=drop
    this.pending+=fullDust-drop
    return drop
  }

  land(captured:number) {
    if (captured===0) return 0
    const bonus=this.pending
    this.pending=0
    this.earned+=bonus
    return bonus
  }
}
