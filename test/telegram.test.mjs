import test from 'node:test'
import assert from 'node:assert/strict'

test('Mini App adapter reads a room invitation and calls the expected SDK controls',async t=>{
  const values={},events=[]
  const mock={
    isVersionAtLeast:()=>true,
    ready:()=>events.push('ready'),expand:()=>events.push('expand'),
    disableVerticalSwipes:()=>events.push('swipes'),
    onEvent:(key,fn)=>{values[key]=fn},
    safeAreaInset:{top:19},contentSafeAreaInset:{top:42},
    BackButton:{onClick(fn){values.back=fn;return this},show(){events.push('button')}},
    openTelegramLink(url){values.url=url},
    initData:'test-session',initDataUnsafe:{start_param:'2_TEST'}
  }
  const globals={
    location:new URL('https://example.org/?tgWebAppStartParam=3_ROOM1#tgWebAppVersion=8.0'),
    window:{Telegram:{WebApp:mock}},
    document:{documentElement:{style:{setProperty(k,v){values[k]=v}}}},
    fetch:async()=>Response.json({botUsername:'TestGameBot'})
  }
  for(const [key,value] of Object.entries(globals)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const adapter=await import('../public/telegram.js?test')
  assert.equal(adapter.initData,'test-session')
  assert.deepEqual(adapter.launch.slice(1),['3','ROOM1'])
  adapter.setupTelegram(()=>events.push('back'))
  values.back()
  assert.deepEqual(events,['ready','expand','swipes','button','back'])
  assert.equal(values['--tg-top'],'61px')
  mock.safeAreaInset.top=0
  values.safeAreaChanged()
  assert.equal(values['--tg-top'],'42px')
  const url=adapter.levelLink('3','ROOM1')
  assert.equal(url,'https://t.me/TestGameBot?startapp=3_ROOM1')
  assert.equal(adapter.levelLink('1'),'https://t.me/TestGameBot?startapp=1')
  location.searchParams.set('tgWebAppStartParam','4_WALL')
  const lab=await import('../public/telegram.js?training')
  assert.deepEqual(lab.launch.slice(1),['4','WALL'])
  assert.equal(lab.levelLink('4','WALL'),'https://t.me/TestGameBot?startapp=4_WALL')
  location.searchParams.set('tgWebAppStartParam','a12345bcde_A12F40B3')
  const custom=await import('../public/telegram.js?custom')
  assert.deepEqual(custom.launch.slice(1),['a12345bcde','A12F40B3'])
  assert.equal(custom.levelLink(...custom.launch.slice(1)),'https://t.me/TestGameBot?startapp=a12345bcde_A12F40B3')
  await adapter.shareLink(url,'Гонка')
  assert.equal(new URL(values.url).searchParams.get('url'),url)
})
