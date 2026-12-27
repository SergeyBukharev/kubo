import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {startServer} from '../server.mjs'

const server=process.argv[2]?null:await startServer({port:0,host:'127.0.0.1',dbPath:':memory:',requireTelegram:false,botToken:'',botUsername:''})
const url=process.argv[2]||server.url+'/'
const errors=[]
let browser
try{
  await mkdir('qa',{recursive:true})
  const opts={executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
  browser=await chromium.launch(opts).catch(()=>chromium.launch({...opts,channel:'chrome'}))
  const page=await browser.newPage({viewport:{width:1120,height:720},deviceScaleFactor:.4,hasTouch:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  const poses=[]
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
    const m=JSON.parse(payload)
    if(m.players)poses.push(m.players[0])
    if(m.error)errors.push(m.error)
  }))
  const shot=async name=>{
    if(process.env.KUBO_MEDIA)await page.screenshot({path:'qa/orbit-'+name+'.png',scale:'css'})
  }
  const ready=async()=>{
    await page.waitForSelector('#status',{state:'hidden'})
    assert.equal(await page.isVisible('#error'),false,JSON.stringify(errors))
  }
  page.setDefaultTimeout(45000)
  await page.goto(url+'?level=5')
  await ready()
  await page.waitForSelector('#lapMeter')
  await page.waitForTimeout(850)
  await shot('start')
  await page.click('#lapMeter')
  await page.waitForTimeout(1300)
  assert.equal(await page.getAttribute('#lapMeter','aria-pressed'),'true')
  await shot('planet')
  await page.click('#lapMeter')
  await page.setViewportSize({width:375,height:812})
  await page.tap('#profile')
  await page.tap('[data-skin=spider]')
  await page.tap('#wear')
  await page.waitForSelector('#web')
  await page.waitForTimeout(1200)
  await page.tap('#web')
  await page.waitForSelector('#web.attached',{state:'attached',timeout:6000})
  await shot('web')
  console.log('Spider web attached on touch')
  await page.tap('#refresh')
  await page.setViewportSize({width:1120,height:720})
  await page.click('#profile')
  assert.equal(await page.locator('#choices button:visible').count(),5)
  await page.click('[data-skin=dash]')
  await page.fill('#runnerName','Орбита')
  await page.locator('#runnerName').press('Enter')
  await shot('heroes')
  await page.click('#wear')
  await page.waitForTimeout(300)
  if(server){
    assert.equal(poses.at(-1).skin,'dash')
    assert.equal(poses.at(-1).name,'Орбита')
  }
  await page.keyboard.down('w')
  await page.waitForFunction(()=>parseInt(document.querySelector('#lapMeter span').textContent)>=9)
  await page.keyboard.down('Space')
  await page.waitForTimeout(430)
  await page.keyboard.up('Space')
  await shot('dash')
  console.log('Running',poses.at(-1)?.state.z)
  await page.waitForFunction(()=>document.getElementById('lapLabel').textContent==='Круг 2',null,{timeout:120000})
  await page.waitForSelector('#finishBoard')
  await page.waitForTimeout(500)
  assert.equal(await page.isVisible('#panel'),false)
  assert.match(await page.textContent('#finishBoard'),/Орбита/)
  if(server){
    assert.ok(poses.some(p=>p.state.wallRun),'Jetpack did not engage')
    assert.ok(poses.some(p=>p.state.laps===1&&!p.state.finished&&p.state.z< -120.1))
  }
  await page.keyboard.up('w')
  await shot('lap')
  await page.setViewportSize({width:375,height:812})
  const stats=await page.locator('#raceStats').boundingBox()
  const meter=await page.locator('#lapMeter').boundingBox()
  assert.ok(stats.x+stats.width<meter.x,'Lap meter covers the timer')
  assert.equal(await page.isVisible('#finishBoard .featured.mine img'),true)
  await shot('portrait')
  await page.click('#refresh')
  await page.waitForSelector('#finishBoard',{state:'hidden'})
  assert.deepEqual(errors,[])
  console.log('Five heroes, nickname, curved run, jetpack, lap, restart, spider and no game interruption OK')
}finally{
  await browser?.close()
  await server?.close()
}
