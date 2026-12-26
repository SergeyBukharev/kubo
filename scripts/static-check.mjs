import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {chromium} from 'playwright-core'
import {encodeMap} from '../public/portable.js'

// Exercise a project subdirectory with no network API, just like Pages and the APK.
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.mp3':'audio/mpeg','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'}
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0]
  if(!/^\/kubo\/[\w./-]*$/.test(path)||path.includes('..'))return res.writeHead(404).end()
  const file='dist/'+(path.slice(6)||'index.html')
  try{
    const bytes=await readFile(file)
    res.writeHead(200,{'content-type':types[extname(file)]}).end(bytes)
  }catch{res.writeHead(404).end()}
}).listen(0,'127.0.0.1')
await once(server,'listening')
const url=process.argv[2]||'http://127.0.0.1:'+server.address().port+'/kubo/'
const errors=[],music=[]
let browser
async function open(href){
  const p=await browser.newPage({viewport:{width:844,height:500},deviceScaleFactor:.55,hasTouch:true,isMobile:true})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('websocket',ws=>errors.push(ws.url()))
  p.on('response',res=>{
    if(res.status()>=400)errors.push(res.url())
    if(res.url().endsWith('.mp3'))music.push(res.url().split('/').at(-1))
  })
  await p.goto(href)
  return p
}

async function checkJumps(page){
  // The solo build has no snapshots. Measure each flight with the actual
  // race clock and the two jump indicators, independently of GPU speed.
  await page.evaluate(()=>{
    const button=document.getElementById('leap')
    const clock=document.getElementById('time')
    const seconds=()=>Number(clock.textContent.split(':')[1])
    let takeoff=0
    window.flights=[]
    new MutationObserver(()=>{
      if(button.dataset.left==='1')takeoff=seconds()
      if(button.dataset.left==='2')window.flights.push(seconds()-takeoff)
    }).observe(button,{attributes:true,attributeFilter:['data-left']})
  })
  const cdp=await page.context().newCDPSession(page)
  const box=await page.locator('#leap').boundingBox()
  const press=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:box.x+box.width/2,y:box.y+box.height/2,id:1}
  ]})
  const release=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await Promise.all([press(),release()])
  await page.waitForFunction(()=>window.flights.length===1)
  await press()
  await page.waitForFunction(()=>window.flights.length===2)
  await release()
  const [short,long]=await page.evaluate(()=>window.flights)
  assert.ok(short>.35&&short<.73&&long>.72&&long<1&&long>short+.1,JSON.stringify({short,long}))
  console.log('Solo tap and hold in seconds',short.toFixed(2),long.toFixed(2))
}
try{
  const opts={args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(opts).catch(()=>chromium.launch({...opts,channel:'chrome'}))
  const game=await open(url)
  for(let i=0;i<3;i++){
    if(i)await game.goto(url+'?level='+(i+1))
    await game.waitForSelector('#status',{state:'hidden'})
    assert.equal(music.length,i,'A song loaded before interaction')
    const fetched=game.waitForResponse(r=>r.url().endsWith('.mp3'))
    await game.tap('#menu')
    await fetched
    if(!i)await game.tap('#invert')
    assert.equal(await game.getAttribute('#invert','aria-pressed'),'false')
    await game.tap('#continue')
    if(!i)await checkJumps(game)
  }
  assert.deepEqual(music,['cozy.mp3','ice.mp3','canyon.mp3'])
  await game.tap('#editor')
  await game.waitForSelector('#marker')
  await game.tap('#add')
  await game.tap('#publish')
  await game.waitForSelector('#link')
  const link=await game.inputValue('#link')
  assert.ok(link.startsWith(url+'?level=map#map='))
  await game.close()
  const fresh=await open(link)
  await fresh.waitForSelector('#status',{state:'hidden'})
  assert.equal(await fresh.textContent('#number'),'Своя трасса')
  await fresh.tap('#course')
  await fresh.tap('#remix')
  await fresh.waitForSelector('#marker')
  await fresh.tap('#test')
  await fresh.waitForURL(u=>u.searchParams.has('test')&&u.hash.startsWith('#map='))
  await fresh.waitForSelector('#status',{state:'hidden'})
  assert.equal(await fresh.textContent('#number'),'Проверка')
  const level={theme:0,name:'Мост',platforms:['start','normal','finish'].map((type,i)=>({type,x:0,y:0,z:-3*i,w:4,d:3}))}
  await fresh.goto(url+'?level=map#map='+encodeMap(level))
  await fresh.waitForSelector('#status',{state:'hidden'})
  await fresh.keyboard.down('w')
  await fresh.waitForSelector('#results:visible')
  await fresh.keyboard.up('w')
  assert.match(await fresh.textContent('#detail'),/1\/1/)
  await fresh.tap('#again')
  assert.equal(await fresh.textContent('#rings'),'0')
  // Switching standalone courses from the library changes only the fragment.
  const second = encodeMap({...level,name:'Второй мост'})
  await fresh.evaluate(token=>{location.hash='map='+token},second)
  await fresh.waitForFunction(()=>document.getElementById('name')?.textContent==='Второй мост')
  await fresh.waitForSelector('#status',{state:'hidden'})
  assert.deepEqual(errors,[])
  console.log('Three music tracks, pause, inversion, sharing across clean profiles, remix, test, finish and restart OK')
}finally{
  if(errors.length)console.error(errors)
  await browser?.close()
  server.close()
}
