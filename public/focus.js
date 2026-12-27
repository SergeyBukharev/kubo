// The complete wallet, countdown and owned items share one local write.
export const homeKey='kubo.home.v1'
export const rewards=new Map([[5,20],[10,50],[15,100],[0,0]])
export const inventory=[
  ['rug','Круглый ковёр',10,'Мягкий ковёр под лапками.'],
  ['lamp','Торшер',10,'Коснись абажура, чтобы включить свет.'],
  ['shelf','Книжная полка',10,'Любимые книжки и цветок.'],
  ['window','Окно',10,'Коснись окна, чтобы сменить время суток.'],
  ['clock','Часы',10,'Коснись циферблата, чтобы узнать время.'],
  ['table','Дубовый стол',10,'Уютное место для чаепития.'],
  ['chair','Деревянный стул',10,'Подходит к дубовому столу.'],
  ['sofa','Диван',20,'Коснись после сеанса и забери ещё 10 котомани.'],
  ['tv','Тумба с ТВ',30,'Коснись экрана, чтобы сменить канал.'],
  ['robot','Робот-пылесос',30,'Приносит 1 котомани каждые 10 секунд.'],
  ['console','Приставка',80,'Карманная игра с золотым кольцом.'],
  ['poster','Плакат «Закат»',400,'Вечер в горах над островами.'],
  ['believe','Плакат «Верь»',600,'Пиксельная звезда на удачу.']
].map(([id,name,cost,hint])=>({id,name,cost,hint}))
const natural=n=>Number.isSafeInteger(n)&&n>=0
export function restore(json){
  let data
  try{data=JSON.parse(json)}catch{}
  const s=data||{}
  const owned=inventory.filter(i=>Array.isArray(s.owned)&&s.owned.includes(i.id)).map(i=>i.id)
  const placed=owned.filter(id=>Array.isArray(s.placed)&&s.placed.includes(id))
  const timer=rewards.has(s.timer?.minutes)&&natural(s.timer.start)?s.timer:null
  return {owned,placed,timer,coins:natural(s.coins)?s.coins:10,
    sessions:natural(s.sessions)?s.sessions:0,robotAt:natural(s.robotAt)?s.robotAt:null,
    bonus:!!s.bonus,night:!!s.night,lamp:s.lamp!==false,channel:s.channel===1?1:0}
}
export function status(s,now){
  if(!s.timer)return null
  const {minutes,start}=s.timer
  const elapsed=Math.max(0,now-start)
  if(!minutes)return {seconds:Math.floor(elapsed/1000),reward:Math.floor(elapsed/60000),done:false,free:true}
  const left=Math.max(0,minutes*60000-elapsed)
  return {seconds:Math.ceil(left/1000),reward:rewards.get(minutes),done:left===0,free:false}
}
export function advance(s,now){
  if(!s.placed.includes('robot'))return false
  if(s.robotAt===null)s.robotAt=now
  const count=Math.floor((now-s.robotAt)/10000)
  if(count<1)return false
  s.robotAt+=count*10000
  s.coins+=count
  return true
}
export function change(s,action,value,now){
  advance(s,now)
  const active=status(s,now)
  switch(action){
    case 'start':
      if(active||!rewards.has(value))return false
      s.timer={minutes:value,start:now}
      break
    case 'cancel':
      if(!active||active.done)return false
      s.timer=null
      break
    case 'claim':
      if(!active||!(active.done||active.free&&active.reward>0))return false
      s.coins+=active.reward
      s.timer=null
      s.sessions++
      s.bonus=true
      break
    case 'toggle':{
      const item=inventory.find(i=>i.id===value)
      if(!item)return false
      if(!s.owned.includes(value)){
        if(s.coins<item.cost)return false
        s.coins-=item.cost
        s.owned.push(value)
      }
      const remove=s.placed.includes(value)
      if(remove)s.placed=s.placed.filter(i=>i!==value)
      else s.placed.push(value)
      if(value==='robot')s.robotAt=remove?null:now
      break
    }
    case 'tap':
      if(!s.placed.includes(value))return false
      if(value==='lamp')s.lamp=!s.lamp
      else if(value==='window')s.night=!s.night
      else if(value==='tv')s.channel=1-s.channel
      else if(value==='sofa'&&s.bonus){s.bonus=false;s.coins+=10}
      else return false
      break
    default:return false
  }
  return true
}
