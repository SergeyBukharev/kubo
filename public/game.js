import {levels,playableLevel} from './levels.js'
import {training} from './training.js'
import {orbit,CIRCUIT} from './orbit.js'
import {cleanNickname,updateFinishBoard,showFireworks} from './finish.js'
import {TICK,stepPlayer,hasCoin,createPlayer,respawn,resetPlayer,clearAbility,jumpsLeft,webRange} from './physics.js'
import {resetParkour} from './parkour.js'
import {initData,setupTelegram,telegram,levelLink,shareLink,launch,haptic,standalone} from './telegram.js'
import {decodeMap} from './portable.js'
import {newRoom} from './course-links.js'
import {openLibrary,libraryBack} from './my-levels.js'
import {setAudioActive,setMusic,selectMusic,setSound,sound} from './sfx.js'
import {createScene} from './scene.js'
import {previewMinutes} from './daylight.js'
import {runnerColors} from './runner.js'
import {controls} from './inputs.js'
import {advanceURL} from './loading.js'

const $=id=>document.getElementById(id)
const query=new URLSearchParams(location.search)
const levelId=query.get('level')||launch?.[1]||'1'
const practice=levelId==='4'
const sphere=levelId==='5'
const testing=!practice&&query.has('test')
const preview=testing?previewMinutes(query):null
const editorURL='./editor.html'+(preview===null?'':'?preview='+preview)
const mapToken=standalone&&levelId==='map'?new URLSearchParams(location.hash.slice(1)).get('map'):null
const mapHash=mapToken?'#map='+mapToken:''
// Pages and the APK store the entire map after #. A fragment navigation
// keeps the old scene alive unless we load the next map explicitly.
if(standalone&&levelId==='map')addEventListener('hashchange',()=>{
  if(new URLSearchParams(location.hash.slice(1)).get('map')!==mapToken)location.reload()
})
const recordKey='best.'+(mapToken||levelId)
let room=testing?newRoom():query.get('room')?.toUpperCase()||launch?.[2]||'OPEN'
const automatic=room==='OPEN'
const builtIn=/^[1-3]$/.test(levelId)
const campaign=[...levels,training,orbit,{name:'Уровень 6',home:true}]
const numbered=builtIn||practice||sphere
const panel=$('panel')
let level,scene,inputs,self,me,ws,connected=false,failed=false,screen='',toastTimer,ranking=[]
let frame=0,expect=0,sequence=0,lastSent=0,previous={},pending=[],residue=0,auth,waitFor=0
let lastDraw=0
let loading,departing=false
const offset={x:0,y:0,z:0}
const localGet=k=>{try{return localStorage.getItem('kubo.'+k)}catch{return null}}
const localSet=(k,v)=>{try{localStorage.setItem('kubo.'+k,v)}catch{}}
const choices=[...document.querySelectorAll('[data-skin]')].filter(option=>{
  const id=option.dataset.skin
  option.hidden=practice?!['dash','spider'].includes(id):!sphere&&id==='dash'
  return !option.hidden
})
const user=telegram?.initDataUnsafe?.user
let runnerName=cleanNickname(localGet('nickname'))
const skinKey=practice?'training.skin':sphere?'orbit.skin':'skin'
let skin=(testing&&query.get('hero'))||(sphere&&query.get('skin'))||localGet(skinKey)||(sphere&&(localGet('skin')||'cat'))
if(!choices.some(option=>option.dataset.skin===skin))skin=choices[0].dataset.skin
if(practice&&query.get('skin')==='spider')skin='spider'
let photo=''
try{
  const url=new URL(user?.photo_url)
  if(url.protocol==='https:'&&/(^|\.)(t\.me|telegram\.org)$/.test(url.hostname))photo=url.href
}catch{}
function displaySkin(){
  document.body.classList.toggle('spider',skin==='spider')
  $('drillHelp').hidden=skin!=='dash'
  const power=skin==='cat'||skin==='human',rabbit=skin==='rabbit'
  $('ability').hidden=$('abilityKey').hidden=$('powerHint').hidden=!power
  $('jumpLabel').textContent=rabbit?'Прыжок ×3':'Прыжок ×2'
  $('leap').setAttribute('aria-label',(rabbit?'Тройной':'Двойной')+' прыжок. Удерживайте для высокого прыжка')
  $('leap').lastElementChild.lastElementChild.hidden=!rabbit
  if(power){
    const cat=skin==='cat'
    const label=cat?'Замедление':'Планер'
    $('ability').querySelector('use').setAttribute('href',cat?'#hourglass':'#wing')
    $('ability').setAttribute('aria-label',label+' · Удерживайте')
    $('abilityKey').lastElementChild.textContent=label
    $('powerHint').lastElementChild.textContent=cat?'Время замедлится только для тебя. Секундомер идёт как обычно.':'В воздухе раскроется планер. Отпусти, чтобы сложить крыло.'
  }
  for(const img of [$('avatar'),$('portrait')]){
    img.onerror=()=>{
      if(!photo)return
      photo=''
      displaySkin()
    }
    img.src=(!practice&&photo)||(standalone?'./':'/')+skin+'.png'
  }
  for(const option of choices)option.setAttribute('aria-pressed',option.dataset.skin===skin)
  if(practice){
    const spider=skin==='spider'
    const range=webRange(training)+' м'
    $('drillHelp').hidden=spider
    $('drillHint').querySelector('use').setAttribute('href',spider?'#webIcon':'#jump')
    $('drillHint').querySelector('span').textContent=spider?'Целься выше на стене слева · '+range:'Прыгай у левой стены и беги к флагу'
    $('profile').title=(spider?'Паук':'Дэш')+' · Сменить персонажа'
    $('profile').setAttribute('aria-label',$('profile').title)
  }
}
displaySkin()
const two=n=>String(n).padStart(2,'0')
const digits=t=>two(Math.floor(t/60))+':'+two(Math.floor(t)%60)
const fraction=t=>'.'+two(Math.floor(t*100)%100)
const format=t=>digits(t)+fraction(t)
const disabled=()=>!connected||loading.active||panel.open||!!me?.finished
function toast(text){
  clearTimeout(toastTimer)
  $('message').textContent=text
  $('message').classList.add('on')
  scene?.shockwave($('message'))
  toastTimer=setTimeout(()=>$('message').classList.remove('on'),1550)
}
function close(){
  if(failed)return
  if(panel.open&&connected)send({type:'pause',paused:false})
  panel.close()
  document.activeElement?.blur()
  screen=''
}
function show(id,title){
  screen=id
  panel.classList.toggle('mapOpen',id==='courses')
  $('mapProgress').hidden=id!=='courses'
  inputs?.clear()
  if(connected&&!panel.open&&!auth?.finished&&id!=='results'){
    stopInput()
    send({type:'pause',paused:true})
  }
  $('title').textContent=title
  for(const s of panel.querySelectorAll('section'))s.hidden=s.id!==id
  panel.querySelector('.close').hidden=failed
  if(!panel.open)panel.showModal()
  if(id==='friends')friends()
  panel.scrollTop=0
  if(id==='results')showFireworks()
  else if(id!=='courses')scene?.shockwave(panel)
}
function fail(reason){
  failed=true
  connected=false
  ws?.close()
  loading.hide()
  $('status').hidden=true
  $('reason').textContent=reason
  show('error','Не удалось начать')
}
function menu(){if(!failed)me?.finished?show('results','Финиш!'):show('options','Пауза')}
function back(){
  if(loading?.active)return false
  if(libraryBack())return true
  if(failed){telegram?.close();return !standalone}
  if(panel.open)close()
  else if(testing)location.href=editorURL
  else if(standalone)return false
  else menu()
}
setupTelegram(back)
panel.oncancel=e=>{e.preventDefault();close()}
panel.querySelector('.close').onclick=close
panel.onclick=e=>{
  const r=panel.getBoundingClientRect()
  if(e.target===panel&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))close()
}
$('reload').onclick=()=>location.reload()
$('continue').onclick=close
$('menu').onclick=menu
$('profile').onclick=$('changeSkin').onclick=()=>{
  $('runnerName').value=runnerName
  $('runnerName').placeholder=ranking.find(p=>p.id===self)?.name||'Игрок'
  if(practice){
    show('skins','Персонаж для тренировки')
    return
  }
  const best=Number(localGet(recordKey))
  $('nickname').textContent=runnerName||ranking.find(p=>p.id===self)?.name||'Игрок'
  $('personal').textContent=best?'Рекорд трассы · '+format(best):'Выберите скин для забега'
  show('skins','Персонаж')
}
$('runnerName').onchange=()=>{
  const name=cleanNickname($('runnerName').value)
  $('runnerName').value=name
  if(name===runnerName)return
  runnerName=name
  $('nickname').textContent=name||'Игрок'
  localSet('nickname',name)
  if(standalone)localSnapshot()
  else send({type:'name',name})
}
$('runnerName').onkeydown=e=>{
  if(e.code==='Enter'){e.preventDefault();e.target.blur()}
}
for(const option of choices)option.onclick=()=>{
  if(option.dataset.skin===skin)return
  skin=option.dataset.skin
  localSet(skinKey,skin)
  if((practice||sphere)&&query.has('skin')){
    const url=new URL(location.href)
    url.searchParams.delete('skin')
    history.replaceState(history.state,'',url)
  }
  displaySkin()
  if(connected)send({type:'skin',skin})
  haptic()
  sound('click')
}
$('wear').onclick=close
$('party').onclick=$('scores').onclick=()=>show('friends','Игроки')
function setOverview(value){
  scene?.overview?.(value)
  $('lapMeter').setAttribute('aria-pressed',String(value))
}
function recenter(){
  if(sphere)setOverview(false)
  scene?.reset(me?.yaw)
  $('recenter').blur()
}
// A touch immediately after a camera swipe can lose its synthetic click.
$('recenter').onpointerup=e=>{if(e.pointerType==='touch')recenter()}
$('recenter').onclick=e=>{if(e.pointerType!=='touch')recenter()}
$('remix').href='./editor.html?level='+encodeURIComponent(levelId)+mapHash
if(sphere){
  document.body.classList.add('orbit')
  $('remix').hidden=true
  $('lapMeter').hidden=false
  $('lapMeter').onclick=e=>{
    setOverview(e.currentTarget.getAttribute('aria-pressed')!=='true')
    e.currentTarget.blur()
  }
}
if(practice){
  document.body.classList.add('training')
  $('raceStats').hidden=$('remix').hidden=true
  $('drillStats').hidden=false
  $('backToFlag').textContent='На старт'
  $('changeSkin').textContent='Персонаж'
  const range=webRange(training)+' м'
  $('choices').querySelector('[data-skin=spider]').dataset.ability='Паутина · '+range
  $('webHint').firstElementChild.textContent='Зажми ЛКМ на верхней части стены в пределах '+range+'. Раскачивайся клавишами W и S. Отпусти на подъёме.'
  $('webHint').lastElementChild.textContent='Коснись высокой точки на стене в пределах '+range+'. Раскачивайся стиком. На подъёме нажми кнопку паутины, чтобы отцепиться.'
  $('options').querySelector('p').textContent='Приземлись на платформу с золотым флагом. После финиша можно продолжать тренировку.'
}
if(testing){
  $('editor').href=$('tool').href=editorURL
  $('editor').querySelector('span').textContent='В редактор'
  $('tool').textContent='Вернуться в редактор'
}
function audioToggle(button,key,apply){
  let enabled=localGet(key)!=='off'
  function update(){
    apply(enabled)
    button.querySelector('b').textContent=enabled?'Вкл':'Выкл'
    button.setAttribute('aria-pressed',enabled)
  }
  update()
  button.onclick=()=>{
    enabled=!enabled
    localSet(key,enabled?'on':'off')
    update()
    sound('click')
  }
}
audioToggle($('audio'),'sound',setSound)
audioToggle($('music'),'music',setMusic)
let inverted
audioToggle($('invert'),'invert',value=>{inverted=value})
const tgFull=telegram?.isVersionAtLeast?.('8.0')
function fullscreenText(){
  $('fullscreen').hidden=!tgFull&&!document.fullscreenEnabled
  $('fullscreen').textContent=(tgFull?telegram.isFullscreen:document.fullscreenElement)?'Свернуть экран':'На весь экран'
}
fullscreenText()
document.addEventListener('fullscreenchange',fullscreenText)
if(tgFull)telegram.onEvent('fullscreenChanged',fullscreenText)
$('fullscreen').onclick=async()=>{
  try{
    close()
    if(tgFull)telegram.isFullscreen?telegram.exitFullscreen():telegram.requestFullscreen()
    else if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{toast('Полный экран недоступен')}
}
// A recorded finish is also a completion, including best times from older versions.
function record(id){
  const seconds=Number(localGet('best.'+id))
  return Number.isFinite(seconds)&&seconds>0?seconds:0
}
function updateCourse(){
  if(!numbered||testing)return
  const done=!!record(levelId)
  $('number').textContent=done?'✓ Пройден':'Карта'
  $('course').setAttribute('aria-label',level.name+(done?', пройден':'')+'. Карта уровней')
}
function saveTime(seconds){
  const previous=Number(localGet(recordKey))
  const improved=seconds>0&&(!(previous>0)||seconds<previous)
  if(improved&&!testing)localSet(recordKey,seconds)
  updateCourse()
  return improved
}
function courseMenu(){
  const hints=['Зелёные острова','Снежные горы','Каньон','К золотому флагу','Один круг','Комната кота']
  let completed=0
  const nodes=campaign.map((track,i)=>{
    const id=i+1,link=document.createElement('a')
    let best=record(id)
    if(track.home){
      try{best=Number(JSON.parse(localGet('home.v1'))?.sessions)||0}catch{best=0}
      link.id='focusRoom'
    }
    link.href=track.home?'./room.html':'./?level='+id
    if(track.training)link.id='trainingRoom'
    if(track.sphere)link.id='orbitRoom'
    if(id===Number(levelId))link.setAttribute('aria-current','page')
    if(best){link.classList.add('done');completed++}
    link.style.setProperty('--tile',i*25+'%')
    const note=best?(track.home?'Пройден · Фокус':'Пройден · '+format(best)):hints[i]
    link.setAttribute('aria-label',track.name+'. '+note)
    link.innerHTML='<span class="mapIsland"><b>'+id+'</b>'+(best?'<i><svg><use href="#tick"/></svg></i>':'')+
      '</span><span class="mapCaption"><strong>'+track.name+'</strong><small>'+note+'</small></span>'
    return link
  })
  $('list').replaceChildren(...nodes)
  $('mapCount').textContent=completed+' / '+campaign.length
  show('courses','Карта уровней')
}
$('course').onclick=$('choose').onclick=courseMenu
$('list').onclick=e=>{
  const link=e.target.closest('a')
  if(!link||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
  const id=link.id==='focusRoom'?6:Number(new URL(link.href).searchParams.get('level'))
  const target=campaign[id-1]
  e.preventDefault()
  travel(link.href,target.name)
}
$('my-levels').onclick=()=>openLibrary()

function friends(){
  if(standalone){
    $('url').value=levelLink(levelId)+mapHash
    $('shareNote').textContent='Одиночный режим. По ссылке откроется эта же трасса.'
    return
  }
  $('code').textContent=connected?room:'…'
  $('url').value=connected?levelLink(levelId,room):''
  $('shareNote').textContent=location.hostname==='127.0.0.1'||location.hostname==='localhost'?'Для игры с других устройств нужен сетевой адрес сервера.':'По этой ссылке друзья попадут в ваш забег.'
  updateRoster()
}
function updateRoster(){
  $('capacity').textContent=ranking.length
  $('online').textContent='На сервере · '+$('count').textContent
  const ids=JSON.stringify(ranking.map(p=>[p.id,p.skin,p.name]))
  if($('roster').dataset.ids!==ids){
    $('roster').dataset.ids=ids
    $('roster').replaceChildren(...ranking.map(p=>{
      const div=document.createElement('div')
      div.style.setProperty('--player',runnerColors[p.color])
      const icon=document.createElement('img')
      icon.src='/'+(p.skin||'cat')+'.png'
      icon.alt=''
      const name=document.createElement('span')
      name.textContent=p.name+(p.id===self?' · Вы':'')
      div.append(icon,name,document.createElement('b'))
      return div
    }))
  }
  for(let i=0;i<ranking.length;i++){
    const {state}=ranking[i]
    $('roster').children[i].lastChild.textContent=state.finished?'✓ '+format(state.elapsed):state.paused?'Пауза':practice?speed(state)+' м/с':state.started?digits(state.elapsed)+' · '+state.coins.length+' ◯':'На старте'
  }
}
$('url').onclick=e=>e.target.select()
async function copy(){
  $('url').select()
  try{await navigator.clipboard.writeText($('url').value);$('shareNote').textContent='Ссылка скопирована'}
  catch{$('shareNote').textContent='Скопируйте выделенную ссылку'}
}
$('copy').onclick=copy
$('invite').onclick=async()=>{
  if(!connected)return
  if(!telegram&&!navigator.share)return copy()
  await shareLink(levelLink(levelId,room)+mapHash,'Забег в Kubo · '+level.name)
}
$('private').onclick=()=>{location.href='/?level='+levelId+'&room='+newRoom()}
const following=numbered&&!testing?campaign[Number(levelId)]:null
const nextURL=()=>following?.home?'./room.html':advanceURL(Number(levelId)+1,room,standalone)
$('drillNext').onclick=()=>travel(nextURL(),following.name)
if(sphere)$('drillNext').lastChild.textContent=' В комнату · Уровень 6 →'
function preloadNext(){
  if(!following||navigator.connection?.saveData)return
  const link=document.createElement('link')
  link.rel='prefetch'
  link.as='document'
  link.href=nextURL()
  document.head.append(link)
}
function travel(url,name){
  if(departing)return
  departing=true
  inputs.clear()
  panel.close()
  loading.show(name)
  // Paint the cover in the old document even when the destination is cached.
  requestAnimationFrame(()=>setTimeout(()=>{location.href=url},0))
}
addEventListener('pageshow',event=>{
  if(!event.persisted||!departing)return
  departing=false
  loading.hide()
  if(screen==='courses')courseMenu()
  else if(me?.finished)show('results','Финиш!')
})
function finish(p){
  sound('finish')
  haptic('heavy')
  scene.burst(p,true)
  const best=record(mapToken||levelId)
  const improved=saveTime(p.elapsed)
  $('score').textContent=format(p.elapsed)
  $('detail').textContent=(improved?'Личный рекорд!':'Рекорд '+format(best))+' · Кольца '+p.coins.length+'/'+level.platforms.filter(hasCoin).length+' · Падения '+p.falls
  $('next').textContent=testing?'В конструктор':following?'Следующая трасса':'Выбрать трассу'
  $('next').onclick=()=>{
    if(testing)location.href=editorURL
    else if(following)travel(nextURL(),following.name)
    else courseMenu()
  }
  show('results','Финиш!')
}
// In a solo build the same fixed-step simulation owns the state. Publish a
// snapshot only when something changes that the HUD needs to know about.
function localSnapshot(){
  snapshot({players:[{id:self,name:runnerName||'Игрок',color:0,skin,state:me,ack:0}]})
}
function send(obj){
  if(standalone){
    if(obj.type==='pause')me.paused=obj.paused
    if(obj.type==='skin'||obj.paused){
      clearAbility(me)
      if(obj.type==='skin'){
        if(practice||sphere)resetParkour(me)
        localSnapshot()
      }
    }
    return
  }
  if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj))
}
function reset(type){
  if(sphere)setOverview(false)
  if(!connected)return
  close()
  inputs.clear()
  expect=residue=0
  scene.reset()
  if(type==='respawn')toast(me.checkpoint?'Возврат к флагу':'Возврат на старт')
  if(standalone){
    if(type==='reset')resetPlayer(me,level)
    else respawn(me,level)
    auth=null
    localSnapshot()
    return
  }
  send({type})
  pending=[]
  // Wait for the first snapshot acknowledging a command after the reset.
  waitFor=++sequence
  send({type:'input',x:0,z:0,jump:false,seq:sequence})
  previous={}
}
$('refresh').onclick=$('restart').onclick=$('again').onclick=()=>reset('reset')
$('backToFlag').onclick=()=>reset('respawn')

