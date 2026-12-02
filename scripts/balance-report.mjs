// Print one CSV for both the raw samples and their nearest-rank distributions.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
// Supply a v1.0.1 source export to reproduce the original CSS-pixel measurements.
const legacy = process.argv[2] === '--legacy-root'
if (process.argv.length !== (legacy ? 4 : 2)) throw new Error('Usage: node scripts/balance-report.mjs [--legacy-root <v1.0.1 export>]')
const source = legacy ? resolve(process.argv[3]) : root
const server = await createServer({root:source, configFile:false, logLevel:'error', optimizeDeps:{noDiscovery:true,include:[]},
  server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const { Simulation, seededRandom } = await server.ssrLoadModule('/src/game/simulation.ts')
  const { SKILLS, computePlayerStats, getNodeCost, isUnlocked, purchaseSkill } = await server.ssrLoadModule('/src/game/skills.ts')
  const { defaultSave } = await server.ssrLoadModule('/src/game/storage.ts')
  const size = legacy ? (width,height)=>({width,height}) :
    (await server.ssrLoadModule('/src/game/battlefield.ts')).battlefieldSize
  const viewports = [[390,844],[844,390],[1280,720],[1920,1080],[2560,1080]]
  const metrics = ['dust','kills','maxCombo','peakCharge','bestRelease','collapses','cores','seconds']
  const lines = [['scenario','viewport','seed_or_quantile','run',...metrics,'bankDust','bankCores','bought'].join(',')]
  const quantile = (values,p) => values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*p)-1]

  function play(levels, seed, {width,height}, runNumber, bank=0, style='rhythm', sawMode='immediate') {
    const sim = new Simulation(computePlayerStats(levels),width,height,seededRandom(seed),bank,0,runNumber,sawMode)
    const period = {rhythm:120,tap:15,slow:240,hold:Infinity}[style]
    const release = {rhythm:100,tap:2,slow:200,hold:Infinity}[style]
    let peakCharge=0, bestRelease=0
    for(let frame=0;sim.phase!=='done';frame++) {
      const time=frame/60, comet=sim.crystals.find(c=>c.type==='comet')
      if(comet) sim.setPointer(comet.x,comet.y)
      else sim.setPointer(width*(.5+Math.sin(time*.55)*450/1280),height*(.5+Math.sin(time*.88)*220/720))
      if(frame%period===0) sim.setCharging(true)
      if(frame%period===release || (comet && frame%32===25)) sim.setCharging(false)
      if(comet && frame%32===0) sim.setCharging(true)
      sim.update(1/60)
      if(sim.charging) peakCharge=Math.max(peakCharge,sim.effectiveCaptured)
      for(const e of sim.drainEvents()) if(e.type==='collapse') bestRelease=Math.max(bestRelease,e.value)
    }
    return {dust:sim.dust,kills:sim.kills,maxCombo:sim.maxCombo,peakCharge,bestRelease,
      collapses:sim.collapseCount,cores:sim.cores,seconds:Math.round(sim.elapsed)}
  }
  function row(group,viewport,seed,run,sample,tail=['','','']) {
    lines.push([group,viewport,seed,run,...metrics.map(key=>Number(sample[key].toFixed(6))),...tail].join(','))
  }
  function distribution(group,w,h,levels,run,style,sawMode='immediate') {
    const viewport=w+'x'+h, bounds=size(w,h), samples=[]
    for(let seed=1;seed<=100;seed++) {
      const sample=play(levels,seed,bounds,run,0,style,sawMode)
      samples.push(sample)
      row(group,viewport,seed,run,sample)
    }
    for(const p of [.1,.5,.9]) {
      const summary=Object.fromEntries(metrics.map(key=>[key,quantile(samples.map(s=>s[key]),p)]))
      row(group,viewport,'P'+p*100,run,summary)
    }
    return quantile(samples.map(s=>s.dust),.5)
  }

  const medians=viewports.map(([w,h])=>distribution('starter',w,h,{core_wake:1},1,'rhythm'))
  for(const style of ['tap','rhythm','slow','hold']) {
    distribution('saw-'+style,1280,720,{core_wake:1,wpn_saw:1},4,style)
    if(!legacy) distribution('release-'+style,1280,720,{core_wake:1,wpn_saw:1},4,style,'release')
  }

  const ending=SKILLS.find(n=>n.id==='capstone_big_crunch')
  const route=['eco_time','eco_density','eco_volatile','eco_gold','eco_comet','core_wake',
    'auto_magnet','auto_drone','eco_chain_feast','grav_horizon','grav_vortex','grav_well_mult',
    'grav_auto_nova','grav_aftershock','grav_binary',ending.id]
  for(const path of ['broad','rush']) for(const seed of [7,42,91]) {
    const save=defaultSave()
    for(let run=1;run<=40 && !save.endless;run++) {
      const sample=play(save.levels,seed+run-1,size(1280,720),run,save.cores)
      save.dust+=sample.dust;save.cores+=sample.cores
      const bought=[]
      function buy(id) {
        if(!purchaseSkill(save,id)) return false
        bought.push(id)
        return true
      }
      if(path==='rush') {
        for(const id of route) if((save.levels[id]??0)<(id==='core_wake'?2:1)) buy(id)
      } else if(isUnlocked(ending,save.levels)) buy(ending.id)
      else for(let i=0;i<(run===1?2:4);i++) {
        const price=n=>getNodeCost(n,save.levels[n.id]??0).dust
        const cheapest=SKILLS.filter(n=>n!==ending).sort((a,b)=>price(a)-price(b))
        if(!cheapest.some(n=>buy(n.id))) break
      }
      row(path,'1280x720',seed,run,sample,[save.dust,save.cores,bought.join('|')])
    }
    assert(save.endless,'campaign failed within 40 runs: '+path+' seed '+seed)
  }
  if(!legacy) {
    assert(Math.max(...medians)/Math.min(...medians)<=1.25,'cross-viewport P50 spread: '+medians)
    const reference=await readFile(new URL('../docs/balance/v1.0.1.csv',import.meta.url),'utf8')
    const compare=row=>row.startsWith('starter,1280x720,')
    assert.deepEqual(lines.filter(compare),reference.trim().split('\n').filter(compare),'1280x720 launch economy changed')
  }
  process.stdout.write(lines.join('\n')+'\n')
} finally {
  await server.close()
}
