import * as T from 'three'
import {random} from './geometry.js'
import {FOOT_RADIUS,footOverlap} from './physics.js'

// The rigid deck and web targets stay in place under the powder.
export const snowDepth=b=>b.type==='start'||b.type==='normal'||b.type==='finish'||b.type==='island'&&b.mill ? .15 : 0
const stride=.78

function surface(block,index,material){
  const {x,y,z,w,d}=block,depth=snowDepth(block)
  const nx=Math.min(40,Math.ceil(w*4.5)),nz=Math.min(40,Math.ceil(d*4.5))
  const row=nx+1,size=row*(nz+1),dx=w/nx,dz=d/nz,cut=Math.min(w,d)*.11
  const position=new T.BufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage)
  const color=new T.BufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(new Float32Array(size*2),2)
  const base=new Float32Array(size),faces=[]
  const white=new T.Color(0xedf8ff),packed=new T.Color(0x687ebb)
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const n=i+row*j,u=i*dx-w/2,v=j*dz-d/2
    // Keep the same eight edges as the island. Taper to the lip so the snow
    // looks thick from above without a hollow seam when viewed from below.
    const edge=Math.min(w/2-Math.abs(u),d/2-Math.abs(v))
    const corner=Math.max(0,cut-w/2+Math.abs(u))
    const px=x+u,pz=z+v*(1-2*corner/d)
    base[n]=.004+(depth-.004)*Math.min(1,edge/.29)
    position.setXYZ(n,px,y+base[n],pz)
    color.setXYZ(n,white.r,white.g,white.b)
    uv.setXY(n,px*6/64,pz*6/64)
    if(i<nx&&j<nz)faces.push(n,n+row,n+1,n+1,n+row,n+row+1)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',position)
  geometry.setAttribute('color',color)
  geometry.setAttribute('uv',uv)
  // An untouched patch has a flat centre. Its bevel and clipped corners
  // need only a few strips. Switch index ranges, never rebuild the mesh.
  const detail=faces.length
  const edge=[...new Set([0,1,2,Math.floor(cut/dx),Math.ceil(cut/dx)])].sort((a,b)=>a-b)
  const columns=[...edge,...edge.map(i=>nx-i).reverse()]
  const rows=[0,1,2,nz-2,nz-1,nz]
  for(let j=1;j<rows.length;j++)for(let i=1;i<columns.length;i++){
    const a=rows[j-1]*row,b=rows[j]*row,u=columns[i-1],v=columns[i]
    faces.push(a+u,b+u,a+v,a+v,b+u,b+v)
  }
  const coarse=faces.length-detail
  geometry.setIndex(faces)
  geometry.setDrawRange(detail,coarse)
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  const mesh=new T.Mesh(geometry,material)
  mesh.name='powder-'+index

  // Only the small subset under recent footprints needs to be updated.
  const touched=new Set(),last=new Float32Array(size),pressure=new Float32Array(size)
  const shown=new Uint8Array(size)
  function stamp(x0,z0,time,strength=1){
    const r=FOOT_RADIUS
    const left=Math.max(0,Math.ceil((x0-r-x+w/2)/dx)),right=Math.min(nx,Math.floor((x0+r-x+w/2)/dx))
    for(let i=left;i<=right;i++){
      const span=position.getZ(i+row*nz)-position.getZ(i)
      const top=Math.max(0,Math.ceil(((z0-r-z)/span+.5)*nz))
      const bottom=Math.min(nz,Math.floor(((z0+r-z)/span+.5)*nz))
      for(let j=top;j<=bottom;j++){
        const n=i+j*row
        const q=((position.getX(n)-x0)**2+(position.getZ(n)-z0)**2)/(r*r)
        if(q>=1)continue
        const amount=strength*Math.min(1,(1-q)*1.4)
        if(amount<shown[n]/64-.01)continue
        pressure[n]=amount
        last[n]=time
        touched.add(n)
      }
    }
  }
  function refill(time){
    let changed=false
    for(const n of touched){
      const t=T.MathUtils.clamp((time-last[n]-1)/6,0,1)
      const value=Math.round(pressure[n]*(1-t*t*(3-2*t))*64)
      if(!value)touched.delete(n)
      if(value===shown[n])continue
      shown[n]=value
      const f=value/64
      position.setY(n,y+base[n]*(1-.91*f))
      color.setXYZ(n,white.r+(packed.r-white.r)*f,white.g+(packed.g-white.g)*f,white.b+(packed.b-white.b)*f)
      changed=true
    }
    if(changed){
      if(touched.size)geometry.setDrawRange(0,detail)
      else geometry.setDrawRange(detail,coarse)
      position.needsUpdate=color.needsUpdate=true
    }
  }
  return {mesh,stamp,refill,touched}
}

