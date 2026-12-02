import assert from 'node:assert/strict'

// All actions go through the release UI. The only fixtures are the starting wallet,
// a fixed random stream for the comet's entry lane, and the browser's animation clock.
export async function checkProgression(browser, url) {
  const context=await browser.newContext({viewport:{width:1280,height:720}})
  const key='singularity-harvest:save'
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  const act=id=>page.locator('[data-act="'+id+'"]:visible').first()
  const map=id=>page.locator('[data-map="'+id+'"]:visible')
  const node=id=>page.locator('[data-node="'+id+'"]')
  const phase=id=>page.locator('#interface[data-phase="'+id+'"]').waitFor()
  const ready=()=>page.locator('#app[data-save-state=ready]').waitFor()
  const save=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key)
  const seed=async wallet=>{
    await page.evaluate(({key,wallet})=>localStorage.setItem(key,JSON.stringify(wallet)),{key,wallet})
    await page.reload();await ready()
  }
  try {
    await page.goto(url);await ready()
    await seed({version:2,runs:4,dust:5000,levels:{core_wake:5,wpn_saw:5,grav_horizon:1,grav_well_mult:1}})
    await act('tree').click()
    assert.deepEqual((await save()).coreMilestones,{})
    await node('grav_aftershock').click()
    assert.match(await page.locator('.core-path').innerText(), /击碎暗物质彗星获得/)
    for (const id of ['eco_time','eco_density','eco_volatile','eco_gold','eco_comet']) {
      await map('core-path').click()
      assert.equal(await node(id).getAttribute('class').then(s=>s.includes('selected')),true)
      await map('buy').click()
    }
    assert.deepEqual((await save()).coreMilestones,{costSeen:4,cometUnlocked:4})
    const start=new Date('2026-01-01T12:00:00Z')
    await page.clock.install({time:start})
    await page.clock.pauseAt(new Date(start.getTime()+1000))
    await page.evaluate(()=>{Math.random=()=>.5})
    await map('launch').click();await phase('playing')
    await page.clock.runFor(15700)
    await page.mouse.move(1190,560)
    for(let i=0;i<8;i++) {
      await page.mouse.down();await page.clock.runFor(480);await page.mouse.up()
      await page.clock.runFor(170)
      await page.mouse.move(1260-Math.max(0,i*.65-.7)*205,576-Math.max(0,i*.65-.7)*63)
    }
    await page.clock.runFor(6500);await phase('summary')
    const caught=await save()
    assert(caught.cores>=1)
    assert.deepEqual(caught.coreMilestones,{costSeen:4,cometUnlocked:4,cometCaught:5,coreEarned:5})
    await page.clock.resume()

    await seed({...caught,dust:7000,cores:16,levels:{...caught.levels,wpn_supernova:1,grav_binary:1,auto_dark_amp:1}})
    await act('tree').click();await map('capstone').click()
    assert.match(await page.locator('.atlas-catalyst').innerText(),/\+240% → \+60%/)
    await map('buy').click();await phase('ending')
    const paid=await save()
    assert.equal(paid.dust,1000);assert.equal(paid.cores,4);assert.equal(paid.endingExposure.stage,'shutter')
    await page.reload();await ready();await phase('ending')
    await act('expose').focus()
    await page.keyboard.down('Space')
    assert.equal(await act('expose').innerText(),'松开曝光')
    await page.keyboard.up('Space')
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).endingExposure?.elapsed>=1,key)
    await page.reload();await ready();await phase('ending')
    assert.equal(await act('expose').count(),0)
    await act('skip-ending').click();await phase('monument')
    const completed=await save()
    assert.equal(completed.endingExposure,undefined)
    assert.deepEqual([completed.dust,completed.cores,completed.runs],[1000,4,5])

    // An older completed save loads into the title and can replay without a charge.
    await seed({...completed,version:2})
    await phase('title');await act('settings').click();await act('replay-ending').click()
    await act('expose').click();await phase('monument')
    assert.deepEqual(await save(),completed)
    assert.deepEqual(errors,[])
    console.log('PASS core guidance, five revealed prerequisites, real comet capture, catalyst trade, finale reload/skip and legacy replay.')
  } finally {await context.close()}
}

export async function checkTouchExposure(browser,url) {
  const context=await browser.newContext({viewport:{width:320,height:568},hasTouch:true,reducedMotion:'reduce'})
  try {
    const page=await context.newPage()
    const ready=()=>page.locator('#app[data-save-state=ready]').waitFor()
    const act=id=>page.locator('[data-act="'+id+'"]:visible').first()
    await page.goto(url);await ready()
    await page.evaluate(()=>localStorage.setItem('singularity-harvest:save',JSON.stringify({version:2,endless:true,runs:10})))
    await page.reload();await ready()
    await act('settings').tap()
    await act('replay-ending').tap()
    await act('expose').tap()
    // A compatibility click must not pass through to the newly drawn skip control.
    await page.locator('.last-exposure').getByText('底片显影中').waitFor({timeout:2000})
    await act('skip-ending').tap()
    await page.locator('#interface[data-phase=monument]').waitFor()
  } finally {await context.close()}
}
