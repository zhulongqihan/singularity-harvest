import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export async function runSawChecks(browser,url) {
  const context=await browser.newContext({viewport:{width:1280,height:720}})
  try {
    const page=await context.newPage(), errors=[]
    page.on('pageerror',e=>errors.push(String(e)))
    const act=name=>page.locator('[data-act="'+name+'"]:visible').first()
    const phase=name=>page.locator('#interface[data-phase="'+name+'"]').waitFor({timeout:50000})
    const wallet=()=>page.evaluate(()=>localStorage.getItem('singularity-harvest:save'))
    const meter=()=>page.locator('[data-field=practice-progress]').textContent()
    const hold=async(x,y)=>{await page.mouse.move(x,y);await page.mouse.down()}
    await page.goto(url);await phase('title')
    await page.waitForFunction(()=>localStorage.getItem('singularity-harvest:save')!==null)
    const original=await wallet()

    await act('settings').click()
    await page.locator('.practice-choice summary').click()
    await act('saw-immediate').click();await phase('playing')
    await hold(640,360)
    await page.waitForFunction(()=>/切割 \+[1-9]/.test(document.querySelector('[data-field=practice-progress]')?.textContent))
    await page.keyboard.press('p');await page.mouse.up();await act('end-early').click()
    await phase('summary')
    const report=page.locator('.practice-report')
    assert.match(await report.innerText(),/其中切割所得\s*\+[1-9]/)
    assert.match(await report.innerText(),/最高坍缩\s*—/)
    assert.equal(await wallet(),original)

    await act('saw-release').click();await phase('playing')
    await hold(640,360)
    await page.waitForFunction(()=>/待兑现 \+[1-9]/.test(document.querySelector('[data-field=practice-progress]')?.textContent))
    await page.keyboard.press('p');await page.mouse.up()
    const held=await meter()
    await act('resume').click()
    assert.equal(await meter(),held)
    await hold(640,360)
    // Sweep until a real target has entered the orbit following cancellation.
    for(const [x,y] of [[450,240],[820,460],[380,510],[910,230],[620,500]]) {
      await page.mouse.move(x,y,{steps:5})
      await page.waitForTimeout(180)
      if(Number(await page.locator('[data-field=count]').textContent())>0)break
    }
    assert(Number(await page.locator('[data-field=count]').textContent())>0)
    await page.mouse.up()
    await page.waitForFunction(()=>document.querySelector('[data-field=practice-progress]')?.textContent==='待兑现 +0')
    await page.keyboard.press('p');await act('end-early').click();await phase('summary')
    assert.match(await report.innerText(),/最高坍缩\s*×/)
    assert.equal(await wallet(),original)
    // A full run with no release shows its forfeited premium and no fictitious multiplier.
    await act('saw-release').click();await phase('playing')
    await hold(640,360);await phase('summary');await page.mouse.up()
    assert.match(await report.innerText(),/收尾未兑现\s*[1-9]/)
    assert.match(await report.innerText(),/最高坍缩\s*—/)
    await act('leave-practice').click();await phase('title')
    assert.equal(await wallet(),original)
    assert.deepEqual(errors,[])
    console.log('PASS saw trials: both modes, same-field replay, paused bonus, landed payout, expiry, early exit and unchanged campaign save')
  } finally { await context.close() }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const {chromium}=await import('playwright'), {preview}=await import('vite')
  const server=process.env.PLAYTEST_URL ? undefined :
    await preview({logLevel:'error',preview:{host:'127.0.0.1',port:0}})
  try {
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined})
    try {
      await runSawChecks(browser,process.env.PLAYTEST_URL || 'http://127.0.0.1:'+server.httpServer.address().port+'/')
    } finally { await browser.close() }
  } finally { if(server) await server.close() }
}
