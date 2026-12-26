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
    const label=mobile?'Touch':'Space'
    await page.goto(server.url+'/?level=1&room=JUMP'+(mobile?1:2))
    await page.waitForSelector('#status',{state:'hidden'})
    await page.waitForSelector('#leap[data-left="2"]',{state:'attached'})
    const cdp=mobile&&await page.context().newCDPSession(page)
    const rect=mobile&&await page.locator('#leap').boundingBox()
    const finger=mobile&&{x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:1}
    const down=()=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]}):page.keyboard.down('Space')
    const up=()=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):page.keyboard.up('Space')
    // Queue both events without waiting for a slow renderer to acknowledge the press.
    const tap=()=>Promise.all([down(),up()])
    async function until(test,reason){
      const stop=Date.now()+7000
      while(!test()){
        if(Date.now()>=stop)assert.fail(label+' '+reason+' '+JSON.stringify([commands.at(-1),states.at(-1),errors]))
        await page.waitForTimeout(25)
      }
    }
    await until(()=>states.at(-1)?.grounded,'missing initial state')
    const floor=states.at(-1).y
    async function flight(name,action,count=1){
      states.length=commands.length=0
      await action()
      await until(()=>states.some(p=>!p.grounded),name+' did not take off')
      // Keep monitoring for five grounded snapshots to catch jumps on landing.
      await until(()=>states.slice(-5).every(p=>p.grounded),name+' did not settle')
      const takeoff=states.findIndex(p=>!p.grounded)
      const landing=states.findIndex((p,i)=>i>takeoff&&p.grounded)
      assert.ok(states.slice(landing).every(p=>p.grounded&&!p.airJumpUsed),label+' '+name+' auto-jump or no recharge')
      const impulses=commands.flatMap((p,i)=>p.jump?[i]:[])
      assert.equal(impulses.length,count,label+' '+name+' jump impulses')
      for(const i of impulses)assert.equal(commands[i+1]?.jump,false,label+' jump impulse must end immediately')
      if(count===2)assert.ok(states.some(p=>p.airJumpUsed&&!p.grounded&&p.vy>0),label+' missing air jump')
      else assert.ok(!states.some(p=>p.airJumpUsed),label+' '+name+' spent the air jump')
      return Math.max(...states.map(p=>p.y))-floor
    }
    const short=await flight('tap',tap)
    assert.ok(short>=.8&&short<=1.5,label+' short jump height '+short)
    assert.equal(commands.at(-1).jumpDown,false,label+' tap stayed held')

    const held=await flight('hold',async()=>{
      await down()
      if(!mobile)await down() // Playwright sets repeat on a second keydown without keyup.
    })
    assert.ok(Math.abs(held-2.125)<.05&&held>short,label+' held jump height '+held)
    assert.ok(commands.slice(commands.findIndex(p=>p.jump)).every(p=>p.jumpDown===true),label+' lost hold')
    await up()
    await until(()=>commands.at(-1)?.jumpDown===false,'missing release')

    await flight('double tap',()=>Promise.all([tap(),page.waitForTimeout(100).then(tap)]),2)
    assert.equal(commands.at(-1).jumpDown,false,label+' double tap stayed held')
    assert.deepEqual(errors,[])
    await page.close()
    console.log(label,'tap',short.toFixed(3),'m, hold',held.toFixed(3),'m, double jump and recharge verified')
  }
}finally{
  await browser?.close()
  await server.close()
}
