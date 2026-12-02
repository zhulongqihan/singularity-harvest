import { expect, it } from 'vitest'
import { Simulation, seededRandom } from '../src/game/simulation'
import { computePlayerStats } from '../src/game/skills'
import type { SawMode } from '../src/game/sawExperiment'

function field(mode:SawMode, count=4, auto=false) {
  const levels={core_wake:1,wpn_saw:1,grav_auto_nova:Number(auto)}
  const s=new Simulation(computePlayerStats(levels),1280,720,seededRandom(42),0,0,1,mode)
  s.crystals.length=0
  for(let i=0;i<count;i++) s.spawnCrystal('cyan',s.x+i,s.y)!.hp=.01
  s.setCharging(true);s.update(1/60)
  return s
}
function frames(s:Simulation,n:number) {
  for(let i=0;i<n;i++) s.update(1/60)
}

it('holds only the direct saw premium and reports the same full value once a release lands',()=>{
  const instant=field('immediate'), release=field('release')
  expect(release.saw.earned).toBe(16)
  expect(release.saw.pending).toBeGreaterThan(0)
  expect(instant.saw.earned).toBe(release.saw.earned+release.saw.pending)
  for(const s of [instant,release]) { s.setCharging(false);frames(s,10);s.endEarly() }
  expect(release.dust).toBe(instant.dust)
  expect(release.saw.earned).toBe(instant.saw.earned)
  expect(release.saw.pending).toBe(0)
  expect(release.maxCombo).toBe(instant.maxCombo)
  expect(release.collapseCount).toBe(1)
})

it('preserves queued bonuses across pause and cancellation, and ignores empty collapses',()=>{
  const s=field('release'), pending=s.saw.pending
  s.setCharging(false);s.pause();s.resume()
  s.setCharging(true);s.cancelCharge()
  expect(s.saw.pending).toBe(pending)
  s.setCharging(true);s.setCharging(false);frames(s,10)
  expect(s.collapseCount).toBe(1)
  expect(s.saw.pending).toBe(pending)
  s.spawnCrystal('cyan',s.x,s.y)
  s.setCharging(true);s.setCharging(false);frames(s,10)
  expect(s.saw.pending).toBe(0)
  expect(s.saw.earned).toBe(16+pending)
})

it('pays a landed automatic collapse exactly once',()=>{
  const s=field('release',16,true)
  const value=s.saw.earned+s.saw.pending
  expect(s.saw.pending).toBeGreaterThan(0)
  frames(s,14)
  const collapse=s.drainEvents().find(e=>e.type==='collapse')
  expect(collapse?.manual).toBe(false)
  expect(s.saw.pending).toBe(0)
  expect(s.saw.earned).toBe(value)
  s.endEarly();s.endEarly()
  expect(s.dust).toBe(value)
})

it.each(['early','timer','lastRelease'])('settles pending dust at the %s boundary',boundary=>{
  const s=field('release'), pending=s.saw.pending
  if(boundary==='early') s.endEarly()
  else {
    s.elapsed=s.stats.duration-1/60
    if(boundary==='lastRelease') s.setCharging(false)
    frames(s,35)
  }
  expect(s.phase).toBe('done')
  expect(s.saw.pending).toBe(boundary==='lastRelease'?0:pending)
  expect(s.dust).toBe(boundary==='lastRelease'?16+pending:16)
  expect(s.saw.earned).toBe(s.dust)
})

it('leaves other attacks out of the saw breakdown',()=>{
  const s=field('release',0)
  s.spawnCrystal('cyan',s.x,s.y)
  s.setCharging(false);frames(s,12);s.endEarly()
  expect(s.kills).toBe(1)
  expect(s.dust).toBeGreaterThan(0)
  expect(s.saw.earned+s.saw.pending).toBe(0)
})
