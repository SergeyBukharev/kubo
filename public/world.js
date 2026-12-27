import * as T from 'three'
import {Batch,random,ringViewport} from './geometry.js'
import {createDaylight,localHour} from './daylight.js'
import {hasCoin,webPoint} from './physics.js'
import {spikeHalfWidth,armRadius,armAngle,beamHalfWidth,laserOn} from './obstacles.js'
const pi=Math.PI
const themes=[
  {grass:0x90db48,lip:0x54b633,
    rock:0xae6f4a,dark:0x724551,soil:0xf5b264,tree:0x137d61,leaf:0x32b366,hill:0x5786ae},
  {grass:0xe3f8ff,lip:0x80c2ef,
    rock:0x7171bb,dark:0x484581,soil:0x9dedff,tree:0x394e9d,leaf:0x569cee,hill:0x5557ad},
  {grass:0xffbc59,lip:0xe2792e,
    rock:0xc74d3d,dark:0x7d3749,soil:0xffda88,tree:0x187d73,leaf:0x76c450,hill:0xb24f55},
]

// A single tile of stepped patches and small chips for all the island palettes.
function terrainTile(){
  const size=64,r=random(842),data=new Uint8Array(size*size*4)
  const paint=(x,y,tint)=>data.set(tint,4*((x+size)%size+(y%size)*size))
  const light=[255,255,219,255],dark=[138,173,202,255]
  for(let i=0;i<data.length;i+=4)data.set([235,240,232,255],i)
  for(let i=0;i<110;i++){
    const tint=r()<.5?[201,218,230,255]:[255,255,240,255]
    const y=Math.floor(r()*size)
    let x=Math.floor(r()*size)
    for(let j=0;j<4;j++){
      const width=2+Math.floor(r()*5)
      for(let k=0;k<width;k++)paint(x+k,y+j,tint)
      x+=r()<.5?-1:1
    }
  }
  for(let i=0;i<100;i++){
    const x=Math.floor(r()*size),y=Math.floor(r()*size)
    paint(x,y,dark)
    if(r()<.65)paint(x+1,y,dark)
    paint(x+1,y+1,light)
  }
  const map=new T.DataTexture(data,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.NearestFilter
  map.minFilter=T.NearestMipmapNearestFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}
const terrain=new T.MeshLambertMaterial({map:terrainTile(),vertexColors:true,flatShading:true})
function islandMesh(batch){
  const mesh=batch.mesh(terrain)
  // Project along each face's dominant axis so steep cliffs get the same
  // texel density as the ground. Coordinates are already in world space.
  const {position,normal}=mesh.geometry.attributes
  const uv=new T.BufferAttribute(new Float32Array(position.count*2),2)
  const scale=6/terrain.map.image.width
  for(let i=0;i<position.count;i++){
    const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i))
    const top=ny>=nx&&ny>=nz
    const u=top||nz>=nx?position.getX(i):position.getZ(i)
    const v=top?position.getZ(i):position.getY(i)
    uv.setXY(i,u*scale,v*scale)
  }
  mesh.geometry.setAttribute('uv',uv)
  return mesh
}

