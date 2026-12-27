import {haptic} from './telegram.js'

// A shot saves one world point. Moving the cursor only aims the next shot.
export function webAim(scene,canvas,button){
  const mark=document.getElementById('reticle')
  const info=mark.querySelector('span')
  let cursor=null,drag=null,locked=null,keyShot=false,keyPoint,attached=false
  let click=null
  function press(x,y){
    locked=null
    shoot(x,y)
    // Retain even a very short click for one simulation tick.
    click=locked
  }
  function release(){locked=null}
  function hide(){
    cursor=null
    mark.hidden=true
    canvas.classList.remove('tracking')
  }
  function preview(){
    if(!cursor)return
    const {x,y,assist}=cursor
    const hit=scene.aim(x,y,assist)
    const status=hit?.valid?'ready':hit?'blocked':'empty'
    const px=assist&&hit?.valid?hit.x:x,py=assist&&hit?.valid?hit.y:y
    const note=hit?.valid ? (hit.swing?'Раскачка · ':'')+hit.distance.toFixed(1).replace('.',',')+' м'
      :hit?.distance>scene.webRange?'Далеко':drag?'Нет цели':''
    mark.style.transform='translate3d('+Math.round(px)+'px,'+Math.round(py)+'px,0)'
    mark.dataset.state=status
    mark.classList.toggle('below',py<70)
    if(info.textContent!==note)info.textContent=note
    mark.hidden=false
    return hit
  }
  function hover(x,y){
    if(drag)return
    cursor={x,y,assist:0}
    canvas.classList.add('tracking')
    preview()
  }
  function shoot(x,y,assist=0){
    const hit=scene.aim(x,y,assist)
    if(hit?.valid){
      locked=hit.point
      keyShot=false
      haptic()
    }else if(!attached)scene.miss(x,y)
  }
  function begin(e){
    if(drag)return false
    hide()
    const start=scene.suggest()
    drag={id:e.pointerId,fromX:e.clientX,fromY:e.clientY,start,moved:false}
    cursor={...start,assist:7}
    button.classList.add('held')
    preview()
  }
  function move(e){
    if(drag?.id!==e.pointerId)return
    const dx=e.clientX-drag.fromX,dy=e.clientY-drag.fromY
    if(!drag.moved&&Math.hypot(dx,dy)<6)return
    drag.moved=true
    // One-to-one fine correction near the start, then accelerate for distant
    // targets. The thumb stays beside Jump instead of covering the target.
    function axis(start,d,thumb,span){
      // Preserve travel towards the screen edge even on narrow phones.
      const travel=Math.max(20,(d>0?span-thumb:thumb)-14)
      const room=d>0?span-start:start
      const gain=Math.max(1/115,(room-travel)/(travel*travel))
      return Math.max(0,Math.min(span-1,start+d*(1+Math.abs(d)*gain)))
    }
    cursor={x:axis(drag.start.x,dx,drag.fromX,canvas.clientWidth),
      y:axis(drag.start.y,dy,drag.fromY,canvas.clientHeight),assist:7}
    preview()
  }
  function end(e){
    if(drag?.id!==e.pointerId)return
    if(e.type==='pointerup'){
      move(e)
      if(!drag.moved&&attached)locked=null
      else shoot(cursor.x,cursor.y,cursor.assist)
    }
    drag=null
    button.classList.remove('held')
    hide()
  }
  function keyboard(){
    if(drag){keyPoint=null;return}
    // Without an on-screen pointer, E retains directional keyboard aiming.
    keyPoint=cursor?preview()?.point:undefined
    if(cursor&&mark.dataset.state!=='ready'){
      keyPoint=null
      scene.miss(cursor.x,cursor.y)
      return
    }
    locked=null
    keyShot=true
  }
  function read(input,held,willStep){
    input.web=!!(locked||click)||keyShot||held&&keyPoint!==null
    if(locked||click)input.point=locked||click
    else if(input.web&&keyPoint!==undefined)input.point=keyPoint
    if(willStep){keyShot=false;click=null}
  }
  function sync(p,stepped){
    attached=p.webTarget>=0
    if(stepped&&!attached&&!p.paused)locked=null
    button.classList.toggle('attached',attached)
  }
  function clear(){
    drag=locked=click=null
    keyShot=attached=false
    keyPoint=undefined
    button.classList.remove('held','attached')
    hide()
  }
  return {hover,hide,preview,press,release,shoot,begin,move,end,keyboard,read,sync,clear,get dragging(){return !!drag}}
}
