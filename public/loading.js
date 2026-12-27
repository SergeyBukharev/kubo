export function advanceURL(id,room,solo){
  return './?level='+id+(solo?'':'&room='+encodeURIComponent(room))
}

// One clip path for the whole screen. Merge neighbouring opaque pixels
// into runs instead of animating a few hundred individual DOM elements.
export function pixelMask(w,h,t){
  const size=Math.max(16,Math.ceil(Math.max(w,h)/32))
  let path=''
  for(let y=0;y<h;y+=size){
    const height=Math.min(size,h-y)
    let start=-1
    for(let x=0;x<w+size;x+=size){
      const dx=Math.abs(2*x+Math.min(size,w-x)-w),dy=Math.abs(2*y+height-h)
      const noise=(((x/size)*73^(y/size)*151^(x/size)*(y/size)*53)&31)/32
      const covered=x<w&&.8*(dx+dy)/(w+h)+.19*noise>=t
      if(covered&&start<0)start=x
      if(!covered&&start>=0){
        const width=Math.min(x,w)-start
        path+='M'+start+' '+y+'h'+width+'v'+height+'h-'+width+'Z'
        start=-1
      }
    }
  }
  return path
}

export function createLoading(){
  const el=document.getElementById('loading'),game=document.getElementById('game')
  const bar=el.querySelector('[role=progressbar]')
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let frame=0,started=performance.now()
  function step(n,text,title){
    if(title)document.getElementById('loadTitle').textContent=title
    const value=n*20
    bar.setAttribute('aria-valuenow',value)
    bar.firstElementChild.style.width=value+'%'
    document.getElementById('loadStep').textContent=text
    document.getElementById('loadRemaining').textContent=n===5?'100%':'Осталось '+(100-value)+'%'
  }
  function hide(){
    cancelAnimationFrame(frame)
    el.hidden=true
    el.classList.remove('revealing')
    el.style.clipPath=''
    game.inert=false
  }
  function show(title){
    started=performance.now()
    game.inert=true
    el.querySelector('.loadRetry').href=location.href
    step(0,'Загружаем игру…',title)
    el.hidden=false
  }
  function ready(done){
    step(5,'Трасса готова!')
    // Let the first WebGL frame reach the compositor before cutting holes.
    const begin=Math.max(started+320,performance.now()+55)
    let previous=-1
    function reveal(now){
      const t=Math.max(0,(now-begin)/460)
      if(t>=1||motion.matches)return complete()
      const tick=Math.floor(t*18)
      if(tick!==previous){
        previous=tick
        const path=pixelMask(el.clientWidth,el.clientHeight,tick/18)
        if(!path)return complete()
        el.classList.add('revealing')
        el.style.clipPath='path("'+path+'")'
      }
      frame=requestAnimationFrame(reveal)
    }
    function complete(){
      hide()
      done()
    }
    frame=requestAnimationFrame(reveal)
  }
  return {step,show,hide,ready,get active(){return !el.hidden}}
}
