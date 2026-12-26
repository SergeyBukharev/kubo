import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { startServer } from '../server.mjs'

const server=process.argv[2]?null:await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const url=process.argv[2]||server.url+'/'
const errors=[]
let browser
try{
  await mkdir('qa',{recursive:true})
  const options={executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  for(const touch of [false,true]){
    const viewport=touch?{width:844,height:390}:{width:1152,height:720}
    const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch})
    page.setDefaultTimeout(16000)
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto(url+'?room=POWER'+Date.now().toString().slice(-3))
    const state=selector=>page.waitForSelector(selector,{state:'attached'})
    const choose=async skin=>{
      await page.click('#profile')
      await page.click('[data-skin='+skin+']')
      await page.screenshot({path:'qa/powers-'+skin+(touch?'-mobile':'')+'.png'})
      await page.click('#wear')
      await page.waitForSelector('#panel',{state:'hidden'})
      await page.waitForTimeout(300)
    }
    await page.waitForSelector('#status',{state:'hidden'})
    await state('#leap[data-left="2"]')
    const cdp=await page.context().newCDPSession(page)
    const finger=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    async function center(id,selector){
      const {x,y,width,height}=await page.locator(selector).boundingBox()
      return {id,x:x+width/2,y:y+height/2}
    }
    if(touch){
      const power=await center(1,'#ability')
      await finger('touchStart',power)
      await state('#game.slow')
      await finger('touchEnd')
      await state('#game:not(.slow)')
      const origin={x:220,y:140,id:1},second={x:460,y:140,id:2}
      await finger('touchStart',origin,second)
      await finger('touchMove',origin,{...second,x:560})
      await finger('touchEnd')
      await page.tap('#recenter')
    }else{
      await page.keyboard.down('Shift')
      await state('#game.slow')
      await page.keyboard.up('Shift')
      await state('#game:not(.slow)')
      await page.mouse.move(450,350)
      await page.mouse.wheel(0,250)
      await page.keyboard.press('c')
    }
    await choose('human')
    if(touch){
      // Hold ability while jumping with a second finger.
      const a=await center(1,'#ability'),j=await center(2,'#leap')
      assert.ok(Math.hypot(a.x-j.x,a.y-j.y)>65)
      await finger('touchStart',a,j)
    }else{
      await page.keyboard.down('Shift')
      await page.keyboard.press('Space')
    }
    await state('#ability.active')
    await page.waitForTimeout(220)
    await page.screenshot({path:touch?'qa/glider-mobile.png':'qa/glider.png'})
    if(touch)await finger('touchEnd')
    else await page.keyboard.up('Shift')
    await state('#ability:not(.active)')
    await page.click('#refresh')
    await choose('rabbit')
    await state('#leap[data-left="3"]')
    assert.ok(await page.isHidden('#ability'))
    // Observe every transition, even if a low frame rate would skip a short
    // state between two remote selector polls.
    await page.evaluate(()=>{
      const leap=document.querySelector('#leap')
      window.counts=[]
      const observe=new MutationObserver(()=>window.counts.push(leap.dataset.left))
      observe.observe(leap,{attributes:true,attributeFilter:['data-left']})
    })
    const jump=touch?await center(3,'#leap'):null
    for(let press=0;press<3;press++){
      if(touch){await finger('touchStart',jump);await finger('touchEnd')}
      else await page.keyboard.press('Space')
      await page.waitForTimeout(65)
    }
    await page.waitForTimeout(2200)
    const digits=await page.evaluate(()=>window.counts.join(''))
    assert.match(digits,/2.*1.*0.*3/)
    if(touch){
      await page.setViewportSize({width:360,height:740})
      await choose('cat')
      await page.screenshot({path:'qa/powers-portrait.png'})
      assert.ok(await page.isVisible('#ability'))
    }
    await page.close()
    console.log(touch?'Touch':'Desktop','slow, flight and triple jump OK')
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  await server?.close()
}
