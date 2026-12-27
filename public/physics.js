import {moveInTraining,resetParkour,stepParkour} from './parkour.js'
import {updateJump,launch,cutJump} from './jump.js'
import {CIRCUIT,orbitPad,moveOrbit,dashAtWall} from './orbit.js'
import {hitsObstacle} from './obstacles.js'

export const TICK = 1/60
export const SPEED = 7
const GRAVITY = 24
const JUMP = 10.3
const SPRING = 16
const GLIDE_FALL = 2.2
export const SLOW_RATE = .45
const FOOT_RADIUS = .40
const LIP_HEIGHT = .14
export const WEB_RANGE = 28
export const webRange = () => WEB_RANGE
export const WEB_DROP = 2.65
const WEB_SPEED = 13

// Same semi-implicit integration as stepPlayer. Estimate from the lip of a
// platform at full speed without coyote time, a second jump or foot overlap.
export function jumpReach(rise,spring=false) {
  return flightReach(rise,spring,1,false)
}

export function abilityReach(skin,rise=0,spring=false) {
  if(skin==='spider')return Math.abs(rise)<=WEB_RANGE ? Math.sqrt(WEB_RANGE**2-rise**2) : null
  return flightReach(rise,spring,skin==='rabbit'?3:2,skin==='human')
}

function fall(vy,dt,glide) {
  const next=vy-GRAVITY*dt
  return glide ? Math.max(-GLIDE_FALL,next) : next
}

// Each jump's successive vertical steps only decrease. To find the highest
// attainable Y at each total flight time, give the next tick to whichever
// arc still has the largest vertical step. This also handles a boosted start.
function flightReach(rise,spring,jumps,glide) {
  if(!Number.isFinite(rise))return null
  const speeds=Array(jumps).fill(JUMP)
  if(spring)speeds[0]=SPRING
  let y=0
  for(let tick=1;;tick++){
    let i=0
    for(let j=1;j<jumps;j++)if(speeds[j]>speeds[i])i=j
    if(speeds[i]<-25)return null
    const last=y
    const vy=speeds[i]=fall(speeds[i],TICK,glide)
    y+=vy*TICK
    if(vy<=0&&y<=rise)return last>=rise ? tick*TICK*SPEED : null
    if(glide && vy===-GLIDE_FALL)return (tick+Math.ceil((y-rise)/(GLIDE_FALL*TICK)))*TICK*SPEED
  }
}

export function jumpsLeft(p,skin='cat') {
  const launch=p.grounded || p.wallRun || p.grace>0 || p.webTarget>=0
  return Number(launch)+Number(!p.airJumpUsed)+Number(skin==='rabbit' && !p.thirdJumpUsed)
}

export function createPlayer(level) {
  const {x, y, z} = level.platforms[0]
  const p={x,y,z,vx:0,vy:0,vz:0,yaw:0,grounded:true,ground:0,checkpoint:0,
    coins:[],elapsed:0,obstacleTime:0,started:false,finished:false,falls:0,buffer:0,grace:0,
    jumpHeld:false,cuttable:false,airJumpUsed:false,thirdJumpUsed:false,paused:false,slow:false,gliding:false,
    webTarget:-1,webPoint:null,webLast:undefined,webHeld:false,webGlide:false}
  if(level.sphere)Object.assign(p,{laps:0,lapStart:0,lastLap:0})
  if(level.training||level.sphere)resetParkour(p)
  return p
}

export function resetPlayer(player, level) {
  Object.assign(player,createPlayer(level))
}

export function respawn(player, level) {
  const ground = player.checkpoint
  const {x,y,z} = level.platforms[ground]
  Object.assign(player,{x,y,z,vx:0,vy:0,vz:0,yaw:0,ground,grounded:true,grace:0,buffer:0,
    finished:false,jumpHeld:false,cuttable:false,airJumpUsed:false,thirdJumpUsed:false,paused:false})
  clearAbility(player)
  if(level.sphere)player.z-=CIRCUIT*player.laps
  if(level.training||level.sphere)resetParkour(player)
  if(!level.training)player.falls++
}

export function above(x,z,block,margin=0) {
  return Math.abs(x-block.x) <= block.w/2+margin && Math.abs(z-block.z) <= block.d/2+margin
}

// A round footprint lets the outside foot catch the lip without making
// square, invisible platforms beyond the corners. The shadow uses it too.
export function footOverlap(x,z,b) {
  const dx=Math.max(0,Math.abs(x-b.x)-b.w/2)
  const dz=Math.max(0,Math.abs(z-b.z)-b.d/2)
  return dx*dx+dz*dz<=FOOT_RADIUS*FOOT_RADIUS
}