function snapshot(data){
  const my=data.players.find(p=>p.id===self)
  if(!my||my.ack<waitFor)return
  const restart=waitFor>0||!auth
  waitFor=0
  ranking=data.players
  if(!practice)updateFinishBoard(ranking,self,data.finishers)
  scene.update(ranking)
  const total=String(data.online??ranking.length)
  if(!standalone&&$('count').textContent!==total){
    $('count').textContent=total
    $('party').setAttribute('aria-label','Игроки на сервере · '+total)
  }
  if(!standalone&&screen==='friends')updateRoster()
  const p=my.state
  const fell=auth&&auth.falls<p.falls
  if(auth&&!restart){
    if(p.coins.length>auth.coins.length){scene.burst(p);sound('coin')}
    if(p.checkpoint>auth.checkpoint){if(!sphere)toast('Контрольная точка!');sound('check');haptic('medium')}
    const flag=practice&&p.goalTime>0&&!auth.goalTime
    if(flag||(sphere&&p.laps>auth.laps)){
      saveTime(flag?p.goalTime:p.lastLap)
      sound('finish')
      scene.burst(p,true)
      showFireworks()
      haptic('heavy')
    }
    if(fell){inputs.aim.clear();scene.reset();toast(p.checkpoint?'Возврат к флагу':'Возврат на старт');sound('fall')}
    if(p.finished&&!auth.finished)finish(p)
  }
  if(practice)$('drillNext').hidden=!p.goalTime
  if(sphere)$('drillNext').hidden=!p.laps
  auth=p
  $('rings').textContent=p.coins.length
  // The server sends poses at 20 Hz. Start from its last confirmed pose,
  // replay unacknowledged actions, then ease out only small visual errors.
  const next={...p,coins:p.coins.slice()}
  pending=pending.filter(entry=>entry.seq>my.ack)
  const now=performance.now()
  for(let i=0;i<pending.length;i++){
    const {input,at}=pending[i]
    const length=Math.min(6,Math.round(((pending[i+1]?.at??now)-at)/(TICK*1000)))
    for(let j=0;j<length;j++)stepPlayer(next,{...input,jump:j===0&&input.jump},level,TICK,my.skin)
  }
  const smooth=!restart&&!fell&&me&&Math.hypot(me.x-next.x,me.y-next.y,me.z-next.z)<1.4
  for(const k of ['x','y','z'])offset[k]=smooth?Math.max(-.7,Math.min(.7,offset[k]+me[k]-next[k])):0
  me=next
}
function connect(){
  const url=new URL('/ws',location.href)
  url.protocol=location.protocol==='https:'?'wss:':'ws:'
  ws=new WebSocket(url)
  ws.onopen=()=>send({type:'join',level:levelId,room:automatic?'OPEN':room,preferredRoom:automatic?room:undefined,initData,skin,name:runnerName})
  ws.onmessage=e=>{
    const data=JSON.parse(e.data)
    if(data.type==='error')return fail(data.error)
    if(data.type==='welcome'){
      self=data.id
      room=data.room
      auth=null
      previous={}
      waitFor=sequence=0
      pending=[]
      connected=true
      if(!loading.active)$('status').hidden=true
      if(screen==='results')close()
      if(panel.open)send({type:'pause',paused:true})
      if(data.players.find(p=>p.id===self)?.skin!==skin)send({type:'skin',skin})
      snapshot(data)
      if(!lastDraw&&me)loading.step(4,'Рисуем первый кадр…')
      if(screen==='friends')friends()
    }else if(data.type==='state')snapshot(data)
  }
  ws.onclose=()=>{
    if(failed)return
    connected=false
    inputs.clear()
    $('status').textContent='Восстанавливаем соединение…'
    if(!lastDraw)loading.step(3,$('status').textContent)
    $('status').hidden=false
    setTimeout(()=>{if(!failed)connect()},1600)
  }
}
function speed(p){
  const along=p.wallRun?Math.abs(p.wallX?p.vz:p.vx):Math.hypot(p.vx,p.vz)
  return along.toFixed(1).replace('.',',')
}
function drillHud(p){
  const value=speed(p)
  const action=p.webTarget>=0?(p.webVault?'Прыжок':'Раскачка'):p.wallRun?'По стене':!p.grounded?'В воздухе':!p.started?'На старте':value==='0,0'?'На месте':'Бег'
  if($('speed').textContent!==value)$('speed').textContent=value
  if($('technique').textContent!==action){
    $('technique').textContent=action
    $('drillStats').classList.toggle('running',p.wallRun||p.webTarget>=0)
    if(p.wallRun)haptic()
  }
  if($('drillHint').hidden!==p.started)$('drillHint').hidden=p.started
}
function orbitHud(p){
  const meter=$('lapMeter')
  const lap='Круг '+(p.laps+1)
  if($('lapLabel').textContent!==lap)$('lapLabel').textContent=lap
  const progress=Math.min(1,Math.max(0,-p.z/CIRCUIT-p.laps))
  const note=p.wallRun?Math.round(Math.hypot(p.vx,p.vz))+' м/с':Math.round(progress*100)+'%'
  if(meter.lastElementChild.textContent!==note)meter.lastElementChild.textContent=note
  meter.querySelector('i').style.transform='scaleX('+progress.toFixed(3)+')'
  if(p.laps&&meter.dataset.laps!==String(p.laps)){
    meter.dataset.laps=p.laps
    meter.title='Последний круг · '+format(p.lastLap)
  }
}
function render(now){
  const dt=frame?Math.min(.1,(now-frame)/1000):0
  frame=now
  if(connected&&me&&!departing){
    residue+=dt
    const input=inputs.read(scene.yaw,!expect&&!me.jumpHeld&&!waitFor&&!me.paused,residue>=TICK&&!waitFor&&!me.paused)
    const changed=previous.x!==input.x||previous.z!==input.z
    const action=input.jump||previous.jumpDown!==input.jumpDown||previous.ability!==input.ability||
      previous.web!==input.web||previous.point!==input.point
    if(!standalone&&!waitFor&&!panel.open&&(action||now-lastSent>49||changed&&now-lastSent>=12)){
      lastSent=now
      const seq=++sequence
      send({type:'input',...input,seq})
      // End only the impulse. jumpDown survives until keyup or pointer release.
      if(input.jump)send({type:'input',...input,jump:false,seq:++sequence})
      pending.push({input,at:now,seq})
      if(pending.length>20)pending.shift()
      previous=input
    }
    if(input.jump)expect=1
    const stepped=residue>=TICK&&!waitFor&&!panel.open
    while(residue>=TICK&&!waitFor&&!panel.open){
      const grounded=me.grounded
      const vy=me.vy
      const used=me.airJumpUsed,third=me.thirdJumpUsed
      stepPlayer(me,{...input,jump:!!expect},level,TICK,skin)
      if(me.airJumpUsed&&!used||me.thirdJumpUsed&&!third){scene.boost(me);sound('jump')}
      else if(me.vy>13&&vy<=0)sound('spring')
      else if(me.vy>5&&vy<=0&&me.webTarget<0)sound('jump')
      else if(!grounded&&me.grounded&&vy < -4)sound('land')
      residue-=TICK
      expect=0
    }
    if(waitFor||panel.open){residue=expect=0}
    if(standalone&&(me.coins.length!==auth.coins.length||me.checkpoint!==auth.checkpoint||me.falls!==auth.falls||me.finished!==auth.finished||me.laps!==auth.laps||me.goalTime!==auth.goalTime))localSnapshot()
    if(skin==='spider')inputs.aim.sync(me,stepped)
    const jumps=String(jumpsLeft(me,skin))
    const active=me.slow||me.gliding
    $('game').classList.toggle('slow',!!me.slow)
    $('ability').classList.toggle('active',!!active)
    $('abilityKey').classList.toggle('active',!!active)
    if($('leap').dataset.left!==jumps)$('leap').dataset.left=jumps
    if(practice)drillHud(me)
    else{
      const t=auth.finished?auth.elapsed:me.elapsed-(me.lapStart||0)
      if(sphere)orbitHud(me)
      const clock=$('time')
      if(clock.firstChild.nodeValue!==digits(t))clock.firstChild.nodeValue=digits(t)
      if(clock.lastChild.textContent!==fraction(t))clock.lastChild.textContent=fraction(t)
    }
    const pose={...me,coins:auth.coins}
    const damping=Math.exp(-dt*15)
    for(const k of ['x','y','z']){
      offset[k]*=damping
      pose[k]+=offset[k]
    }
    // Keep input and prediction at full speed while saving GPU work behind a menu.
    const idle=ranking.length===1&&!pose.started&&!input.jump
    const delay=scene.waving?0:panel.open?100:idle?31:0
    if(!document.hidden&&screen!=='courses'&&(!lastDraw||now-lastDraw>=delay)){
      if(!lastDraw){
        try{scene.draw(dt,now/1000,self,pose)}
        catch(error){console.error(error);return fail('Не удалось нарисовать трассу. Перезапустите игру.')}
        loading.ready(()=>{
          if(connected)$('status').hidden=true
          preloadNext()
          if(query.get('view')==='map'&&!testing&&!panel.open)courseMenu()
        })
      }else scene.draw(Math.min(.12,(now-lastDraw)/1000),now/1000,self,pose)
      if(skin==='spider'&&!disabled())inputs.aim.preview()
      lastDraw=now
    }
  }
  if(!failed)requestAnimationFrame(render)
}
function stopInput(){
  if(standalone||!connected||waitFor)return
  // A hidden tab may never get its next animation frame.
  const seq=++sequence
  previous={x:0,z:0,jump:false,jumpDown:false,web:false,ability:false}
  pending=[]
  expect=0
  send({type:'input',...previous,seq})
}
export async function boot(loader){
  if(levelId==='6'){location.replace('./room.html');return}
  loading=loader
  loading.step(1,'Собираем трассу…',practice?training.name:sphere?orbit.name:builtIn?levels[Number(levelId)-1].name:'Своя трасса')
  if(!practice&&!sphere&&!builtIn&&!(standalone?mapToken:/^[0-9a-f]{10}$/.test(levelId)))return fail('Проверьте ссылку на трассу.')
  if(practice)level=training
  else if(sphere)level=orbit
  else if(builtIn)level=levels[Number(levelId)-1]
  else if(standalone){
    try{level=decodeMap(mapToken)}catch{return fail('Ссылка на трассу повреждена.')}
  }
  else {
    const response=await fetch('/api/levels/'+levelId,{signal:AbortSignal.timeout(15000)})
    const result=await response.json()
    if(!response.ok)return fail(result.error)
    level=result.level
  }
  level=playableLevel(level)
  loading.step(2,'Строим мир…',level.name)
  selectMusic(level.theme)
  $('number').textContent=testing?'Проверка':'Своя трасса'
  if(preview!==null)$('number').textContent='Тест · '+two(Math.floor(preview/60))+':'+two(preview%60)
  $('name').textContent=level.name
  $('course').title=level.name
  $('course').setAttribute('aria-label',level.name+'. Карта уровней')
  updateCourse()
  $('total').textContent='/'+level.platforms.filter(hasCoin).length
  try{
    const snow=level.theme===1&&!sphere&&!practice?await import('./snow.js'):null
    const orbitWorld=sphere?(await import('./orbit-world.js')).buildOrbit:null
    if(!document.hidden)await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)))
    scene=createScene($('view'),level,preview===null?null:preview/60,orbitWorld,snow)
  }
  catch(e){console.error(e);return fail('Для игры нужен WebGL 2. Проверьте аппаратное ускорение и обновите браузер.')}
  $('view').addEventListener('webglcontextlost',()=>fail('Графический контекст потерян. Перезапустите трассу.'))
  inputs=controls({scene,invert:()=>inverted,resetCamera:()=>scene.reset(me?.yaw),respawn:()=>reset('respawn'),menu,disabled,spider:()=>skin==='spider'})
  addEventListener('blur',stopInput)
  let tgActive=!tgFull||telegram.isActive!==false
  function visibility(){
    const active=tgActive&&!document.hidden
    setAudioActive(active)
    if(!active){inputs.clear();stopInput()}
  }
  document.addEventListener('visibilitychange',visibility)
  if(tgFull){
    telegram.onEvent('deactivated',()=>{tgActive=false;visibility()})
    telegram.onEvent('activated',()=>{tgActive=true;visibility()})
  }
  visibility()
  loading.step(3,standalone?'Готовим героя…':'Подключаемся к забегу…')
  if(standalone){
    self=1
    me=createPlayer(level)
    connected=true
    localSnapshot()
    loading.step(4,'Рисуем первый кадр…')
    $('party').title='Поделиться трассой'
    $('party').setAttribute('aria-label',$('party').title)
    $('party').innerHTML='<svg><use href="#share"/></svg>'
    if(!practice)$('options').querySelector('p').textContent='Одиночный забег приостановлен.'
    $('private').hidden=$('friends').querySelector('p').hidden=true
    $('scores').textContent=$('invite').textContent='Поделиться трассой'
    $('copy').parentElement.style.gridTemplateColumns='1fr'
    $('party').onclick=$('scores').onclick=()=>show('friends','Ссылка на трассу')
  }else{
    $('status').textContent='Подключаемся к забегу…'
    connect()
  }
  requestAnimationFrame(render)
}
