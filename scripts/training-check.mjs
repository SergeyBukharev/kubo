import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {startServer} from '../server.mjs'
import {PerspectiveCamera,Vector3} from 'three'
import {chaseCamera} from '../public/chase.js'
import {training} from '../public/training.js'
import {createPlayer} from '../public/physics.js'

const local=process.argv[2]?null:await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const base=local?local.url+'/':process.argv[2]
const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
const browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
const errors=[]
async function waitForPose(page,test,message){
  if(!local)return
  const until=Date.now()+3000
  while(!test()&&Date.now()<until)await page.waitForTimeout(20)
  assert.ok(test(),message)
}
function projectStart(page,x,y,z){
  const {width,height}=page.viewportSize(),aspect=width/height
  const camera=new PerspectiveCamera(57+Math.min(1,Math.max(0,1.28-aspect))*20,aspect,.075,190)
  chaseCamera(camera,training.platforms,training.bounds)(5,createPlayer(training),0,0)
  const v=new Vector3(x,y,z).project(camera)
  return [Math.round(width*(v.x+1)/2),Math.round(height*(1-v.y)/2)]
}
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
    const poses=[],spider=[]
    page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
      const packet=JSON.parse(payload)
      if(packet.players&&packet.players[0].skin==='dash')poses.push(packet.players[0].state)
      if(packet.players&&packet.players[0].skin==='spider')spider.push(packet.players[0].state)
    }))
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.addInitScript(()=>{if(!localStorage.getItem('kubo.skin'))localStorage.setItem('kubo.skin','rabbit')})
    await page.goto(base+(touch?'?level=4':'?v=10'))
    if(!touch){
      await page.waitForSelector('#status',{state:'hidden'})
      await page.click('#course')
      await page.waitForSelector('#trainingRoom')
      await page.locator('#trainingRoom .mapIsland').waitFor()
      await page.screenshot({path:'qa/room-picker.png'})
      await page.click('#trainingRoom')
      await page.waitForURL('**/?level=4')
    }
    await page.waitForSelector('#loading[hidden]',{state:'attached'})
    await page.waitForSelector('#drillHint')
    assert.equal(await page.textContent('#name'),'Уровень 4')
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
    await waitForPose(page,()=>poses.some(p=>p.wallRun&&Math.abs(p.vz)>=13),'Server must confirm the wall run')
    const running=page.screenshot({path:touch?'qa/wall-mobile.png':'qa/wall.png'})
    await input()
    await running
    await page.waitForSelector('#drillStats:not(.running)')
    if(local){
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
    assert.deepEqual(await page.locator('#choices button:visible').evaluateAll(btn=>btn.map(b=>b.dataset.skin)),['dash','spider'])
    await page.click('#wear')
    await page.keyboard.press('r')
    await page.waitForSelector('#message.on')
    await page.waitForTimeout(630)
    await page.screenshot({path:touch?'qa/room-wave-portrait.png':'qa/room-wave.png'})
    await page.click('#profile')
    await page.click('[data-skin=spider]')
    await page.waitForSelector('#webHint')
    assert.match(await page.textContent('#webHint'),/28/)
    await page.screenshot({path:touch?'qa/gym-heroes-mobile.png':'qa/gym-heroes.png'})
    await page.click('#wear')
    await page.reload()
    await page.waitForSelector('#loading[hidden]',{state:'attached'})
    await page.waitForSelector('#drillHint')
    assert.match(await page.getAttribute('#avatar','src'),/spider\.png$/)
    if(touch)assert.ok(await page.isVisible('#web'))
    const target=projectStart(page,1.25,1.5,-24)
    if(!touch){
      await page.mouse.move(...target)
      await page.waitForSelector('#reticle[data-state=ready]')
      assert.match(await page.textContent('#reticle span'),/2[3-5],\d м/)
      await page.screenshot({path:'qa/gym-spider-aim.png'})
      await page.mouse.down()
    }else await page.touchscreen.tap(...target)
    await page.waitForSelector('#web.attached',{state:'attached',timeout:5500})
    await page.screenshot({path:touch?'qa/gym-spider-mobile.png':'qa/gym-spider.png'})
    await page.waitForSelector('#web:not(.attached)',{state:'attached',timeout:9000})
    if(!touch)await page.mouse.up()
    if(local){
      assert.ok(spider.some(p=>p.webTarget===3&&p.webPoint.z< -22))
      await waitForPose(page,()=>spider.some(p=>p.ground===3),'Reached the distant deck')
    }
    await page.click('#refresh')
    await page.waitForSelector('#drillHint')
    if(touch)await page.setViewportSize({width:844,height:390})
    await page.waitForTimeout(550)
    const wall=projectStart(page,6.6,4.5,-20)
    if(touch)await page.touchscreen.tap(...wall)
    else {await page.mouse.move(...wall);await page.mouse.down()}
    await page.waitForSelector('#web.attached',{state:'attached',timeout:5500})
    await waitForPose(page,()=>spider.some(p=>p.webTarget===5),'Wall grip')
    if(touch)await page.tap('#leap')
    else await page.keyboard.press('Space')
    await page.waitForSelector('#web:not(.attached)',{state:'attached'})
    if(!touch)await page.mouse.up()
    await page.click('#profile')
    await page.click('[data-skin=dash]')
    await page.click('#wear')
    assert.ok(await page.isHidden('#web'))
    await page.goto(base+'?level=4&skin=spider')
    await page.waitForSelector('#drillHint')
    assert.match(await page.getAttribute('#avatar','src'),/spider\.png$/)
    if(touch){
      await page.tap('#profile')
      await page.screenshot({path:'qa/gym-heroes-landscape.png'})
      await page.tap('#wear')
      await page.tap('#web')
      await page.waitForSelector('#web.attached',{state:'attached',timeout:4000})
      await page.tap('#leap')
    }
    await page.click('#course')
    await page.click('#list a:first-child')
    await page.waitForSelector('#raceStats:visible')
    await page.waitForSelector('#status',{state:'hidden'})
    assert.match(await page.getAttribute('#avatar','src'),/rabbit\.png$/)
    await page.click('#profile')
    assert.equal(await page.locator('#choices button:visible').count(),4)
    assert.ok(await page.isHidden('[data-skin=dash]'))
    await page.close()
    console.log(touch?'Joystick':'Keyboard','wall run, kick, Spider at 24 m, wall grip, respawn and separate skins OK')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close();await local?.close()}
