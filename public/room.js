import {homeKey,restore,rewards,inventory,advance,change,status} from './focus.js'
import {makeRoom} from './room-world.js'
import {haptic,setupTelegram} from './telegram.js'
import {setAudioActive,setMusic,setSound,sound,unlockSound} from './sfx.js'

const $=id=>document.getElementById(id),dialog=document.querySelector('dialog')
const icon='<svg aria-hidden="true"><use href="#money"/></svg>'
let state=restore(),selected=5,shop=false,preview=null,world,hide,local=true
const minuteButtons=[...document.querySelectorAll('[data-minute]')]
const buttons=new Map()
function read(){
  try{if(local)state=restore(localStorage.getItem(homeKey))}catch{local=false}
}
function save(){
  if(local)try{localStorage.setItem(homeKey,JSON.stringify(state))}
  catch{local=false;notice('Хранилище недоступно. Прогресс останется до закрытия страницы.')}
}
function notice(message){
  clearTimeout(hide)
  $('notice').textContent=message
  $('notice').hidden=false
  hide=setTimeout(()=>$('notice').hidden=true,2500)
}
const displayTime=seconds=>[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
let previous=''
function update(){
  const s=status(state,Date.now())
  const key=[shop,s?.seconds,s?.done,s?.free,selected,state.coins,state.sessions].join('/')
  if(previous===key)return
  previous=key
  if(s?.done&&dialog.open)dialog.close('back')
  $('balance').textContent=state.coins.toLocaleString('ru-RU')
  $('dock').hidden=shop
  $('catalog').hidden=!shop
  $('setup').hidden=!!s
  $('running').hidden=!s
  const title=shop?'Котошоп':s?.done?'Замурчательно!':s?'Время для себя':'Комната кота'
  $('heading').querySelector('h1').textContent=title
  let sub='Ставь таймер и зарабатывай котомани'
  if(!selected)sub='Свободный режим · 1 котомани за минуту'
  if(s){
    const paid=s.done||s.free&&s.reward>0
    $('label').textContent=s.done?'Фокус завершён':s.free?'Прошло':'До конца фокуса'
    $('digits').textContent=displayTime(s.seconds)
    $('claim').hidden=!paid
    $('stop').hidden=paid
    $('earned').textContent='+'+s.reward
    sub=s.done?'Сеанс завершён. Забери награду!':s.free?'1 котомани за полную минуту':'Награда за сеанс · '+s.reward+' котомани'
  }
  if(shop)sub=s?'Таймер · '+displayTime(s.seconds):'Посмотри, как предмет впишется в комнату'
  $('subtitle').textContent=sub
  if(shop)renderShop()
  document.title=s?displayTime(s.seconds)+' · Kubo':'Комната кота · Уровень 6 · Kubo'
}
function renderShop(){
  const it=inventory.find(i=>i.id===preview)
  const have=state.owned.includes(it.id),placed=state.placed.includes(it.id)
  for(const {id,cost} of inventory){
    const btn=buttons.get(id),on=state.placed.includes(id)
    btn.classList.toggle('placed',on)
    btn.setAttribute('aria-pressed',String(id===preview))
    const label=on?'✓ В комнате':state.owned.includes(id)?'Куплено':icon+cost
    if(btn.dataset.tag!==label){
      btn.dataset.tag=label
      btn.lastElementChild.innerHTML=label
    }
  }
  $('itemName').textContent=it.name
  $('details').textContent=it.hint
  $('buy').disabled=!have&&it.cost>state.coins
  $('buy').textContent=placed?'Снять':have?'Поставить':$('buy').disabled?'Не хватает '+(it.cost-state.coins):'Купить за '+it.cost
}
function draw(){
  previous=''
  world?.display(state,shop?preview:null)
  document.body.classList.toggle('night',state.night&&(state.placed.includes('window')||shop&&preview==='window'))
  update()
}
function transact(action,value){
  const commit=()=>{
    read()
    const now=Date.now(),s=status(state,now)
    const changed=change(state,action,value,now)
    save()
    draw()
    if(!changed)return
    haptic(action==='claim'?'medium':'light')
    if(action==='claim'){
      sound('finish')
      notice('+'+s.reward+' котомани · Уровень 6 пройден')
      world?.celebrate()
    }else if(action==='toggle'){
      sound('coin')
      if(!state.placed.includes(value)){
        world?.display(state)
        notice('Убрано в Котошоп')
      }else notice('В комнате · '+$('itemName').textContent)
    }else if(action==='tap'&&value==='sofa'){
      sound('coin')
      notice('+10 котомани за отдых')
    }else sound('click')
  }
  // Serialize claims by tabs sharing the same wallet.
  if(navigator.locks)return navigator.locks.request(homeKey,commit)
  commit()
}
function openShop(value){
  shop=true
  preview=value||preview||'rug'
  draw()
  buttons.get(preview).scrollIntoView({block:'nearest',inline:'nearest'})
}
function interact(id){
  if(id==='cat'){sound('check');notice('Мур-р-р! ♥');return}
  if(shop)return openShop(id)
  if(id==='clock'){notice(new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));return}
  if(id==='sofa'&&!state.bonus){notice('Сначала заверши сеанс фокусировки');return}
  if(['window','lamp','tv','sofa'].includes(id))return transact('tap',id)
  openShop(id)
}
for(const {id,name} of inventory){
  const button=document.createElement('button')
  button.dataset.item=id
  button.append(name,document.createElement('small'))
  button.onclick=()=>openShop(id)
  buttons.set(id,button)
  $('products').append(button)
}
for(const b of minuteButtons)b.onclick=()=>{
  selected=Number(b.dataset.minute)
  for(const item of minuteButtons)item.setAttribute('aria-pressed',String(item===b))
  $('amount').textContent=selected?'+'+rewards.get(selected):'+1/мин'
  update()
}
$('start').onclick=()=>transact('start',selected)
$('stop').onclick=()=>dialog.showModal()
dialog.onclose=()=>{if(dialog.returnValue==='stop')transact('cancel')}
$('claim').onclick=()=>transact('claim')
$('buy').onclick=()=>transact('toggle',preview)
$('wallet').onclick=$('store').onclick=()=>openShop()
$('exitShop').onclick=()=>{shop=false;$('notice').hidden=true;draw()}
function back(){
  if(dialog.open)dialog.close('back')
  else if(shop)$('exitShop').click()
  else location.href=$('map').href
}
setupTelegram(back)
addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open)back()})
addEventListener('storage',e=>{if(e.key===homeKey){read();draw()}})
addEventListener('pageshow',()=>{read();draw()})
addEventListener('pointerdown',unlockSound,{once:true})
addEventListener('keydown',unlockSound,{once:true})
let music=false
try{music=localStorage.getItem('kubo.room.music')==='1';setSound(localStorage.getItem('kubo.sound')!=='0')}catch{}
function audio(){
  setMusic(music)
  $('music').setAttribute('aria-pressed',String(music))
}
audio()
$('music').onclick=()=>{
  music=!music
  try{localStorage.setItem('kubo.room.music',music?'1':'0')}catch{}
  audio()
}
function tick(){
  if(document.hidden)return
  if(state.placed.includes('robot')&&Date.now()-state.robotAt>=10000){
    read()
    if(advance(state,Date.now()))save()
  }
  const done=status(state,Date.now())?.done
  if(done&&$('claim').hidden){sound('check');world?.celebrate()}
  update()
}
document.addEventListener('visibilitychange',()=>{
  setAudioActive(!document.hidden)
  if(!document.hidden){read();tick();draw()}
})
read()
try{
  world=makeRoom($('room'),interact)
  document.body.classList.add('ready')
}catch(e){
  console.error(e)
  $('loading').textContent='Для 3D нужен WebGL 2. Таймер работает без него.'
}
draw()
if(!local)notice('Хранилище недоступно. Прогресс останется до закрытия страницы.')
setInterval(tick,350)
