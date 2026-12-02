// Runs against a local release build, with isolated origins and browser storage.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'

const root=fileURLToPath(new URL('../',import.meta.url))
const primary='singularity-harvest:save', legacy='singularity-harvest:v1', backup='singularity-harvest:backup'
const server=await preview({root,logLevel:'error',preview:{host:'127.0.0.1',port:0,open:false}})
const url='http://127.0.0.1:'+server.httpServer.address().port+'/'
let browser
const fixture={version:1,runs:3,dust:45,levels:{core_wake:1}}
const state=(p,s)=>p.locator('#app[data-save-state="'+s+'"]').waitFor()
const read=(page,key)=>page.evaluate(k=>localStorage.getItem(k),key)

async function pageWith(records, init) {
  const context=await browser.newContext()
  // Seed just once, before any game code, using an empty same-origin document.
  const page=await context.newPage()
  await page.route(url+'fixture',r=>r.fulfill({body:'<title>fixture</title>',contentType:'text/html'}))
  await page.goto(url+'fixture')
  await page.evaluate(records=>{for (const [key,raw] of Object.entries(records))localStorage.setItem(key,raw)},records)
  if(init)await page.addInitScript(init)
  await page.goto(url)
  return {context,page}
}

async function exported(page,label) {
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:label,exact:true}).click()])
  return readFile(await file.path(),'utf8')
}

try {
  const engineName=process.argv[2] || 'chromium'
  const engine={chromium,firefox,webkit}[engineName]
  assert(engine, 'Expected chromium, firefox or webkit')
  browser=await engine.launch(engine===chromium ? {executablePath:process.env.CHROME_PATH||undefined} : {})
  console.log('Testing saves on',engineName,browser.version())
  // Race the very first migration, before either tab has loaded a wallet.
  const racing=await browser.newContext()
  const seed=await racing.newPage()
  await seed.route(url+'fixture',r=>r.fulfill({contentType:'text/html',body:'<title>fixture</title>'}))
  await seed.goto(url+'fixture')
  await seed.evaluate(({legacy,fixture})=>localStorage.setItem(legacy,JSON.stringify(fixture)),{legacy,fixture})
  await seed.close()
  await racing.addInitScript(key=>{
    window.primaryWrites=0
    const write=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v) {
      if(k===key)window.primaryWrites++
      return write.call(this,k,v)
    }
  }, primary)
  const tabs=await Promise.all([racing.newPage(),racing.newPage()])
  await Promise.all(tabs.map(tab=>tab.goto(url)))
  const owner=await Promise.any(tabs.map(tab=>state(tab,'ready').then(()=>tab)))
  const waiting=tabs.find(tab=>tab!==owner)
  await state(waiting,'waiting')
  assert.equal(await owner.evaluate(()=>window.primaryWrites),1)
  assert.equal(await waiting.evaluate(()=>window.primaryWrites),0)
  await owner.close()
  await state(waiting,'ready')
  assert.equal(await waiting.evaluate(()=>window.primaryWrites),0)
  await racing.close()

  const {context,page:a}=await pageWith({[legacy]:JSON.stringify(fixture)})
  await state(a,'ready')
  const b=await context.newPage()
  await b.goto(url)
  await state(b,'waiting')
  assert(await b.locator('#app').evaluate(el=>el.inert))
  await a.locator('[data-act=tree]').click()
  await a.locator('[data-node=auto_magnet]').click()
  await a.locator('[data-map=buy]').click()
  await a.keyboard.press('m')
  await b.keyboard.press('m')
  await b.keyboard.press('Space')
  assert.equal(await b.locator('#interface').getAttribute('data-phase'),'title')
  const paid=JSON.parse(await read(b,primary))
  assert.deepEqual([paid.runs,paid.dust,paid.levels.auto_magnet,paid.muted],[3,30,1,true])
  // An open copy of the old release still knows only the legacy key.
  await b.evaluate(k=>localStorage.setItem(k,'{"version":1,"runs":333}'),legacy)
  await a.close()
  await state(b,'ready')
  assert.equal(await b.locator('[data-act=mute]').getAttribute('aria-pressed'),'true')
  await b.keyboard.press('m')
  const resumed=JSON.parse(await read(b,primary))
  assert.deepEqual([resumed.runs,resumed.dust,resumed.levels.auto_magnet,resumed.muted],[3,30,1,false])
  await b.locator('[data-act=settings]').click()
  await b.locator('[data-act=reset]').click()
  await b.locator('[data-act=confirm]').click()
  await b.reload()
  await state(b,'ready')
  assert.equal(JSON.parse(await read(b,primary)).runs,0)
  assert.equal(await read(b,legacy),null)
  assert.equal(await read(b,backup),null)
  await context.close()

  for(const raw of ['{broken','{"version":88,"runs":87}']){
    const {context,page}=await pageWith({[primary]:raw,[backup]:JSON.stringify(fixture)})
    await state(page,'recovery')
    assert.equal(await exported(page,'导出存档原文'),raw)
    await page.getByRole('button',{name:'恢复有效备份'}).click()
    await state(page,'ready')
    await page.reload()
    await state(page,'ready')
    await page.locator('[data-act=settings]').click()
    assert.equal(await exported(page,'导出存档原文'),raw)
    assert.equal(JSON.parse(await read(page,primary)).dust,45)
    await context.close()
  }

  const current={...fixture,version:3}
  const denied=await pageWith({[primary]:JSON.stringify(current)},()=>{
    Storage.prototype.setItem=function(){throw new DOMException('quota','QuotaExceededError')}
  })
  await state(denied.page,'ready')
  await denied.page.keyboard.press('m')
  await state(denied.page,'memory')
  await denied.page.locator('[data-act=settings]').click()
  assert.equal(JSON.parse(await exported(denied.page,'导出当前进度')).muted,true)
  assert.equal(await read(denied.page,primary),JSON.stringify(current))
  await denied.context.close()

  const noLock=await pageWith({[legacy]:JSON.stringify(fixture)},()=>{
    Object.defineProperty(navigator,'locks',{value:undefined})
  })
  await state(noLock.page,'memory')
  await noLock.page.locator('[data-act=launch]').click()
  await noLock.page.locator('#interface[data-phase=playing]').waitFor()
  assert.equal(await read(noLock.page,primary),null)
  await noLock.context.close()
  const offline=await browser.newContext({offline:true})
  const file=await offline.newPage()
  await file.goto(new URL('../dist/index.html',import.meta.url).href)
  await file.locator('#app:is([data-save-state=ready],[data-save-state=memory])').waitFor()
  const fileMode=await file.locator('#app').getAttribute('data-save-state')
  await file.keyboard.press('m')
  if (fileMode==='ready') {
    await file.reload()
    await state(file,'ready')
    assert.equal(await file.locator('[data-act=mute]').getAttribute('aria-pressed'),'true')
  } else assert(await file.getByText('仅本次有效').isVisible())
  await file.locator('[data-act=launch]').click()
  await file.locator('#interface[data-phase=playing]').waitFor()
  await offline.close()
  console.log('Offline file storage:',fileMode)
  console.log('PASS save ownership, handoff, migration, reset, raw export, recovery, write failure and unavailable locks.')
} finally {
  await browser?.close()
  await new Promise(resolve=>server.httpServer.close(resolve))
}
