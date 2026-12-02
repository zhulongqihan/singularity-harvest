import { describe, expect, it } from 'vitest'
import { beginFocusExposure, createFocusExposure, finishFocusExposure, FOCUS_GOAL } from '../src/game/focusExposure'
import { decodeSave, defaultSave } from '../src/game/storage'
import { ANOMALY_DURATION } from '../src/game/simulation'

function flight(targetX:number, release=true) {
  const run=createFocusExposure()
  run.setCharging(true)
  for (let frame=0;run.phase!=='done';frame++) {
    if (frame===30) run.setPointer(targetX,480)
    if (frame===84 && release) run.setCharging(false)
    run.update(1/60)
    run.drainEvents()
  }
  return run
}

describe('the optional focus exposure',()=>{
  it('uses the same square, seeded plate, equipment and real focus multiplier every time',()=>{
    const a=createFocusExposure(), b=createFocusExposure()
    expect(a.crystals).toEqual(b.crystals)
    expect([a.width,a.height,a.remaining,a.stats.sawDps,a.overdrive]).toEqual([960,960,ANOMALY_DURATION,0,0])
    expect(a.anomaly?.kind).toBe('focus')
    a.x=a.anomaly!.x; a.y=a.anomaly!.y
    const inside=a.projectedCombo
    a.x=0; a.y=0
    expect(inside).toBeCloseTo(a.projectedCombo*1.5)
    expect(flight(560).summary()).toEqual(flight(560).summary())
  })
  it('scores a manual release inside the moving ring, independently of campaign progress',()=>{
    const save=defaultSave()
    const before=structuredClone(save)
    const win=flight(560)
    beginFocusExposure(save)
    expect(win.bestFocusedManualCapture).toBeGreaterThanOrEqual(FOCUS_GOAL)
    expect(finishFocusExposure(win,save)).toBe(true)
    expect(finishFocusExposure(win,save)).toBe(false)
    expect(save).toEqual({...before,focusExposure:{attempts:1,successes:1,bestCapture:win.bestFocusedManualCapture}})
  })
  it('counts attempts once and awards no plate for a miss, held input or early exit',()=>{
    const save=defaultSave(), early=createFocusExposure()
    early.endEarly()
    for(const miss of [flight(480),flight(560,false),early]) {
      beginFocusExposure(save)
      expect(finishFocusExposure(miss,save)).toBe(false)
    }
    expect(save.focusExposure).toEqual({attempts:3,successes:0,bestCapture:0})
  })
  it('loads old endings without granting a plate and round-trips earned records',()=>{
    expect(decodeSave(JSON.stringify({version:2,endless:true}))?.focusExposure)
      .toEqual({attempts:0,successes:0,bestCapture:0})
    const save=defaultSave()
    save.focusExposure={attempts:4,successes:2,bestCapture:8}
    expect(decodeSave(JSON.stringify(save))?.focusExposure).toEqual(save.focusExposure)
  })
})
