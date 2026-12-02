import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const sizes = [{ width:1280, height:720 }, { width:1920, height:1080 }, { width:390, height:844 }]
const act = (page, id) => page.locator('[data-act="'+id+'"]:visible').first()
const phase = (page, id) => page.locator('#interface[data-phase="'+id+'"]').waitFor()
const save = page => page.evaluate(() => JSON.parse(localStorage.getItem('singularity-harvest:save')))

export async function viewportCheck(page, label, elements) {
  const viewport = page.viewportSize()
  const issues = await page.evaluate(selectors => {
    const problems = []
    if (document.documentElement.scrollWidth > innerWidth+1 || document.documentElement.scrollHeight > innerHeight+1) {
      problems.push('document overflows')
    }
    for (const selector of selectors) {
      const all = [...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden')
      if (!all.length) problems.push(selector+' absent')
      for (const el of all) {
        const r = el.getBoundingClientRect()
        if (r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1) problems.push(selector+' outside '+JSON.stringify(r))
      }
    }
    return problems
  }, elements)
  assert.deepEqual(issues, [], label+' at '+JSON.stringify(viewport)+': '+issues.join(', '))
}

export async function checkSizes(page, label, selectors) {
  for (const size of sizes) {
    await page.setViewportSize(size)
    await page.waitForTimeout(90)
    await viewportCheck(page,label,selectors)
    if (label==='chart' || label==='tier-chart') {
      const collisions=await page.evaluate(()=>{
        const buttons=['.atlas-bank','.atlas-tier:not([hidden])','.archive-key','.atlas-heading']
          .map(q=>[q,document.querySelector(q)?.getBoundingClientRect()])
          .filter(([,r])=>r?.width>0 && r?.height>0)
        return buttons.flatMap(([name,r],i)=>buttons.slice(i+1).filter(([,o])=>
          r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top).map(([other])=>[name,other]))
      })
      assert.deepEqual(collisions,[],'overlapping chart controls at '+JSON.stringify(size))
    }
  }
  await page.setViewportSize(sizes[0])
}

export async function checkCatalog(page) {
  const specimens = page.locator('[data-act=specimen]')
  assert.equal(await specimens.count(), 4)
  for (let i=0;i<4;i++) {
    await specimens.nth(i).click()
    const dialog = page.locator('dialog[open]')
    const text = await dialog.innerText()
    assert(text.includes('耐久') && text.includes('基础星尘') && dialog, 'specimen stats')
    assert((await dialog.locator('p').allTextContents()).join('').length >= 15, 'specimen description')
    await page.keyboard.press('Escape')
    await dialog.waitFor({state:'hidden'})
  }
}

export async function archiveCheck(page, { shot } = {}) {
  await act(page,'archive').click()
  const panel = page.locator('dialog.archive-panel[open]')
  await panel.waitFor()
  await panel.locator('[data-tab=logs]').click()
  const entries = panel.locator('[data-archive-id]')
  assert.equal(await entries.count(), 12, 'all twelve evidence entries')
  const before = await save(page)
  const unlocked = before.archiveIds.find(id=>!before.readArchive.includes(id)) || before.archiveIds[0]
  assert(unlocked,'archive reached after evidence was earned')
  await panel.locator('[data-archive-id="'+unlocked+'"]').click()
  assert((await save(page)).readArchive.includes(unlocked), 'entry read flag persisted')
  if (shot) {
    await checkSizes(page, 'archive', ['dialog.archive-panel[open]', '[data-tab=logs]', '[data-tab=medals]'])
    const anomaly=panel.locator('[data-archive-id=anomaly]')
    await anomaly.click()
    await shot('06-archive')
  }
  await panel.locator('[data-tab=medals]').click()
  assert.equal(await panel.locator('.medal').count(),8)
  assert((await panel.locator('.medal.earned').allTextContents()).some(text=>text.includes('第一张试片')), 'earned medal with title')
  await page.keyboard.press('Escape')
  await panel.waitFor({state:'hidden'})
}

export async function postcard(page, tmp, name) {
  const [download] = await Promise.all([page.waitForEvent('download'), act(page,'postcard').click()])
  const expected=name==='report-postcard'?/^singularity-exposure-\d+\.png$/:/^singularity-first-light-\d+\.png$/
  assert.match(download.suggestedFilename(), expected)
  assert.equal(await download.failure(), null)
  const path = join(tmp,name+'.png')
  await download.saveAs(path)
  const data = await readFile(path)
  assert.equal(data.subarray(0,8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)], [1200,630], name+' PNG dimensions')
  assert(data.length > 18000, 'populated postcard')
  console.log(name+' downloaded',download.suggestedFilename(),data.length+' bytes, 1200x630')
  return data
}

export async function freezeAndResume(page) {
  await page.mouse.move(620,340); await page.mouse.down()
  await page.keyboard.press('Escape')
  await act(page,'resume').waitFor()
  const time = page.locator('[data-field=time]')
  const paused = await time.textContent()
  await page.mouse.up()
  await page.waitForTimeout(400)
  assert.equal(await time.textContent(), paused, 'timer stable while paused')
  await act(page,'archive').click()
  const archive=page.locator('dialog.archive-panel[open]')
  await archive.waitFor()
  await archive.locator('[data-tab=medals]').click()
  await archive.locator('[data-archive-close]').click()
  await act(page,'resume').waitFor()
  assert.equal(await time.textContent(),paused,'opening the archive preserved the paused run')
  await act(page,'resume').click()
  await phase(page,'playing')
  await page.waitForFunction(value=>document.querySelector('[data-field=time]')?.textContent !== value,paused)
  await page.keyboard.press('p');await act(page,'resume').waitFor()
  await page.keyboard.press('p');await act(page,'resume').waitFor({state:'hidden'})
}

export async function earlyExit(page) {
  await page.keyboard.press('Escape')
  await act(page,'end-early').click()
  await phase(page,'tree')
}

export async function tierChecks(page) {
  const down = page.locator('[data-map=tier-down]'), up=page.locator('[data-map=tier-up]')
  const selected=page.locator('[data-map=tier]'), bonus=page.locator('[data-tier-bonus]')
  await checkSizes(page,'tier-chart',['.atlas-launch','[data-map=tier]','[data-tier-bonus]'])
  assert.equal((await save(page)).highestTier,2,'finishing Tier 1 authorizes Tier 2')
  assert.equal(await selected.inputValue(),'2')
  assert(await up.isDisabled())
  assert.match(await bonus.textContent(),/28%.*24%/)
  await down.click()
  assert.equal(await selected.inputValue(),'1')
  assert(await down.isDisabled())
  assert.match(await bonus.textContent(),/14%.*12%/)
  await up.click()
  assert.equal((await save(page)).selectedTier,2,'selected tier persisted')
  await page.locator('[data-map=launch]').click()
  await phase(page,'playing')
  assert.match(await page.locator('.clock').textContent(),/Tier 2/)
  await earlyExit(page)
  assert.equal((await save(page)).highestTier,2,'early exit earns no next tier')
}
