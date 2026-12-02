import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { checkFlightInput } from './input-check.mjs'

const file = fileURLToPath(import.meta.url)
const root = resolve(dirname(file), '..')
const key = 'singularity-harvest:save'
const viewports = [
  { width:1280, height:720 },
  { width:1920, height:1080 },
  { width:2560, height:1080 },
  { width:390, height:844 },
  { width:844, height:390 },
]
const firstSave = { version:1, runs:3, levels:{core_wake:1}, muted:true, bestCombo:1 }
const count = 8
const combo = 1 + .18 * count ** 1.35
const expectedDust = tier => count * Math.round(4 * combo * (1 + .12 * tier))
const phase = (page,name) => page.locator('#interface[data-phase="'+name+'"]').waitFor()

async function launch(page,save) {
  await page.evaluate(({key,save})=>localStorage.setItem(key,JSON.stringify(save)), {key,save})
  await page.reload()
  await phase(page,'title')

  // Only the isolated Vite test page receives this observer. Its setter still runs.
  await page.evaluate(async () => {
    const {Simulation} = await import('/src/game/simulation.ts')
    const setTarget = Simulation.prototype.setCollectTarget
    window.hudObservation = {calls:0}
    Simulation.prototype.setCollectTarget = function(x,y) {
      setTarget.call(this,x,y)
      Object.assign(window.hudObservation,{run:this,x,y,calls:window.hudObservation.calls + 1})
    }
    const paint=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(label,...args) {
      const {run}=window.hudObservation
      if(run && this.canvas.id==='space' && /^×[\d.]+ · \d+ 颗$/.test(label)) {
        const matrix=this.getTransform()
        const font=Number(this.font.match(/([\d.]+)px/)?.[1])
        const cssHeight=font*Math.hypot(matrix.c,matrix.d)*this.canvas.clientHeight/this.canvas.height
        const expected='×'+run.projectedCombo.toFixed(1)+' · '+String(run.effectiveCaptured).padStart(2,'0')+' 颗'
        window.hudObservation.preview={label,expected,cssHeight}
      }
      return paint.call(this,label,...args)
    }
  })
  await page.locator('[data-act=launch]').click()
  await phase(page,'playing')
}

async function checkTarget(page,viewport,minCalls,stage) {
  await page.waitForFunction(({width,height,minCalls}) => {
    const ob = window.hudObservation
    const scale=Math.sqrt(width*height/(1280*720))
    return ob.calls>=minCalls && Math.abs(ob.run.width-width/scale)<1e-7 && Math.abs(ob.run.height-height/scale)<1e-7
  }, {...viewport,minCalls})
  const {actual,expected} = await page.evaluate(() => {
    const {x,y,run}=window.hudObservation
    const dust=document.querySelector('[data-field=dust]').getBoundingClientRect()
    const field=document.querySelector('#space').getBoundingClientRect()
    return {actual:[x*field.width/run.width,y*field.height/run.height],
      expected:[dust.left+dust.width/2-field.left,dust.top+dust.height/2-field.top]}
  })
  assert(Math.hypot(actual[0]-expected[0],actual[1]-expected[1]) <= .5,
    stage+' target mismatch at '+JSON.stringify(viewport)+': '+actual+' vs '+expected)
  return actual
}

async function settleFixture(page,tier) {
  // Use one known orbit and the real fixed-step combat, loot, timer and finishRun.
  // The report and best scores are never overridden.
  const result = await page.evaluate(({count}) => {
    const run = window.hudObservation.run
    run.crystals.length = 0
    let hp
    for(let i=0;i<count;i++) {
      const angle = Math.PI*2*i/count
      const crystal=run.spawnCrystal('cyan',run.x+40*Math.cos(angle),run.y+40*Math.sin(angle))
      hp=crystal.maxHp
    }
    run.setCharging(true)
    run.setCharging(false)
    for(let i=0;i<1000 && run.phase!=='done';i++) run.update(.05)
    return {hp,tier:run.overdrive,phase:run.phase,...run.summary()}
  }, {count})
  assert.equal(result.tier,tier)
  assert.equal(result.phase,'done')
  assert.equal(result.kills,count)
  assert(Math.abs(result.hp - 10*(1 + tier*.14)) < 1e-8)
  assert.equal(result.maxCombo,combo)
  assert.equal(result.dust,expectedDust(tier),'actual settled dust for Tier '+tier)
  await phase(page,'summary')
  assert.match(await page.locator('.harvested').innerText(), new RegExp('\\+\\s*'+result.dust+'\\b'))
  return result
}

