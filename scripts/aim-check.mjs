import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {PerspectiveCamera,Vector3} from 'three'
import {chaseCamera} from '../public/chase.js'
import {createPlayer} from '../public/physics.js'
import {levels,playableLevel} from '../public/levels.js'
import {startServer} from '../server.mjs'

// Project known island coordinates independently of the client picker.
function project({width,height},x,y,z){
  const map=playableLevel(levels[0]),aspect=width/height
  const camera=new PerspectiveCamera(57+Math.min(1,Math.max(0,1.28-aspect))*20,aspect,.075,190)
  chaseCamera(camera,map.platforms)(5,createPlayer(map),0,0)
  const v=new Vector3(x,y,z).project(camera)
  return {x:Math.round(width*(v.x+1)/2),y:Math.round(height*(1-v.y)/2)}
}
const server=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
const errors=[]
let browser
try{
  await mkdir('qa',{recursive:true})
  const options={executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  for(const [width,height,touch] of [[1152,720,false],[844,390,true],[390,844,true]]){
    const viewport={width,height}
    const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor:.55})
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(30000)
    const shots=[],states=[]
    page.on('websocket',ws=>{
      ws.on('framesent',({payload})=>{const m=JSON.parse(payload);if(m.web)shots.push(m)})
      ws.on('framereceived',({payload})=>{const m=JSON.parse(payload);if(m.players)states.push(m.players[0].state)})
    })
    await page.addInitScript(()=>localStorage.setItem('kubo.skin','spider'))
    const start=async()=>{
      await page.goto(server.url+'/?room=AIM'+width)
      await page.waitForSelector('#status',{state:'hidden'})
      await page.waitForFunction(()=>document.querySelector('#leap').dataset.left==='2')
      await page.waitForTimeout(800)
      shots.length=states.length=0
    }
    async function until(test,label){
      const end=Date.now()+6000
      while(!test()){
        if(Date.now()>end)throw new Error(label+JSON.stringify([viewport,shots.at(-1),states.at(-1),errors]))
        await page.waitForTimeout(40)
      }
    }
    const ghost=project(viewport,3.75,2.5,-7)
    const solid=project(viewport,-1.32,0,-7)
    const cast=async pos=>{
      if(touch)return page.touchscreen.tap(pos.x,pos.y)
      await page.mouse.move(pos.x,pos.y)
      await page.mouse.down()
    }
    await start()
    if(!touch){
      await page.mouse.move(60,125)
      await page.waitForSelector('#reticle:visible',{timeout:3000})
      await page.mouse.click(60,125)
      await page.waitForTimeout(250)
      assert.equal(shots.length,0,'Sky click must not aim at a different island')
      await page.mouse.move(ghost.x,ghost.y)
      await page.waitForSelector('#reticle[data-state="ready"]')
      assert.match(await page.textContent('#reticle span'),/Раскачка/)
      await page.screenshot({path:'qa/aim-mouse.png'})
    }
    await cast(ghost)
    await until(()=>states.some(p=>p.webTarget===11&&p.webPoint),'Missing ghost grip')
    const anchor=shots[0].point
    assert.equal(anchor.i,11)
    assert.ok(Math.abs(anchor.x-3.75)<.2&&Math.abs(anchor.z+7)<.65,JSON.stringify(anchor))
    if(!touch)await page.mouse.move(solid.x,solid.y)
    await until(()=>states.some(p=>p.webTarget===11&&p.z<anchor.z-.4&&p.vy>1),'Missing upswing')
    await until(()=>states.some(p=>p.webTarget===11&&p.z<anchor.z-.4&&p.vz>1),'Swing did not reverse')
    assert.ok(states.at(-1)?.webLength>0)
    if(!touch)await page.screenshot({path:'qa/web-swing.png',scale:'css'})
    assert.ok(shots.every(s=>s.point.x===anchor.x&&s.point.z===anchor.z),'Hover redirected active web')
    if(touch)await page.tap('#leap')
    else await page.mouse.up()
    await until(()=>states.at(-1)?.webTarget===-1,'Jump or mouse-up should detach')
    if(!touch){
      const release=states.findIndex((p,i)=>p.webTarget<0&&states[i-1]?.webTarget===11)
      const before=states[release-1],after=states[release]
      assert.ok(after.webGlide&&after.webLength===0)
      // Poses arrive at 20 Hz. At most one pose interval of swing forces
      // can intervene between the last attached state and the actual release.
      assert.ok(Math.abs(after.vz-before.vz)<2.5,'Mouse release should preserve momentum')
    }
    await start()
    if(touch){
      const cdp=await page.context().newCDPSession(page)
      const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      const rect=await page.locator('#web').boundingBox()
      const origin={x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:1}
      await send('touchStart',origin)
      await page.waitForSelector('#reticle:visible')
      await send('touchMove',{...origin,x:origin.x-20,y:origin.y+4})
      await page.waitForSelector('#reticle[data-state=ready]')
      await page.screenshot({path:'qa/aim-'+width+'.png'})
      assert.equal(shots.length,0,'Aim must not fire until release')
      await send('touchCancel')
      await page.waitForSelector('#reticle',{state:'hidden'})
      assert.equal(shots.length,0,'Cancelled gesture shot a web')
      await send('touchStart',{...solid,id:2})
      await send('touchMove',{...solid,x:solid.x+45,id:2})
      await send('touchEnd')
      await page.waitForTimeout(250)
      assert.equal(shots.length,0,'Camera swipe fired a web')
      await page.tap('#recenter')
      await page.waitForTimeout(550)
      await send('touchStart',origin)
      await page.waitForSelector('#reticle:visible')
      const target=await page.locator('#reticle').boundingBox()
      assert.ok(Math.abs(target.x+target.width/2-width/2)<3,'Camera recenter before drag')
      const dx=ghost.x-(target.x+target.width/2),dy=ghost.y-(target.y+target.height/2)
      // Walk the reticle to the side branch using actual rendered feedback.
      const finger={...origin}
      for(const [axis,d] of [['x',dx],['y',dy]]){
        let low=0,high=Math.abs(d)
        for(let j=0;j<7;j++){
          const mid=(low+high)/2
          finger[axis]=origin[axis]+Math.sign(d)*mid
          await send('touchMove',finger)
          await page.evaluate(()=>new Promise(requestAnimationFrame))
          const r=await page.locator('#reticle').boundingBox()
          const error=ghost[axis]-(r[axis]+r.width/2)
          if(Math.abs(error)<1.6)break
          if(Math.sign(error)===Math.sign(d))low=mid
          else high=mid
        }
      }
      await send('touchEnd')
      await until(()=>states.some(p=>p.webTarget===11),'Releasing drag should choose ghost over solid')
      const lock=shots[0].point
      await until(()=>states.some(p=>p.webTarget===11&&p.z<lock.z&&p.vy>1),
        'Web was not kept after lifting the finger')
      assert.ok(Math.abs(lock.x-3.75)<.4,'Reticle selected a different point')
      await page.tap('#web')
      await until(()=>states.at(-1)?.webTarget===-1,'Tap to release anchor')
    }else{
      await cast(solid)
      await until(()=>states.some(p=>p.ground===1),'Missing solid landing')
      await page.mouse.up()
      assert.ok(Math.abs(states.at(-1).x+1.32)<.4,'Grip should pull to the exact side')
      const n=shots.length
      await page.mouse.down({button:'right'})
      await page.mouse.move(solid.x+52,solid.y+14)
      await page.mouse.up({button:'right'})
      await page.waitForTimeout(160)
      assert.equal(shots.length,n,'Right drag cast a web')
    }
    await page.close()
    console.log(width+'×'+height,'cast, swing, reversal, release, camera and precision OK')
  }
  assert.deepEqual(errors,[])
}finally{await browser?.close();await server.close()}
