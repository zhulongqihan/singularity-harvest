import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

const root=fileURLToPath(new URL('..',import.meta.url))
const server=await preview({root,logLevel:'error',preview:{host:'127.0.0.1',port:0,open:false}})
const url='http://127.0.0.1:'+server.httpServer.address().port+'/'
let browser
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  const act=id=>page.locator('[data-act="'+id+'"]:visible').first()
  const phase=name=>page.locator('#interface[data-phase="'+name+'"]').waitFor()
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('singularity-harvest:save')))
  const ordinary=({focusExposure,...progress})=>progress
  await page.goto(url)
  await phase('title')
  assert.equal(await act('focus-info').count(),0)
  // Load a completed campaign through the production migration path.
  await page.addInitScript(()=>{
    if(!sessionStorage.getItem('focus-fixture')){
      sessionStorage.setItem('focus-fixture','1')
      localStorage.removeItem('singularity-harvest:save')
      localStorage.setItem('singularity-harvest:v1',JSON.stringify({
        version:2,endless:true,runs:18,dust:7200,cores:12,totalKills:1080,
        highestTier:4,selectedTier:3,levels:{core_wake:5,capstone_big_crunch:1}
      }))
    }
  })
  await page.reload()
  await act('focus-info').click()
  assert((await page.locator('dialog[open]').innerText()).includes('5.5 秒'))
  const before=ordinary(await save())
  await act('focus-exposure').click()
  await phase('playing')
  await phase('summary')
  assert.equal((await save()).focusExposure.successes,0,'timeout with no input')

  await act('focus-exposure').click()
  await phase('playing')
  await page.setViewportSize({width:390,height:844})
  const box=await page.locator('#space').boundingBox()
  assert.equal(box.width,box.height,'rotation preserves a square playfield')
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
  await page.mouse.down()
  await page.waitForTimeout(400)
  await page.mouse.move(box.x+box.width*560/960,box.y+box.height/2)
  await page.waitForFunction(()=>document.querySelector('[data-field=practice-progress]').textContent.includes('现在松手'))
  await page.mouse.up()
  await phase('summary')
  const result=await save()
  assert.deepEqual(ordinary(result),before,'challenge modified campaign or tier')
  assert.equal(result.focusExposure.attempts,2)
  assert.equal(result.focusExposure.successes,1)
  assert(result.focusExposure.bestCapture>=6)
  assert((await page.locator('.report').innerText()).includes('双影合印'))
  await act('focus-exposure').click()
  await phase('playing')
  await page.keyboard.press('Escape')
  await act('end-early').click()
  await phase('summary')
  const early=await save()
  assert.deepEqual(ordinary(early),before)
  assert.deepEqual(early.focusExposure,{...result.focusExposure,attempts:3})
  await act('leave-practice').click()
  await phase('title')
  assert.equal(await page.locator('#space.focus-exposure-field').count(),0)
  await page.reload()
  await phase('title')
  await act('archive').click()
  await page.locator('[data-tab=focus]').click()
  const plate=await page.locator('.focus-plate').innerText()
  assert(plate.includes('双影合印') && plate.includes('尝试 3 次 · 成功 1 次'))
  assert.deepEqual(errors,[])
  console.log('PASS focus exposure: locked fresh game, old ending, timeout, rotated retry, manual success, early exit, isolated progress and persistent special plate.')
} finally {
  await browser?.close()
  await server.close()
}
