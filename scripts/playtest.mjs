import { mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { checkProgression, checkTouchExposure } from './progression-check.mjs'
import { archiveCheck, checkCatalog, checkSizes, earlyExit, freezeAndResume, postcard, tierChecks } from './m3-check.mjs'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const folder=resolve(root,process.env.SCREENSHOT_DIR || 'output/screenshots')
const tmp=resolve(root,'output/tmp')
await mkdir(tmp,{recursive:true})
Object.assign(process.env,{TEMP:tmp,TMP:tmp,TMPDIR:tmp})
const {chromium}=await import('playwright')
const {runHudChecks}=await import('./hud-check.mjs')
await mkdir(folder,{recursive:true})
let preview
if (!process.env.PLAYTEST_URL) {
  const {preview:serve}=await import('vite')
  preview=await serve({root,logLevel:'error',preview:{host:'127.0.0.1',port:0,open:false}})
}
const url=process.env.PLAYTEST_URL || 'http://127.0.0.1:'+preview.httpServer.address().port+'/'
const localChrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.CHROME_PATH || (!existsSync(chromium.executablePath()) && existsSync(localChrome) ? localChrome : undefined)
const browser=await chromium.launch({headless:true,executablePath})
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.setDefaultTimeout(15000)
const shot=async name=>{
  const png=await page.screenshot({path:resolve(folder,name+'.png')})
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1280,720],name+' 1280x720')
  console.log(name)
}
const phase=()=>page.locator('#interface').getAttribute('data-phase')
const waitPhase=async mode=>{await page.locator('#interface[data-phase="'+mode+'"]').waitFor({timeout:90000})}
const button=act=>page.locator('[data-act="'+act+'"]:visible')
const readSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('singularity-harvest:save')))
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
    const feedback=window.paintFeedback={preview:'',combo:'',gains:[],styles:new Set(),plateX:null}
    const sample=document.createElement('canvas').getContext('2d')
    const palette=new Map(['#458f9d','#7ef2ff','#efffff','#ffbd6735'].map(color=>{
      sample.strokeStyle=color
      return [sample.strokeStyle,color]
    }))
    window.seenToasts=new Set()
    const scanToasts=()=>{
      for (const el of document.querySelectorAll('[data-toast]')) {
        if(el.getClientRects().length && getComputedStyle(el).visibility!=='hidden' && el.textContent.trim())window.seenToasts.add(el.dataset.toast)
      }
    }
    new MutationObserver(scanToasts).observe(document,{subtree:true,attributes:true,childList:true,characterData:true})
    const proto=CanvasRenderingContext2D.prototype, fill=proto.fillText, stroke=proto.stroke
    const drawImage=proto.drawImage
    proto.drawImage=function(source,...args) {
      if(this.canvas.id==='space' && source.width===980 && source.height===650 && args.length===4)feedback.plateX=args[0]
      return drawImage.call(this,source,...args)
    }
    proto.fillText=function(label,...rest) {
      if(this.canvas.id==='space'){
        if(/^×[\d.]+ · \d+ 颗$/.test(label))feedback.preview=label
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
  await checkSizes(page,'title',['.title-copy','[data-act=launch]'])
  await page.mouse.move(40,330)
  await page.waitForFunction(()=>Number.isFinite(window.paintFeedback.plateX))
  await page.waitForTimeout(850)
  const leftPlate=await page.evaluate(()=>window.paintFeedback.plateX)
  await page.mouse.move(1220,330)
  await page.waitForFunction(left=>window.paintFeedback.plateX > left+15,leftPlate)
  await page.mouse.move(925,290)
  await shot('01-title')
  await checkCatalog(page)
  await button('settings').click()
  assert(await page.getByLabel('主音量',{exact:true}).isVisible())
  const ambience=page.locator('input[data-ambience]')
  await ambience.setChecked(false)
  assert.equal((await readSave()).ambience,false)
  await ambience.setChecked(true)
  assert.equal((await readSave()).ambience,true)
  await page.keyboard.press('Escape')
  await page.keyboard.press('m')
  assert.equal((await readSave()).muted,true)
  await page.keyboard.press('m')
  await button('launch').click()
  await checkSizes(page,'flight',['.clock','.capture','[data-field=dust]'])
  await page.mouse.move(640,360)
  await page.mouse.down()
  await page.waitForTimeout(850)
  assert(Number(await page.locator('[data-field=count]').textContent())>0)
  assert(await page.evaluate(()=>/^×[\d.]+ · \d+ 颗$/.test(window.paintFeedback.preview)))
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
  assert((await page.locator('.run-excerpt').textContent()).trim().length>4,'fresh observation excerpt')
  assert.match(await page.locator('.record-fields').textContent(),/单局星尘/)
  assert((await page.locator('.report dl').innerText()).includes('坍缩次数'))
  assert(await page.evaluate(()=>window.seenToasts?.has('unlock')), 'first archive unlock toast reached the UI')
  const reportPng=await postcard(page,tmp,'report-postcard')
  await checkSizes(page,'summary',['.report','[data-act=postcard]'])
  await page.setViewportSize({width:844,height:390})
  await page.locator('.harvested').click()
  assert.equal(await phase(),'summary','reading the report stays on the report')
  await page.locator('.report').hover()
  await page.mouse.wheel(0,500)
  await page.waitForFunction(()=>{
    const panel=document.querySelector('.report')
    return panel.scrollHeight <= panel.clientHeight || panel.scrollTop>0
  })
  await page.setViewportSize({width:1280,height:720})
  await page.locator('.report [data-act=postcard]').blur()
  await page.keyboard.press('Space')
  await waitPhase('tree')
  await archiveCheck(page)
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
  await node('grav_horizon').click()
  assert.equal((await readSave()).dust,first.dust,'default selection also previews on its first click')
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
  await checkSizes(page,'chart',['.atlas-launch','[data-map=center]'])
  await shot('04-skill-tree')
  await page.locator('[data-map=launch]').click()
  await waitPhase('playing')
  await page.mouse.move(640,360)
  await page.keyboard.down('Space');await page.waitForTimeout(220);await page.keyboard.up('Space')
  await page.waitForFunction(()=>Boolean(document.querySelector('[data-field=combo]')?.textContent))
  await freezeAndResume(page)
  await earlyExit(page)
  assert.equal((await readSave()).runs,2)
  assert.equal((await readSave()).observations.anomaly,null,'first two flights have no anomaly')
  await page.locator('[data-map=launch]').click();await waitPhase('playing')
  const runLength=20+4*((await readSave()).levels.eco_time||0)
  const anomaly=page.locator('[data-toast=anomaly]:visible')
  await anomaly.waitFor({timeout:60000})
  const seconds=parseFloat(await page.locator('[data-field=time]').textContent())
  const fraction=seconds/runLength
  assert(fraction>=.55-.1/runLength && fraction<=.65+.1/runLength,'third-flight anomaly outside remaining time window: '+fraction)
  console.log('Third flight anomaly',await anomaly.textContent(),seconds+'/'+runLength+' seconds remaining')
  await earlyExit(page)
  assert((await readSave()).archiveIds.includes('anomaly'),'third-flight encounter unlocks its contact sheet')
  console.log('Fresh run:',JSON.stringify(first),'quick purchase and double-click passed')

  // The late-game fixture enters through the same versioned save loader as a returning player.
  await page.evaluate(levels=>{
    const key='singularity-harvest:save', saved=JSON.parse(localStorage.getItem(key))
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
  await page.clock.resume()
  await page.locator('[data-toast=anomaly]:visible').waitFor({timeout:60000})
  await freezeAndResume(page)
  await earlyExit(page)
  assert((await readSave()).observations.anomaly, 'anomaly persisted to archive')
  await waitPhase('tree')
  await archiveCheck(page,{shot})
  // The observed anomaly and species have now been catalogued in play. Expose
  // the next flight after the previous notifications have naturally faded.
  await page.locator('[data-toast=unlock]').waitFor({state:'hidden'})
  await page.reload();await waitPhase('title')
  const tick=await page.evaluate(()=>Date.now())
  await page.clock.pauseAt(new Date(tick+350))
  await button('launch').click();await waitPhase('playing')
  await page.mouse.move(640,360);await page.mouse.down();await page.clock.runFor(65);await page.mouse.up()
  await page.clock.runFor(285)
  assert(await page.evaluate(()=>window.paintFeedback.styles.has('#7ef2ff') && window.paintFeedback.styles.has('#efffff')),
    'second exposure contains a live chain and nova beam')
  assert(await page.locator('[data-toast=unlock]').isHidden(), 'capture after unlock notices cleared')
  await shot('03-collapse-chain')
  await page.clock.resume()
  await earlyExit(page)
  assert((await page.locator('[data-node=core_wake].maxed').textContent()).includes('MAX'))
  await page.locator('[data-map=capstone]').click()
  await page.locator('[data-map=buy]').click()
  await waitPhase('ending');await button('expose').click();await waitPhase('monument')
  await shot('05-endgame')
  assert((await readSave()).endless)
  const monumentPng=await postcard(page,tmp,'monument-postcard')
  await page.setViewportSize({width:320,height:568})
  await button('postcard').scrollIntoViewIfNeeded()
  assert(await button('postcard').evaluate(el=>{
    const r=el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }),'short-screen postcard can be reached by scrolling')
  await page.setViewportSize({width:1280,height:720})
  assert(!reportPng.equals(monumentPng),'two distinct postcard images')
  await checkSizes(page,'monument',['.monument','[data-act=postcard]'])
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
  await page.setViewportSize({width:1280,height:720})
  await waitPhase('summary')
  await button('tree').click();await waitPhase('tree')
  await tierChecks(page)
  await page.reload()
  await page.setViewportSize({width:390,height:844})
  const launchBox=await button('launch').boundingBox()
  assert(launchBox && launchBox.x>=0 && launchBox.x+launchBox.width<=390 && launchBox.y+launchBox.height<=844)
  await button('settings').click();await button('reset').click();await page.getByRole('button',{name:'保留存档'}).click()
  assert((await readSave()).endless,'cancel preserves progress')
  await button('settings').click();await button('reset').click();await button('confirm').click()
  assert.equal((await readSave()).runs,0,'reset persists a fresh primary and prevents re-import')
  assert.equal((await button('launch').textContent()).trim(),'启动奇点')
  assert.deepEqual(errors,[])
  await checkProgression(browser,url)
  await checkTouchExposure(browser,url)
  await runHudChecks(browser)
  console.log('PASS M3: parallax, four species, archives/medals/read flags, unlock toast, anomaly, pause/resume, early extraction, two 1200x630 postcard downloads, chosen overdrive tier, six screenshots, responsive controls and M2 regression. 0 console errors, 0 uncaught page errors.')
} catch(error) {
  console.error('Phase:',await phase(),'browser errors:',errors)
  await page.screenshot({path:resolve(tmp,'last-browser-failure.png'),timeout:3000}).catch(()=>{})
  throw error
} finally {
  await browser.close()
  await preview?.close()
}
