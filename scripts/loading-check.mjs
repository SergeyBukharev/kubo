import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const errors=[]
let browser

// Record the reveal in the document itself so even a cached page or a slow
// software WebGL frame cannot make a short transition escape inspection.
function observeLoading(){
  document.addEventListener('readystatechange',()=>{
    const loading=document.querySelector('#loading')
    const bar=loading?.querySelector('[role=progressbar]')
    if(!bar)return
    const trace=window.loadTrace={progress:[],reveal:false}
    function sample(){
      const value=Number(bar.getAttribute('aria-valuenow'))
      if(value!==trace.progress.at(-1))trace.progress.push(value)
      if(!loading.hidden&&loading.classList.contains('revealing')&&loading.style.clipPath.startsWith('path(')){
        trace.reveal=true
        trace.title=document.querySelector('#loadTitle').textContent
      }
    }
    sample()
    new MutationObserver(sample).observe(loading,{subtree:true,attributeFilter:['class','style','aria-valuenow']})
  },{once:true})
}

async function ready(page,level,reveal=true){
  await page.waitForSelector('#loading[hidden]',{state:'attached'})
  assert.equal(await page.isVisible('#status'),false)
  assert.equal(await page.isVisible('#error'),false)
  assert.equal(await page.locator('#game').evaluate(game=>game.inert),false)
  assert.equal(await page.textContent('#number'),'Уровень '+level)
  const trace=await page.evaluate(()=>window.loadTrace)
  assert.ok(trace.progress.some(n=>n>0&&n<100),JSON.stringify(trace))
  assert.ok(trace.progress.every(n=>n>=0&&n<=100),JSON.stringify(trace))
  assert.equal(trace.progress.at(-1),100)
  assert.equal(trace.reveal,reveal)
  if(level===2)assert.equal(trace.title,'Ледяные пики')
}

try{
  const options={args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  const page=await browser.newPage({viewport:{width:844,height:500},deviceScaleFactor:.5,hasTouch:true,isMobile:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await page.addInitScript(observeLoading)

  // Hold the standalone entry module to verify that HTML alone covers the HUD.
  const entry=Promise.withResolvers()
  await page.route(url+'/kubo/**',async route=>{
    const file=new URL(route.request().url()).pathname.slice('/kubo/'.length)||'index.html'
    if(file==='game.js')await entry.promise
    await route.fulfill({path:'dist/'+file})
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto(url+'/kubo/',{waitUntil:'commit'})
  try{
    await page.waitForSelector('#loading',{timeout:5000})
    assert.equal(await page.locator('#game').evaluate(game=>game.inert),true)
    const value=Number(await page.locator('#loading [role=progressbar]').evaluate(bar=>bar.ariaValueNow??NaN))
    assert.ok(value>=0&&value<100)
    assert.equal((await page.innerText('#loadRemaining')).replace(/\s+/g,' '),'Осталось '+(100-value)+'%')
  }finally{entry.resolve()}
  await ready(page,1,false)
  const prefetch=page.locator('link[rel=prefetch][href*="level=2"]')
  assert.equal(await prefetch.evaluate(link=>link.href),url+'/kubo/?level=2')
  await page.goto(url+'/kubo/?level=bad')
  await page.waitForSelector('#error')
  assert.equal(await page.isVisible('#loading'),false)

  // Only fast-forward the first finish. The actual race, room, results
  // dialog, Next handler and subsequent navigation all run in the browser.
  let finish=false
  await page.routeWebSocket('**/ws',ws=>{
    const server=ws.connectToServer()
    let level
    server.onMessage(message=>{
      const data=JSON.parse(message)
      if(data.type==='welcome')level=data.level
      if(level==='1'&&finish&&data.type==='state'){
        const player=data.players[0]
        Object.assign(player.state,{started:true,finished:true,elapsed:12})
        data.finishers=[player]
      }
      ws.send(JSON.stringify(data))
    })
  })
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto(url+'/?level=1&room=FAST')
  await ready(page,1)
  assert.equal(await prefetch.evaluate(link=>link.href),url+'/?level=2&room=FAST')
  finish=true
  await page.waitForSelector('#results:visible')
  await page.evaluate(()=>{
    document.querySelector('#next').addEventListener('click',()=>{
      const loading=document.querySelector('#loading')
      if(loading.checkVisibility()&&!document.querySelector('#panel').open)
        sessionStorage.setItem('nextTitle',document.querySelector('#loadTitle').innerText)
    })
  })
  await page.tap('#next')
  await page.waitForURL(url+'/?level=2&room=FAST')
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('nextTitle')),'Ледяные пики')
  await ready(page,2)
  assert.deepEqual(errors,[])
  console.log('Standalone startup, reduced motion, invalid link, room prefetch, Next and pixel reveal OK')
}finally{
  if(errors.length)console.error(errors)
  await browser?.close()
  await close()
}
