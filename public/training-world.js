import * as T from 'three'
import {Batch,random} from './geometry.js'

const ink=0x192f57, steel=0x465e86, blue=0x225bce, aqua=0x51fbea, white=0xfffcea, gold=0xffc038

// Local sign coordinates. Positive u is right as seen from the playable side
// of a wall. On a horizontal deck positive v points towards the far door.
function painter(batch,x,y,z,nx=0,nz=0){
  const point=(u,v,h)=>nx||nz
    ?[x+nz*u+nx*h,y+v,z-nx*u+nz*h]
    :[x+u,y+h,z-v]
  function rect(tint,u,v,w,d,h=0,lean=0,base=tint){
    const a=u-w/2,b=u+w/2,c=v-d/2,e=v+d/2
    const first=batch.colors.length
    batch.quad(point(a,c,h),point(b,c,h),point(b+lean,e,h),point(a+lean,e,h),tint)
    if(base!==tint){
      const bottom=new T.Color(base)
      // Two triangles share the lower left corner.
      for(const offset of [0,3,15])bottom.toArray(batch.colors,first+offset)
    }
  }
  // A perpendicular base keeps the winding front-facing in all directions.
  function arrow(tint,u,v,du,dv,span){
    const a=u-du/2,b=v-dv/2,r=span/(2*Math.hypot(du,dv))
    batch.triangle(point(u+du/2,v+dv/2,.026),
      point(a-r*dv,b+r*du,.026),point(a+r*dv,b-r*du,.026),tint)
  }
  // Join aligned vertical segments into a single stroke.
  function number(value,u,v,s,tint){
    const digits=String(value).padStart(2,'0')
    for(let i=0;i<digits.length;i++){
      const center=u+(i-.5)*s*.76
      const bits=[119,36,93,109,46,107,123,37,127,111][digits[i]]
      for(let row=0;row<3;row++)if(bits&(1<<(row*3)))
        rect(tint,center,v+(.44-row*.44)*s,.57*s,.13*s,.035)
      for(let col=0;col<2;col++){
        const upper=bits&(2<<col),lower=bits&(16<<col)
        if(!upper&&!lower)continue
        const both=upper&&lower,offset=both ? 0 : upper ? .22 : -.22
        rect(tint,center+(col-.5)*.44*s,v+offset*s,.13*s,(both ? .76 : .32)*s,.035)
      }
    }
  }
  return {rect,arrow,number}
}

// Rasterise the projection of each solid onto the rubber floor only once.
// The court tiles, sun stripes and contact shadows share a single small map.
function floorMesh({bounds,platforms}){
  const {minX,maxX,minZ,maxZ}=bounds
  const w=maxX-minX,d=maxZ-minZ,scale=8,W=w*scale,H=d*scale
  const data=new Uint8Array(W*H*4),shade=new Uint8Array(W*H)
  for(const {x,y,z,w,d} of platforms){
    if(!y)continue
    const left=(x-w/2-minX)*scale,right=left+w*scale
    const back=(maxZ-z-d/2)*scale,front=back+d*scale
    for(let j=Math.max(0,Math.floor(back)-2);j<Math.min(H,front+2+y*3);j++){
      const lo=Math.max(0,(j-front)/3),hi=Math.min(y,(j-back)/3)
      for(let i=Math.max(0,Math.floor(left-y*5)-2);i<Math.min(W,right+2);i++){
        const at=i+j*W
        if(lo<=hi&&i>=left-hi*5&&i<right-lo*5)shade[at]=Math.max(1,shade[at])
        if(i>left-3&&i<right+2&&j>back-3&&j<front+2)shade[at]=2
      }
    }
  }
  const rand=random(105)
  const safety=[255,186,51],border=[91,119,153],tile=[182,205,219]
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const edge=Math.min(i,j,W-i-1,H-j-1),k=i+j*W
    const stripe=(j+i*.23)%64
    const light=shade[k]===2||edge<3 ? .46 : shade[k]===1 ? .68 : stripe<5 ? .82 : stripe<24 ? .94 : 1
    const rubber=light*((i%16===0||j%16===0) ? .85 : 1)*(1+rand()*.04-.035*((i>>4^j>>4)&1))
    const c=edge>6&&edge<10?safety:edge<16?border:tile
    const p=k*4
    data[p]=c[0]*rubber
    data[p+1]=c[1]*rubber
    data[p+2]=c[2]*Math.min(1,rubber+.09)
    data[p+3]=255
  }
  const map=new T.DataTexture(data,W,H)
  map.colorSpace=T.SRGBColorSpace
  map.generateMipmaps=true
  map.minFilter=T.NearestMipmapNearestFilter
  map.needsUpdate=true
  const mesh=new T.Mesh(new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map}))
  mesh.position.set((minX+maxX)/2,0,(minZ+maxZ)/2)
  return mesh
}

