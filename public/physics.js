export const TICK = 1/60
export const SPEED = 7
const GRAVITY = 24
const JUMP = 10.3
const SPRING = 16
const FOOT_RADIUS = .20
export const WEB_RANGE = 14
export const WEB_DROP = 2.65
const WEB_SPEED = 13

// Same semi-implicit integration as stepPlayer. Estimate from the lip of a
// platform at full speed without coyote time, a second jump or foot overlap.
export function jumpReach(rise,spring=false) {
  let vy=spring?SPRING:JUMP, y=0
  for(let tick=1;vy>=-25;tick++){
    const last=y
    vy-=GRAVITY*TICK
    y+=vy*TICK
    if(vy<=0&&y<=rise)return last>=rise ? tick*TICK*SPEED : null
  }
  return null
}

export function createPlayer(level) {
  const {x, y, z} = level.platforms[0]
  return {x,y,z,vx:0,vy:0,vz:0,yaw:0,grounded:true,ground:0,checkpoint:0,
    coins:[],elapsed:0,started:false,finished:false,falls:0,buffer:0,grace:0,
    jumpHeld:false,airJumpUsed:false,paused:false,webTarget:-1,webHeld:false,webGlide:false}
}

export function resetPlayer(player, level) {
  Object.assign(player,createPlayer(level))
}

export function respawn(player, level) {
  const ground = player.checkpoint
  const {x,y,z} = level.platforms[ground]
  Object.assign(player,{x,y,z,vx:0,vy:0,vz:0,yaw:0,ground,grounded:true,grace:0,buffer:0,
    finished:false,jumpHeld:false,airJumpUsed:false,paused:false,webTarget:-1,webHeld:false,webGlide:false})
  player.falls++
}

export function above(x,z,block,margin=0) {
  return Math.abs(x-block.x) <= block.w/2+margin && Math.abs(z-block.z) <= block.d/2+margin
}

export const hasCoin = block => block.type==='normal' || block.type==='ice'

export function webPoint({x,y,z}) {
  return {x,y:y+.15,z}
}

// Score platforms inside the camera's forward cone. A small turn can pick a
// side route even when the main path is slightly closer.
export function selectAnchor(p,level,aim=p.yaw) {
  const fx=-Math.sin(aim), fz=-Math.cos(aim)
  let target=-1, best=Infinity
  for(let i=0;i<level.platforms.length;i++) {
    const b=level.platforms[i]
    if(i===p.ground || above(p.x,p.z,b)) continue
    const dx=b.x-p.x, dz=b.z-p.z
    const distance=Math.hypot(dx,dz)
    const facing=(dx*fx+dz*fz)/distance
    if(facing<.55 || Math.hypot(distance,b.y-p.y)>WEB_RANGE) continue
    const score=distance*(1+3*(1-facing))+.1*Math.abs(b.y-p.y)
    if(score<best) {
      target=i
      best=score
    }
  }
  return target
}

function pullWeb(p,block,cast,dt) {
  const dx=block.x-p.x, dz=block.z-p.z
  const distance=Math.hypot(dx,dz)
  const rate=Math.min(7,WEB_SPEED/(distance||1))
  p.vx=dx*rate
  p.vz=dz*rate
  if(distance>.1) p.yaw=Math.atan2(-dx,-dz)
  if(cast) p.vy=Math.max(p.vy,8.8)
  // Keep a ballistic arc above the gap. Reel up from below a solid ledge,
  // but let a spider on a ghost hang by the thread under its top.
  const clearance=block.type==='ghost' ? -WEB_DROP : p.y<block.y ? .5 : -.25
  const height=block.y+clearance+Math.min(1.5,distance*.35)
  const vertical=Math.max(-WEB_SPEED,Math.min(JUMP,(height-p.y)*5))
  // The thread can lift the runner, but only gravity can pull them down.
  const change=(vertical-p.vy)*Math.min(1,dt*14)
  p.vy+=Math.max(-GRAVITY*dt,change)
}

