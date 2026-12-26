import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {startServer} from '../server.mjs'

const local=process.argv[2]?null:await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const base=local?local.url+'/':process.argv[2]
const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
const browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
const errors=[]
const center=async(page,selector,id)=>{
  const box=await page.locator(selector).boundingBox()
  return {x:box.x+box.width/2,y:box.y+box.height/2,id}
}
try{
  await mkdir('qa',{recursive:true})
  for(const touch of [false,true]){
    const page=await browser.newPage({
      viewport:touch?{width:844,height:390}:{width:1280,height:720},
      hasTouch:touch,isMobile:touch,deviceScaleFactor:1
    })
    const poses=[]
    page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
      const packet=JSON.parse(payload)
      if(packet.players&&packet.players[0].skin==='dash')poses.push(packet.players[0].state)
    }))
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.addInitScript(()=>localStorage.setItem('kubo.skin','spider'))
    await page.goto(base+(touch?'?level=4':'?v=8'))
    if(!touch){
      await page.waitForSelector('#status',{state:'hidden'})
      await page.click('#course')
      await page.waitForSelector('#trainingRoom')
      await page.locator('#trainingRoom img').evaluate(img=>img.decode())
      await page.screenshot({path:'qa/room-picker.png'})
      await page.click('#trainingRoom')
    }
    await page.waitForSelector('#drillHint')
    assert.equal(await page.textContent('#name'),'Тестовая комната с платформами')
    assert.match(await page.getAttribute('#avatar','src'),/dash\.png$/)
    assert.ok(await page.isHidden('#raceStats')&&await page.isHidden('#web'))
    await page.waitForTimeout(400)
    await page.screenshot({path:touch?'qa/gym-landscape.png':'qa/gym-start.png'})
    let input
    if(touch){
      const cdp=await page.context().newCDPSession(page)
      const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      const joy=await center(page,'#stick',1),jump=await center(page,'#leap',2)
      const up={...joy,y:joy.y-58}
      await send('touchStart',joy)
      await send('touchMove',up)
      await send('touchStart',up,jump)
      await send('touchEnd',jump)
      assert.equal(await page.locator('#stick.active').count(),1,'Stick is still held')
      input=async()=>{await send('touchStart',up,jump);await send('touchEnd')}
    }else{
      await page.keyboard.down('w')
      await page.keyboard.press('Space')
      input=async()=>{await page.keyboard.press('Space');await page.keyboard.up('w')}
    }
    await page.waitForSelector('#drillStats.running',{timeout:8000}).catch(e=>{
      console.error(poses.at(-1))
      throw e
    })
    const running=page.screenshot({path:touch?'qa/wall-mobile.png':'qa/wall.png'})
    await input()
    await running
    await page.waitForSelector('#drillStats:not(.running)')
    if(local){
      assert.ok(poses.some(p=>p.wallRun&&Math.abs(p.vz)>=13))
      await page.waitForTimeout(350)
      assert.ok(poses.some(p=>p.vx>6&&p.vy>6),'Jump must push away from the wall')
      assert.ok(poses.every(p=>p.y>=0&&!p.finished&&p.falls===0))
    }
    await page.click('#refresh')
    await page.waitForSelector('#drillHint')
    if(touch){
      await page.setViewportSize({width:390,height:844})
      await page.waitForTimeout(300)
      await page.screenshot({path:'qa/gym-portrait.png'})
    }
    await page.click('#profile')
    await page.waitForSelector('#drillHelp')
    assert.equal(await page.isVisible('#choices'),false)
    await page.click('#wear')
    await page.keyboard.press('r')
    await page.waitForSelector('#message.on')
    await page.waitForTimeout(630)
    await page.screenshot({path:touch?'qa/room-wave-portrait.png':'qa/room-wave.png'})
    await page.click('#course')
    await page.click('#list a:first-child')
    await page.waitForSelector('#raceStats:visible')
    await page.waitForSelector('#status',{state:'hidden'})
    assert.match(await page.getAttribute('#avatar','src'),/spider\.png$/)
    await page.close()
    console.log(touch?'Joystick':'Keyboard','wall run, kick, room controls, respawn and saved skin OK')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();await local?.close()}
