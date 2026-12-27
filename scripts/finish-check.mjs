import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const level={name:'Спринт',theme:0,platforms:['start','normal','finish'].map((type,i)=>({type,x:0,y:0,z:-3*i,w:4,d:3}))}
const errors=[]
let browser
async function join(id,name,skin,mobile){
  const page=await browser.newPage({
    viewport:mobile?{width:390,height:844}:{width:1080,height:640},
    isMobile:mobile,hasTouch:mobile,deviceScaleFactor:.4,reducedMotion:mobile?'reduce':'no-preference'
  })
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.goto(url+'/?level='+id+'&room=FAST')
  await page.waitForSelector('#status',{state:'hidden'})
  assert.equal(await page.isVisible('#error'),false)
  await page.click('#profile')
  await page.fill('#runnerName',name)
  await page.click('[data-skin="'+skin+'"]')
  await page.click('#wear')
  assert.equal(await page.isVisible('#finishBoard'),false)
  // Capture the first painted burst even when software WebGL delays the next Playwright command.
  await page.evaluate(()=>{
    const canvas=document.getElementById('fireworks')
    new MutationObserver(()=>{
      if(canvas.hidden)return
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
      window.burstVisible=canvas.parentElement.id==='results'&&canvas.getBoundingClientRect().width>0&&
        getComputedStyle(canvas).pointerEvents==='none'&&pixels.some(v=>v>0)
    }).observe(canvas,{attributes:true,attributeFilter:['hidden']})
  })
  return page
}
const shot=(page,label)=>page.screenshot({path:'qa/finish-'+label+'.png',scale:'css'})
const names=page=>page.locator('#finishBoard li:visible bdi').allTextContents()
async function finish(page){
  await page.waitForSelector('#results:visible')
  assert.equal(await page.evaluate(()=>window.burstVisible),true)
}
try{
  await mkdir('qa',{recursive:true})
  const {id}=await fetch(url+'/api/levels',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({level})}).then(r=>r.json())
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  const mobile=await join(id,'Облако','rabbit',true)
  const pc=await join(id,'Летучий кот','cat',false)
  await mobile.tap('#leap')
  await pc.keyboard.down('w')
  await finish(pc)
  await pc.keyboard.up('w')
  await shot(pc,'desktop')
  assert.match(await pc.textContent('#finishPlace'),/Летучий кот 1-е место/)
  await mobile.waitForSelector('#finishBoard:visible')
  assert.deepEqual(await names(mobile),['Летучий кот'])
  assert.equal(await mobile.isVisible('#panel'),false)
  assert.equal(await mobile.isVisible('#finishBoard img'),false)
  const time=await mobile.textContent('#time')
  await shot(mobile,'leader')
  await mobile.waitForFunction(t=>document.getElementById('time').textContent!==t,time)
  await pc.click('#panel .close')
  const cdp=await mobile.context().newCDPSession(mobile)
  const box=await mobile.locator('#stick').boundingBox()
  const x=box.x+box.width/2,y=box.y+box.height/2
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-55,id:1}]})
  await finish(mobile)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  assert.match(await mobile.textContent('#finishPlace'),/Облако 2-е место/)
  assert.match(await mobile.getAttribute('#finishPlace img','src'),/rabbit\.png$/)
  await shot(mobile,'result')
  await pc.waitForSelector('#finishBoard li:nth-child(2)')
  assert.deepEqual(await names(pc),['Летучий кот','Облако'])
  await shot(pc,'order')
  await mobile.tap('#panel .close')
  assert.deepEqual(await names(mobile),['Облако'])
  assert.match(await mobile.getAttribute('#finishBoard img:visible','src'),/rabbit\.png$/)
  await shot(mobile,'self')
  await mobile.evaluate(()=>{window.burstVisible=false})
  await mobile.setViewportSize({width:844,height:390})
  await mobile.tap('#menu')
  await finish(mobile)
  await shot(mobile,'landscape')
  await mobile.tap('#again')
  await mobile.waitForSelector('#finishBoard li.mine',{state:'detached'})
  assert.deepEqual(await names(mobile),['Летучий кот'])
  assert.deepEqual(errors,[])
  console.log('Finish order, non-blocking HUD, desktop and touch controls, personal results, fireworks and reset OK')
}finally{
  if(errors.length)console.error(errors)
  await browser?.close()
  await close()
}
