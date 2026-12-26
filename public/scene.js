import * as T from 'three'
import {createRunner,runnerColors} from './runner.js'
import {buildWorld} from './world.js'
import {above,selectAnchor,webPoint} from './physics.js'
import {createShockwave} from './shockwave.js'
import {chaseCamera} from './chase.js'
import {createRetroView} from './retro.js'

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
export function createScene(canvas,level,preview=null){
  const {scene,renderer,fitRaster}=createRetroView(canvas)
  const camera=new T.PerspectiveCamera(57,1,.075,190)
  const shockwave=createShockwave(renderer)
  const world=buildWorld(scene,level,renderer,preview)
  const labels=document.querySelector('#labels')
  const runners=new Map()
  const disc=new T.PlaneGeometry(1.42,1.12).rotateX(-Math.PI/2)
  const shadow=new T.MeshBasicMaterial({map:shadowTexture(),transparent:true,opacity:.72,depthWrite:false})
  const landing=new T.Mesh(new T.RingGeometry(.35,.48,12).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xffffd5,side:T.DoubleSide}))
  const thread=new T.CylinderGeometry(.043,.055,1,5,1,true).rotateX(Math.PI/2).translate(0,0,.5)
  const silk=new T.MeshBasicMaterial({color:0xeaffff})
  // Frame the selected island without covering its ring or ghost crystal.
  const anchor=new T.Group()
  for(const outline of [true,false]){
    const tip=outline?.68:.83,edge=outline?1.28:1.19,height=outline?.46:.29
    const marker=new T.BufferGeometry()
    marker.setAttribute('position',new T.Float32BufferAttribute([
      -edge,-height,0, -tip,0,0, -edge,height,0,
      edge,height,0, tip,0,0, edge,-height,0
    ],3))
    const arrows=new T.Mesh(marker,new T.MeshBasicMaterial({
      color:outline?0x34215d:0x64fff3,transparent:true,depthWrite:false,depthTest:false
    }))
    arrows.renderOrder=outline?5:6
    anchor.add(arrows)
  }
  const end=new T.Vector3()
  scene.add(landing,anchor)
  const temp=new T.Vector3()
  const start=level.platforms[0]
  const follow=chaseCamera(camera,level.platforms)
  let tilt=0,yaw=0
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
    const web=player.skin==='spider'?[new T.Mesh(thread,silk),new T.Mesh(thread,silk)]:null
    if(web)scene.add(...web)
    const entity={runner,tag,blob,player,web}
    runner.root.position.copy(player.state)
    runner.root.rotation.y=player.state.started?player.state.yaw:Math.PI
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
    follow(dt,me,yaw,tilt)
    world(time,camera,me.coins,me)
    let slot=0
    anchor.visible=landing.visible=false
    for(const [id,{runner,player,blob,tag,web}] of runners){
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
      const attached=web&&level.platforms[p.webTarget]
      const hanging=attached?.type==='ghost'&&position.y<attached.y-1.6
      if(!overlap)runner.animate(p.paused?0:dt,hanging?{...p,hanging}:p)
      if(web){
        if(attached)end.copy(webPoint(attached))
        for(let side=0;side<2;side++){
          const line=web[side]
          line.visible=!overlap&&!!attached
          if(!line.visible)continue
          runner.webHand(line.position,side)
          line.scale.z=line.position.distanceTo(end)
          line.lookAt(end)
        }
        if(mine&&!p.finished&&!p.webHeld){
          const block=level.platforms[selectAnchor(p,level,yaw)]
          if(block){
            anchor.visible=true
            anchor.position.copy(webPoint(block))
            anchor.position.y+=block.type==='ghost'?0:1
            anchor.quaternion.copy(camera.quaternion)
          }
        }
      }
      let floor=-Infinity
      for(const block of level.platforms)
        if(block.type!=='ghost'&&block.y<=position.y+.21&&block.y>floor&&above(position.x,position.z,block))floor=block.y
      blob.visible=!overlap&&Number.isFinite(floor)
      if(blob.visible){
        blob.position.set(position.x,floor+.048,position.z)
        blob.scale.setScalar(Math.max(.6,1.09-(position.y-floor)*.09))
        if(mine&&!p.grounded&&position.y-floor>.28){
          landing.visible=true
          landing.position.copy(blob.position)
          landing.position.y+=.012
        }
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
  }
  return {draw,update,burst,boost,get yaw(){return yaw},
    shockwave:shockwave.trigger,get waving(){return shockwave.active},
    orbit(x,y){yaw-=x;tilt=T.MathUtils.clamp(tilt-y*.65,-.24,.79)},
    reset(angle=0){yaw=angle;tilt=0}}
}
