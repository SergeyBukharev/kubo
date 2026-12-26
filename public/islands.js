// This layout runs on the server, in the game and in the editor. All offsets
// are relative to a route platform, including height. No scene RNG or clock.
const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+2 &&
  Math.abs(a.z-b.z)<(a.d+b.d)/2+2

// Separating axes for a segment and an axis-aligned rectangle. Keep a clear
// flight path even across a diagonal gap in a hand-built switchback.
function crosses(a,b,island){
  const dx=b.x-a.x,dz=b.z-a.z
  const x=2*island.x-a.x-b.x,z=2*island.z-a.z-b.z
  const w=island.w+2,d=island.d+2
  return Math.abs(x)<=w+Math.abs(dx) && Math.abs(z)<=d+Math.abs(dz) &&
    Math.abs(dx*z-dz*x)<=w*Math.abs(dz)+d*Math.abs(dx)
}

export function generateIslands(level){
  if(level.training)return []
  const authored=level.platforms.filter(p=>p.type!=='island')
  const route=authored.filter(p=>p.type!=='ghost')
  const islands=[]
  // Sample the full length even for a 64-platform course. Try the opposite
  // bank when a bend, another island or a ghost anchor occupies this one.
  const stride=Math.ceil(route.length/24)
  for(let pass=0;pass<stride;pass++)for(let n=pass;n<route.length;n+=stride){
    if(islands.length>=24)return islands
    const i=(n+1)%route.length,a=route[i]
    if(a.type==='spring')continue
    const prev=route[i-1]??a,next=route[i+1]??a
    const alongZ=Math.abs(next.z-prev.z)>=Math.abs(next.x-prev.x)
    const side=islands.length%2?1:-1
    const mill=islands.length%7===0
    const w=mill?10:6+(i*7+level.theme)%5,d=mill?8:5+(i*3+level.theme)%4
    const near=2.5+(i%4)*.5
    for(const [sign,gap] of [[side,near],[side,4.5],[-side,near],[-side,4.5]]){
      const dx=alongZ?sign:0,dz=alongZ?0:sign
      const island={type:'island',w,d,dx,dz,mill,
        x:a.x+dx*((w+a.w)/2+gap),z:a.z+dz*((d+a.d)/2+gap),
        y:a.y+((i*3)%5-2)*.5}
      if(authored.some(p=>overlaps(p,island))||islands.some(p=>overlaps(p,island)))continue
      if(route.some((p,j)=>j&&crosses(route[j-1],p,island)))continue
      islands.push(island)
      break
    }
  }
  return islands
}
