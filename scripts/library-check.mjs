import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {startServer} from '../server.mjs'
import {decodeMap} from '../public/portable.js'

const server = process.argv[2] ? null : await startServer({
  host:'127.0.0.1', port:0, dbPath:':memory:', requireTelegram:false, botUsername:'', botToken:''
})
const base = server ? server.url+'/' : process.argv[2]
const opts = {executablePath:process.env.BROWSER_PATH,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']}
const browser = await chromium.launch(opts).catch(()=>chromium.launch({...opts,channel:'chrome'}))
const errors = [], posted = []
const observe = page => {
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/levels'))posted.push(r.postDataJSON().level.name)})
}
try {
  await mkdir('qa',{recursive:true})
  const user = await browser.newPage({viewport:{width:1152,height:740},hasTouch:true,deviceScaleFactor:1})
  observe(user)
  await user.goto(base+'editor.html')
  await user.waitForSelector('#marker')
  await user.waitForSelector('#save-course',{timeout:2500})
  await user.click('#my-levels')
  await user.waitForSelector('#library .shelf-empty')
  await user.click('#library .shelf-close')
  const save = async (name,button='#save-confirm')=>{
    await user.click('#save-course')
    await user.fill('#save-name',name)
    await user.click(button)
    await user.waitForSelector('#library .shelf-row')
  }
  const rows = user.locator('#library .shelf-row')
  const firstName = 'Облачный мост', secondName = 'Ледяной вираж'
  await save(firstName)
  assert.equal(await rows.count(),1)
  await user.click('#library .shelf-close')
  await user.click('#add')
  await user.click('#settings')
  await user.click('[data-theme="1"]')
  await user.click('#apply')
  await save(secondName,'#save-copy')
  assert.equal(await rows.count(),2)
  await user.click('#library .shelf-close')
  await user.keyboard.press('Shift+ArrowRight')
  await save('Ледяная петля')
  assert.equal(await rows.count(),2)
  await user.reload()
  await user.waitForSelector('#marker')
  await user.click('#my-levels')
  assert.equal(await rows.first().locator('h3').textContent(),'Ледяная петля')
  assert.equal(await rows.last().locator('h3').textContent(),firstName)
  await user.screenshot({path:'qa/library.png'})
  await user.click('#library .shelf-close')
  await user.keyboard.press('ArrowRight')
  await user.click('#my-levels')
  await rows.last().locator('[data-edit]').click()
  await user.waitForSelector('#switch-dialog')
  await user.keyboard.press('Escape')
  assert.equal(await user.textContent('#title'),'Ледяная петля')
  await user.click('#undo')
  await user.click('#my-levels')
  await rows.last().locator('[data-edit]').click()
  assert.equal(await user.textContent('#title'),firstName)
  assert.equal(await user.locator('#platform option').count(),5)
  await user.setViewportSize({width:375,height:812})
  await user.tap('#my-levels')
  for(const [width,height] of [[320,568],[844,390],[375,812]]) {
    await user.setViewportSize({width,height})
    const overflow = await user.evaluate(()=>Array.from(document.querySelectorAll('#library, #library button, header')).filter(el=>
      el.scrollWidth > el.clientWidth+1).map(el=>el.outerHTML.slice(0,100)))
    assert.deepEqual(overflow,[],'Overflow at '+width+' '+JSON.stringify(overflow))
  }
  await user.screenshot({path:'qa/library-mobile.png'})
  assert.deepEqual(posted,[])
  await rows.first().locator('[data-invite]').tap()
  await user.waitForSelector('#shelf-link')
  const url = new URL(await user.inputValue('#shelf-link'))
  const host = new URL(await user.getAttribute('#shelf-play','href'),base)
  if(server){
    assert.deepEqual(posted,['Ледяная петля'])
    assert.equal(host.href,url.href)
    assert.match(url.searchParams.get('room'),/^[A-F0-9]{8}$/)
  } else {
    assert.equal(decodeMap(url.hash.slice(5)).name,'Ледяная петля')
    assert.equal(host.hash,url.hash)
  }
  await user.screenshot({path:'qa/library-invite.png'})
  await user.tap('#shelf-play')
  await user.waitForSelector('#status',{state:'hidden'})
  assert.equal(await user.textContent('#name'),'Ледяная петля')
  const guest = await browser.newPage({viewport:{width:640,height:360}})
  observe(guest)
  await guest.goto(url.href)
  await guest.waitForSelector('#status',{state:'hidden'})
  assert.equal(await guest.textContent('#name'),'Ледяная петля')
  if(server) {
    await user.tap('#party')
    await user.waitForFunction(()=>document.querySelectorAll('#roster > div').length===2)
    assert.equal(await user.textContent('#code'),url.searchParams.get('room'))
    await user.click('.close')
  }
  await guest.click('#course')
  await guest.click('#my-levels')
  await guest.waitForSelector('#library .shelf-empty')
  await guest.close()
  await user.tap('#course')
  await user.tap('#my-levels')
  assert.equal(await rows.count(),2)
  await user.screenshot({path:'qa/library-game.png'})
  await rows.first().locator('[data-delete]').tap()
  await user.tap('#shelf-cancel')
  assert.equal(await rows.count(),2)
  await rows.first().locator('[data-delete]').tap()
  await user.tap('#shelf-remove')
  assert.equal(await rows.count(),1)
  await rows.first().locator('[data-play]').tap()
  await user.waitForURL(href=>href.href!==host.href)
  await user.waitForFunction(name=>document.getElementById('name')?.textContent===name,firstName)
  await user.waitForSelector('#status',{state:'hidden'})
  assert.equal(await user.textContent('#name'),firstName)
  await user.click('#course')
  await user.click('#my-levels')
  await rows.first().locator('[data-edit]').click()
  await user.waitForSelector('#marker')
  assert.equal(await user.textContent('#title'),firstName)
  await user.addInitScript(()=>{
    window.Telegram={WebApp:{
      isVersionAtLeast:()=>false, ready(){}, expand(){}, onEvent(){},
      initDataUnsafe:{user:{id:1234567}}
    }}
  })
  await user.reload()
  await user.waitForSelector('#marker')
  await user.click('#my-levels')
  await user.waitForSelector('#library .shelf-empty')
  assert.equal(await user.textContent('#title'),'Моя трасса')
  assert.deepEqual(errors,[])
  console.log('Local save, copy, update, reload, edit, invitation, guest isolation, deletion and play OK')
} finally {
  await browser.close()
  await server?.close()
}
