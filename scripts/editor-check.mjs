import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { startServer } from '../server.mjs'

const {url,close} = await startServer({
  port:0, host:'127.0.0.1', dbPath:':memory:', requireTelegram:false, botToken:'', botUsername:''
})
const key = 'kubo.sky.editor.v1'
const seed = {
  index:1,
  level:{name:'Три острова',theme:0,platforms:[
    {x:0,y:2,z:0,w:6,d:6,type:'start'},
    {x:0,y:2,z:-8,w:6,d:6,type:'normal'},
    {x:0,y:2,z:-16,w:6,d:6,type:'finish'}
  ]}
}

async function check(browser, touch) {
  const page = await browser.newPage({
    viewport:touch ? {width:390,height:844} : {width:1280,height:800},
    isMobile:touch, hasTouch:touch, timezoneId:'Europe/Moscow', reducedMotion:'reduce'
  })
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  await page.clock.setFixedTime(new Date('2026-04-01T11:37:00Z'))
  await page.addInitScript(({key,seed}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed))
  }, {key,seed})
  const draft = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
  const open = async () => {
    await page.goto(url+'/editor.html')
    await page.waitForSelector('#marker')
    await page.evaluate(()=>document.fonts.ready)
  }
  await open()
  assert.deepEqual(await draft(), seed)
  const press = selector => touch ? page.tap(selector) : page.click(selector)
  for(const type of ['spikes','sweeper','laser']){
    const selector = '[data-type="'+type+'"]'
    assert.ok(await page.isVisible(selector),'Missing obstacle: '+type)
    await press(selector)
    assert.equal((await draft()).level.platforms[1].type,type)
    assert.equal(await page.getAttribute(selector,'aria-pressed'),'true')
    assert.ok(await page.isVisible('#obstacle-hint'))
    assert.ok((await page.innerText('#obstacle-hint')).trim())
    await page.screenshot({path:join(tmpdir(),'kubo-'+(touch?'touch':'editor')+'-'+type+'.png')})
    await press('#clear-obstacle')
    assert.equal((await draft()).level.platforms[1].type,'normal')
    assert.ok(await page.isHidden('#obstacle-hint'))
    await press('#undo')
    assert.equal((await draft()).level.platforms[1].type,type)
    await press('#undo')
  }
  assert.deepEqual(await draft(),seed)
  assert.equal(await page.locator('#hero').count(),1,'The preview needs a reach selector')
  const maxReach = () => page.textContent('#reach-value')
  const catReach = await maxReach()
  assert.match(catReach,/\d.*м/)
  for (const hero of ['human','rabbit','spider']) {
    await press('#hero')
    if (hero === 'human') {
      assert.equal(await page.locator('#hero-choices button').count(),4)
      await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-choices.png':'kubo-editor-choices.png')})
    }
    await press('[data-hero="'+hero+'"]')
    assert.equal(await page.getAttribute('#hero-portrait','src'),hero+'.png')
    assert.notEqual(await maxReach(),catReach)
  }
  assert.match(await maxReach(),/28.*м/)
  const zoneCenter = await page.locator('#marker').boundingBox()
  const freeWidth = (await page.locator('.panel').boundingBox()).x || page.viewportSize().width
  assert.ok(Math.abs(zoneCenter.x+zoneCenter.width/2 - (freeWidth-80)/2)<8,'Centre the range in the free part of the overview')
  await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-reach.png':'kubo-editor-reach.png')})
  const zone = await page.locator('#scene').screenshot()
  await press('#show-reach')
  assert.equal(await page.getAttribute('#show-reach','aria-pressed'),'false')
  assert.ok(!zone.equals(await page.locator('#scene').screenshot()),'The range must be drawn in the scene')
  await press('#show-reach')
  assert.equal(await page.getAttribute('#show-reach','aria-pressed'),'true')
  assert.deepEqual(await draft(),seed,'Reach previews must not change the course')
  await press('#hero')
  await press('[data-hero="cat"]')
  await press('#raise')
  assert.notEqual(await maxReach(),catReach,'Dropping down to the target increases jump range')
  await press('#undo')
  assert.equal(await maxReach(),catReach)
  assert.deepEqual(await draft(),seed)
  await press('#fit')
  const view = await page.locator('#scene').boundingBox()
  const panel = await page.locator('.panel').boundingBox()
  // The centre of this straight, symmetric course falls on the middle island.
  const x = Math.round((panel.x || view.width)/2)
  const y = Math.round(view.y+view.height/2+(touch ? 25 : -24))
  const session = await page.context().newCDPSession(page)
  const finger = (type,points) => session.send('Input.dispatchTouchEvent', {
    type:'touch'+type, touchPoints:points.map(([x,y],id)=>({x,y,id}))
  })
  const spawn = page.locator('#spawn')
  assert.ok(await spawn.isVisible(),'The overview must show where the runner starts')
  const start = await spawn.boundingBox()
  if (!touch) {
    for (const button of ['left','middle']) {
      await page.mouse.move(x,y)
      if (button === 'left') await page.keyboard.down('Control')
      await page.mouse.down({button})
      await page.mouse.move(x+30,y+(button === 'left' ? -62 : 62),{steps:3})
      const height = Number(await page.inputValue('#y'))
      assert.ok(button === 'left' ? height>2 : height<2,'Drag up or down to preview elevation')
      assert.deepEqual(await draft(),seed)
      assert.deepEqual(await spawn.boundingBox(),start,'Height drag must not pan or zoom')
      await page.mouse.up({button})
      if (button === 'left') await page.keyboard.up('Control')
      assert.deepEqual((await draft()).level.platforms[1],{...seed.level.platforms[1],y:height})
      await page.click('#undo')
      assert.deepEqual(await draft(),seed)
      assert.ok(await page.isDisabled('#undo'),'One elevation drag, one undo')
    }
    await page.mouse.move(x,y)
    await page.mouse.down({button:'middle'})
    await page.mouse.move(x,y-75)
    await page.keyboard.press('Escape')
    await page.mouse.up({button:'middle'})
    assert.equal(await page.inputValue('#y'),'2')
    assert.deepEqual(await draft(),seed)
    await page.keyboard.press('ArrowUp')
    assert.equal(await page.inputValue('#y'),'2.5')
    await page.keyboard.press('ArrowDown')
    assert.deepEqual(await draft(),seed)
    for(const [shortcut,field,expected] of [
      ['ArrowLeft','x',-.5],['ArrowRight','x',.5],
      ['Shift+ArrowLeft','w',5.5],['Shift+ArrowRight','w',6.5],
      ['Shift+ArrowUp','d',6.5],['Shift+ArrowDown','d',5.5]
    ]){
      await page.keyboard.press(shortcut)
      assert.deepEqual((await draft()).level.platforms[1],{...seed.level.platforms[1],[field]:expected},shortcut)
      await page.keyboard.press('Control+z')
      assert.deepEqual(await draft(),seed)
    }
    await page.focus('#x')
    await page.keyboard.press('ArrowLeft')
    assert.deepEqual(await draft(),seed,'Arrow keys in fields must not move an island')
    await page.locator('#x').blur()
  }
  await press('#move-right')
  assert.equal((await draft()).level.platforms[1].x,.5)
  await press('#move-left')
  assert.deepEqual(await draft(),seed)
  await press('#resize-mode')
  assert.equal(await page.getAttribute('#resize-mode','aria-pressed'),'true')
  await press('#move-right')
  await press('#raise')
  assert.deepEqual((await draft()).level.platforms[1],{...seed.level.platforms[1],w:6.5,d:6.5})
  await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-resize.png':'kubo-editor-resize.png')})
  await press('#move-left')
  await press('#lower')
  assert.deepEqual(await draft(),seed)
  await press('#move-mode')
  await press('#third-person')
  assert.equal(await page.getAttribute('#third-person','aria-pressed'),'true')
  assert.match(await page.textContent('#reach-label'),/№1/)
  assert.ok(await spawn.isHidden())
  assert.deepEqual(await draft(),seed,'Camera changes must leave the course untouched')
  await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-runner.png':'kubo-editor-runner.png')})
  await press('#raise')
  assert.equal((await draft()).level.platforms[1].y,2.5)
  await press('#lower')
  assert.deepEqual(await draft(),seed)
  await press('#third-person')
  assert.match(await page.textContent('#reach-label'),/№2/)
  assert.deepEqual(await spawn.boundingBox(),start,'The overview must retain its framing')
  await press('#previous')
  await press('#raise')
  assert.ok((await spawn.boundingBox()).y<start.y,'Raising the start must move the spawn marker')
  await press('#undo')
  await press('#next')
  await open()
  assert.deepEqual(await draft(),seed)
  if (touch) await finger('Start',[[x,y]])
  else {
    await page.mouse.move(x,y)
    await page.mouse.down()
  }
  for (const dx of [14,26,43]) {
    if (touch) await finger('Move',[[x+dx,y]])
    else await page.mouse.move(x+dx,y)
  }
  assert.notEqual(await page.inputValue('#x'),'0','X changes before release')
  assert.notEqual(await page.inputValue('#z'),'-8','Z changes before release')
  assert.deepEqual(await draft(),seed,'A preview must not overwrite the saved course')
  if (touch) await finger('End',[])
  else await page.mouse.up()
  const moved = await draft()
  const p = moved.level.platforms[1]
  assert.ok(p.x>0 && p.z< -8 && Number.isInteger(p.x*2) && Number.isInteger(p.z*2))
  assert.equal(p.y,2)
  await page.click('#undo')
  assert.deepEqual(await draft(),seed)
  assert.ok(await page.isDisabled('#undo'),'A drag must use exactly one history entry')
  await page.click('#redo')
  await open()
  assert.deepEqual(await draft(),moved)
  const marker = page.locator('#marker')
  const before = await marker.boundingBox()
  if (touch) {
    await finger('Start',[[x+35,y]])
    await finger('Start',[[x+35,y],[x-30,y]])
    await finger('Move',[[x+80,y],[x-80,y]])
    await finger('End',[])
    assert.deepEqual(await draft(), moved, 'Pinching must not move an island')
    const after = await marker.boundingBox()
    assert.ok(after.x-before.x>12,'Pinch must zoom the camera when starting on an island')
  } else {
    await page.mouse.move(x+35,y)
    await page.mouse.down()
    await page.mouse.move(x+130,y)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    assert.deepEqual(await draft(),moved,'Escape must cancel the gesture')
    await page.mouse.move(x+35,y)
    await page.mouse.down()
    await page.mouse.move(8000,y)
    await page.mouse.up()
    assert.equal((await draft()).level.platforms[1].x,40)
    assert.equal((await draft()).level.platforms[1].z,-160)
    await page.click('#undo')
    assert.deepEqual(await draft(),moved)
  }
  await page.click('#fit')
  const oldAngle = await marker.boundingBox()
  await page.mouse.move(26,y)
  await page.mouse.down()
  await page.mouse.move(112,y-32,{steps:3})
  await page.mouse.up()
  assert.notDeepEqual(await marker.boundingBox(),oldAngle,'Dragging the sky rotates the camera')
  assert.deepEqual(await draft(),moved)
  await page.click('#fit')
  assert.equal(await page.textContent('#time-display'),'14:37')
  await page.focus('#time')
  await page.keyboard.press('Home')
  assert.equal(await page.textContent('#time-display'),'00:00')
  const sky = {clip:{x:0,y:185,width:40,height:60}}
  await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-night.png':'kubo-editor-night.png')})
  const night = await page.screenshot(sky)
  await page.click('#now')
  assert.equal(await page.textContent('#time-display'),'14:37')
  await page.screenshot({path:join(tmpdir(),touch?'kubo-touch-day.png':'kubo-editor-day.png')})
  const day = await page.screenshot(sky)
  assert.ok(!day.equals(night),'Changing time must affect the sky beyond the controls')
  assert.deepEqual(await draft(),moved,'Preview lighting must not change the course')
  const ghost = '[data-type="ghost"]'
  await press(ghost)
  assert.equal((await draft()).level.platforms[1].type,'ghost')
  assert.equal(await maxReach(),'Призрак','A ghost cannot be a takeoff point for a cat')
  assert.match(await page.textContent('#distance'),/Паутина.*Стоять нельзя/)
  await press('#next')
  assert.match(await page.textContent('#distance'),/От призрака/)
  await press('#previous')
  await open()
  assert.equal(await page.getAttribute(ghost,'aria-pressed'),'true')
  if (touch) {
    for (const [width,height] of [[320,568],[540,320],[568,320],[640,360],[844,390]]) {
      await page.setViewportSize({width,height})
      await page.waitForFunction(()=>document.querySelector('#scene').clientWidth===innerWidth)
      const blocked = await page.locator('.tools button:not(:disabled), #handles button:not(:disabled), #types button, #distance').evaluateAll(buttons =>
        buttons.filter(button => {
          const r = button.getBoundingClientRect()
          return !button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        }).map(button => button.id || button.dataset.type))
      assert.deepEqual(blocked,[],`Preview controls must be tappable at ${width}×${height}`)
      await press('[data-type="normal"]')
      await press(ghost)
      assert.equal((await draft()).level.platforms[1].type,'ghost')
    }
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log(touch?'Touch':'Mouse','spawn, reach overlays, cameras, shift-resize, arrows, drag, undo, persistence and lighting OK')
}

let browser
try {
  const options = {args:['--enable-unsafe-swiftshader']}
  browser = await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  await check(browser,false)
  await check(browser,true)
} finally {
  await browser?.close()
  await close()
}