function landsOn(p,b,oldX,oldY,oldZ,wasGrounded) {
  if(p.vy>0 || p.y>b.y)return false
  const end=footOverlap(p.x,p.z,b)
  if(oldY<b.y){
    // Allow a small step up when approaching a lip from just below it.
    // Never lift a departing player or catch a jump through the underside.
    return !wasGrounded && p.y>=b.y-LIP_HEIGHT && end && !footOverlap(oldX,oldZ,b)
  }
  if(end)return true
  // For a fast approach check the instant the soles crossed the top plane.
  // A runner walking off the surface must be free to leave it.
  if(wasGrounded || oldY===p.y)return false
  const t=(oldY-b.y)/(oldY-p.y)
  return footOverlap(oldX+(p.x-oldX)*t,oldZ+(p.z-oldZ)*t,b)
}

function seatOnEdge(p,b) {
  p.x=Math.max(b.x-b.w/2,Math.min(b.x+b.w/2,p.x))
  p.z=Math.max(b.z-b.d/2,Math.min(b.z+b.d/2,p.z))
}

export const hasCoin = block => block.type==='normal' || block.type==='ice'

export function webPoint({x,y,z}) {
  return {x,y:y+.15,z}
}

export function clearWeb(p) {
  p.webTarget=-1
  p.webPoint=null
  p.webLast=undefined
  p.webHeld=p.webGlide=false
}

export function clearAbility(p) {
  clearWeb(p)
  p.slow=p.gliding=false
}

function validPoint(point) {
  return Number.isInteger(point?.i) && Number.isFinite(point.x) &&
    Number.isFinite(point.y) && Number.isFinite(point.z)
}

// The camera can see over obstacles that would trap the runner. Clip the
// shot from chest height against each intervening solid's XZ footprint.
function blockedInTraining(p,level,target,point) {
  const dx=point.x-p.x || 1e-9, dz=point.z-p.z || 1e-9
  const y=p.y+1.1, dy=point.y-y
  for(const b of level.platforms) {
    if(b===target || b===level.platforms[p.ground] || b.y<=Math.min(y,point.y))continue
    const x1=(b.x-b.w/2-p.x)/dx, x2=(b.x+b.w/2-p.x)/dx
    const z1=(b.z-b.d/2-p.z)/dz, z2=(b.z+b.d/2-p.z)/dz
    const near=Math.max(0,Math.min(x1,x2),Math.min(z1,z2))
    const far=Math.min(1,Math.max(x1,x2),Math.max(z1,z2))
    if(near<far && y+dy*(dy<0?far:near)<b.y-.01)return true
  }
  return false
}

// The client raycasts the visible island mesh. Keep the server independent of
// Three.js by checking its physical bounds, crystal and range in world space.
export function canAttach(p,level,point) {
  if(!validPoint(point) || point.i===p.ground) return false
  let b=level.platforms[point.i]
  if(level.sphere&&b){
    if(b.type==='gate'||b.type==='start')return false
    b=orbitPad(b,p.z)
  }
  if(!b || !above(point.x,point.z,b,.01)) return false
  if(Math.hypot(point.x-p.x,point.y-p.y,point.z-p.z)>webRange(level)) return false
  const h=point.y-b.y
  if(level.sphere)return point.y>=-.14&&h<=.3
  if(level.training) {
    // Only the top or a vertical face of a solid can hold the thread.
    if(b.type==='floor'||point.y<-.01||h>.01) return false
    if(h<-.01 && Math.abs(point.x-b.x)<b.w/2-.01 && Math.abs(point.z-b.z)<b.d/2-.01)return false
    return !blockedInTraining(p,level,b,point)
  }
  if(b.type==='ghost') {
    if(h>=-.31 && h<=.01) return true
    const radius=Math.min(.52,Math.min(b.w,b.d)*.16)
    return Math.abs(point.x-b.x)+Math.abs(point.z-b.z)+Math.abs(h-.15)/1.45<=radius+.01
  }
  return h>=(b.type==='start'||b.type==='island' ? -6.81 : -3.36) && h<=(b.type==='spring' ? .26 : .1)
}

export function sameWebPoint(a,b) {
  return a===b || (!!a && !!b && a.i===b.i && a.x===b.x && a.y===b.y && a.z===b.z)
}

function copyWebPoint(point) {
  // Only a missing point means keyboard aim. A pointer miss is never auto-aimed.
  if(point===undefined)return undefined
  if(!validPoint(point))return null
  const {i,x,y,z}=point
  return {i,x,y,z}
}

