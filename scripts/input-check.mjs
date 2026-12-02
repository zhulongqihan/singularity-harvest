import assert from 'node:assert/strict'

// The production handlers receive native mouse, keyboard and multi-touch input.
// Read the same live simulation instance as the HUD geometry checks.
export async function checkFlightInput(page,touch) {
  const point={x:640,y:394,id:1}
  const second={x:300,y:200,id:2}
  const send=(type,touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints})
  const state=()=>page.evaluate(()=>{
    const s=window.hudObservation.run
    return [s.charging,s.collapseCount,s.implosion]
  })
  const guide=page.locator('.first-guide')
  await send('touchStart',[point])
  assert.match(await guide.innerText(),/拖过星骸/)
  await send('touchStart',[point,second])
  await send('touchEnd',[second])
  assert.deepEqual(await state(),[true,0,0],'second finger released independently')
  await send('touchCancel',[])
  assert.deepEqual(await state(),[false,0,0],'OS cancellation discards charge')
  assert(!(await guide.getAttribute('class')).includes('dismissed'))

  await page.mouse.move(640,360)
  await page.mouse.down()
  await page.keyboard.down('Space')
  assert.match(await guide.innerText(),/空格/)
  await page.mouse.up()
  assert.deepEqual(await state(),[true,0,0],'keyboard still holds the orbit')
  await page.keyboard.up('Space')
  await page.waitForFunction(()=>window.hudObservation.run.collapseCount===1)
  assert((await guide.getAttribute('class')).includes('dismissed'))

  await page.mouse.down()
  // Crossing another control must keep the same pointer until its actual up.
  const settings=await page.locator('[data-act=settings]:visible').boundingBox()
  await page.mouse.move(settings.x+5,settings.y+5)
  assert.deepEqual(await state(),[true,1,0])
  await page.mouse.up()
  await page.waitForFunction(()=>window.hudObservation.run.collapseCount===2)
  assert.equal(await page.locator('dialog[open]').count(),0)

  await page.mouse.move(640,360)
  await page.evaluate(()=>{
    const canvas=document.querySelector('#space')
    canvas.addEventListener('gotpointercapture',e=>canvas.releasePointerCapture(e.pointerId),{once:true})
  })
  await page.mouse.down()
  await page.mouse.move(650,360)
  await page.mouse.move(660,360)
  await page.mouse.up()
  assert.deepEqual(await state(),[false,2,0],'lost capture cannot fire on the later up')
}
