import * as T from 'three'
import {createRunner,runnerColors} from './runner.js'
import {buildWorld} from './world.js'
import {buildTrainingWorld} from './training-world.js'
import {footOverlap,selectAnchor,webRange,SLOW_RATE} from './physics.js'
import {createWebPicker} from './web-pick.js'
import {createShockwave} from './shockwave.js'
import {chaseCamera} from './chase.js'
import {createRetroView} from './retro.js'
import {nearestZ,orbitPad} from './orbit.js'

function shadowTexture(){
  const c=document.createElement('canvas')
  c.width=c.height=24
  const ctx=c.getContext('2d')
  const g=ctx.createRadialGradient(12,12,0,12,12,12)
  g.addColorStop(0,'#102e46df')
  g.addColorStop(.74,'#18294995')
  g.addColorStop(1,'#11244100')
  ctx.fillStyle=g
  ctx.fillRect(0,0,24,24)
  const stamp=new T.CanvasTexture(c)
  stamp.magFilter=T.NearestFilter
  return stamp
}
export function createScene(canvas,level,preview=null,buildOrbit=null){
  const {scene,renderer,fitRaster}=createRetroView(canvas)
  const camera=new T.PerspectiveCamera(57,1,.075,190)
  const shockwave=createShockwave(renderer)
  const meshes=[]
  const planet=buildOrbit?.(scene,camera,level)
  const world=planet?.update??(level.training?buildTrainingWorld(scene,level,renderer):buildWorld(scene,level,renderer,preview,meshes))
  const point3=(out,p)=>planet?planet.project(out,p.x,p.y,p.z):out.copy(p)
  let pick
  const labels=document.querySelector('#labels')
  const runners=new Map()
  const disc=new T.PlaneGeometry(1.42,1.12).rotateX(-Math.PI/2)
  const shadow=new T.MeshBasicMaterial({map:shadowTexture(),transparent:true,opacity:.72,depthWrite:false})
  const landing=new T.Mesh(new T.RingGeometry(.35,.48,12).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xffffd5,side:T.DoubleSide}))
  const thread=new T.CylinderGeometry(.043,.055,1,5,1,true).rotateX(Math.PI/2).translate(0,0,.5)
  const silk=new T.MeshBasicMaterial({color:0xeaffff})
  const end=new T.Vector3()
  const missEnd=new T.Vector3()
  let missUntil=0,viewer
  scene.add(landing)
  // Input lives in CSS pixels. Picking and feedback must use the last drawn
  // camera, regardless of the resolution of the WebGL framebuffer.
  function screenPoint(point){
    point3(temp,point).project(camera)
    return {x:(1+temp.x)*canvas.clientWidth*.5,y:(1-temp.y)*canvas.clientHeight*.5}
  }
  function aim(x,y,assist=0){
    if(!viewer)return null
    pick??=planet?.pick??createWebPicker(camera,level,meshes)
    const hit=pick(viewer,x,y,canvas.clientWidth,canvas.clientHeight,assist)
    if(!hit)return null
    const {point}=hit
    const distance=Math.hypot(point.x-viewer.x,point.y-viewer.y,point.z-viewer.z)
    return {...hit,...screenPoint(point),distance}
  }
  function suggest(){
    const pad=viewer&&level.platforms[selectAnchor(viewer,level,yaw)]
    if(pad){
      // Aim at the painted face, not the roof edge behind the mobile HUD.
      const pos=screenPoint(pad.type==='wall'?{...pad,y:pad.y*.5}:pad)
      if(temp.z<1&&temp.z> -1&&Math.abs(temp.x)<.96&&Math.abs(temp.y)<.92)return pos
    }
    return {x:canvas.clientWidth/2,y:canvas.clientHeight*.46}
  }
  function miss(x,y){
    if(!viewer||reduced)return
    // Shoot toward the pointer even in empty sky. The strand retracts
    // immediately and never pulls the player towards an unrelated island.
    const depth=point3(temp,viewer).project(camera).z
    missEnd.set(x*2/canvas.clientWidth-1,1-y*2/canvas.clientHeight,depth).unproject(camera)
    missEnd.sub(camera.position).multiplyScalar(1.55).add(camera.position)
    missUntil=performance.now()*.001+.22
  }
  const temp=new T.Vector3()
  const start=level.platforms[0]
  const follow=planet?.follow??chaseCamera(camera,level.platforms,level.bounds)
  let tilt=0,yaw=0,zoom=0,worldTime=0
  const fit=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    camera.aspect=w/h
    camera.fov=57+Math.min(1,Math.max(0,1.28-w/h))*20
    camera.updateProjectionMatrix()
    fitRaster()
  }
  fit()
  addEventListener('resize',fit)
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
  const sparks=new T.InstancedMesh(new T.BoxGeometry(.076,.14,.04),new T.MeshBasicMaterial(),64)
  const part=new T.Object3D()
  const fx=[]
  const jumpWave=new T.Mesh(new T.RingGeometry(.78,1,16).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xe0ffff,transparent:true,depthWrite:false,side:T.DoubleSide}))
  jumpWave.visible=false
  scene.add(jumpWave)
  let waveAge=1
  function boost(p){
    if(reduced)return
    waveAge=0
    if(planet)planet.place(jumpWave,temp.set(p.x,p.y-.06,p.z))
    else jumpWave.position.set(p.x,p.y-.06,p.z)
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
      point3(part.position,f)
      part.rotation.set(i+f.age*6,1,i+f.age*8)
      part.scale.setScalar(Math.min(1,(f.max-f.age)*5))
      part.updateMatrix()
      sparks.setMatrixAt(i,part.matrix)
      sparks.setColorAt(i,f.color)
    }
    sparks.count=fx.length
    sparks.visible=!!sparks.count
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
    const web=player.skin==='spider'?[new T.Mesh(thread,silk),new T.Mesh(thread,silk)]:null
    if(web)scene.add(...web)
    const pose=planet?new T.Object3D():runner.root
    const entity={runner,tag,blob,player,web,pose}
    pose.position.copy(player.state)
    pose.rotation.y=player.state.started?player.state.yaw:Math.PI
    runners.set(player.id,entity)
    return entity
  }
  function update(players){
    for(const [id,entity] of runners)if(!players.some(p=>p.id===id&&p.skin===entity.player.skin)){
      entity.runner.dispose()
      if(entity.web)scene.remove(...entity.web)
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
    follow(dt,me,yaw,tilt,zoom)
    viewer=me
    worldTime+=dt*(me.slow?SLOW_RATE:1)
    world(worldTime,camera,me.coins,me)
    let slot=0
    landing.visible=false
    for(const [id,{runner,player,blob,tag,web,pose}] of runners){
      const mine=id===self,p=mine?me:player.state
      const {position,rotation}=pose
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
      if(planet)planet.place(runner.root,position,rotation.y)
      const dz=(planet?nearestZ(position.z,me.z):position.z)-me.z
      const overlap=!mine&&(Math.hypot(position.x-me.x,dz,position.y-me.y)<.68||planet&&Math.abs(dz)>32)
      runner.root.visible=!overlap
      const attached=web&&level.platforms[p.webTarget]
      const hanging=attached?.type==='ghost'&&position.y<p.webPoint.y-1.6
      const missed=web&&mine&&!attached&&missUntil>time
      if(!overlap)runner.animate(p.paused?0:dt*(p.slow?SLOW_RATE:1),hanging?{...p,hanging}:missed?{...p,webTarget:0}:p)
      if(web){
        const point=attached?p.webPoint:missed?missEnd:null
        if(point){
          if(attached)point3(end,point)
          else end.copy(point)
          if(!web.last||!web.last.equals(end)){
            web.last=end.clone()
            web.start=time
          }
        }else web.last=null
        const length=missed?Math.max(0,1-Math.abs(missUntil-time-.11)/.11)
          :!point||reduced?1:Math.min(1,.18+(time-web.start)*10)
        for(let side=0;side<2;side++){
          const line=web[side]
          line.visible=!overlap&&!!point
          if(!line.visible)continue
          runner.webHand(line.position,side)
          line.scale.z=line.position.distanceTo(end)*length
          line.lookAt(end)
        }
      }
      let floor=-Infinity,support
      for(const source of level.platforms){
        const block=planet?orbitPad(source,position.z):source
        if(block.type!=='ghost'&&block.y<=position.y+.21&&block.y>floor&&footOverlap(position.x,position.z,block)){
          floor=block.y
          support=block
        }
      }
      blob.visible=!overlap&&Number.isFinite(floor)
      if(blob.visible){
        blob.position.set(T.MathUtils.clamp(position.x,support.x-support.w/2,support.x+support.w/2),
          floor+.048,T.MathUtils.clamp(position.z,support.z-support.d/2,support.z+support.d/2))
        if(planet)planet.place(blob,temp.copy(blob.position).setY(floor+.103))
        blob.scale.setScalar(Math.max(.6,1.09-(position.y-floor)*.09))
        if(mine&&!p.grounded&&position.y-floor>.28){
          landing.visible=true
          landing.position.copy(blob.position)
          landing.quaternion.copy(blob.quaternion)
          landing.translateY(.012)
        }
      }
      tag.hidden=true
      if(!mine&&!overlap){
        if(planet)planet.project(temp,position.x,position.y+2.05,position.z)
        else temp.copy(position).setY(position.y+2.05)
        temp.project(camera)
        if(Math.abs(temp.x)<1&&Math.abs(temp.y)<1&&Math.abs(temp.z)<1){
          tag.hidden=false
          tag.style.transform='translate('+((.5+.5*temp.x)*innerWidth)+'px,'+((.5-.5*temp.y)*innerHeight)+'px)'
        }
      }
    }
    particles(dt)
    shockwave.render(scene,camera)
  }
  return {draw,update,burst,boost,aim,suggest,miss,overview:planet?.overview,webRange:webRange(level),get yaw(){return yaw},
    shockwave:shockwave.trigger,get waving(){return shockwave.active},
    orbit(x,y){yaw-=x;tilt=T.MathUtils.clamp(tilt-y*.65,-.24,.79)},
    zoom(delta){zoom=T.MathUtils.clamp(zoom+delta,-2.25,3)},
    reset(angle=0){yaw=angle;tilt=zoom=0}}
}