// The same pixel tile is readable from above and below. Its corners repeat
// along the thin side walls so a distant anchor is visible even edge-on.
function phantomTile(){
  const size=32,data=new Uint8Array(size*size*4)
  const white=[255,255,255,255],cyan=[81,251,255,255],ink=[57,35,183,228]
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const u=Math.min(col,size-1-col),v=Math.min(row,size-1-row)
    const edge=Math.min(u,v),along=Math.max(u,v)
    const ring=u+v
    let pixel=(u+v)%2?[83,27,232,133]:[59,63,246,74]
    if(u===v||ring===18||ring===24)pixel=[122,231,255,188]
    if(edge===2||ring===23)pixel=ink
    if(edge<2)pixel=along<7||along>13?cyan:ink
    if(edge===0&&along<7)pixel=white
    data.set(pixel,4*(row*size+col))
  }
  const map=new T.DataTexture(data,size,size)
  map.colorSpace=T.SRGBColorSpace
  map.needsUpdate=true
  return map
}
const phantom=new T.MeshBasicMaterial({
  map:phantomTile(),vertexColors:true,transparent:true,depthWrite:false
})
function ghostMesh(platform){
  const {x,y,z,w,d}=platform
  const b=new Batch()
  b.box(0xffffff,x,y-.15,z,w,.3,d)
  const wallVertices=b.positions.length/3
  // The diamond samples the opaque white corner texel at UV (0, 0).
  const r=Math.min(.52,Math.min(w,d)*.16),mid=webPoint(platform).y
  const rim=[[x-r,mid,z],[x,mid,z+r],[x+r,mid,z],[x,mid,z-r]]
  for(let i=0;i<4;i++){
    const p=rim[i],q=rim[(i+1)%4]
    b.triangle(p,q,[x,mid+r*1.45,z],i%2?0x33f6ff:0xf3ffff)
    b.triangle(q,p,[x,mid-r*1.45,z],i%2?0x4322b7:0x646bff)
  }
  const mesh=b.mesh(phantom)
  const {position,normal}=mesh.geometry.attributes
  const uv=new T.BufferAttribute(new Float32Array(position.count*2),2)
  for(let i=0;i<wallVertices;i++){
    const u=(position.getX(i)-x)/w+.5,v=(position.getZ(i)-z)/d+.5
    if(normal.getY(i))uv.setXY(i,u,v)
    else uv.setXY(i,normal.getZ(i)?u:v,(y-position.getY(i))*.5)
  }
  mesh.geometry.setAttribute('uv',uv)
  return mesh
}

function tree(b,x,y,z,h,p,theme) {
  b.cyl(0x814538,x,y+.24*h,z,.06*h,.085*h,.5*h,6)
  if(theme===2){
    for (let k=-1;k<=1;k++) {
      const l=k===0?.9:.46
      b.cyl(k<0?p.leaf:p.tree,x+k*h*.17,y+h*(k===0?.45:.49),z,.07*h,.075*h,h*l,5)
      b.ball(p.leaf,x+k*h*.17,y+h*(k===0?.9:.72),z,h*.08)
    }
    b.box(p.tree,x,y+.31*h,z,.45*h,.11*h,.10*h)
    b.ball(0xff526f,x,y+.97*h,z,.045*h)
    return
  }
  for(let j=0;j<3;j++)
    b.cyl(j===2&&theme===1?0xf6fdff:j===0?p.tree:p.leaf,x,y+h*(.46+j*.186),z,0,h*(.325-.048*j),h*.47,5,0,j*.38)
}

