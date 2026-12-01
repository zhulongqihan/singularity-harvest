import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { runHudChecks } from './hud-check.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const folder=resolve(root,process.env.SCREENSHOT_DIR || 'docs/screenshots')
await mkdir(folder,{recursive:true})
const url=process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/'
const localChrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.CHROME_PATH || (!existsSync(chromium.executablePath()) && existsSync(localChrome) ? localChrome : undefined)
const browser=await chromium.launch({headless:true,executablePath})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.setDefaultTimeout(15000)
const shot=async name=>{await page.screenshot({path:resolve(folder,name+'.png')});console.log(name)}
const phase=()=>page.locator('#interface').getAttribute('data-phase')
const waitPhase=async mode=>{await page.locator('#interface[data-phase="'+mode+'"]').waitFor({timeout:90000})}
const button=act=>page.locator('[data-act="'+act+'"]:visible')
const readSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('singularity-harvest:v1')))
const press=async (x,y,ms)=>{await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(ms);await page.mouse.up()}
const seededLevels={
  core_wake:5,grav_horizon:5,grav_vortex:4,grav_well_mult:4,grav_aftershock:2,
  wpn_saw:1,wpn_shrapnel:4,wpn_lightning:3,wpn_double_ring:2,wpn_arc_overload:2,wpn_supernova:2,
  eco_time:4,eco_density:5,eco_volatile:4,eco_gold:4,eco_comet:3,eco_chain_feast:2,auto_magnet:4
}
try {
  const offline = await browser.newContext({ offline: true })
  try {
    const local = await offline.newPage()
    local.on('pageerror', e => errors.push(String(e)))
    await local.goto(pathToFileURL(resolve(root,'index.html')).href, {waitUntil:'commit'})
    await local.locator('[data-act="launch"]:visible').click()
    await local.locator('#interface[data-phase="playing"]').waitFor()
    assert.equal(fileURLToPath(local.url()),resolve(root,'dist/index.html'))
    console.log('PASS: double-click source index.html and launch with network offline')
  } finally {
    await offline.close()
  }
  await page.addInitScript(()=>{let seed=0x513344;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)})
  // Observe text actually painted onto the game canvas, including transient
  // labels that the accessibility tree cannot represent.
  await page.addInitScript(()=>{
    const feedback=window.paintFeedback={preview:'',combo:'',gains:[],styles:new Set()}
    const sample=document.createElement('canvas').getContext('2d')
    const palette=new Map(['#458f9d','#7ef2ff','#efffff','#ffbd6735'].map(color=>{
      sample.strokeStyle=color
      return [sample.strokeStyle,color]
    }))
    const proto=CanvasRenderingContext2D.prototype, fill=proto.fillText, stroke=proto.stroke
    proto.fillText=function(label,...rest) {
      if(this.canvas.id==='space'){
        if(/^×[\d.]+ · \d+$/.test(label))feedback.preview=label
        else if(/^×[\d.]+$/.test(label))feedback.combo=label
        else if(/^\+\d+$/.test(label) && feedback.gains.length<32)feedback.gains.push(label)
      }
      return fill.call(this,label,...rest)
    }
    proto.stroke=function(...args) {
      if(this.canvas.id==='space' && palette.has(this.strokeStyle)) feedback.styles.add(palette.get(this.strokeStyle))
      return stroke.apply(this,args)
    }
  })
  await page.goto(url)
  await waitPhase('title')
  await shot('01-title')
  await button('settings').click()
  assert(await page.getByLabel('主音量',{exact:true}).isVisible())
  await page.keyboard.press('Escape')
  await page.keyboard.press('m')
  assert.equal((await readSave()).muted,true)
  await page.keyboard.press('m')
  await button('launch').click()
  await page.mouse.move(640,360)
  await page.mouse.down()
  await page.waitForTimeout(850)
  assert(Number(await page.locator('[data-field=count]').textContent())>0)
  assert(await page.evaluate(()=>/^×[\d.]+ · \d+$/.test(window.paintFeedback.preview)))
  assert.equal(await page.locator('.first-guide').evaluate(el=>getComputedStyle(el).bottom),'72px')
  await shot('02-accretion')
  await page.mouse.up()
  await page.locator('.first-guide.dismissed').waitFor()
  await page.waitForFunction(()=>window.paintFeedback.combo && window.paintFeedback.gains.length)
  const points=[[880,230],[1010,460],[640,510],[340,440],[270,230],[600,275]]
  for(let i=0;i<24 && await phase()==='playing';i++){
    const [x,y]=points[i%points.length]
    await press(x,y,640)
    await page.waitForTimeout(200)
  }
  await waitPhase('summary')
  const first=await readSave()
  assert(first.dust>=40 && first.totalKills>0)
  assert.equal(first.bestRunDust,first.dust)
  assert(await page.locator('.record-badge').isVisible())
  assert((await page.locator('.report dl').innerText()).includes('坍缩次数'))
  await page.keyboard.press('Space')
  await waitPhase('tree')
  const world=page.locator('.atlas-world')
  const matrix=()=>world.getAttribute('transform')
  const dragBefore=await matrix()
  const scale=page.locator('[data-map=scale]')
  const defaultScale=await scale.textContent()
  await page.mouse.move(320,370);await page.mouse.down();await page.mouse.move(380,415,{steps:5});await page.mouse.up()
  assert.notEqual(await matrix(),dragBefore,'pan')
  const zoomBefore=await matrix()
  await page.mouse.wheel(0,180);await page.waitForTimeout(120)
  assert.notEqual(await matrix(),zoomBefore,'zoom')
  await page.keyboard.press('r')
  await page.waitForFunction(transform=>document.querySelector('.atlas-world').getAttribute('transform')===transform,dragBefore)
  assert.equal(await scale.textContent(),defaultScale)
  const node=id=>page.locator('[data-node="'+id+'"]')
  const magnet=node('auto_magnet'), eco=node('eco_time')
  assert(await magnet.evaluate(el=>el.classList.contains('affordable')))
  await magnet.click()
  assert.equal((await readSave()).levels.auto_magnet,undefined,'first click previews')
  await magnet.click()
  assert.equal((await readSave()).levels.auto_magnet,1)
  assert(await magnet.locator('.atlas-ripple').count())
  await eco.dblclick()
  assert.equal((await readSave()).levels.eco_time,1,'a double-click purchases exactly one level')
  await node('grav_horizon').click()
  if(await page.locator('[data-map=buy]').isEnabled())await page.locator('[data-map=buy]').click()
  await page.locator('[data-map=center]').click()
  await page.waitForTimeout(280)
  await page.mouse.move(1150,650)
  await shot('04-skill-tree')
  await page.locator('[data-map=launch]').click()
  await waitPhase('playing')
  await page.mouse.move(640,360)
  await page.keyboard.down('Space');await page.waitForTimeout(220);await page.keyboard.up('Space')
  await page.waitForFunction(()=>Boolean(document.querySelector('[data-field=combo]')?.textContent))
  console.log('Fresh run:',JSON.stringify(first),'quick purchase and double-click passed')

  // The late-game fixture enters through the same versioned save loader as a returning player.
  await page.evaluate(levels=>{
    const key='singularity-harvest:v1', saved=JSON.parse(localStorage.getItem(key))
    Object.assign(saved,{levels,runs:18,dust:7920,cores:18,totalKills:1964,totalTime:715,bestCombo:18.7})
    localStorage.setItem(key,JSON.stringify(saved))
  },{...seededLevels,grav_auto_nova:1})
  await page.reload();await waitPhase('title')
  const clockStart=new Date('2026-01-01T12:00:00Z')
  await page.clock.install({time:clockStart})
  await page.clock.pauseAt(new Date(clockStart.getTime()+1000))
  await button('launch').click();await waitPhase('playing')
  await page.mouse.move(640,360);await page.mouse.down();await page.clock.runFor(65);await page.mouse.up()
  await page.clock.runFor(285)
  assert(await page.locator('[data-field=combo]').textContent())
  assert(await page.evaluate(()=>window.paintFeedback.styles.has('#458f9d')),'auto-nova progress arc')
  assert(await page.evaluate(()=>window.paintFeedback.styles.has('#7ef2ff')),'chain lightning')
  assert(await page.evaluate(()=>window.paintFeedback.styles.has('#ffbd6735') && window.paintFeedback.styles.has('#efffff')),'nova beams')
  await shot('03-collapse-chain')
  await page.clock.resume()
  await page.reload();await button('tree').click();await waitPhase('tree')
  assert((await page.locator('[data-node=core_wake].maxed').textContent()).includes('MAX'))
  await page.locator('[data-map=capstone]').click()
  await page.locator('[data-map=buy]').click()
  await waitPhase('ending');await waitPhase('monument')
  await shot('05-endgame')
  assert((await readSave()).endless)
  await page.setViewportSize({width:1920,height:1080})
  assert(await page.locator('.monument h2').evaluate(el=>{
    const range=document.createRange()
    range.selectNodeContents(el)
    return range.getClientRects().length===1
  }),'monument title fits on one line at 1080p')
  await button('launch').click();await waitPhase('playing')
  assert((await page.locator('.clock').textContent()).includes('无尽超载'))
  assert((await page.locator('.clock').textContent()).includes('Tier 1'))
  assert((await page.locator('.tier-bonuses').textContent()).includes('+14% · 星尘 +12%'))
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth && document.documentElement.scrollHeight===innerHeight))
  await page.reload()
  await page.setViewportSize({width:390,height:844})
  const launchBox=await button('launch').boundingBox()
  assert(launchBox && launchBox.x>=0 && launchBox.x+launchBox.width<=390 && launchBox.y+launchBox.height<=844)
  await button('settings').click();await button('reset').click();await page.getByRole('button',{name:'保留存档'}).click()
  assert((await readSave()).endless,'cancel preserves progress')
  await button('settings').click();await button('reset').click();await button('confirm').click()
  assert.equal(await readSave(),null,'confirm clears this game save')
  assert.equal((await button('launch').textContent()).trim(),'启动奇点')
  assert.deepEqual(errors,[])
  await runHudChecks(browser)
  console.log('PASS: title, settings, mute, accretion, collapse, settlement, pan, zoom, purchases, next run, late combat, finale, endless and viewport checks. 0 console errors, 0 uncaught page errors.')
} catch(error) {
  console.error('Phase:',await phase(),'browser errors:',errors)
  throw error
} finally {
  await browser.close()
}
