// Training blocks are solid from the floor to their top. The same fixed
// step runs on the server, in prediction and in the offline build.
const RADIUS=.4, HEIGHT=1.75
export const WALL_CONTACT=.54
const RUN=9, WALL_RUN=14
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))

export function resetParkour(p){
  p.wallRun=false
  p.wallX=p.wallZ=p.wallLock=0
}

// Choose a face by closeness and direction. Small steering errors on the
// stick are tolerated, but deliberate movement away lets go immediately.
function wallNear(p,x,z,{bounds,platforms}){
  let best=1.4,nx=0,nz=0
  function face(dx,dz,gap){
    if(gap<0 || gap>=best || dx*x+dz*z>.36 || Math.abs(dx*z-dz*x)<.34)return
    best=gap
    nx=dx
    nz=dz
  }
  face(1,0,p.x-bounds.minX)
  face(-1,0,bounds.maxX-p.x)
  face(0,1,p.z-bounds.minZ)
  face(0,-1,bounds.maxZ-p.z)
  for(const b of platforms){
    if(b.type!=='wall' || b.y<p.y+.5)continue
    const dx=p.x-b.x,dz=p.z-b.z
    if(Math.abs(dz)<=b.d/2)face(Math.sign(dx),0,Math.abs(dx)-b.w/2)
    if(Math.abs(dx)<=b.w/2)face(0,Math.sign(dz),Math.abs(dz)-b.d/2)
  }
  if(nx||nz)return {nx,nz,gap:best}
}

// Resolve horizontal axes separately to slide along corners. At 60 Hz a
// single step is shorter than the runner radius, even at wall speed.
export function moveInTraining(p,level,dt,x,z,gravity){
  const {minX,maxX,minZ,maxZ,height}=level.bounds
  const nextY=Math.min(height-HEIGHT,p.y+p.vy*dt)
  if(nextY===height-HEIGHT)p.vy=0
  const high=Math.max(nextY,p.y)
  function axis(key,other,span,width,speed,min,max,input){
    const from=p[key]
    let to=clamp(from+p[speed]*dt,min+RADIUS,max-RADIUS)
    let lip=Infinity
    for(const b of level.platforms){
      if(high>=b.y || Math.abs(p[other]-b[other])>=b[width]/2+RADIUS-1e-8)continue
      const r=b[span]/2+RADIUS
      if(Math.abs(to-b[key])>=r)continue
      to=b[key]+(from<b[key]?-r:r)
      lip=b.y-high
    }
    if(Math.abs(to-from-p[speed]*dt)>1e-8){
      // Mantle a low lip without changing the position discontinuously.
      if(input*p[speed]>0 && lip<=1.12 && p.vy>=-6)
        p.vy=Math.max(p.vy,Math.sqrt(2*gravity*(lip+.16)))
      p[speed]=0
    }
    p[key]=to
  }
  axis('x','z','w','d','vx',minX,maxX,x)
  axis('z','x','d','w','vz',minZ,maxZ,z)
  p.y=nextY
  p.ground=-1
  for(let i=0;i<level.platforms.length;i++){
    const b=level.platforms[i]
    if(p.y>b.y || Math.abs(p.x-b.x)>=b.w/2+RADIUS-1e-8 ||
        Math.abs(p.z-b.z)>=b.d/2+RADIUS-1e-8)continue
    p.ground=i
    p.y=b.y
  }
  p.grounded=p.ground>=0 && p.vy<=0
  if(p.grounded){
    p.vy=0
    p.airJumpUsed=false
    resetParkour(p)
  }else{
    p.ground=-1
    if(p.wallRun && (p.wallX?p.vz:p.vx)===0){
      resetParkour(p)
      p.wallLock=.24
    }
  }
}

export function stepParkour(p,input,level,dt,gravity,jump){
  let x=Number.isFinite(input.x)?input.x:0,z=Number.isFinite(input.z)?input.z:0
  const length=Math.max(1,Math.hypot(x,z))
  x/=length
  z/=length
  const press=input.jump&&!p.jumpHeld
  p.jumpHeld=!!input.jump
  if(x||z||press)p.started=true
  if(p.started)p.elapsed+=dt
  p.buffer=press ? .145 : Math.max(0,p.buffer-dt)
  p.grace=p.grounded ? .115 : Math.max(0,p.grace-dt)
  p.wallLock=Math.max(0,p.wallLock-dt)
  const wall=!p.grounded&&!p.wallLock&&wallNear(p,x,z,level)
  if(p.buffer>0 && (p.wallRun||wall&&!p.grace)){
    // Keep the tangent and kick away. The short lock prevents an immediate
    // grab back onto the same face but permits a jump to the opposite wall.
    const nx=p.wallRun?p.wallX:wall.nx,nz=p.wallRun?p.wallZ:wall.nz
    p.vx=nx?9*nx:p.vx*.78
    p.vz=nz?9*nz:p.vz*.78
    p.vy=jump+1.2
    p.airJumpUsed=false
    resetParkour(p)
    p.wallLock=.26
    p.buffer=p.grace=0
  }else if(wall && !p.buffer){
    p.wallRun=true
    p.wallX=wall.nx
    p.wallZ=wall.nz
    p.airJumpUsed=false
    p.grace=0
    const hold=clamp((WALL_CONTACT-wall.gap)*16,-5,5)
    p.vx=wall.nx?hold*wall.nx:Math.sign(x)*WALL_RUN
    p.vz=wall.nz?hold*wall.nz:Math.sign(z)*WALL_RUN
  }else{
    p.wallRun=false
    p.wallX=p.wallZ=0
    const dx=x*RUN-p.vx,dz=z*RUN-p.vz
    const accel=p.grounded?60:p.wallLock?9:28
    const scale=Math.min(1,accel*dt/(Math.hypot(dx,dz)||1))
    p.vx+=dx*scale
    p.vz+=dz*scale
    if(p.buffer>0 && (p.grace>0||!p.airJumpUsed)){
      p.airJumpUsed=p.grace<=0
      p.vy=p.airJumpUsed?Math.max(jump,p.vy+1):jump
      p.buffer=p.grace=0
    }
  }
  if(x||z)p.yaw=Math.atan2(p.wallX?0:-x,p.wallZ?0:-z)
  p.vy-=gravity*dt
  if(p.wallRun)p.vy=Math.max(-.55,p.vy)
  moveInTraining(p,level,dt,x,z,gravity)
}