function obstacle(b,p,lane){
  const {x,y,z,w,d,type}=p
  const wall=type==='wall',start=type==='start'
  const top=painter(b,x,y,z)
  top.rect(wall?gold:start?0x0c879d:0x1ebbc2,0,0,w,d,0,0,wall?0xff9b24:start?0x0b456a:0x087489)
  for(const s of [-1,1]){
    if(start)top.rect(0xff9c18,s*(w/2-.1),0,.2,d,.011)
    top.rect(white,s*(w/2-(start ? .25 : .16)),0,.105,d-.21,.012)
    top.rect(white,0,s*(d/2-.16),w-.43,.105,.012)
    const faces=[
      [painter(b,x+s*w/2,0,z,s,0),d],
      [painter(b,x,0,z+s*d/2,0,s),w]
    ]
    for(const [face,width] of faces){
      const cap=wall&&width<2
      face.rect(wall?(cap?gold:blue):steel,0,y/2,width,y,0,0,wall?(cap?0xff8716:0x17278f):ink)
      face.rect(ink,0,.14,width,.27,.009)
      face.rect(wall?gold:white,0,y-.12,width,.24,.009)
      if(cap){
        const label=Math.min(4.7,y-1.2)
        face.rect(ink,0,label,width-.09,1.09,.018)
        face.number(lane,0,label,.65,white)
        for(let i=.5;i<y-.44;i+=.7)if(Math.abs(i-label)>.74)
          face.rect(ink,-.14,i,width*.6,.33,.018,.28)
      }else if(wall){
        face.rect(0x193e90,0,.66,width,.78,.012)
        face.rect(0x369aee,0,y-1.06,width,1.25,.012,0,blue)
        face.rect(aqua,0,1.09,width,.09,.018)
        const count=Math.floor(width/4)
        for(let j=0;j<count;j++){
          const u=((j+.5)/count-.5)*width
          face.rect(0x194eac,u-width/count/2+.07,y/2,.085,y-.55,.017)
          // Mirrored paint points down the same lane on both faces.
          const mid=2.98+(y-7)*.45
          for(const k of [-1,1])
            face.arrow(k===s?white:aqua,u+k*.62,mid,s*1.06,0,1.82)
        }
      }else{
        for(let i=-width/2+.35;i<width/2;i+=2.2)
          face.rect(ink,i,y/2,.085,y-.51,.015)
        face.rect(start?gold:0x46e1ce,0,y-.39,width,.14,.02)
      }
    }
  }
  if(start){
    for(const sign of [-1,1])for(const v of [3.6,5.25,6.9])
      top.arrow(white,0,sign*v,0,sign*.72,1.32)
  }else if(!wall){
    for(const s of [-1,1]){
      if(w>d)top.arrow(gold,s*(w/2-.7),0,s*.62,0,1.18)
      else top.arrow(gold,0,s*(d/2-.7),0,s*.62,1.18)
    }
  }
}

function shell(b,{minX,maxX,minZ,maxZ,height:h}){
  const w=maxX-minX,d=maxZ-minZ,cx=(minX+maxX)/2,cz=(minZ+maxZ)/2
  for(const s of [-1,1]){
    for(const [face,width] of [
      [painter(b,cx,0,cz+d*s/2,0,-s),w],
      [painter(b,cx+w*s/2,0,cz,-s,0),d]
    ]){
      face.rect(white,0,4.5,width,9,0,0,0xb8c3cf)
      face.rect(ink,0,.34,width,.68,.015)
      face.rect(0x355494,0,2.22,width,3.05,.015)
      face.rect(gold,0,3.92,width,.21,.015)
      face.rect(steel,0,8.88,width,.32,.015)
      face.rect(0x2c9aec,0,(h+9)/2,width,h-9,0,0,0xf8feff)
      face.rect(steel,0,11.09,width,.14,.026)
      for(let i=0;i<width/5;i++){
        const u=i*5-width/2+2.5
        face.rect(0xa7b8cd,u-2.34,6.4,.29,4.64,.024)
        face.rect(white,u-2.45,6.4,.088,4.64,.029)
        face.rect(steel,u-2.37,12.5,.25,7,.028)
        face.rect(0x7fd5fc,u-1.8,12,.33,4.4,.021,1.2)
        face.rect(ink,u,7.97,3.1,.37,.025)
        face.rect(white,u,8,2.8,.18,.03)
        if(i%3===1){
          face.rect(0xd1d0ca,u,5.72,3.1,1.54,.019)
          for(let k=-1;k<=1;k++)face.rect(steel,u,5.72+k*.4,2.7,.2,.03)
        }else face.number(i+1,u,5.85,1.88,ink)
        for(const dir of [-1,1])face.arrow(aqua,u+dir*.46,2.15,.8*s,0,1.1)
      }
    }
  }
  // The closed hall only exposes the underside of the skylight. Give the
  // cross braces two visible sides and paint each light on its lower face.
  function underside(tint,x,y,z,width,depth){
    const l=x-width/2,r=x+width/2,near=z+depth/2,far=z-depth/2
    b.quad([l,y,far],[r,y,far],[r,y,near],[l,y,near],tint)
  }
  underside(0x79c8ff,cx,h,cz,w,d)
  for(let x=minX;x<=maxX;x+=5)underside(steel,x,h-.12,cz,.18,d)
  for(let z=minZ;z<=maxZ;z+=5){
    for(const s of [-1,1])
      painter(b,cx,h-.29,z+s*.16,0,s).rect(ink,0,0,w,.58)
    underside(0xa9bfd9,cx,h-.58,z,w,.32)
    for(const sign of [-1,1]){
      const x=cx+sign*w*.24
      underside(steel,x,h-.61,z,7.2,.64)
      underside(0xfffeda,x,h-.63,z,6.8,.48)
    }
  }
}

export function buildTrainingWorld(scene,level){
  const b=new Batch()
  shell(b,level.bounds)
  let lane=1
  for(const pad of level.platforms){
    if(pad.type==='floor')continue
    obstacle(b,pad,lane)
    if(pad.type==='wall')lane++
  }
  const key=new T.DirectionalLight(0xffefc8,2)
  key.position.set(5,8,3)
  scene.background=new T.Color(0x8edbff)
  scene.fog=new T.Fog(0xb3d2ea,9,91)
  scene.add(key,new T.HemisphereLight(0xfffaff,0xb9c5fc,2.16))
  scene.add(floorMesh(level),b.mesh(new T.MeshBasicMaterial({vertexColors:true})))
  return ()=>{}
}
