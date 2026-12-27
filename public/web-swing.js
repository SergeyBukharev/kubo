import {RADIUS} from './orbit.js'

// Anchor coordinates stay in the level's continuous chart, including across
// the lap line. The line joins the runner at chest height.
const CHEST=1.1
const MAX_SPEED=22
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max))
const restLength=(span,length)=>Math.min(Math.max(.35,length),5.4,span<4?length:Math.max(2.3,length*.33))

// Authoring estimate for a shot from the centre of the preceding island.
// The actual release point depends on where the player fired and swung.
export function ghostBottom(anchor,from){
  if(anchor.type!=='ghost'||!from)return anchor.y
  const span=Math.hypot(anchor.x-from.x,anchor.z-from.z)
  const length=Math.hypot(span,anchor.y-from.y-CHEST)
  return anchor.y-CHEST-restLength(span,length)
}

export function isVault(p,block,anchor){
  return p.grounded&&block.type!=='ghost'&&anchor.y-p.y-CHEST<1.45
}

export function detachWeb(p){
  p.webTarget=-1
  p.webPoint=null
  p.webLength=p.webRest=0
  p.webVault=false
}

export function catchWeb(p,level,gravity,dt){
  const a=p.webPoint,b=level.platforms[p.webTarget]
  const dx=a.x-p.x,dz=a.z-p.z,dy=a.y-p.y-CHEST
  const span=Math.hypot(dx,dz),length=Math.hypot(span,dy)
  p.webLength=Math.max(.35,length)
  // Low, solid targets still let a standing player vault a gap. This is one
  // takeoff impulse calculated for discrete gravity, never a midair boost.
  p.webVault=isVault(p,b,a)
  if(p.webVault){
    const rise=b.y-p.y
    const time=Math.ceil(Math.max(.66,span/20,Math.sqrt(2*Math.max(0,rise)/gravity)+.16)/dt)*dt
    p.vx=dx/time
    p.vz=dz/time
    p.vy=rise/time+gravity*(time+dt)*.5
    p.webRest=Math.min(length,Math.max(2,b.y-a.y+CHEST+.5))
  }else{
    // High handholds in the gym and on the planet need enough clearance
    // for the feet to pass over the continuous floor.
    let floor=0
    if(level.training){
      for(const surface of level.platforms){
        if(surface!==b&&surface.y>floor&&surface.y<a.y-2.55&&
          Math.abs(a.x-surface.x)<surface.w/2+1&&Math.abs(a.z-surface.z)<surface.d/2+1)
          floor=surface.y
      }
    }
    const limit=level.training||level.sphere?clamp(a.y-floor-CHEST-.95,1.45,5.4):5.4
    p.webRest=Math.min(limit,restLength(span,length))
    if(p.grounded){
      const side=b.type==='wall'&&Math.abs(dx)<b.w+1.2
      const ax=side?0:dx
      const step=Math.max(0,11.5-(p.vx*ax+p.vz*dz)/(span||1))
      p.vx+=step*ax/(span||1)
      p.vz+=step*dz/(span||1)
      p.vy=level.training||level.sphere?9.6:dy<0?8.6:7.3
    }
  }
}

// Unilateral distance constraint. Integrate gravity first. A loose web cannot
// push the runner away. Only remove the part of the step that would stretch
// the line, leaving the tangential velocity free to carry the swing.
export function swing(p,level,x,z,dt,gravity){
  const a=p.webPoint
  const dx=p.x-a.x,dy=p.y+CHEST-a.y,dz=p.z-a.z
  const radius=Math.hypot(dx,dy,dz)
  const amount=Math.max(1,Math.hypot(x,z))
  const force=dt*(p.webVault?5:16)/amount
  const radial=(x*dx+z*dz)/Math.max(.01,radius*radius)
  p.vx+=force*(x-radial*dx)
  p.vy+=force*(-radial*dy)-gravity*dt
  p.vz+=force*(z-radial*dz)
  const speed=Math.hypot(p.vx,p.vy,p.vz)
  if(!p.webVault&&speed>15&&radius>p.webLength-.25){
    const limit=x*x+z*z>.01?MAX_SPEED:15
    // Ease off excess speed. Releasing the stick must not cut inertia.
    const drag=Math.min(1,MAX_SPEED/speed,1-(speed-limit)*dt*12/speed)
    p.vx*=drag
    p.vy*=drag
    p.vz*=drag
  }
  const sx=level.sphere?RADIUS/(RADIUS+Math.max(0,p.y)):1
  const sz=level.sphere?sx/Math.cos(p.x/RADIUS):1
  const u=dx+p.vx*dt*sx,v=dy+p.vy*dt,w=dz+p.vz*dt*sz
  const next=Math.hypot(u,v,w)
  // Gather slack quickly but limit the winch's acceleration against a
  // load. A recast during a fall cannot launch the player like a spring.
  const reel=p.webVault?0:Math.min(level.training||level.sphere?11.75:10.5,(p.webLength-p.webRest)*5)
  const target=Math.max(next-42*dt*dt,Math.min(radius+.35,p.webLength)-reel*dt)
  p.webLength=Math.max(p.webRest,Math.min(p.webLength,target))
  if(next>p.webLength){
    const correction=(1-p.webLength/next)/dt
    p.vx-=correction*u/sx
    p.vy-=correction*v
    p.vz-=correction*w/sz
  }
  if(Math.hypot(dx,dz)>.12)p.yaw=Math.atan2(dx,dz)
}