function snowfall(){
  const rand=random(1830),geometry=new T.BufferGeometry()
  const positions=Float32Array.from({length:512*3},()=>rand())
  geometry.setAttribute('position',new T.BufferAttribute(positions,3))
  const uniforms={time:{value:0}}
  const mesh=new T.Points(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      uniform float time;
      varying float alpha;
      void main(){
        vec3 box=vec3(32.,22.,32.);
        float phase=position.z*30.+time*.86;
        vec3 p=position*box+vec3(.27*time+.48*sin(phase),-time*(.74+position.x*.68),.42*cos(phase));
        // Wrap in world space; turning the camera never drags the flakes.
        vec3 offset=mod(p-cameraPosition+box*.5,box)-box*.5;
        vec4 view=modelViewMatrix*vec4(cameraPosition+offset,1.);
        gl_Position=projectionMatrix*view;
        float dist=length(offset);
        alpha=.94*smoothstep(.7,2.,dist)*(1.-smoothstep(10.,16.,dist));
        gl_PointSize=clamp((10.+7.*position.y)/max(1.,dist),1.,3.);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        vec2 delta=abs(gl_PointCoord-.5);
        if(min(delta.x,delta.y)>.285)discard;
        gl_FragColor=vec4(.93,.98,1.,alpha);
      }`
  }))
  mesh.name='snowfall'
  mesh.frustumCulled=false
  return mesh
}

export function createSnow(scene,level,material){
  const root=new T.Group(),flakes=snowfall()
  root.add(flakes)
  scene.add(root)
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const grounds=level.platforms,fields=new Map(),steps=new WeakMap()
  function field(i){
    if(!fields.has(i)){
      const patch=surface(grounds[i],i,material)
      fields.set(i,patch)
      root.add(patch.mesh)
    }
    return fields.get(i)
  }
  function press(runner,state,position,time){
    const {ground:i}=state,b=grounds[i],{x,y,z}=position
    if(!state.grounded||!b||!snowDepth(b)||Math.abs(y-b.y)>.18||!footOverlap(x,z,b)){
      steps.delete(runner)
      return
    }
    const patch=field(i),last=steps.get(runner)
    const distance=last?Math.hypot(x-last.x,z-last.z):Infinity
    if(!last||last.ground!==i||distance>2){
      steps.set(runner,{ground:i,x,z,px:x,pz:z,side:1})
      patch.stamp(x,z,time)
      return
    }
    // Continuous shallow compression of the hitbox, deeper alternating paws
    // at fixed travel intervals. A stopped runner plants both feet.
    const still=Math.abs(last.px-x)+Math.abs(last.pz-z)<.004
    last.px=x
    last.pz=z
    patch.stamp(x,z,time,still?1:.14)
    if(distance<stride)return
    const dx=(x-last.x)/distance,dz=(z-last.z)/distance
    for(let ahead=stride;ahead<=distance;ahead+=stride){
      last.x+=dx*stride
      last.z+=dz*stride
      last.side*=-1
      patch.stamp(last.x+last.side*dz*.16,last.z-last.side*dx*.16,time)
    }
  }
  function update(time,me){
    flakes.visible=!reduced?.matches
    flakes.material.uniforms.time.value=time
    // Never tessellate an entire user-created course at load time.
    for(let i=0;i<grounds.length;i++){
      const b=grounds[i]
      if(!snowDepth(b))continue
      const distance=(me.x-b.x)**2+(me.z-b.z)**2+(me.y-b.y)**2
      const patch=distance<15**2?field(i):fields.get(i)
      if(!patch)continue
      patch.mesh.visible=distance<18**2
      patch.refill(time)
      if(distance>23**2&&!patch.touched.size){
        root.remove(patch.mesh)
        patch.mesh.geometry.dispose()
        fields.delete(i)
      }
    }
  }
  return {press,update}
}