function castWeb(p,level,aim) {
  if(p.webLast!==undefined)return canAttach(p,level,p.webLast) ? p.webLast : null
  const i=selectAnchor(p,level,aim)
  if(i<0)return null
  const block=level.sphere?orbitPad(level.platforms[i],p.z):level.platforms[i]
  return level.training ? {i,x:block.x,y:block.y,z:block.z} : {i,...webPoint(block)}
}

// Score platforms inside the camera's forward cone. A small turn can pick a
// side route even when the main path is slightly closer.
export function selectAnchor(p,level,aim=p.yaw) {
  const fx=-Math.sin(aim), fz=-Math.cos(aim)
  let target=-1, best=Infinity
  for(let i=0;i<level.platforms.length;i++) {
    const b=level.sphere?orbitPad(level.platforms[i],p.z):level.platforms[i]
    if(b.type==='gate')continue
    if(i===p.ground || b.type==='floor' || above(p.x,p.z,b)) continue
    const dx=b.x-p.x, dz=b.z-p.z
    const distance=Math.hypot(dx,dz)
    const facing=(dx*fx+dz*fz)/distance
    if(facing<.55 || Math.hypot(distance,b.y-p.y)>webRange(level)) continue
    const score=distance*(1+3*(1-facing))+.1*Math.abs(b.y-p.y)
    if(score<best && !(level.training && blockedInTraining(p,level,b,b))) {
      target=i
      best=score
    }
  }
  return target
}

function pullWeb(p,block,cast,dt) {
  const dx=p.webPoint.x-p.x, dz=p.webPoint.z-p.z
  const distance=Math.hypot(dx,dz)
  const rate=Math.min(7,WEB_SPEED/(distance||1))
  p.vx=dx*rate
  p.vz=dz*rate
  if(distance>.1) p.yaw=Math.atan2(-dx,-dz)
  if(cast) p.vy=Math.max(p.vy,8.8)
  // Keep a ballistic arc above the gap. Reel up from below a solid ledge,
  // but let a spider on a ghost hang by the thread under its top.
  const stop=block.type==='ghost' ? (p.webLast?.y??block.y)-WEB_DROP
    : block.y+(p.y<block.y ? .5 : -.25)
  const height=stop+Math.min(1.5,distance*.35)
  const vertical=Math.max(-WEB_SPEED,Math.min(JUMP,(height-p.y)*5))
  // The thread can lift the runner, but only gravity can pull them down.
  const change=(vertical-p.vy)*Math.min(1,dt*14)
  p.vy+=Math.max(-GRAVITY*dt,change)
}

