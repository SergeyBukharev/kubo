import {runOnWall,kickOffWall} from './parkour.js'

// The circuit uses metres of latitude (x), altitude above the planet (y)
// and unwrapped meridian distance (z). The seam never teleports a runner.
export const CIRCUIT=120
export const RADIUS=CIRCUIT/(Math.PI*2)
const edge=11
const pad=(x,y,z,w,d,type='normal')=>({x,y,z,w,d,type})
export const orbit={
  name:'Звёздная орбита',sphere:true,theme:1,
  platforms:[
    pad(0,0,0,edge*2,CIRCUIT,'start'),
    ...[1,2,3].map(i=>pad(0,0,-30*i,14,1,'gate')),
    pad(0,0,-7,4,4),pad(2.7,1,-14,4,5),pad(4.8,1.8,-21,4,5),
    pad(0,0,-34,5,4),pad(-3.3,.2,-41,4,4,'spring'),pad(-4.7,3.1,-49,4,5),
    pad(-2,1.3,-55,4,4),pad(0,0,-64,4,4),pad(3,1.2,-71,4,5),
    pad(5,2.1,-78,4,5,'ice'),pad(2,1,-85,4,4),pad(0,0,-96,4,4),
    pad(-3.5,1.1,-103,4,5),pad(-5,2.4,-110,4,4),pad(0,0,-115,4,3),
    pad(-1.78,4.6,-17,1.1,17,'wall'),pad(2.5,5,-46,1.1,17,'wall'),
    pad(-2.5,4.6,-75,1.1,19,'wall'),pad(2.1,5,-104,1.1,17,'wall'),
    pad(-5,4,-32,3,3,'ghost'),pad(5,4.7,-59,3,3,'ghost'),
    pad(-5,4.1,-90,3,3,'ghost'),pad(4,4,-116,3,3,'ghost')
  ]
}

export const nearestZ=(z,ref)=>z+CIRCUIT*Math.round((ref-z)/CIRCUIT)
const shifts=new WeakMap()
export function orbitPad(b,z){
  const nearest=nearestZ(b.z,z)
  if(nearest===b.z)return b
  let local=shifts.get(b)
  if(local?.z!==nearest){
    local={...b,z:nearest}
    shifts.set(b,local)
  }
  return local
}

export function dashAtWall(p,level,x,z,dt,jump){
  p.wallLock=Math.max(0,p.wallLock-dt)
  if(!p.grounded&&!p.wallLock&&Math.abs(z)>.35){
    for(const b of level.platforms){
      if(b.type!=='wall'||p.y>b.y-.45||Math.abs(p.z-nearestZ(b.z,p.z))>b.d/2)continue
      const nx=Math.sign(p.x-b.x),gap=Math.abs(p.x-b.x)-b.w/2
      if(gap<0||gap>1.42||x*nx>.36)continue
      const wall={nx,nz:0,gap}
      if(p.buffer>0)kickOffWall(p,wall,jump)
      else runOnWall(p,wall,x,z,dt)
      return true
    }
  }
  p.wallRun=false
  p.wallX=p.wallZ=0
  return false
}

export function moveOrbit(p,level,dt){
  // Convert tangent speed to angular travel at the runner's current radius.
  const scale=RADIUS/(RADIUS+Math.max(0,p.y))
  const x=p.x,z=p.z
  p.x=Math.max(-edge+.4,Math.min(edge-.4,x+p.vx*dt*scale))
  p.z+=p.vz*dt*scale/Math.cos(x/RADIUS)
  for(const b of level.platforms){
    if(b.type!=='wall'||p.y>=b.y)continue
    const center=nearestZ(b.z,z),w=b.w/2+.4,d=b.d/2+.4
    if(Math.abs(p.x-b.x)>=w||Math.abs(p.z-center)>=d)continue
    if(Math.abs(z-center)>=d){
      p.z=center+Math.sign(z-center)*d
      p.vz=0
    }else{
      p.x=b.x+Math.sign(x-b.x||1)*w
      p.vx=0
    }
  }
  if(p.wallRun)p.vy=Math.max(-.55,p.vy)
  // The three sectors and the line are crossed in the forward direction.
  // Reversing at the line, falling or rejoining cannot award another lap.
  const next=-(p.laps*CIRCUIT+(p.checkpoint+1)*CIRCUIT/4)
  if(z>next&&p.z<=next){
    if(++p.checkpoint===4){
      p.checkpoint=0
      p.lastLap=p.elapsed-p.lapStart
      p.lapStart=p.elapsed
      p.laps++
      p.coins=[]
    }
  }
}
