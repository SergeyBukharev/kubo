import {unlockSound} from './sfx.js'
import {haptic} from './telegram.js'
import {webAim} from './web-aim.js'

export function controls({scene,invert,resetCamera,respawn,menu,disabled,spider}){
  const get=id=>document.getElementById(id)
  const keys=new Set(),stick=get('stick'),knob=get('knob'),leap=get('leap')
  let joy=null,look=null,press=null,jx=0,jz=0,jumps=0
  let mouseWeb=null,power=null,pinch=null
  const jump=()=>{jumps=Math.min(jumps+1,3)}
  const web=get('web'),canvas=get('view'),ability=get('ability')
  const aim=webAim(scene,canvas,web)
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
    if(e.code==='KeyE'&&spider())aim.keyboard()
    if(e.code==='Space')jump()
    if(e.code==='KeyR')respawn()
    if(e.code==='KeyC')resetCamera()
    if(e.code==='Escape')menu()
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.addEventListener('wheel',e=>{
    if(disabled()||e.ctrlKey)return
    e.preventDefault()
    scene.zoom(Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode?.15:.006))))
  },{passive:false})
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
  canvas.onpointerleave=e=>{if(e.pointerType==='mouse'&&!look&&!aim.dragging)aim.hide()}
  function releaseMouse(){
    if(mouseWeb===null)return
    mouseWeb=null
    aim.release()
  }
  addEventListener('mouseup',e=>{if(e.button===0)releaseMouse()})
  capture(canvas,e=>{
    if(look?.touch&&e.pointerType==='touch'&&!pinch){
      look.tap=false
      pinch={id:e.pointerId,x:e.clientX,y:e.clientY}
      return
    }
    if(look||aim.dragging)return false
    if(spider()&&e.pointerType==='mouse'&&e.button===0){
      mouseWeb=e.pointerId
      aim.hover(e.clientX,e.clientY)
      aim.press(e.clientX,e.clientY)
      return
    }
    const tap=spider()&&e.pointerType!=='mouse'
    aim.hide()
    look={id:e.pointerId,x:e.clientX,y:e.clientY,tap,touch:e.pointerType==='touch'}
  },e=>{
    if(mouseWeb===e.pointerId&&!(e.buttons&1))releaseMouse()
    if(pinch&&look&&(look.id===e.pointerId||pinch.id===e.pointerId)){
      const finger=look.id===e.pointerId?look:pinch
      const before=Math.hypot(look.x-pinch.x,look.y-pinch.y)
      finger.x=e.clientX
      finger.y=e.clientY
      scene.zoom((before-Math.hypot(look.x-pinch.x,look.y-pinch.y))*.024)
      return
    }
    if(!look&&e.pointerType==='mouse'&&spider()&&!disabled()){
      aim.hover(e.clientX,e.clientY)
      return
    }
    if(look?.id!==e.pointerId)return
    if(look.tap&&Math.hypot(e.clientX-look.x,e.clientY-look.y)<9)return
    look.tap=false
    const factor=e.pointerType==='mouse'?(invert()?-.0055:.0055):3.4/Math.min(590,innerWidth)
    scene.orbit((e.clientX-look.x)*factor,(e.clientY-look.y)*factor)
    look.x=e.clientX
    look.y=e.clientY
  },e=>{
    if(mouseWeb===e.pointerId)releaseMouse()
    if(pinch?.id===e.pointerId){pinch=null;return}
    if(look?.id!==e.pointerId)return
    if(pinch){look={...pinch,touch:true,tap:false};pinch=null;return}
    if(e.type==='pointerup'&&spider()&&!disabled()){
      if(look.tap&&Math.hypot(e.clientX-look.x,e.clientY-look.y)<9)aim.shoot(look.x,look.y,16)
      if(e.pointerType==='mouse')aim.hover(e.clientX,e.clientY)
    }
    look=null
  })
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
  capture(web,e=>spider()&&!look?aim.begin(e):false,aim.move,aim.end)
  capture(ability,e=>{
    if(power!==null)return false
    power=e.pointerId
    haptic()
  },null,e=>{if(power===e.pointerId)power=null})
  function clear(){
    keys.clear()
    aim.clear()
    look=press=mouseWeb=pinch=power=null
    leap.classList.remove('held')
    jumps=0
    clearStick()
  }
  addEventListener('blur',clear)
  addEventListener('visibilitychange',clear)
  const key=(a,b)=>Number(keys.has(a)||keys.has(b))
  return {clear,aim,read(yaw,ready,willStep){
    if(disabled())return {x:0,z:0,jump:false,jumpDown:false,web:false,ability:false}
    const u=jx+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
    const v=jz+key('KeyS','ArrowDown')-key('KeyW','ArrowUp')
    const s=Math.sin(yaw),c=Math.cos(yaw),l=Math.max(1,Math.hypot(u,v))
    const input={x:(u*c+v*s)/l,z:(v*c-u*s)/l,jump:ready&&jumps>0}
    input.jumpDown=keys.has('Space')||press!==null
    input.web=false
    input.ability=power!==null||keys.has('ShiftLeft')||keys.has('ShiftRight')
    if(spider())aim.read(input,keys.has('KeyE'),willStep)
    if(input.web||input.jump&&spider())input.aim=yaw
    if(input.jump)jumps--
    return input
  }}
}