async function checkAtlasCenter(page) {
  const world=page.locator('.atlas-world')
  const pose=()=>world.getAttribute('transform')
  const save={...firstSave,runs:2,dust:2000}
  for(const [width,pan,expectMovement] of [[390,0,true],[810,0,true],[390,18,false],[1280,0,false]]) {
    await page.setViewportSize({width,height:844})
    await page.evaluate(({key,save})=>localStorage.setItem(key,JSON.stringify(save)),{key,save})
    await page.reload();await page.locator('[data-act=tree]').click()
    if (width===390) assert.equal(await page.locator('[data-map=scale]').textContent(),'73%','retain the narrow opening scale')
    const beforeViewport=await world.evaluate(el=>{
      const {a,e}=el.getScreenCTM()
      const right=el.ownerSVGElement.getBoundingClientRect().right
      return {scale:a,x:e,right}
    })
    await page.locator('[data-node=wpn_saw]').click()
    if(pan) {
      const r=await page.locator('.atlas-map').boundingBox()
      await page.mouse.move(r.x+48,r.y+70);await page.mouse.down()
      await page.mouse.move(r.x+48+pan,r.y+70,{steps:3});await page.mouse.up()
    }
    const before=await pose()
    await page.locator('[data-map=buy]').click()
    await page.locator('[data-node=wpn_shrapnel]').waitFor()
    await page.waitForTimeout(320)
    assert.equal((await pose())!==before,expectMovement,'atlas reveal, width '+width+' pan '+pan)
    if(width===810) {
      const label=await page.locator('[data-node=wpn_shrapnel] .atlas-label').evaluate(el=>{
        const nodeX=el.parentNode.transform.baseVal.getItem(0).matrix.e, b=el.getBBox()
        return {nodeX,edge:nodeX+b.x+b.width}
      })
      assert(beforeViewport.x+beforeViewport.scale*label.nodeX<beforeViewport.right,'node center already fit')
      assert(beforeViewport.x+beforeViewport.scale*label.edge>beforeViewport.right,'its label required a refit')
    }
    if(expectMovement) {
      const inside=await page.locator('.atlas-map').evaluate(map=>{
        const bounds=map.getBoundingClientRect()
        return [...map.querySelectorAll('[data-node]')].every(node=>{
          const r=node.getBoundingClientRect()
          return r.left>=bounds.left && r.right<=bounds.right && r.top>=bounds.top && r.bottom<=bounds.bottom
        })
      })
      assert(inside,'complete newly revealed labels fit at width '+width)
      const fitted=await pose()
      await page.locator('[data-map=buy]').click()
      await page.waitForTimeout(320)
      assert.equal(await pose(),fitted,'repeat level with no new nodes preserves framing')
    }
  }
  console.log('  Atlas framing: narrow and label-edge reveals refit, manual pan and in-bounds reveals stay put')
}
export async function runHudChecks(browser) {
  const server=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null}})
  let context
  try {
    await server.listen()
    const {port}=server.httpServer.address()
    context=await browser.newContext({viewport:viewports[0],hasTouch:true})
    const page=await context.newPage()
    const touch=await context.newCDPSession(page)
    const errors=[]
    page.on('pageerror',e=>errors.push(String(e)))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.goto('http://127.0.0.1:'+port+'/')
    await launch(page,{...firstSave,runs:0})
    await checkFlightInput(page,touch)
    for(let i=0;i<viewports.length;i++) {
      const before=viewports[i], after=viewports[(i+1)%viewports.length]
      await page.setViewportSize(before)
      await launch(page,firstSave)
      const entry=await checkTarget(page,before,1,'launch')
      const projectedAim=()=>page.evaluate(()=>{
        const run=window.hudObservation.run, box=document.querySelector('#space').getBoundingClientRect()
        return [run.target.x*box.width/run.width+box.left, run.target.y*box.height/run.height+box.top]
      })
      const x=Math.floor(before.width/2), y=Math.floor(before.height/2)
      await page.mouse.move(x,y)
      let aim=await projectedAim()
      assert(Math.hypot(aim[0]-x,aim[1]-y)<=1,'mouse aims in screen coordinates')
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+8,y:y+8}]})
      aim=await projectedAim()
      assert(Math.hypot(aim[0]-x-8,aim[1]-y-8+34)<=1,'touch aims 34 CSS pixels above the finger')
      await page.waitForFunction(()=>window.hudObservation.preview)
      const preview=await page.evaluate(()=>window.hudObservation.preview)
      assert.equal(preview.label,preview.expected,'painted prediction agrees with the simulation')
      assert(Math.abs(preview.cssHeight-14)<=.1,'painted prediction stays at 14 CSS pixels')
      await touch.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
      const calls=await page.evaluate(()=>window.hudObservation.calls)
      await page.setViewportSize(after)
      const resized=await checkTarget(page,after,calls+1,'resize')
      console.log('  HUD target',before.width+'×'+before.height,entry,'→',after.width+'×'+after.height,resized)
    }
    await page.setViewportSize(viewports[0])
    const dust=expectedDust(0)
    const cases=[
      {label:'旧档缺少单局纪录',save:{...firstSave,bestCombo:combo},badge:'单局星尘'},
      {label:'两项持平',save:{...firstSave,bestRunDust:dust,bestCombo:combo},badge:null},
      {label:'仅倍率破纪录',save:{...firstSave,bestRunDust:dust+100},badge:'坍缩倍率'},
      {label:'两项同时破纪录',save:{...firstSave,bestRunDust:1},badge:'单局星尘、坍缩倍率'},
    ]
    for(const {save,badge,label} of cases) {
      await launch(page,save)
      const result=await settleFixture(page,0)
      const mark=page.locator('.record-badge')
      assert.equal(await mark.count(),badge?1:0,label)
      if(badge) {
        assert(await mark.isVisible(),label)
        assert.equal(await mark.getAttribute('title'),badge,label)
      }
      const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
      assert.equal(stored.bestRunDust,Math.max(save.bestRunDust||0,result.dust))
      assert.equal(stored.bestCombo,Math.max(save.bestCombo,result.maxCombo))
    }
    await launch(page,{...firstSave,levels:{core_wake:1,capstone_big_crunch:1},endless:true,overdriveRuns:0})
    for(const tier of [1,2]) {
      const bonus='星骸强度 +'+14*tier+'% · 星尘 +'+12*tier+'%'
      assert.equal(await page.locator('.tier-bonuses').innerText(),bonus)
      assert.match(await page.locator('.clock small').innerText(),new RegExp('Tier '+tier+'$'))
      const result=await settleFixture(page,tier)
      const report=page.locator('.report-tier')
      assert.match(await report.innerText(),new RegExp('Tier '+tier+'\\b'))
      assert.equal(await report.locator('small').innerText(),bonus)
      const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
      assert.equal(stored.overdriveRuns,tier)
      console.log('  Tier',tier,'cyan HP',result.hp.toFixed(1),'dust',result.dust,bonus)
      if(tier===1) {
        await page.locator('[data-act=tree]').click()
        await page.locator('[data-map=launch]').click()
        await phase(page,'playing')
      }
    }
    await checkAtlasCenter(page)
    assert.deepEqual(errors,[])
    console.log('PASS HUD: 5 launch + 5 resize targets, 4 personal-record cases, 2 consecutive overdrive tiers, 0 console / page errors.')
  } finally {
    try {await context?.close()} finally {await server.close()}
  }
}

if(process.argv[1] && resolve(process.argv[1])===file) {
  const localChrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
  const executablePath=process.env.CHROME_PATH || (!existsSync(chromium.executablePath()) && existsSync(localChrome)?localChrome:undefined)
  const browser=await chromium.launch({headless:true,executablePath})
  try {await runHudChecks(browser)} finally {await browser.close()}
}
