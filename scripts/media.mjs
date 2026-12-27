import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'
import {startServer} from '../server.mjs'

const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
let browser
try{
  const options={executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
  browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  await mkdir('media',{recursive:true})
  for(const [name,path,width,height,mobile,hour,skin] of [
    ['mobile','/',410,845,true,21,'rabbit'],
    ['spider','/',844,390,true,15,'spider'],
    ['training','/?level=4',1280,720,false,13,'cat'],
    ['orbit','/?level=5',1120,720,true,19,'cat'],
    ['game','/',1440,810,false,13,'cat'],
    ['editor','/editor.html',1440,810,false,18,'cat'],
    ['ice','/?level=2',1280,720,false,18,'human'],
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
    if(name==='spider'){
      const button=await page.locator('#web').boundingBox()
      const cdp=await page.context().newCDPSession(page)
      const point={x:button.x+button.width/2,y:button.y+button.height/2,id:1}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,x:point.x+68,y:point.y-43}]})
      await page.waitForSelector('#reticle[data-state=ready]:visible')
    }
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
