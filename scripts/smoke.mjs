import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'

const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const errors=[]
let browser
async function until(predicate,message){
  const end=Date.now()+15000
  while(!await predicate()){
    if(Date.now()>end)throw new Error(message)
    await new Promise(resolve=>setTimeout(resolve,40))
  }
}
async function open(path,touch=false){
  const page=await browser.newPage({
    viewport:touch?{width:390,height:844}:{width:1000,height:580},
    deviceScaleFactor:.6,
    hasTouch:touch,isMobile:touch
  })
  const sent=[],states=[]
  page.on('pageerror',e=>errors.push(e.stack))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  page.on('websocket',ws=>{
    ws.on('framesent',e=>sent.push(JSON.parse(e.payload)))
    ws.on('framereceived',e=>states.push(JSON.parse(e.payload)))
  })
  await page.goto(url+path)
  await ready(page)
  return {page,sent,states}
}
async function ready(page){
  await page.waitForSelector('#status',{state:'hidden'})
  assert.equal(await page.locator('#error').isVisible(),false,await page.locator('#reason').textContent())
  await page.evaluate(()=>document.fonts.ready)
}
const center=async(page,sel,id)=>{
  const box=await page.locator(sel).boundingBox()
  return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2),id}
}
async function layout(page){
  const broken=await page.evaluate(()=>{
    const nodes=['course','refresh','party','menu','profile','editor','recenter','leap','stick','web','ability'].map(id=>document.getElementById(id)).concat(document.querySelector('.stats'))
    const rects=nodes.map(node=>({name:node.id||'stats',rect:node.getBoundingClientRect()})).filter(({rect:r})=>r.width>0)
    const bad=[]
    const jump=document.querySelector('#leap').getBoundingClientRect()
    if(jump.width&&jump.left<innerWidth*.68)bad.push('Jump must be within right thumb reach')
    for(const {rect:a,name} of rects){
      if(a.y<0||a.x<0||a.right>innerWidth+1||a.bottom>innerHeight+1)bad.push(name)
      for(const {rect:b,name:other} of rects)if(name!==other&&a.x<b.right&&b.x<a.right&&a.y<b.bottom&&b.y<a.bottom)bad.push(name+' × '+other)
    }
    return bad
  })
  assert.deepEqual(broken,[],JSON.stringify(page.viewportSize()))
}

