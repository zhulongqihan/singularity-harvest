import { createServer } from 'vite'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve,dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// A real RAF clock measures frame pacing, separately from synchronous JS time.
// The saturated fixture is deliberately labelled synthetic; normal gameplay never
// has to keep every effect pool at its ceiling for the entire recording.
const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const folder=resolve(root,'output/render-benchmark')
const temp=resolve(folder,'temp')
await mkdir(temp,{recursive:true})
for(const key of ['TMPDIR','TMP','TEMP'])process.env[key]=temp
const cache=resolve(root,'output/test-browsers')
if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync(cache))process.env.PLAYWRIGHT_BROWSERS_PATH=cache
const {chromium}=await import('playwright')
const executablePath = process.env.CHROME_PATH || (!existsSync(chromium.executablePath()) && existsSync(localChrome) ? localChrome : undefined)
const headless=process.env.HEADLESS!=='0'
const browser = await chromium.launch({headless, executablePath})
// PLAYTEST_URL points to an existing Vite dev server, which exposes TS modules.
const external=process.env.PLAYTEST_URL
const vite = external ? undefined : await createServer({root,configFile:false,cacheDir:resolve(folder,'vite'),
  server: {host:'127.0.0.1',port:0,hmr:false},logLevel:'error'})
const errors = []
try {
  await vite?.listen()
  const base = new URL('./',external??vite.resolvedUrls.local[0]).href
  const cdp = await browser.newBrowserCDPSession()
  const { gpu } = await cdp.send('SystemInfo.getInfo')
  console.log(JSON.stringify({browser: browser.version(),headless, viewport:'1920x1080',dpr:1,
    gpu:gpu.devices.map(x=>x.deviceString),canvas:gpu.featureStatus?.['2d_canvas']},null,2))
  for (const saturated of [false,true]) {
    const p = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
    p.on('pageerror', e=>errors.push(String(e)))
    await p.route('**/benchmark', r=>r.fulfill({contentType:'text/html',
      body:'<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"></head><body><main id="app"><canvas id="space"></canvas><div id="interface"></div></main></body></html>'}))
    await p.goto(base+'benchmark')
    const result=await p.evaluate(async (saturated)=>{
      await import('/src/style.css')
      const { Renderer }=await import('/src/render/renderer.ts')
      const { Simulation,seededRandom }=await import('/src/game/simulation.ts')
      const { battlefieldSize }=await import('/src/game/battlefield.ts')
      const { computePlayerStats,SKILLS }=await import('/src/game/skills.ts')
      const { Hud }=await import('/src/ui/hud.ts')
      const { defaultSave }=await import('/src/game/storage.ts')
      const canvas=document.querySelector('#space')
      const renderer=new Renderer(canvas)
      const random=seededRandom(0x334119)
      const levels=Object.fromEntries(SKILLS.map(n=>[n.id,n.maxLevel]))
      const {width,height}=battlefieldSize(canvas.clientWidth,canvas.clientHeight)
      const sim=new Simulation(computePlayerStats(levels),width,height,random,20,12,21)
      function sweep(t) {
        sim.setPointer(width*(.5+Math.sin(t*1.6)*615/1920),height*(.5+Math.sin(t*2.2)*365/1080))
      }
      // Start at the actual scheduled anomaly of the seeded run. Stepping into
      // the event excludes loading and QA shortcut code from the measured RAFs.
      while(!sim.anomaly&&sim.phase==='active'){
        const t=sim.elapsed
        sweep(t)
        sim.setCharging(t%1.4<1.12)
        sim.update(1/60);sim.drainEvents()
      }
      if(!sim.anomaly)throw Error('Late-game run did not encounter an anomaly')
      const observedAnomaly=sim.anomaly.kind
      const save=defaultSave()
      Object.assign(save,{levels,runs:20,dust:7850,cores:20,endless:true})
      const hud=new Hud(document.querySelector('#interface'),{})
      hud.play(21,sim.overdrive);hud.audio(save)
      const names=['crystals','particles','projectiles','arcs','orbs','shockwaves','texts']
      const peaks = Object.fromEntries(names.map(n=>[n,0]))
      function fillStressScene(){
        // Keep all bounded pools full after physics. Their real update logic
        // still executes on the following tick, including collision and expiry.
        while(sim.crystals.length<180){if(!sim.spawnCrystal())break}
        const spot=()=>({x:random()*width,y:random()*height})
        const body=()=>({...spot(),vx:random()*220-110,vy:random()*220-110})
        while(sim.particles.length<450)sim.particles.push({...body(),angle:random()*6,size:2,life:.24+random()*.3,maxLife:.55,color:'#4DF0FF'})
        while(sim.projectiles.length<120)sim.projectiles.push({...body(),life:.3,hit:new Set()})
        while(sim.arcs.length<40) {
          const from=spot(), beam=sim.arcs.length%9===0
          sim.arcs.push({from,to:{x:from.x+(random()-.5)*(beam?2200:220),y:from.y+(random()-.5)*(beam?1200:220)},
            life:.12,maxLife:beam?.24:.14,color:'#7EF2FF',beam,beamCombo:beam?3:0})
        }
        while(sim.orbs.length<140)sim.orbs.push({...body(),cores:0,dust:4,age:random()*.5,color:'#FFD15C'})
        while(sim.texts.length<16)sim.texts.push({...spot(),kind:'dust',value:124,text:'+124',
          life:.68,maxLife:.72,color:'#FFF1C0',strong:true,frame:-1})
        while(sim.shockwaves.length<35)sim.shockwaves.push({...spot(),kind:'volatile',color:'#FF4668',
          maxLife:.62,life:.12+random()*.5,radius:45+random()*150,maxRadius:210})
      }
      const frameTimes=[], cpuTimes=[], renderTimes=[], stepTimes=[]
      let prev,elapsed=0,sampledSeconds=0
      await new Promise((done,reject)=>{
        function frame(now) {
          try {
            const dt=prev===undefined?1/60:(now-prev)/1000
            prev=now
            const start=performance.now()
            sweep(elapsed)
            sim.setCharging(elapsed%1.40<1.12)
            sim.update(Math.min(.05,dt));if(saturated)fillStressScene()
            for(const e of sim.drainEvents())if(e.type==='collapse')hud.collapse(sim.lastCombo)
            const beforeDraw=performance.now()
            renderer.play(sim,elapsed);hud.tick(sim,save)
            elapsed+=dt
            if(elapsed>1) {
              sampledSeconds+=dt
              const end=performance.now()
              frameTimes.push(dt*1000);cpuTimes.push(end-start)
              stepTimes.push(beforeDraw-start);renderTimes.push(end-beforeDraw)
              for(const n of names)peaks[n]=Math.max(peaks[n],sim[n].length)
            }
            if(sampledSeconds<6)requestAnimationFrame(frame);else done()
          } catch(e) {reject(e)}
        }
        requestAnimationFrame(frame)
      })
      const quantile=(a,q)=>[...a].sort((x,y)=>x-y)[Math.ceil(q*a.length)-1]
      const fmt=v=>Number(v.toFixed(2))
      return {scenario:saturated?'synthetic capacity stress':'live late-game',observedAnomaly,frames:frameTimes.length,
        fps:fmt(1000*frameTimes.length/frameTimes.reduce((a,b)=>a+b,0)),rafMedianMs:fmt(quantile(frameTimes,.5)),
        rafP95Ms:fmt(quantile(frameTimes,.95)),cpuP95Ms:fmt(quantile(cpuTimes,.95)),
        simulationP95Ms:fmt(quantile(stepTimes,.95)),drawSubmitP95Ms:fmt(quantile(renderTimes,.95)),
        framesOver25ms:frameTimes.filter(x=>x>25).length,peaks}
    },saturated)
    console.log(JSON.stringify(result,null,2))
    await p.close()
  }
  if(errors.length)throw new Error(errors.join('\n'))
} finally {
  await browser.close()
  await vite?.close()
}