// The horizontal controller approaches the requested velocity at a bounded rate.
// Coyote time and a short jump buffer keep button timing forgiving on touchscreens.
export function stepPlayer(p, input, level, dt, skin='cat') {
  if (p.finished || p.paused) return
  if (level.training) {
    if (skin!=='spider') {
      if (p.webHeld || p.webGlide) clearWeb(p)
      return stepParkour(p,input,level,dt,GRAVITY,JUMP,skin)
    }
    resetParkour(p)
  }
  let x = Number.isFinite(input.x) ? input.x : 0
  let z = Number.isFinite(input.z) ? input.z : 0
  let length = Math.hypot(x,z)
  p.slow=skin==='cat' && input.ability===true
  const elapsed=dt
  if(p.slow)dt*=SLOW_RATE
  const press=updateJump(p,input,dt)
  p.gliding=skin==='human' && input.ability===true && (!p.grounded || !!press || p.buffer>0)
  if(p.gliding && length<.01) {
    x=-Math.sin(p.yaw)
    z=-Math.cos(p.yaw)
    length=1
  }
  const aim=Number.isFinite(input.aim) ? input.aim : p.yaw
  const web=skin==='spider' && input.web===true
  const released=!web && p.webTarget>=0
  const cast=web && (!p.webHeld || !sameWebPoint(input.point,p.webLast))
  const kick=skin==='spider' && p.webTarget>=0 && press
  p.webHeld=web
  // Remember a shot even if a simultaneous jump takes priority over it.
  if(cast)p.webLast=copyWebPoint(input.point)
  if (!web || kick) {
    p.webTarget=-1
    p.webPoint=null
    if(!web)p.webLast=undefined
  } else if (cast) {
    p.webPoint=castWeb(p,level,aim)
    p.webTarget=p.webPoint?.i??-1
  }
  if (skin!=='spider') p.webGlide=false
  if (!p.started && (length>.01 || input.jump || p.webTarget>=0)) p.started=true
  if (p.started){
    p.elapsed+=elapsed
    p.obstacleTime+=dt
  }

  const platforms = level.platforms
  const surface = platforms[p.ground]
  // Detach without an impulse or braking. In free flight only deliberate
  // steering can bend the inherited velocity, and gravity still applies.
  const coasting=p.webGlide && !web
  const wall=level.sphere&&skin==='dash'&&dashAtWall(p,level,x,z,dt,JUMP)
  if(!wall&&(!coasting || (!released && length>.01))) {
    // A jump off a held thread retains its shorter, deliberately braked arc.
    const accel = p.wallLock>0 ? 9 : coasting ? 12 : p.webGlide && length<.01 ? 5 : !p.grounded ? 27 : surface?.type==='ice' ? 12 : 55
    const speed = (coasting ? Math.max(SPEED,Math.hypot(p.vx,p.vz)) : SPEED) / Math.max(1,length)
    const dx = x*speed - p.vx
    const dz = z*speed - p.vz
    const factor = Math.min(1,accel*dt / (Math.hypot(dx,dz)||1))
    p.vx += dx*factor
    p.vz += dz*factor
    if (length>.01) p.yaw=Math.atan2(-x,-z)
  }
  if (kick) {
    if(length<.01) p.yaw=aim
    p.vx=-Math.sin(p.yaw)*SPEED
    p.vz=-Math.cos(p.yaw)*SPEED
    launch(p,Math.max(JUMP,p.vy))
  } else if (p.buffer>0 && jumpsLeft(p,skin)>0 && p.webTarget<0) {
    // Coyote time still counts as a ground jump. Preserve an early spring boost.
    p.thirdJumpUsed=p.grace<=0 && p.airJumpUsed
    p.airJumpUsed=p.grace<=0
    launch(p,p.airJumpUsed ? Math.max(JUMP,p.vy+1) : JUMP,p.vy<=JUMP)
  }

  const oldX=p.x,oldY=p.y,oldZ=p.z,wasGrounded=p.grounded
  if(p.webTarget>=0) {
    p.webGlide=true
    p.cuttable=false
    p.buffer=p.grace=0
    pullWeb(p,platforms[p.webTarget],cast,dt)
  } else {
    cutJump(p,input)
    p.vy=fall(p.vy,dt,p.gliding)
  }
  if(level.training) {
    // Reuse the spider's full flight controls with the hall's solid walls.
    moveInTraining(p,level,dt,x,z,GRAVITY)
    if(p.grounded){
      p.webTarget=-1
      p.webPoint=null
      p.webGlide=false
    }
    return
  }
  if(level.sphere)moveOrbit(p,level,dt)
  else{
    p.x+=p.vx*dt
    p.z+=p.vz*dt
  }
  p.y+=p.vy*dt
  p.ground=-1
  p.grounded=false
  let floor=-Infinity,hit=false
  for (let i=0;i<platforms.length;i++) {
    const block=level.sphere?orbitPad(platforms[i],oldZ):platforms[i]
    if (block.type==='ghost'||block.type==='gate') continue
    if (hitsObstacle(p,block))hit=true
    if (hasCoin(block) && Math.abs(p.y-block.y)<1.65 &&
        (p.x-block.x)**2+(p.z-block.z)**2<1.55 && !p.coins.includes(i)) p.coins.push(i)
    if (block.y>floor && landsOn(p,block,oldX,oldY,oldZ,wasGrounded)) {
      p.ground=i
      floor=block.y
    }
  }
  if (p.ground>=0) {
    const block=level.sphere?orbitPad(platforms[p.ground],p.z):platforms[p.ground]
    if(level.sphere)resetParkour(p,skin==='dash'?SPEED:undefined)
    if(!wasGrounded)seatOnEdge(p,block)
    p.cuttable=false
    p.webTarget=-1
    p.webPoint=null
    p.webGlide=false
    p.gliding=false
    p.airJumpUsed=p.thirdJumpUsed=false
    p.grounded=true
    p.y=floor
    p.vy=0
    if (block.type==='spring') {
      p.ground=-1
      p.grounded=false
      launch(p,SPRING,false)
    } else if (block.type==='check') {
      p.checkpoint=Math.max(p.ground,p.checkpoint)
    } else if (block.type==='finish') {
      p.finished=true
      p.vx=p.vz=0
    }
  }
  if (hit || p.y < Math.min(-9,platforms[p.checkpoint].y-8) || p.vy < -25) {
    const last=p.webLast
    respawn(p,level)
    // Ignore repeats of a held shot at the spawn until the user releases or retargets.
    p.webHeld=web
    p.webLast=last
  }
}