try{
  await mkdir('qa',{recursive:true})
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  const desktop=await open('/?level=1&room=RACE')
  const a=desktop.page
  await layout(a)
  const screen=await a.evaluate(async()=>{
    const canvas=document.querySelector('#view')
    const gl=canvas.getContext('webgl2')
    const {width,height}=canvas
    const pixels=new Uint8Array(width*height*4)
    // Inspect before the compositor clears a non-preserved drawing buffer.
    for(let frame=0;frame<12;frame++){
      await new Promise(requestAnimationFrame)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      if(pixels[0]+pixels[1]+pixels[2]>0)break
    }
    const codes=new Set(pixels)
    return {width,height,aa:gl.getContextAttributes().antialias,
      filter:getComputedStyle(canvas).imageRendering,codes:[...codes]}
  })
  assert.equal(screen.aa,false)
  assert.equal(screen.filter,'pixelated')
  assert.deepEqual([screen.width,screen.height],[221,128])
  assert.ok(screen.codes.length>12,'Blank game screen')
  const rgb5=Array.from({length:32},(_,i)=>Math.round(i*255/31))
  assert.ok(screen.codes.every(value=>rgb5.includes(value)),'Unexpected colour outside RGB555')
  console.log('WebGL framebuffer, pixelated scaling and RGB555 palette OK')
  await a.screenshot({path:'qa/run.png',scale:'css'})
  const mobile=await open('/?level=1&room=RACE',true)
  const b=mobile.page
  await until(()=>a.locator('#count').textContent().then(s=>s==='2'),'Missing peer')
  await b.waitForSelector('.tag:visible',{timeout:10000})
  const peerId=mobile.states.find(s=>s.type==='welcome').id
  const peer=()=>desktop.states.at(-1).players?.find(p=>p.id===peerId)
  await b.tap('#profile')
  await b.tap('[data-skin="rabbit"]')
  await until(()=>peer()?.skin==='rabbit'&&peer().state.paused,'Remote skin and pause')
  await b.tap('#wear')
  await until(()=>peer()?.state.paused===false,'Resume after switching skins')
  await b.tap('#refresh')
  await until(()=>mobile.sent.some(p=>p.type==='reset'),'Touch restart')
  await b.screenshot({path:'qa/together.png',scale:'css'})
  const cdp=await b.context().newCDPSession(b)
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const first=await center(b,'#stick',1)
  const leap=await center(b,'#leap',2)
  const up={...first,y:first.y-55}
  await touch('touchStart',first)
  await touch('touchMove',up)
  await touch('touchStart',up,leap)
  await until(()=>mobile.sent.some(p=>p.type==='input'&&p.z<-.9),'Joystick forward')
  await until(()=>mobile.sent.some(p=>p.jump&&p.z<-.9),'Simultaneous jump and joystick')
  // Keep moving until the other client sees the jump. A stop sent within
  // the very same simulation tick would replace the horizontal input.
  try{
    await until(()=>desktop.states.some(s=>s.players?.some(p=>p.id===peerId&&p.state.y>.05&&p.state.z<0)),'Peer motion not replicated')
  }catch(error){
    const trace=desktop.states.flatMap(s=>s.players?.filter(p=>p.id===peerId&&p.state.started).map(p=>[p.ack,p.state.z,p.state.y,p.state.falls])||[])
    console.log('Movement',mobile.sent.filter(p=>p.z<0).slice(0,8),'First snapshots',trace.slice(0,14),'Last',trace.at(-1))
    throw error
  }
  await touch('touchEnd')
  await until(()=>mobile.sent.at(-1).z===0,'Release joystick')
  // Do not let a late respawn from the previous jump reset the orbit mid-drag.
  await b.tap('#refresh')
  await until(()=>peer()?.state.started===false,'Fresh start before camera move')
  await touch('touchStart',{x:260,y:303,id:3})
  await touch('touchMove',{x:324,y:325,id:3})
  await touch('touchEnd')
  await touch('touchStart',first)
  await touch('touchMove',up)
  await until(()=>mobile.sent.some(p=>p.type==='input'&&p.x>.35),'Camera-relative movement')
  await touch('touchEnd')
  console.log('Remote movement, camera, joystick and simultaneous jump OK')
  await a.bringToFront()
  await a.keyboard.down('w')
  await until(()=>desktop.sent.some(p=>p.z<-.8),'Keyboard')
  await a.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await until(()=>desktop.sent.at(-1).z===0,'Stop on blur')
  await a.keyboard.up('w')
  await a.keyboard.press('r')
  await until(()=>desktop.sent.some(p=>p.type==='respawn'),'Keyboard respawn')
  await a.click('#party')
  assert.equal(await a.locator('#roster div').count(),2)
  assert.equal(await a.inputValue('#url'),url+'/?level=1&room=RACE')
  // Wait for both transitions. A previous pause snapshot must not satisfy
  // the new pause check when the two dialogs open in quick succession.
  await until(()=>desktop.states.at(-1).players[0].state.paused,'Roster pause')
  await a.click('.close')
  await until(()=>!desktop.states.at(-1).players[0].state.paused,'Resume after roster')
  await a.click('#menu')
  await until(()=>desktop.states.at(-1).players[0].state.paused,'Server pause')
  const elapsed=desktop.states.at(-1).players[0].state.elapsed
  await a.click('#audio')
  assert.equal(await a.locator('#audio').getAttribute('aria-pressed'),'false')
  assert.equal(await a.locator('#music').getAttribute('aria-pressed'),'true')
  await a.click('#music')
  await a.click('#audio')
  assert.equal(await a.locator('#music').getAttribute('aria-pressed'),'false')
  assert.equal(desktop.states.at(-1).players[0].state.elapsed,elapsed)
  await a.click('#restart')
  await a.click('#course')
  await a.click('#list a:nth-child(2)')
  await a.waitForURL('**/?level=2')
  await ready(a)
  assert.equal(await a.textContent('#name'),'Уровень 2')
  assert.equal(await a.locator('#music').getAttribute('aria-pressed'),'false')
  assert.equal(await a.locator('#audio').getAttribute('aria-pressed'),'true')
  await a.close()
  await b.bringToFront()
  await until(()=>b.locator('#count').textContent().then(s=>s==='1'),'Departed peer')
  await b.tap('#profile')
  await b.tap('[data-skin="spider"]')
  await b.tap('#wear')
  await b.tap('#refresh')
  for(const [width,height] of [[320,568],[360,740],[375,812],[412,915],[568,320],[640,360],[667,375],[844,390],[1024,768],[390,844]]){
    await b.setViewportSize({width,height})
    await layout(b)
  }
  await b.setViewportSize({width:844,height:390})
  await b.evaluate(()=>{
    for(const key of ['left','right','bottom'])document.documentElement.style.setProperty('--tg-'+key,key==='bottom'?'21px':'44px')
  })
  await layout(b)
  await b.screenshot({path:'qa/spider-landscape.png',scale:'css'})
  const web=await center(b,'#web',4)
  const kick=await center(b,'#leap',5)
  const origin={x:345,y:155,id:3}
  await touch('touchStart',origin)
  await touch('touchMove',{...origin,x:440})
  await touch('touchEnd')
  await b.waitForTimeout(250)
  const own=()=>mobile.states.at(-1)?.players?.find(p=>p.id===peerId)?.state
  await touch('touchStart',web)
  await b.waitForSelector('#reticle[data-state="ready"]:visible')
  await touch('touchEnd')
  await until(()=>own()?.webTarget===11&&own().z< -7,'Hanging from the side route')
  await b.waitForSelector('#web.attached')
  await b.screenshot({path:'qa/spider-hang.png',scale:'css'})
  await touch('touchStart',kick)
  await until(()=>own()?.webTarget===-1&&own().vy>1,'Jumping off the thread')
  await touch('touchEnd')
  await b.tap('#refresh')
  await until(()=>own()?.started===false,'Resetting the spider')
  await b.keyboard.down('e')
  await until(()=>own()?.webTarget===1,'Keyboard grappling onto solid ground')
  await b.keyboard.up('e')
  await until(()=>own()?.webTarget===-1,'Releasing the keyboard thread')
  await b.evaluate(()=>document.documentElement.removeAttribute('style'))
  await b.setViewportSize({width:390,height:844})
  console.log('Touch web, ghost hang, jump release and keyboard web OK')
  console.log('Keyboard, room, settings, level selection and responsive layout OK')
  await b.tap('#editor')
  await b.waitForSelector('#marker')
  await b.tap('#add')
  await b.tap('#undo')
  await b.tap('#redo')
  await b.tap('[data-type="spring"]')
  await b.tap('#publish')
  await b.waitForSelector('#link')
  const shared=new URL(await b.inputValue('#link'))
  const id=shared.searchParams.get('level')
  assert.match(id,/^[a-f0-9]{10}$/)
  const {level}=await fetch(url+'/api/levels/'+id).then(r=>r.json())
  assert.equal(level.platforms.length,6)
  assert(level.platforms.some(p=>p.type==='spring'))
  await b.tap('#play')
  await ready(b)
  assert.equal(await b.textContent('#name'),level.name)
  assert.equal(await b.locator('#avatar').getAttribute('src'),'/spider.png')
  await b.tap('#editor')
  await b.waitForSelector('#marker')
  await b.tap('#test')
  await b.waitForURL(u=>u.searchParams.get('test')==='1')
  await ready(b)
  assert.equal(await b.textContent('#number'),'Проверка')
  await b.tap('#editor')
  await b.waitForSelector('#marker')
  await b.locator('#time').press('Home')
  assert.equal(await b.textContent('#time-display'),'00:00')
  await b.tap('#test')
  await b.waitForURL(u=>u.searchParams.get('test')==='1'&&u.searchParams.get('preview')==='0')
  await ready(b)
  assert.equal(await b.textContent('#number'),'Тест · 00:00')
  await b.tap('#editor')
  await b.waitForSelector('#marker')
  assert.equal(await b.textContent('#time-display'),'00:00')
  await b.tap('#now')
  assert.equal(await b.getAttribute('#now','aria-pressed'),'true')
  await b.screenshot({path:'qa/build.png',scale:'css'})
  await b.close()
  console.log('Edit, undo/redo, publication, shared map and test run OK')
  const data={level:{name:'Мини-забег',theme:2,platforms:['start','normal','finish'].map((type,i)=>({type,x:0,y:0,z:-3*i,w:4,d:3}))}}
  const result=await fetch(url+'/api/levels',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}).then(r=>r.json())
  const finish=await open('/?level='+result.id)
  await finish.page.keyboard.down('w')
  await finish.page.waitForSelector('#results:visible')
  await finish.page.keyboard.up('w')
  assert.match(await finish.page.textContent('#detail'),/1\/1/)
  await finish.page.click('#again')
  await until(()=>finish.page.locator('#rings').textContent().then(s=>s==='0'),'Restart after finishing')
  await finish.page.close()
  console.log('Finish, ring collection and restart OK')
  assert.deepEqual(errors,[])
}finally{
  if(errors.length)console.error(errors)
  await browser?.close()
  await close()
}
