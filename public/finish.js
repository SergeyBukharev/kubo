export {cleanNickname} from './nickname.js'

// A room may still list the winner after they have moved to the next level.
// Solo snapshots have no server history, only the local simulation.
export function finishRows(players,self,finishers){
  const entries=finishers??players.filter(p=>p.state.finished||p.state.laps>0)
  const featured=entries.find(p=>p.id===self)??entries[0]
  return entries.map(({id,skin,name},i)=>({id,skin,name,place:i+1,mine:id===self,featured:id===featured.id}))
}

function portrait(row){
  const img=document.createElement('img')
  img.alt=''
  img.src='./'+row.skin+'.png'
  return img
}

function nickname(row){
  const label=document.createElement('bdi')
  label.textContent=row.name
  return label
}

let previous=[]
export function updateFinishBoard(players,self,finishers){
  if(!previous.length&&finishers?.length===0)return
  const rows=finishRows(players,self,finishers)
  if(rows.length===previous.length&&rows.every(({id,name,skin,mine},i)=>{
    const last=previous[i]
    return last.id===id&&last.name===name&&last.skin===skin&&last.mine===mine
  }))return
  previous=rows
  const board=document.getElementById('finishBoard')
  const place=document.getElementById('finishPlace')
  const own=rows.find(row=>row.mine)
  place.hidden=!own
  place.replaceChildren()
  if(own)place.append(portrait(own),nickname(own),' '+own.place+'-е место')
  board.hidden=!rows.length
  if(!rows.length)return board.replaceChildren()
  const title=document.createElement('strong')
  title.innerHTML='<i aria-hidden="true"></i><span>Финиш</span>'
  const list=document.createElement('ol')
  for(const row of rows){
    const item=document.createElement('li')
    if(row.featured)item.classList.add('featured')
    if(row.mine)item.classList.add('mine')
    const rank=document.createElement('small')
    rank.textContent=row.place
    item.append(rank,portrait(row),nickname(row))
    list.append(item)
  }
  board.replaceChildren(title,list)
}

const colors=[['#fff987','#ff9829'],['#93ffff','#29bdff'],['#f8ff99','#74eb47'],['#ffc0ed','#ff548f']]

// Work in whole, low-resolution pixels. Each spark leaves two fading squares
// on its path, then slows down and falls under gravity.
function burst(ctx,x,y,radius,t,index){
  if(t<-.22||t>1)return
  const [bright,color]=colors[index%colors.length]
  function pixel(px,py,fill,alpha=1){
    ctx.fillStyle=fill
    ctx.globalAlpha=alpha
    ctx.fillRect(Math.round(px),Math.round(py),1,1)
  }
  if(t<0){
    for(let i=0;i<6;i++)pixel(x,y-t*radius*5+i,i?color:'#fff',1-i/6)
    return
  }
  for(let i=0;i<24;i++){
    const angle=i*Math.PI/12+index*.31
    const reach=radius*(i%2 ? .68 : 1)
    for(let trail=2;trail>=0;trail--){
      const age=t-trail*.056
      if(age<0)continue
      const r=reach*(1-(1-age)**3)
      const px=x+r*Math.cos(angle),py=y+r*Math.sin(angle)+radius*.72*age**2
      const opacity=Math.min(1,(1-t)*2.3)
      pixel(px,py,trail?color:bright,opacity*(1-trail*.32))
      if(!trail&&i%6===0&&t>.12&&t<.42){
        pixel(px+1,py,bright)
        pixel(px-1,py,bright)
        pixel(px,py+1,bright)
        pixel(px,py-1,bright)
        pixel(px,py,'#fff')
      }
    }
  }
}

let fireFrame,fireTimer,staticSize
export function showFireworks(){
  cancelAnimationFrame(fireFrame)
  clearTimeout(fireTimer)
  staticSize?.disconnect()
  const canvas=document.getElementById('fireworks')
  const panel=document.getElementById('panel')
  const results=document.getElementById('results')
  const lap=!panel.open||results.hidden
  // A modal covers the game canvas. On a continuous circuit, keep this effect
  // behind the HUD instead so the runner and touch controls stay in view.
  if(lap)document.getElementById('view').after(canvas)
  else results.append(canvas)
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  canvas.hidden=false
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const positions=lap?[.36,.52,.62,.32]:[.31,.66,.69,.27,.52,.43,.35,.64]
  function draw(elapsed){
    const scale=Math.max(3,Math.round(Math.min(innerWidth,innerHeight)/140))
    const w=Math.round(innerWidth/scale),h=Math.round(innerHeight/scale)
    if(canvas.width!==w||canvas.height!==h){
      canvas.width=w
      canvas.height=h
    }
    ctx.clearRect(0,0,w,h)
    const box=panel.getBoundingClientRect()
    const sides=lap||box.left>=box.top
    const margin=lap?w*.15:(sides?box.left:box.top)/scale*.51
    const radius=lap?Math.min(w*.12,h*.18):Math.min(margin*.83,Math.min(w,h)*.21)
    for(let i=0;i<(reduced?4:positions.length);i++){
      const across=positions[i]
      const edge=i%2?(sides?w:h)-margin:margin
      const t=reduced ? .33 : elapsed-i*(lap ? .19 : .24)+.05
      burst(ctx,sides?edge:w*across,sides?h*across:edge,radius*(i%3 ? .8 : 1),t,i)
    }
    if(!lap)ctx.clearRect(box.left/scale,box.top/scale,box.width/scale,box.height/scale)
  }
  draw(0)
  if(reduced){
    if(lap)fireTimer=setTimeout(()=>{canvas.hidden=true},1300)
    else{
      // Keep a still decoration around the card, including after rotation.
      staticSize=new ResizeObserver(()=>{
        if(!panel.open||results.hidden){
          staticSize.disconnect()
          canvas.hidden=true
        }else draw(0)
      })
      staticSize.observe(canvas)
    }
    return
  }
  let elapsed=0,last=performance.now()
  function frame(now){
    if((lap?panel.open:!panel.open||results.hidden)||elapsed>(lap?1.6:2.7)){
      canvas.hidden=true
      return
    }
    fireFrame=requestAnimationFrame(frame)
    if(now-last<30)return
    // A single expensive WebGL frame must not skip the entire celebration.
    elapsed+=Math.min(.16,(now-last)/1000)
    last=now
    draw(elapsed)
  }
  fireFrame=requestAnimationFrame(frame)
}
