import * as T from 'three'
import {createRunner,runnerColors} from './runner.js'
import {buildWorld} from './world.js'
import {above} from './physics.js'
import {createShockwave} from './shockwave.js'
import {chaseCamera} from './chase.js'

function shadowTexture(){
  const c=document.createElement('canvas')
  c.width=c.height=64
  const ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(32,32,0,32,32,32)
  g.addColorStop(0,'#102e46df')
  g.addColorStop(.6,'#18294990')
  g.addColorStop(1,'#11244100')
  ctx.fillStyle=g
  ctx.fillRect(0,0,64,64)
  return new T.CanvasTexture(c)
}
export function createScene(canvas,level,preview=null){
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(57,1,.075,190)
  const touch=navigator.maxTouchPoints>0
  const limited=(navigator.hardwareConcurrency||6)<=4||(navigator.deviceMemory||8)<4
  const renderer=new T.WebGLRenderer({canvas,antialias:!limited,powerPreference:'high-performance',alpha:false})
  const shockwave=createShockwave(renderer)
  renderer.shadowMap.enabled=!limited&&(!touch||navigator.hardwareConcurrency>=6)
  renderer.shadowMap.type=T.PCFShadowMap
  const world=buildWorld(scene,level,renderer,preview)
  const labels=document.querySelector('#labels')
  const runners=new Map()
  const disc=new T.PlaneGeometry(1.42,1.12).rotateX(-Math.PI/2)
  const shadow=new T.MeshBasicMaterial({map:shadowTexture(),transparent:true,opacity:.72,depthWrite:false})
  const temp=new T.Vector3()
  const start=level.platforms[0]
  const follow=chaseCamera(camera,level.platforms)
  let tilt=0,yaw=0,samples=0,seconds=0,scale=limited?.84:1
  const fit=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight
    camera.aspect=w/h
    camera.fov=57+Math.min(1,Math.max(0,1.28-w/h))*20
    camera.updateProjectionMatrix()
    const cap=Math.sqrt((limited?1250000:touch?1550000:2700000)/(w*h))
    renderer.setPixelRatio(scale*Math.min(devicePixelRatio,touch?1.55:1.75,cap))
    renderer.setSize(w,h,false)
  }
  fit()
  addEventListener('resize',fit)
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
  const sparks=new T.InstancedMesh(new T.BoxGeometry(.076,.14,.04),new T.MeshBasicMaterial(),64)
  const part=new T.Object3D()
  const fx=[]
  const jumpWave=new T.Mesh(new T.RingGeometry(.78,1,40).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xe0ffff,transparent:true,depthWrite:false,side:T.DoubleSide}))
  jumpWave.visible=false
  scene.add(jumpWave)
  let waveAge=1
  function boost(p){
    if(reduced)return
    waveAge=0
    jumpWave.position.set(p.x,p.y-.06,p.z)
  }
  sparks.frustumCulled=false
  sparks.count=0
  scene.add(sparks)
  function burst(p,big=false) {
    if(reduced)return
    const palette=big?[0x58ffff,0xff4772,0xffd900,0xaeff38,0xffffff]:[0xffcd28,0xfff5a8]
    for(let i=0;i<(big?60:14);i++){
      const a=i*2.4,speed=(1+Math.random())*(big?2.6:1.55)
      fx.push({x:p.x,y:p.y+1,z:p.z,dx:Math.cos(a)*speed,dz:Math.sin(a)*speed,dy:(big?8:3)*Math.random()+1,age:0,max:big?1.32:.57,color:new T.Color(palette[i%palette.length])})
    }
    if(fx.length>64)fx.splice(0,fx.length-64)
  }
  function particles(dt){
    waveAge+=dt
    jumpWave.visible=waveAge<.31
    if(jumpWave.visible){
      jumpWave.scale.setScalar(.24+waveAge*3)
      jumpWave.material.opacity=.86*(1-waveAge/.31)
    }
    for(let i=fx.length-1;i>=0;i--){
      const f=fx[i]
      f.age+=dt
      if(f.age>f.max){fx.splice(i,1);continue}
      f.x+=dt*f.dx;f.z+=dt*f.dz;f.y+=dt*f.dy
      f.dy-=dt*14
      part.position.set(f.x,f.y,f.z)
      part.rotation.set(i+f.age*6,1,i+f.age*8)
      part.scale.setScalar(Math.min(1,(f.max-f.age)*5))
      part.updateMatrix()
      sparks.setMatrixAt(i,part.matrix)
      sparks.setColorAt(i,f.color)
    }
    sparks.count=fx.length
    if(sparks.count){
      sparks.instanceMatrix.needsUpdate=true
      sparks.instanceColor.needsUpdate=true
    }
  }
  function add(player){
    const runner=createRunner(player.color,player.skin)
    const tag=document.createElement('span')
    tag.className='tag'
    tag.style.setProperty('--player',runnerColors[player.color])
    labels.append(tag)
    const blob=new T.Mesh(disc,shadow)
    scene.add(runner.root,blob)
    const entity={runner,tag,blob,player}
    runner.root.position.copy(player.state)
    runner.root.rotation.y=player.state.started?player.state.yaw:Math.PI
    runners.set(player.id,entity)
    return entity
  }
  function update(players){
    for(const [id,entity] of runners)if(!players.some(p=>p.id===id&&p.skin===entity.player.skin)){
      entity.runner.dispose()
      scene.remove(entity.blob)
      entity.tag.remove()
      runners.delete(id)
    }
    for(const p of players){
      const a=runners.get(p.id)||add(p)
      a.player=p
      const caption=p.name+(p.state.finished?' ✓':p.state.paused?' Ⅱ':'')
      if(a.tag.textContent!==caption)a.tag.textContent=caption
    }
  }
  function draw(dt,time,self,me){
    follow(dt,me,yaw,tilt)
    world(time,camera,me.coins,me)
    let slot=0
    for(const [id,{runner,player,blob,tag}] of runners){
      const mine=id===self,p=mine?me:player.state
      const {position,rotation}=runner.root
      temp.set(p.x,p.y,p.z)
      if(!mine && !p.started && !me.started){
        slot++
        const rank=slot<=4?[1,-1,2,-2][slot-1]:[0,1,-1][slot-5]
        temp.x+=rank*Math.min(1.22,start.w/5)
        temp.z+=slot>=5?-Math.min(1.65,start.d*.4):.13
      }
      position.lerp(temp,mine||position.distanceToSquared(temp)>12?1:1-Math.exp(-dt*19))
      // Greet the player at the start. The camera and input stay aligned with the course.
      const a=(p.started&&!p.finished?p.yaw:Math.PI)-rotation.y
      rotation.y+=Math.atan2(Math.sin(a),Math.cos(a))*(1-Math.exp(-dt*17))
      const overlap=!mine&&Math.hypot(position.x-me.x,position.z-me.z,position.y-me.y)<.68
      runner.root.visible=!overlap
      if(!overlap)runner.animate(p.paused?0:dt,p)
      let floor=-Infinity
      for(const block of level.platforms)
        if(block.y<=position.y+.21&&block.y>floor&&above(position.x,position.z,block))floor=block.y
      blob.visible=!overlap&&Number.isFinite(floor)
      if(blob.visible){
        blob.position.set(position.x,floor+.048,position.z)
        blob.scale.setScalar(Math.max(.6,1.09-(position.y-floor)*.09))
      }
      tag.hidden=true
      if(!mine&&!overlap){
        temp.copy(position)
        temp.y+=2.05
        temp.project(camera)
        if(Math.abs(temp.x)<1&&Math.abs(temp.y)<1&&Math.abs(temp.z)<1){
          tag.hidden=false
          tag.style.transform='translate('+((.5+.5*temp.x)*innerWidth)+'px,'+((.5-.5*temp.y)*innerHeight)+'px)'
        }
      }
    }
    particles(dt)
    shockwave.render(scene,camera)
    if(!document.hidden&&dt>0&&me.started&&!me.paused&&!me.finished){
      samples++
      seconds+=dt
      if(seconds>3||(samples>=9&&seconds>.48)){
        const fps=samples/seconds,prev=scale
        if(fps<30&&renderer.shadowMap.enabled)renderer.shadowMap.enabled=false
        if(fps<36)scale=Math.max(.69,scale-.12)
        if(fps>55)scale=Math.min(1,scale+.06)
        if(scale!==prev)fit()
        samples=seconds=0
      }
    }
  }
  return {draw,update,burst,boost,get yaw(){return yaw},
    shockwave:shockwave.trigger,get waving(){return shockwave.active},
    orbit(x,y){yaw-=x;tilt=T.MathUtils.clamp(tilt-y*.65,-.24,.79)},
    reset(angle=0){yaw=angle;tilt=0}}
}
