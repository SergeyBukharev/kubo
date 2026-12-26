import {unlockSound} from './sfx.js'
import {haptic} from './telegram.js'

export function controls({orbit,invert,resetCamera,respawn,menu,disabled,spider}){
  const get=id=>document.getElementById(id)
  const keys=new Set(),stick=get('stick'),knob=get('knob'),leap=get('leap')
  let joy=null,look=null,press=null,jx=0,jz=0,jumps=0
  const jump=()=>{jumps=Math.min(jumps+1,2)}
  const web=get('web')
  let thread=null,cast=false
  let hasTouch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0
  const compact=matchMedia('(max-width: 580px), (max-width: 950px) and (max-height: 500px)')
  const layout=()=>document.body.classList.toggle('touch',hasTouch||compact.matches)
  compact.addEventListener('change',layout)
  layout()
  window.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'&&!hasTouch){hasTouch=true;layout()}
    unlockSound()
  },{capture:true})
  // Touch browsers can defer activation until the pointer is released.
  window.addEventListener('pointerup',e=>{if(e.pointerType==='touch')unlockSound()},{capture:true})
  addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    unlockSound()
    if(disabled())return
    if(e.code==='Space' && e.target.closest('button,a') && e.target.matches(':focus-visible'))return
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Escape'].includes(e.code))e.preventDefault()
    if(e.repeat)return
    keys.add(e.code)
    if(e.code==='KeyE'&&spider())cast=true
    if(e.code==='Space')jump()
    if(e.code==='KeyR')respawn()
    if(e.code==='KeyC')resetCamera()
    if(e.code==='Escape')menu()
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  get('view').oncontextmenu=e=>e.preventDefault()
  function capture(el,down,move,up){
    el.onpointerdown=e=>{
      if(!disabled() && down(e)!==false){
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
      }
    }
    el.onpointermove=move
    el.onpointerup=el.onlostpointercapture=el.onpointercancel=up
  }
  capture(get('view'),e=>{
    if(look)return false
    look={id:e.pointerId,x:e.clientX,y:e.clientY}
  },e=>{
    if(look?.id!==e.pointerId)return
    const factor=e.pointerType==='mouse'?(invert()?-.0055:.0055):3.4/Math.min(590,innerWidth)
    orbit((e.clientX-look.x)*factor,(e.clientY-look.y)*factor)
    look.x=e.clientX
    look.y=e.clientY
  },e=>{if(look?.id===e.pointerId)look=null})
  function updateStick(e){
    if(joy?.id!==e.pointerId)return
    const x=e.clientX-joy.x,z=e.clientY-joy.y,l=Math.hypot(x,z)
    const theta=Math.min(l,joy.radius)/(l||1)
    knob.style.transform='translate('+x*theta+'px,'+z*theta+'px)'
    const strength=Math.max(0,(Math.min(1,l/joy.radius)-.105)/.895)/(l||1)
    jx=x*strength
    jz=z*strength
  }
  function clearStick(){
    joy=null
    jx=jz=0
    knob.style.transform=''
    stick.style.transform=''
    stick.classList.remove('active')
  }
  capture(get('stickArea'),e=>{
    if(joy)return false
    const rect=stick.getBoundingClientRect()
    const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2
    const radius=rect.width*.349
    const fixed=Math.hypot(e.clientX-cx,e.clientY-cy)<rect.width*.58
    const x=fixed?cx:Math.max(rect.width/2,e.clientX)
    const y=fixed?cy:Math.min(innerHeight-rect.height/2,e.clientY)
    joy={id:e.pointerId,x,y,radius}
    stick.style.transform='translate('+(x-cx)+'px,'+(y-cy)+'px)'
    stick.classList.add('active')
    updateStick(e)
  },updateStick,e=>{if(joy?.id===e.pointerId)clearStick()})
  capture(leap,e=>{
    if(press!==null)return false
    press=e.pointerId
    leap.classList.add('held')
    jump()
    haptic()
  },null,e=>{
    if(press===e.pointerId){press=null;leap.classList.remove('held')}
  })
  capture(web,e=>{
    if(thread!==null||!spider())return false
    thread=e.pointerId
    cast=true
    web.classList.add('held')
    haptic()
  },null,e=>{
    if(thread!==e.pointerId)return
    if(e.type==='pointercancel')cast=false
    thread=null
    web.classList.remove('held')
  })
  function clear(){
    keys.clear()
    thread=null
    cast=false
    web.classList.remove('held')
    look=press=null
    leap.classList.remove('held')
    jumps=0
    clearStick()
  }
  addEventListener('blur',clear)
  addEventListener('visibilitychange',clear)
  const key=(a,b)=>Number(keys.has(a)||keys.has(b))
  return {clear,read(yaw,ready,willStep){
    if(disabled())return {x:0,z:0,jump:false,web:false}
    const u=jx+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
    const v=jz+key('KeyS','ArrowDown')-key('KeyW','ArrowUp')
    const s=Math.sin(yaw),c=Math.cos(yaw),l=Math.max(1,Math.hypot(u,v))
    const input={x:(u*c+v*s)/l,z:(v*c-u*s)/l,jump:ready&&jumps>0}
    input.web=spider()&&(cast||thread!==null||keys.has('KeyE'))
    if(input.web||input.jump&&spider())input.aim=yaw
    // A short tap must survive even a frame with no simulation tick.
    if(willStep)cast=false
    if(input.jump)jumps--
    return input
  }}
}
