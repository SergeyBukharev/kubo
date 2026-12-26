import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const server=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
let browser
try{
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  for(const mobile of [true,false]){
    const page=await browser.newPage({
      viewport:mobile?{width:375,height:730}:{width:920,height:570},
      deviceScaleFactor:.5,hasTouch:mobile,isMobile:mobile
    })
    const commands=[],states=[],errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
    page.on('websocket',ws=>{
      ws.on('framesent',({payload})=>{const p=JSON.parse(payload);if(p.type==='input')commands.push(p)})
      ws.on('framereceived',({payload})=>{const p=JSON.parse(payload);if(p.players)states.push(p.players[0].state)})
    })
    await page.goto(server.url+'/?level=1&room=JUMP')
    await page.waitForSelector('#status',{state:'hidden'})
    await page.waitForSelector('#leap[data-left="2"]',{state:'attached'})
    const rect=await page.locator('#leap').boundingBox()
    const press=()=>mobile?page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2):page.keyboard.press('Space')
    await press()
    await page.waitForTimeout(170)
    await press()
    const stop=Date.now()+7000
    while(!states.some(p=>p.airJumpUsed)&&Date.now()<stop)await page.waitForTimeout(35)
    assert.ok(states.some(p=>p.airJumpUsed&&!p.grounded&&p.vy>0),'Server should register the second jump')
    assert.equal(commands.filter(p=>p.jump).length,2)
    assert.ok(commands[commands.findIndex(p=>p.jump)+1]?.jump===false)
    await page.waitForTimeout(1400)
    assert.ok(states.at(-1).grounded&&!states.at(-1).airJumpUsed)
    assert.deepEqual(errors,[])
    await page.close()
    console.log((mobile?'Touch':'Space')+' double jump and recharge verified')
  }
}finally{
  await browser?.close()
  await server.close()
}