function land(b,x,y,z,w,d,p,theme,r,depth=1){
  const c=Math.min(w,d)*.11
  b.slab(x,y,z,w,d,.24,c,.995,p.grass,p.lip)
  b.slab(x,y-.24,z,w*.963,d*.963,.19,c,.988,p.soil)
  b.slab(x,y-.43,z,w*.929,d*.929,.59*depth,c,.9,p.rock)
  b.slab(x,y-.43-.59*depth,z,w*.818,d*.818,.49*depth,c,.71,p.dark)
  for(let i=0;i<5;i++){
    const u=i*2*pi/5
    const h=(.5+r()*.93)*depth
    b.ball(i%2?p.dark:p.rock,x+w*.25*Math.sin(u),y-.45-depth*.65-h*.55,z+d*.25*Math.cos(u),w*.22,h,d*.22,.1,u)
  }
  const terrainFaces=b.positions.length/9
  for(let i=0;i<4;i++){
    b.ball(i%2?p.rock:p.dark,x+(r()-.5)*w*.75,y-(1.8+r()*1.4)*depth,z+(r()-.5)*d*.73,.1+r()*.20,.14+r()*.20,.17,.3,i)
  }
  return terrainFaces
}
function millRotor(){
  const rotor=new Batch()
  rotor.cyl(0x7b3b2a,0,0,.1,.32,.32,1.25,6,0,0,pi/2)
  rotor.ball(0xffb825,0,0,.75,.21)
  for(let i=0;i<4;i++) {
    const a=i*pi/2,u=-Math.sin(a),v=Math.cos(a)
    rotor.box(0x904323,u*1.8,v*1.8,0,.14,3.6,.18,a)
    rotor.box(0xfff1d0,u*2.44+.34*v,v*2.44-.34*u,0,.6,2.32,.13,a)
    rotor.box(0xe33130,u*3.3+.34*v,v*3.3-.34*u,.075,.6,.23,.04,a)
  }
  return rotor.mesh()
}
// Share the geometry across mills, including repeated editor previews.
let rotorTemplate
function mill(b,x,y,z,s,animations){
  b.cyl(0xffeed0,x,y+2*s,z,1.1*s,1.65*s,4*s,8)
  b.cyl(0xab472d,x,y+4.15*s,z,1.5*s,1.5*s,.4*s,8)
  b.cyl(0xf1523d,x,y+5.12*s,z,.14*s,1.66*s,1.7*s,8)
  b.box(0x753831,x,y+.86*s,z+1.47*s,.9*s,1.75*s,.2*s)
  b.box(0x693742,x-.76*s,y+2.32*s,z+1*s,.46*s,.7*s,.25*s)
  rotorTemplate??=millRotor()
  const blades=rotorTemplate.clone()
  blades.position.set(x,y+3.71*s,z+1.5*s)
  blades.scale.setScalar(s)
  blades.rotation.z=.5
  animations?.push(t=>blades.rotation.z=.5-.36*t)
  return blades
}
function grove(b,v,p,theme,r,animations){
  // Keep the approach and the centre open for landings from the route.
  const {x,y,z,w,d,dx,dz}=v
  for(let n=-2;n<=2;n++){
    if(v.mill&&Math.abs(n)<2)continue
    const bank=Math.abs(n)===2?-.02:.34
    tree(b,x+w*(dx*bank+dz*n*.17),y,z+d*(dz*bank+dx*n*.17),w*(.23+r()*.23),p,theme)
  }
  if(v.mill)return mill(b,x+dx*w*.24,y,z+dz*d*.24,w/12,animations)
}
function balloon(scene,x,y,z,s,c,animations) {
  const b=new Batch()
  const rings=[[.31,-1.45],[.84,-.55],[1,.15],[.74,.8],[.37,1.02],[0,1.07]]
  for(let i=0;i<8;i++) {
    const a=i*pi/4
    const v=([d,h],k)=>[Math.cos(k)*d,h,Math.sin(k)*d]
    for(let j=0;j<rings.length-1;j++){
      const a2=a+pi/4
      b.quad(v(rings[j],a),v(rings[j+1],a),v(rings[j+1],a2),v(rings[j],a2),i%2===0||j===0?c:0xffefcc)
    }
  }
  for(const k of [-1,1])b.box(0x5e3739,.18*k,-1.6,0,.027,.55,.027,-.18*k)
  b.box(0x945035,0,-1.93,0,.46,.36,.46)
  b.box(0xd99137,0,-1.83,0,.5,.09,.5)
  const m=b.mesh()
  m.scale.setScalar(s)
  m.position.set(x,y,z)
  scene.add(m)
  animations.push((t,aspect)=>{
    m.position.y=y+.56*Math.sin(t*.46+x)
    m.rotation.z=Math.sin(.25*t+z)*.065
    m.position.x=x-(c===0xff3d43?Math.min(4,Math.max(0,(.82-aspect)*10)):0)
  })
}
function landscape(scene,p,theme,level,animations){
  const r=random(58+theme)
  const first=level.platforms[0],dx=first.x,dy=first.y,dz=first.z
  const base=Math.min(...level.platforms.map(v=>v.y))-6
  const start=Math.max(...level.platforms.map(v=>v.z))
  const end=Math.min(...level.platforms.map(v=>v.z))
  const puffs=[],puff=new T.Object3D()
  function billow(x,y,z,w,h,d,rz=0,ry=0){
    puff.position.set(x,y,z)
    puff.scale.set(w,h,d)
    puff.rotation.set(0,ry,rz,'YXZ')
    puff.updateMatrix()
    puffs.push(puff.matrix.clone())
  }
  const range=new Batch()
  const wind=random(204+theme)
  function foothills(x,z){
    // The central puff encloses the whole 12 m foot even at +/-3 m drift.
    // Irregular, higher lobes wrap around the slope from every viewing angle.
    billow(x,base-21,z,20,11,20)
    for(let i=0;i<8;i++){
      const a=pi*.25*(i+wind()*.4),d=8+wind()*4
      const s=4+wind()*4
      billow(x+d*Math.cos(a),base-15+wind()*4,z+d*Math.sin(a),
        s*1.35,s*.85,s,.1,a)
    }
  }
  function cloud(x,y,z,s) {
    for(let n=0;n<7;n++){
      const u=n-3
      const h=(1.95-.33*Math.abs(u))*(.6+r()*.65)
      billow(x+s*u*1.09,y+s*h*.28,z+s*(r()-.5),1.56*s,h*s,s*1.4,r()*.4,n)
    }
  }
  for(let z=start+33;z>=end-52;z-=11){
    // Bound the terrain in this strip, including generated islands. A course
    // can turn east or double back past its start in the editor.
    let left=Infinity,right=-Infinity
    for(const v of level.platforms){
      if(Math.abs(v.z-z)>v.d/2+18)continue
      left=Math.min(left,v.x-v.w/2)
      right=Math.max(right,v.x+v.w/2)
    }
    if(left===Infinity){left=dx-10;right=dx+10}
    const center=(left+right)/2
    for(let n=-1;n<=1;n+=2){
      const edge=n<0?left:right
      const x=edge+n*(17+r()*24)
      const h=20+r()*15
      range.cyl(p.hill,x,base-22+h/2,z,2.5,12,h,7,0,h)
      range.cyl(theme===2?p.rock:0xfaffff,x,base-24+h,z,1,3.3,5,7,0,h)
      foothills(x,z)
      cloud(edge+n*(21+r()*25),dy+3+r()*10,z,1.65+r()*1.7)
    }
    cloud(center+(r()-.5)*16,base-6-r()*3,z,2.6+r()*1.2)
    for(const edge of [left,right])cloud(edge-8+r()*18,base-3-r()*4,z+6,1.7+r()*2)
    if(right-left>55)for(const edge of [left,right])cloud((center+edge)/2,base-7,z,3)
  }
  const bank=new T.InstancedMesh(new T.IcosahedronGeometry(1.1),
    new T.MeshLambertMaterial({color:0xd8e8ff,emissive:0x51669a,flatShading:true}),puffs.length)
  puffs.forEach((matrix,i)=>bank.setMatrixAt(i,matrix))
  animations.push(t=>bank.position.x=3*Math.sin(t*.052))
  balloon(scene,dx+16,dy+6.7,dz-21,2.05,0xff3d43,animations)
  balloon(scene,dx-11.5,dy+7.8,dz-29,1.36,0xff982a,animations)
  balloon(scene,dx-29,dy+13,dz-59,2.3,0x7439dd,animations)
  balloon(scene,dx+20,dy+6,dz-71,2.6,0xff652b,animations)
  return {clouds:bank,mountains:range.mesh()}
}
function chevrons(b,x,y,z,s,tint,dy=0){
  for(let i=0;i<2;i++){
    for(const a of [-1,1]){
      b.box(tint,x+a*.399*s,y+.02,z+s*(i*.66-.23),.97*s,.025,.32*s,0,a*-.58,dy)
    }
  }
}
function decor(b,x,y,z,w,d,p,theme,r,home){
  for(const side of [-1,1]){
    const edge=x+side*(w/2-.38)
    for(let n=0;n<(home?12:2);n++){
      const u=edge-side*r()*.47,v=z+(r()-.5)*(d-1)
      if(home&&n%3===1&&theme!==1){
        const h=.18+r()*.26
        b.box(p.tree,u,y+h/2,v,.042,h,.042)
        const petal=n%2===1?0xfffdde:0xff5c45
        for(let i=0;i<4;i++){
          const a=i*pi/2
          b.ball(petal,u+.09*Math.sin(a),y+h+.085*Math.cos(a),v,.09,.09,.07)
        }
        b.ball(0xffb613,u,y+h,v+.04,.073)
      }else for(let k=-1;k<=1;k++){
        const h=.13+r()*.23
        b.cyl(theme===1?0x8deefb:k===0?p.leaf:p.lip,u+.09*k,y+h*.38,v+.045*k,0,.072,h,4,-k*.52)
      }
    }
    if(!home) continue
    const posts=Math.min(2,d*.26)
    for(let k=-1;k<=1;k++){
      const v=z+posts*k-.5
      b.box(0xa75626,edge,y+.45,v,.25,.91,.25)
      b.box(0xe1964d,edge,y+.94,v,.30,.085,.30)
      if(k!==1) for(let i=0;i<2;i++)
        b.box(0xc97637,edge,y+.36+i*.37,v+posts/2,.14,.18,posts)
    }
    tree(b,edge,y,z-d*.39,side===-1?2.8:1.85,p,theme)
    for(let i=0;i<6;i++){
      b.ball(i%2?p.leaf:p.lip,edge-side*r()*.82,y+.14,z-d*.34+r()*.85,.3+r()*.25,.32+r()*.41,.41,0,i)
    }
  }
}
function flag(b,x,y,z){
  b.cyl(0x275f85,x,y+1.47,z,.055,.082,3)
  b.cyl(0xffe3a8,x,y+.21,z,.13,.18,.41)
  b.ball(0xffd120,x,y+3.02,z,.125)
  b.box(0xff3752,x+.68,y+2.41,z,1.32,.88,.08)
  b.box(0xffd88c,x+.15,y+2.41,z+.05,.11,.88,.035)
  b.box(0xfff9ef,x+.68,y+2.4,z+.05,.41,.41,.04,pi/4)
}
function gateway(b,x,y,z,w){
  const a=Math.min(2.15,w/2-.09)
  for(const n of [-1,1]){
    b.cyl(0xff8824,x+a*n,y+1.9,z,.12,.16,3.8)
    b.ball(0xffd304,x+a*n,y+4,z,.26)
  }
  for(let i=0;i<12;i++)for(let j=0;j<3;j++){
    b.box((i+j)%2?0xffffff:0x152445,x-a+(i+.5)*a/6,y+3+j*.31,z,a/6,.315,.13)
  }
}
function gold(){
  const b=new Batch()
  b.add(new T.TorusGeometry(.51,.115,4,12),0xffad07,0,0,0,1,1,1)
  b.add(new T.TorusGeometry(.51,.062,4,12),0xffef53,0,0,.07,1,1,1)
  b.ball(0xfffee6,-.33,.4,.11,.08,.18,.05,-.48)
  b.ball(0xfffee6,-.33,.4,.11,.155,.055,.055,-.48)
  return b.mesh(new T.MeshLambertMaterial({vertexColors:true,emissive:0x955300}))
}

