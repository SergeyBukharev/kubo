import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const server=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
let browser
try{
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  await mkdir('qa',{recursive:true})
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:.75,hasTouch:true,isMobile:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await page.addInitScript(()=>{
    localStorage.setItem('kubo.best.1','14.28')
    localStorage.setItem('kubo.best.2','21.19')
    localStorage.setItem('kubo.best.5','NaN')
    localStorage.setItem('kubo.best.aa3bacb9ff','1')
  })
  // Supply a confirmed landing without depending on wall-run timing in software WebGL.
  let landed=false
  await page.routeWebSocket('**/ws',socket=>{
    const server=socket.connectToServer()
    let level
    server.onMessage(message=>{
      const data=JSON.parse(message)
      if(data.type==='welcome')level=data.level
      if(landed&&level==='4'&&data.type==='state'){
        Object.assign(data.players[0].state,{goalTime:10.24,started:true})
      }
      socket.send(JSON.stringify(data))
    })
  })
  const ready=async n=>{
    await page.waitForSelector('#status',{state:'hidden'})
    assert.equal(await page.textContent('#name'),'Уровень '+n)
    assert.equal(await page.isVisible('#error'),false)
  }
  await page.goto(server.url+'/?level=3')
  await ready(3)
  await page.tap('#course')
  await page.waitForSelector('#panel.mapOpen',{timeout:4000})
  const nodes=page.locator('#list a')
  assert.equal(await nodes.count(),5)
  assert.equal(await page.locator('#list .done').count(),2)
  assert.equal(await page.textContent('#mapCount'),'2 / 5')
  assert.equal(await page.getAttribute('#list [aria-current]','href'),'./?level=3')
  for(const [width,height] of [[390,844],[320,568],[844,390],[1280,720]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(270)
    for(const a of await nodes.all()){
      const r=await a.boundingBox()
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,JSON.stringify({width,height,r}))
      assert.ok(r.width>=44&&r.height>=44)
      await a.click({trial:true,timeout:3000})
    }
    await page.screenshot({path:'qa/map-'+width+'.png',scale:'css'})
  }
  await page.tap('#trainingRoom')
  await page.waitForURL('**/?level=4')
  await ready(4)
  landed=true
  await page.waitForSelector('#drillNext',{timeout:8000})
  assert.equal(await page.isVisible('#panel'),false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('kubo.best.4')),'10.24')
  await page.tap('#drillNext')
  await page.waitForURL('**/?level=5*')
  await ready(5)
  await page.tap('#course')
  assert.equal(await page.textContent('#mapCount'),'3 / 5')
  assert.ok(await page.locator('#trainingRoom.done').isVisible())
  await page.goto(server.url+'/?view=map')
  await page.waitForSelector('#panel.mapOpen')
  assert.equal(await page.textContent('#mapCount'),'3 / 5')
  await page.tap('#panel .close')
  await ready(1)
  assert.equal(await page.isVisible('#panel'),false)
  assert.deepEqual(errors,[])
  console.log('Map, existing records, responsive controls, gym landing and next level OK')
}finally{
  await browser?.close()
  await server.close()
}
