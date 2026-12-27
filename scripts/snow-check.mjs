import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const local=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
let browser
try{
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  await mkdir('qa',{recursive:true})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  await page.clock.setFixedTime(new Date(2026,11,12,18,35))
  await page.addInitScript(()=>{
    const scenes=[]
    window.__THREE_DEVTOOLS__=new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe',({detail})=>{
      if(detail.isScene)scenes.push(detail)
    })
    window.snowObject=name=>scenes.map(s=>s.getObjectByName(name)).find(Boolean)
    window.snowY=(x,z)=>{
      const vertices=window.snowObject('powder-0').geometry.attributes.position
      let y=Infinity
      for(let i=0;i<vertices.count;i++){
        if(Math.hypot(x-vertices.getX(i),z-vertices.getZ(i))<.35)y=Math.min(y,vertices.getY(i))
      }
      return y
    }
  })
  // Feed an extra player into the regular multiplayer interpolation path.
  let guest,started
  await page.routeWebSocket('**/ws',socket=>{
    const server=socket.connectToServer()
    server.onMessage(message=>{
      const data=JSON.parse(message)
      if(guest&&data.players){
        const player=data.players[0]
        data.online=2
        if(started){
          const t=Math.min(1,(performance.now()-started)/1200)
          guest={x:-2.6+t*4.9,z:.62+.18*Math.sin(t*6.28),vx:t===1?0:4}
        }
        data.players.push({...player,id:'snow-test',skin:'rabbit',name:'Иней',color:1,
          state:{...player.state,...guest,started:true,yaw:-Math.PI/2}})
      }
      socket.send(JSON.stringify(data))
    })
  })
  await page.goto(local.url+'/?level=2')
  await page.waitForSelector('#status',{state:'hidden'})
  assert.deepEqual(errors,[])
  const initial=await page.evaluate(()=>[snowY(0,0),snowY(-2.6,.62),snowObject('snowfall').visible])
  assert.ok(initial[0]<.04&&initial[1]>.12&&initial[2])
  guest={x:-2.6,z:.62}
  await page.waitForFunction(()=>snowY(-2.6,.62)<.05)
  started=performance.now()
  await page.waitForFunction(()=>snowY(2.3,.62)<.05)
  await page.screenshot({path:'qa/snow.png'})
  guest=null
  await page.waitForSelector('.tag:visible',{state:'hidden'})
  assert.ok(await page.evaluate(()=>snowY(2.3,.62)<.10))
  await page.screenshot({path:'qa/snow-solo.png'})
  await page.waitForFunction(()=>snowY(-2.6,.62)>.13,null,{timeout:22000})
  assert.ok(await page.evaluate(()=>snowY(0,0)<.04))
  await page.setViewportSize({width:390,height:844})
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>!snowObject('snowfall').visible)
  await page.screenshot({path:'qa/snow-phone.png'})
  assert.deepEqual(errors,[])
  console.log('Player contact, guest footprints, snow refill and reduced motion OK')
}finally{
  await browser?.close()
  await local.close()
}