// Keep fixed pieces in the island batch, outside the attachment faces for webs.
// In the editor the moving parts sit at their initial pose without an idle loop.
function spikes(b,v){
  const {x,y,z}=v,width=2*spikeHalfWidth(v)
  const count=2*Math.floor(width/1.28)+1,step=width/count
  b.box(0x381f47,x,y+.07,z,width+.12,.14,.74)
  b.box(0xff384a,x,y+.12,z,width+.06,.08,.76)
  for(let i=0;i<count;i++){
    const u=x+(i-(count-1)/2)*step
    b.cyl(0xff392d,u,y+.32,z,step*.22,step*.5,.34,6)
    b.cyl(0xfff3c5,u,y+.61,z,0,step*.22,.25,6)
  }
}
function sweeper(b,v,animations){
  const {x,y,z}=v,r=armRadius(v)
  for(let i=0;i<16;i++){
    const a=i*pi/8
    b.box(i%2?0xffec96:0xf65b20,x+r*Math.sin(a),y+.018,z+r*Math.cos(a),r*.31,.035,.1,0,a)
  }
  b.cyl(0x3c2c68,x,y+.15,z,.23,.35,.3,8)
  const arm=new Batch()
  arm.box(0xff6814,0,0,0,r*2,.28,.28)
  for(const side of [-1,1]){
    arm.box(0x7f2035,side*(r-.08),0,0,.16,.34,.34)
    for(let i=0;i<Math.ceil(r);i++)
      arm.box(0xfff8dc,side*(r-.26-i*.72),0,0,.16,.3,.3)
  }
  arm.cyl(0x29234d,0,0,0,.29,.29,.41,8)
  arm.cyl(0xffcf26,0,.23,0,.17,.21,.07,8)
  const mesh=arm.mesh()
  mesh.position.set(x,y+.47,z)
  animations?.push((_,aspect,time)=>mesh.rotation.y=armAngle(time))
  return mesh
}
const neon=new T.MeshBasicMaterial({vertexColors:true})
function laser(b,v,animations){
  const {x,y,z}=v,r=beamHalfWidth(v)
  const beam=new Batch()
  b.box(0x542465,x,y+.022,z,2*r,.044,.26)
  for(const side of [-1,1]){
    const u=x+side*r
    b.box(0x292348,u,y+.49,z,.39,.98,.54)
    b.box(0xbc72ff,u,y+.53,z,.42,.54,.56)
    b.box(0x332746,u,y+.53,z,.43,.35,.57)
    b.box(0x46fff3,u,y+.99,z,.28,.08,.36)
    beam.box(0xff1677,u,y+.99,z,.3,.1,.38)
  }
  beam.box(0xff0870,x,y+.69,z,2*r,.22,.19)
  beam.box(0xffecfc,x,y+.69,z,2*r,.075,.2)
  const mesh=beam.mesh(neon)
  animations?.push((_,aspect,time)=>mesh.visible=laserOn(time))
  return mesh
}

