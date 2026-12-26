import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import {startServer} from '../server.mjs'

const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
let browser
try{
  const options={executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  await mkdir('media',{recursive:true})
  const logo=await browser.newPage({viewport:{width:640,height:640}})
  await logo.route(url+'/logo',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="ru">
    <style>body{margin:0;background:radial-gradient(circle at 65% 24%,#85f7ff 0%,#20c8f6 40%,#1377ed 84%)}canvas{display:block;width:640px;height:640px;image-rendering:pixelated}</style>
    <script type="importmap">{"imports":{"three":"/vendor/three.module.js","three/addons/":"/vendor/addons/"}}</script>
    <canvas></canvas></html>`}))
  await logo.goto(url+'/logo')
  await logo.evaluate(async()=>{
    const T=await import('three'),{createRunner}=await import('/runner.js')
    const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),alpha:true,antialias:false,preserveDrawingBuffer:true})
    renderer.setSize(128,128,false)
    const camera=new T.OrthographicCamera(-.85,.85,.85,-.85,.05,30)
    camera.position.set(0,1.61,5)
    camera.lookAt(0,1.07,0)
    const scene=new T.Scene()
    const runner=createRunner(0)
    runner.root.rotation.y=Math.PI-.36
    runner.animate(.34,{vx:0,vy:0,vz:0,grounded:true})
    const light=new T.DirectionalLight(0xfff8ea,2.2)
    light.position.set(4,9,5)
    scene.add(new T.HemisphereLight(0xfffbf5,0xc6d8ff,2.25),runner.root,light)
    renderer.render(scene,camera)
  })
  await logo.screenshot({path:'media/icon.png'})
  await logo.close()
  for(const [name,path,width,height,mobile,hour,skin] of [
    ['mobile','/',410,845,true,21,'rabbit'],
    ['game','/',1440,810,false,13,'cat'],
    ['editor','/editor.html',1440,810,false,18,'cat'],
    ['ice','/?level=2',1280,720,false,10,'human'],
    ['canyon','/?level=3',1280,720,false,17,'rabbit']
  ]){
    if(process.argv.length>2&&!process.argv.includes(name))continue
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1})
    page.setDefaultTimeout(90000)
    page.on('pageerror',e=>console.error(e.message))
    await page.clock.setFixedTime(new Date(2026,3,16,hour,0))
    await page.addInitScript(value=>localStorage.setItem('kubo.skin',value),skin)
    await page.goto(url+path)
    if(name==='editor')await page.waitForSelector('#marker')
    else await page.waitForSelector('#status',{state:'hidden'})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(400)
    await page.screenshot({path:'media/'+name+'.png'})
    if(name==='editor'){
      await page.click('#third-person')
      await page.screenshot({path:'media/preview.png'})
    }
    if(name==='mobile'){
      await page.tap('#profile')
      await page.screenshot({path:'media/skins.png'})
    }
    await page.close()
    console.log(name)
  }
}finally{
  await browser?.close()
  await close()
}
