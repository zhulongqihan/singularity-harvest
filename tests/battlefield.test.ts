import { expect, it } from 'vitest'
import { battlefieldSize } from '../src/game/battlefield'
import { Simulation, seededRandom } from '../src/game/simulation'
import { computePlayerStats } from '../src/game/skills'

it.each([[390,844],[844,390],[1280,720],[1920,1080],[2560,1080]])(
  'preserves area and aspect at %i × %i CSS pixels', (w,h)=>{
    const field = battlefieldSize(w,h)
    expect(field.width*field.height).toBeCloseTo(1280*720,7)
    expect(field.width/field.height).toBeCloseTo(w/h,10)
    expect(field.scale*field.width).toBeCloseTo(w,10)
    expect(field.scale*field.height).toBeCloseTo(h,10)
  })

it('reprojects captured positions, warnings, comet flight and a locked release when rotating',()=>{
  const a=battlefieldSize(390,844), b=battlefieldSize(844,390)
  const s=new Simulation(computePlayerStats({core_wake:1}),a.width,a.height,seededRandom(1))
  s.crystals.length=0
  const c=s.spawnCrystal('comet',s.x-5,s.y-5)!
  c.vx=a.width*.16; c.vy=a.height*.088
  c.trail.push({x:a.width*.2,y:a.height*.3})
  s.warnings.push({x:a.width*.1,y:a.height*.2,life:.65,vx:c.vx,vy:c.vy})
  s.setCharging(true); s.setCharging(false)
  const locked=s.projectedCombo
  s.resize(b.width,b.height)
  expect(c.x/b.width).toBeCloseTo(.5-5/a.width)
  expect(c.trail[0].x/b.width).toBeCloseTo(.2)
  expect(c.trail[0].y/b.height).toBeCloseTo(.3)
  expect(c.vx/b.width).toBeCloseTo(.16)
  expect(c.vy/b.height).toBeCloseTo(.088)
  expect(s.warnings[0].x/b.width).toBeCloseTo(.1)
  expect(s.warnings[0].vx).toBeCloseTo(c.vx)
  expect(s.warnings[0].vy).toBeCloseTo(c.vy)
  expect(s.implosionOrigin?.x).toBeCloseTo(b.width/2)
  expect(s.implosionOrigin?.y).toBeCloseTo(b.height/2)
  for(let i=0;i<10;i++) s.update(1/60)
  expect(s.lastCombo).toBe(locked)
  expect(s.collapseCount).toBe(1)
})