export function platformMesh(v,theme=0,r=random(7),animations){
  if(v.type==='ghost')return ghostMesh(v)
  const p=themes[theme]
  const b=new Batch()
  const {x,y,z,w,d,type}=v
  const ice=type==='ice',home=type==='start',check=type==='check',spring=type==='spring'
  const palette=ice?{...p,grass:0x6ee8ff,lip:0x2789ee,soil:0xb8faff}:check?{...p,grass:0x4ddda9,lip:0x00b4b0}:p
  const terrainFaces=land(b,x,y,z,w,d,palette,theme,r,home||type==='island'?2.2:1)
  let moving
  if(type==='island')moving=grove(b,v,p,theme,r,animations)
  else if(type==='spikes')spikes(b,v)
  else if(type==='sweeper')moving=sweeper(b,v,animations)
  else if(type==='laser')moving=laser(b,v,animations)
  else if(!ice&&!spring)decor(b,x,y,z,w,d,palette,theme,r,home&&w>=6&&d>=6)
  const padStart=b.positions.length/9
  if(ice){
    for(let k=-1;k<=1;k++)b.box(0xd3ffff,x+k*w*.22,y+.015,z,w*.06,.02,d*.49,0,.42)
  }
  if(home&&d>=6&&w>=6) for(const k of [-1,1])chevrons(b,x+k*w*.192,y,z-d*.33,.66,theme===1?0x4192dc:0xffffcd)
  if(check){
    const s=Math.min(w,d)*.34
    b.cyl(0xffffff,x,y+.016,z,s,s,.03,8)
    b.cyl(0x00bbb0,x,y+.04,z,s*.9,s*.9,.03,8)
    chevrons(b,x,y+.055,z,s*.57,0xe5fffc)
  }
  if(spring){
    const s=Math.min(w,d)*.44
    b.cyl(0x333670,x,y+.04,z,s,s,.12,8)
    b.cyl(0xff3c80,x,y+.12,z,s*.91,s*.91,.09,8)
    b.cyl(0x512cb8,x,y+.18,z,s*.81,s*.81,.05,8)
    chevrons(b,x,y+.21,z,.67*s,0xffea59)
  }
  const padEnd=b.positions.length/9
  if(check)flag(b,x-w*.33,y,z-d*.22)
  if(type==='finish')gateway(b,x,y,z,w)
  // Logical surfaces share a draw call with the flags, plants and loose debris.
  const mesh=islandMesh(b)
  if(moving)mesh.add(moving)
  mesh.userData.webFaces={terrainFaces,padStart,padEnd}
  return mesh
}

