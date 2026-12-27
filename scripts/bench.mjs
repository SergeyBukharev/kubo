import {chromium} from 'playwright-core'

// Measure a cold page load, not browser or server launch. The next animation
// frame after #view's first on-screen draw is our first-paint approximation.
function observeFrame(){
  const gl=WebGL2RenderingContext.prototype
  let offscreen=false,drawn=false,calls=0,triangles=0
  const bind=gl.bindFramebuffer
  gl.bindFramebuffer=function(target,framebuffer){
    if(this.canvas.id==='view'&&target!==this.READ_FRAMEBUFFER)offscreen=!!framebuffer
    return bind.call(this,target,framebuffer)
  }
  for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
    const draw=gl[name]
    gl[name]=function(...args){
      draw.apply(this,args)
      if(drawn||this.canvas.id!=='view')return
      calls++
      if(args[0]===this.TRIANGLES){
        const count=name.startsWith('drawElements')?args[1]:args[2]
        triangles+=count/3*(name.endsWith('Instanced')?args.at(-1):1)
      }
      if(offscreen)return
      drawn=true
      requestAnimationFrame(()=>{
        const firstFrameMs=Math.round(performance.now())
        // Count completed HTTP responses including the document, excluding
        // WebSocket traffic. encodedBodySize excludes headers and framing.
        const responses=['navigation','resource'].flatMap(type=>performance.getEntriesByType(type))
          .filter(entry=>/^https?:/.test(entry.name))
        const assetBytes=responses.reduce((sum,item)=>sum+item.encodedBodySize,0)
        window.benchmarkResult={firstFrameMs,assetBytes,requests:responses.length,calls,triangles}
      })
    }
  }
}

async function firstFrame(browser,url,width,height){
  const context=await browser.newContext({
    viewport:{width,height},deviceScaleFactor:.75,isMobile:width<600,hasTouch:width<600
  })
  try{
    const page=await context.newPage()
    await page.addInitScript(observeFrame)
    await page.goto(url,{waitUntil:'commit'})
    return await (await page.waitForFunction(()=>window.benchmarkResult)).jsonValue()
  }finally{await context.close()}
}

export async function benchmark(url,allLevels=false){
  const options={args:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],executablePath:process.env.BROWSER_PATH}
  const browser=await chromium.launch(options).catch(()=>chromium.launch({...options,channel:'chrome'}))
  const runs=[]
  try{
    if(allLevels){
      console.log('viewport level triangles calls')
      const course=new URL(url)
      for(const [w,h] of [[390,844],[1280,720]])for(let i=1;i<=5;i++){
        course.searchParams.set('level',i)
        const {triangles,calls}=await firstFrame(browser,course.href,w,h)
        console.log(w+'x'+h,i,triangles,calls)
      }
      return
    }
    for(let i=0;i<3;i++)runs.push(await firstFrame(browser,url,390,844))
  }finally{await browser.close()}
  console.log(url, '· Chromium/SwiftShader · 390×844 @ 0.75 · 3 cold contexts')
  for(const key of Object.keys(runs[0])){
    const values=runs.map(run=>run[key])
    const [min,median,max]=values.toSorted((a,b)=>a-b)
    console.log(key, 'median',median, 'range',min,'–',max, 'runs',values)
  }
}

if(import.meta.main){
  const allLevels=process.argv.includes('--levels')
  const url=process.argv.slice(2).find(arg=>arg!=='--levels')
  if(url)await benchmark(url,allLevels)
  else {
    const {startServer}=await import('../server.mjs')
    const local=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botUsername:'',botToken:''})
    try{await benchmark(local.url,allLevels)}
    finally{await local.close()}
  }
}
