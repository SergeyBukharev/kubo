export const TICK = 1/60
export const SPEED = 7
const GRAVITY = 24
const JUMP = 10.3
const FOOT_RADIUS = .20

export function createPlayer(level) {
  const {x, y, z} = level.platforms[0]
  return {x,y,z,vx:0,vy:0,vz:0,yaw:0,grounded:true,ground:0,checkpoint:0,
    coins:[],elapsed:0,started:false,finished:false,falls:0,buffer:0,grace:0,
    jumpHeld:false,airJumpUsed:false,paused:false}
}

export function resetPlayer(player, level) {
  Object.assign(player,createPlayer(level))
}

export function respawn(player, level) {
  const ground = player.checkpoint
  const {x,y,z} = level.platforms[ground]
  Object.assign(player,{x,y,z,vx:0,vy:0,vz:0,yaw:0,ground,grounded:true,grace:0,buffer:0,
    finished:false,jumpHeld:false,airJumpUsed:false,paused:false})
  player.falls++
}

export function above(x,z,block,margin=0) {
  return Math.abs(x-block.x) <= block.w/2+margin && Math.abs(z-block.z) <= block.d/2+margin
}

export const hasCoin = block => block.type==='normal' || block.type==='ice'

// The horizontal controller approaches the requested velocity at a bounded rate.
// Coyote time and a short jump buffer keep button timing forgiving on touchscreens.
export function stepPlayer(p, input, level, dt) {
  if (p.finished || p.paused) return
  const x = Number.isFinite(input.x) ? input.x : 0
  const z = Number.isFinite(input.z) ? input.z : 0
  const length = Math.hypot(x,z)
  if (!p.started && (length>.01 || input.jump)) p.started=true
  if (p.started) p.elapsed+=dt

  const platforms = level.platforms
  const surface = platforms[p.ground]
  const accel = !p.grounded ? 27 : surface?.type==='ice' ? 12 : 55
  const speed = SPEED / Math.max(1,length)
  const dx = x*speed - p.vx
  const dz = z*speed - p.vz
  const factor = Math.min(1,accel*dt / (Math.hypot(dx,dz)||1))
  p.vx += dx*factor
  p.vz += dz*factor
  if (length>.01) p.yaw=Math.atan2(-x,-z)
  const press=input.jump && !p.jumpHeld
  p.jumpHeld=!!input.jump
  p.buffer=press ? .145 : Math.max(0,p.buffer-dt)
  p.grace=p.grounded ? .115 : Math.max(0,p.grace-dt)
  if (p.buffer>0 && (p.grace>0 || !p.airJumpUsed)) {
    // Coyote time still counts as a ground jump. Preserve an early spring boost.
    p.airJumpUsed=p.grace<=0
    p.vy=p.airJumpUsed ? Math.max(JUMP,p.vy+1) : JUMP
    p.buffer=0
    p.grace=0
  }

  const oldY=p.y
  p.x+=p.vx*dt
  p.z+=p.vz*dt
  p.vy-=GRAVITY*dt
  p.y+=p.vy*dt
  p.ground=-1
  p.grounded=false
  let floor=-Infinity
  for (let i=0;i<platforms.length;i++) {
    const block=platforms[i]
    if (hasCoin(block) && Math.abs(p.y-block.y)<1.65 &&
        (p.x-block.x)**2+(p.z-block.z)**2<1.55 && !p.coins.includes(i)) p.coins.push(i)
    if (p.vy<=0 && oldY>=block.y && p.y<=block.y && block.y>floor && above(p.x,p.z,block,FOOT_RADIUS)) {
      p.ground=i
      floor=block.y
    }
  }
  if (p.ground>=0) {
    const block=platforms[p.ground]
    p.airJumpUsed=false
    p.grounded=true
    p.y=floor
    p.vy=0
    if (block.type==='spring') {
      p.ground=-1
      p.grounded=false
      p.vy=16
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