// Soft lights on the approach to each jump, rendered as a single batch at night.
function nightLights(scene,level){
  const points=[],sizes=[]
  const light=(x,y,z,d)=>{points.push(x,y,z);sizes.push(d)}
  for(const p of level.platforms){
    const {x,y,z,w,d,type}=p
    if(type==='ghost')continue
    for(const side of [-1,1]){
      if(type==='start'&&w>=6&&d>=6){
        for(let i=-1;i<=1;i++)light(x+side*(w/2-.38),y+1.035,z+Math.min(2,d*.26)*i-.5,1.29)
      }else if(type==='finish'){
        light(x+side*Math.min(2.15,w/2-.09),y+4,z+.12,1.84)
      }else if(type!=='spring'){
        light(x+side*w*.377,y+.088,z+d*.43,.93)
      }
    }
    if(type==='check')light(x-w*.33,y+3.02,z-d*.22+.1,1.5)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('size',new T.Float32BufferAttribute(sizes,1))
  const uniforms={strength:{value:0},pixels:{value:1}}
  const lights=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      attribute float size;
      uniform float pixels;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(size*pixels*projectionMatrix[1][1]/max(.1,gl_Position.w),4.,180.);
      }`,
    fragmentShader:`
      uniform float strength;
      void main(){
        float r=length(gl_PointCoord-.5);
        float lamp=1.-smoothstep(.041,.085,r);
        float haze=pow(max(0.,1.-r*2.),3.);
        gl_FragColor=vec4(vec3(1.,.58,.12)*haze*.78+vec3(1.,.98,.61)*lamp,strength);
      }`
  }))
  scene.add(lights)
  return (night,height)=>{
    lights.visible=night>.03
    uniforms.strength.value=night
    uniforms.pixels.value=height*.5
  }
}

export function buildWorld(scene,level,renderer,preview=null,meshes){
  const theme=level.theme,p=themes[theme],r=random(7),animations=[]
  const backdrop=landscape(scene,p,theme,level,animations)
  const lighting=createDaylight(scene,{renderer,...backdrop})
  const lamps=nightLights(scene,level)
  let hour=preview??localHour(),nextCheck=0
  const ring=gold(),ringIndices=[]
  const rings=new T.InstancedMesh(ring.geometry,ring.material,level.platforms.filter(hasCoin).length)
  rings.name='rings'
  rings.frustumCulled=false
  rings.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const viewport=rings.count>10?ringViewport():null
  scene.add(rings)
  const ghosts=[]
  for(const [i,v] of level.platforms.entries()){
    const ground=platformMesh(v,theme,r,animations)
    if(meshes)meshes[i]=ground
    ground.castShadow=ground.receiveShadow=v.type!=='ghost'
    scene.add(ground)
    if(v.type==='ghost'){
      ground.material=phantom.clone()
      ghosts.push([ground,v])
    }
    if(hasCoin(v))ringIndices.push(i)
  }
  return (time,camera,coins,me)=>{
    if(preview===null&&time>=nextCheck){
      hour=localHour()
      nextCheck=time+1
    }
    for(const fn of animations)fn(time,camera.aspect,me?.obstacleTime??0)
    lighting.update(camera,hour,theme,me)
    lamps(1-lighting.day,renderer.domElement.height)
    ring.material.emissiveIntensity=1+(1-lighting.day)*1.8
    // A translucent pad should never mask the spider hanging under it.
    for(const [mesh,v] of ghosts){
      const near=Math.max(Math.abs(me.x-v.x)-v.w/2,Math.abs(me.z-v.z)-v.d/2)
      mesh.material.opacity=.22+.78*T.MathUtils.clamp(Math.max(near,me.y-v.y+1),0,1)
    }
    let count=0
    viewport?.update(camera)
    for(const i of ringIndices){
      if(coins.includes(i))continue
      const b=level.platforms[i]
      ring.position.set(b.x,b.y+1.19+.105*Math.sin(2.25*time+i),b.z)
      if(viewport&&!viewport.contains(ring.position))continue
      ring.rotation.y=.63*Math.sin(time*1.85+i)
      ring.updateMatrix()
      rings.setMatrixAt(count++,ring.matrix)
    }
    rings.count=count
    rings.visible=!!count
    if(count)rings.instanceMatrix.needsUpdate=true
  }
}
