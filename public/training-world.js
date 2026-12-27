import * as T from 'three'
import {Batch,random} from './geometry.js'

const ink=0x292d54, steel=0x615d87, blue=0x5263bc, aqua=0x95f9dc, white=0xfff5dc, gold=0xffbf51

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
  const safety=[245,174,87],border=[111,110,153],tile=[199,192,205]
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const edge=Math.min(i,j,W-i-1,H-j-1),k=i+j*W
    const stripe=(j+i*.23)%64
    const light=shade[k]===2||edge<3 ? .52 : shade[k]===1 ? .74 : stripe<5 ? .85 : 1
    // Angled pools of sunlight, baked into the floor with the contact shadows.
    const sun=shade[k]||edge<16 ? 0 : Math.max(0,Math.min(1,(stripe-12)/10,(60-stripe)/10))
    const rubber=light*((i%16===0||j%16===0) ? .85 : 1)*(1+rand()*.04-.035*((i>>4^j>>4)&1))
    const c=edge>6&&edge<10?safety:edge<16?border:tile
    const p=k*4
    data[p]=(c[0]+43*sun)*rubber
    data[p+1]=(c[1]+22*sun)*rubber
    data[p+2]=(c[2]-8*sun)*Math.min(1,rubber+.09)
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

// Keep the flag at the back of the deck, leaving the whole approach clear.
// The cloth and finish stripe are paint, outside the physical solids.
function finish(b,top,{x,y,z,w,d}){
  const back=z-d/2+.48,post=x-2
  b.cyl(ink,post,y+2.8,back,.072,.11,5.6,5,0,0,0,true)
  b.ball(gold,post,y+5.65,back,.21)
  const columns=6,rows=3,cell=4/columns
  for(let i=0;i<columns;i++){
    const a=post+i*cell,c=a+cell
    const near=back+Math.sin(i*1.3)*.22,far=back+Math.sin((i+1)*1.3)*.22
    for(let j=0;j<rows;j++){
      const low=y+3.5+j*cell,high=low+cell
      const tint=(i+j)%2?ink:gold
      const l=[a,low,near],r=[c,low,far],u=[c,high,far],v=[a,high,near]
      b.quad(l,r,u,v,tint)
      b.quad(v,u,r,l,tint)
    }
  }
  const width=w-.44
  for(let i=0;i<10;i++)for(let j=0;j<2;j++){
    top.rect((i+j)%2?ink:gold,(i-4.5)*width/10,1.5-d/2+j*.45,width/10,.45,.019)
  }
  for(const s of [-1,1])top.rect(gold,s*(w/2-.31),0,.18,d-.44,.018)
}

function obstacle(b,p,lane){
  const {x,y,z,w,d,type}=p
  const wall=type==='wall',start=type==='start'
  const top=painter(b,x,y,z)
  top.rect(wall?gold:start?0x27889b:0x54bcb4,0,0,w,d,0,0,wall?0xff9361:start?0x254869:0x297986)
  for(const s of [-1,1]){
    if(start)top.rect(0xff9a56,s*(w/2-.1),0,.2,d,.011)
    top.rect(white,s*(w/2-(start ? .25 : .16)),0,.105,d-.21,.012)
    top.rect(white,0,s*(d/2-.16),w-.43,.105,.012)
    const faces=[
      [painter(b,x+s*w/2,0,z,s,0),d],
      [painter(b,x,0,z+s*d/2,0,s),w]
    ]
    for(const [face,width] of faces){
      const cap=wall&&width<2
      face.rect(wall?(cap?gold:blue):steel,0,y/2,width,y,0,0,wall?(cap?0xff7856:0x393583):ink)
      face.rect(ink,0,.14,width,.27,.009)
      face.rect(wall?gold:white,0,y-.12,width,.24,.009)
      if(cap){
        const label=Math.min(4.7,y-1.2)
        face.rect(ink,0,label,width-.09,1.09,.018)
        face.number(lane,0,label,.65,white)
        for(let i=.5;i<y-.44;i+=.7)if(Math.abs(i-label)>.74)
          face.rect(ink,-.14,i,width*.6,.33,.018,.28)
      }else if(wall){
        face.rect(0x394483,0,.66,width,.78,.012)
        face.rect(0x8894dc,0,y-1.06,width,1.25,.012,0,blue)
        face.rect(aqua,0,1.09,width,.09,.018)
        const count=Math.floor(width/4)
        for(let j=0;j<count;j++){
          const u=((j+.5)/count-.5)*width
          face.rect(0x3e489b,u-width/count/2+.07,y/2,.085,y-.55,.017)
          // Mirrored paint points down the same lane on both faces.
          const mid=2.98+(y-7)*.45
          for(const k of [-1,1])
            face.arrow(k===s?white:aqua,u+k*.62,mid,s*1.06,0,1.82)
        }
      }else{
        for(let i=-width/2+.35;i<width/2;i+=2.2)
          face.rect(ink,i,y/2,.085,y-.51,.015)
        face.rect(start||p.goal?gold:0x7de1cc,0,y-.39,width,.14,.02)
      }
    }
  }
  if(start){
    for(const sign of [-1,1])for(const v of [3.6,5.25,6.9])
      top.arrow(white,0,sign*v,0,sign*.72,1.32)
  }else if(!wall){
    if(p.goal)finish(b,top,p)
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
      face.rect(white,0,4.5,width,9,0,0,0xe5a796)
      face.rect(ink,0,.34,width,.68,.015)
      face.rect(0x545690,0,2.22,width,3.05,.015)
      face.rect(gold,0,3.92,width,.21,.015)
      face.rect(steel,0,8.88,width,.32,.015)
      face.rect(0x968ada,0,(h+9)/2,width,h-9,0,0,0xffdda8)
      face.rect(steel,0,11.09,width,.14,.026)
      for(let i=0;i<width/5;i++){
        const u=i*5-width/2+2.5
        face.rect(0xd79587,u-2.34,6.4,.29,4.64,.024)
        face.rect(white,u-2.45,6.4,.088,4.64,.029)
        face.rect(steel,u-2.37,12.5,.25,7,.028)
        face.rect(0xffddce,u-1.8,12,.33,4.4,.021,1.2)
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
  underside(0xf9bfba,cx,h,cz,w,d)
  for(let x=minX;x<=maxX;x+=5)underside(steel,x,h-.12,cz,.18,d)
  for(let z=minZ;z<=maxZ;z+=5){
    for(const s of [-1,1])
      painter(b,cx,h-.29,z+s*.16,0,s).rect(ink,0,0,w,.58)
    underside(0xe7a99a,cx,h-.58,z,w,.32)
    for(const sign of [-1,1]){
      const x=cx+sign*w*.24
      underside(steel,x,h-.61,z,7.2,.64)
      underside(0xffe9b1,x,h-.63,z,6.8,.48)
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
  const key=new T.DirectionalLight(0xffddb1,1.72)
  key.position.set(5,8,3)
  scene.background=new T.Color(0xf9bfba)
  scene.fog=new T.Fog(0xf7cebf,12,106)
  scene.add(key,new T.HemisphereLight(0xfff4df,0xd4bcf3,2.24))
  scene.add(floorMesh(level),b.mesh(new T.MeshBasicMaterial({vertexColors:true})))
  return ()=>{}
}