// The horizontal controller approaches the requested velocity at a bounded rate.
// Coyote time and a short jump buffer keep button timing forgiving on touchscreens.
export function stepPlayer(p, input, level, dt, skin='cat') {
  if (p.finished || p.paused) return
  const x = Number.isFinite(input.x) ? input.x : 0
  const z = Number.isFinite(input.z) ? input.z : 0
  const length = Math.hypot(x,z)
  const press=input.jump && !p.jumpHeld
  const aim=Number.isFinite(input.aim) ? input.aim : p.yaw
  const web=skin==='spider' && input.web===true
  const cast=web && !p.webHeld
  const kick=skin==='spider' && p.webTarget>=0 && press
  p.webHeld=web
  if (!web || kick) p.webTarget=-1
  else if (cast) p.webTarget=selectAnchor(p,level,aim)
  if (skin!=='spider') p.webGlide=false
  if (!p.started && (length>.01 || input.jump || p.webTarget>=0)) p.started=true
  if (p.started) p.elapsed+=dt

  const platforms = level.platforms
  const surface = platforms[p.ground]
  const accel = p.webGlide && length<.01 ? 5 : !p.grounded ? 27 : surface?.type==='ice' ? 12 : 55
  const speed = SPEED / Math.max(1,length)
  const dx = x*speed - p.vx
  const dz = z*speed - p.vz
  const factor = Math.min(1,accel*dt / (Math.hypot(dx,dz)||1))
  p.vx += dx*factor
  p.vz += dz*factor
  if (length>.01) p.yaw=Math.atan2(-x,-z)
  p.jumpHeld=!!input.jump
  p.buffer=press ? .145 : Math.max(0,p.buffer-dt)
  p.grace=p.grounded ? .115 : Math.max(0,p.grace-dt)
  if (kick) {
    if(length<.01) p.yaw=aim
    p.vx=-Math.sin(p.yaw)*SPEED
    p.vz=-Math.cos(p.yaw)*SPEED
    p.vy=Math.max(JUMP,p.vy)
    p.buffer=p.grace=0
  } else if (p.buffer>0 && (p.grace>0 || !p.airJumpUsed)) {
    // Coyote time still counts as a ground jump. Preserve an early spring boost.
    p.airJumpUsed=p.grace<=0
    p.vy=p.airJumpUsed ? Math.max(JUMP,p.vy+1) : JUMP
    p.buffer=0
    p.grace=0
  }

  const oldY=p.y
  if(p.webTarget>=0) {
    p.webGlide=true
    p.grace=0
    pullWeb(p,platforms[p.webTarget],cast,dt)
  } else p.vy-=GRAVITY*dt
  p.x+=p.vx*dt
  p.z+=p.vz*dt
  p.y+=p.vy*dt
  p.ground=-1
  p.grounded=false
  let floor=-Infinity
  for (let i=0;i<platforms.length;i++) {
    const block=platforms[i]
    if (block.type==='ghost') continue
    if (hasCoin(block) && Math.abs(p.y-block.y)<1.65 &&
        (p.x-block.x)**2+(p.z-block.z)**2<1.55 && !p.coins.includes(i)) p.coins.push(i)
    if (p.vy<=0 && oldY>=block.y && p.y<=block.y && block.y>floor && above(p.x,p.z,block,FOOT_RADIUS)) {
      p.ground=i
      floor=block.y
    }
  }
  if (p.ground>=0) {
    const block=platforms[p.ground]
    p.webTarget=-1
    p.webGlide=false
    p.airJumpUsed=false
    p.grounded=true
    p.y=floor
    p.vy=0
    if (block.type==='spring') {
      p.ground=-1
      p.grounded=false
      p.vy=SPRING
      p.buffer=p.grace=0
    } else if (block.type==='check') {
      p.checkpoint=Math.max(p.ground,p.checkpoint)
    } else if (block.type==='finish') {
      p.finished=true
      p.vx=p.vz=0
    }
  }
  if (p.y < Math.min(-9,platforms[p.checkpoint].y-8) || p.vy < -25) respawn(p,level)
}
