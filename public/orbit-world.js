import * as T from 'three'
import {Batch,random,ringViewport} from './geometry.js'
import {CIRCUIT,RADIUS,nearestZ} from './orbit.js'
import {canAttach,hasCoin} from './physics.js'
import {chaseCamera} from './chase.js'

const {sin,cos,PI}=Math
const axisX=new T.Vector3(1,0,0),axisY=new T.Vector3(0,1,0),axisZ=new T.Vector3(0,0,1)
const tilt=new T.Quaternion(),rotation=new T.Quaternion()

export function frame(out,x,z){
  return out.setFromAxisAngle(axisX,z/RADIUS).multiply(tilt.setFromAxisAngle(axisZ,-x/RADIUS))
}
export function project(out,x,y,z){
  const radius=RADIUS+y,lat=x/RADIUS,lon=z/RADIUS
  return out.set(radius*sin(lat),radius*cos(lat)*cos(lon)-RADIUS,radius*cos(lat)*sin(lon))
}
export function unproject(point,ref){
  const y=point.y+RADIUS,r=Math.hypot(point.x,y,point.z)
  return new T.Vector3(RADIUS*Math.asin(point.x/r),r-RADIUS,nearestZ(RADIUS*Math.atan2(point.z,y),ref))
}
function place(obj,pos,angle=0){
  project(obj.position,pos.x,pos.y,pos.z)
  frame(obj.quaternion,pos.x,pos.z)
  if(angle)obj.quaternion.multiply(rotation.setFromAxisAngle(axisY,angle))
}

// All painted surfaces, gates and vegetation use the same projection as the
// physics and picking code. Subdivide long strips to avoid cutting the globe.
const paint=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
function curved(batch,material=paint){
  const v=new T.Vector3(),a=batch.positions
  for(let i=0;i<a.length;i+=3){
    project(v,a[i],a[i+1],a[i+2])
    v.toArray(a,i)
  }
  return batch.mesh(material)
}
function strip(b,x,y,z,w,d,color){
  const nx=Math.ceil(w/2),nz=Math.ceil(d/2)
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const x0=x-w/2+i*w/nx,x1=x0+w/nx,z0=z-d/2+j*d/nz,z1=z0+d/nz
    b.quad([x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0],color)
  }
}
function arrow(b,x,y,z,col){
  b.triangle([x,y,z-.39],[x-.66,y,z+.25],[x+.66,y,z+.25],col)
}

function sky(scene,rng){
  // The sky shader only needs a direction, so a camera-centred cube suffices.
  const dome=new T.Mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;void main(){
      dir=position;gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;}`,
    fragmentShader:`varying vec3 dir;void main(){
      vec3 v=normalize(dir);
      float a=v.x*.9+v.y*.42+sin(v.z*5.)*.08;
      vec3 sky=mix(vec3(.025,.014,.09),vec3(.17,.075,.35),max(0.,1.-abs(a)));
      sky+=vec3(.32,.095,.105)*pow(max(0.,1.-abs(a-.3)),5.);
      sky+=vec3(.08,.04,.12)*pow(max(0.,1.-abs(a+.34)),8.);
      gl_FragColor=vec4(sky,1.);}`
  }))
  dome.frustumCulled=false
  scene.add(dome)
  const stars=[],shine=[],brightness=random(419)
  for(let i=0;i<1600;i++){
    const a=rng()*PI*2,y=rng()*2-1,r=Math.sqrt(1-y*y)
    stars.push(91*r*cos(a),91*y,91*r*sin(a))
    shine.push(brightness())
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(stars,3))
  g.setAttribute('shine',new T.Float32BufferAttribute(shine,1))
  // Distant pinpricks and occasional four-point stars on the same pixel grid.
  scene.add(new T.Points(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute float shine;
      varying float light;
      void main(){
        light=shine;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=shine>.945?5.:1.;
      }`,
    fragmentShader:`
      varying float light;
      void main(){
        vec3 tint=mix(vec3(.46,.52,1.),vec3(1.,.69,.31),light);
        float alpha=.23+.68*light;
        if(light>.945){
          vec2 p=abs(gl_PointCoord-.5);
          alpha=(1.-smoothstep(.05,.51,p.x+p.y))*(1.-smoothstep(.03,.15,min(p.x,p.y)));
        }
        gl_FragColor=vec4(tint,alpha);
      }`
  })))
  const orbs=new Batch()
  const sphere=new T.IcosahedronGeometry(1,1),ring=new T.TorusGeometry(1,.055,3,20)
  for(const [x,y,z,r,c] of [[-24,-11,-51,6.5,0xffad84],[23,-6,-49,3.9,0xbab5ff],
    [-18,-65,-18,7,0x8ce8d8],[23,-41,47,10,0xffb657],[-27,32,36,6,0xf396bd]]){
    orbs.add(sphere,c,x,y,z,r,r,r)
    orbs.add(ring,0xffebba,x,y,z,1.66*r,1.66*r,1.66*r,0,.32,1.24)
    orbs.add(ring,0xffa7c4,x,y,z,1.98*r,1.98*r,1.98*r,0,.32,1.24)
  }
  const planets=orbs.mesh()
  planets.scale.setScalar(1.6)
  scene.add(planets)
}

function planet(scene,rng){
  const globe=new T.Mesh(new T.SphereGeometry(RADIUS-.25,36,21),
    new T.MeshLambertMaterial({color:0x5365a1,flatShading:true}))
  globe.position.y=-RADIUS
  scene.add(globe)
  const road=new Batch(),groves=new Batch()
  // Both ends of each trunk are buried in the knoll and the foliage.
  const trunk=new T.CylinderGeometry(.16,.21,1.6,4,1,true)
  for(let i=0;i<60;i++){
    const z=-i*2-1
    strip(road,0,0,z,12,2,i%2?0x5e5f9a:0x595a93)
    for(const s of [-1,1]){
      strip(road,8.5*s,0,z,5,2,i%2?0x53a4a3:0x5dac9f)
      strip(road,6*s,.04,z,.43,2,i%2?0xff866c:0xffedb0)
      strip(road,10.85*s,.035,z,.26,2,0xffc491)
      strip(road,1.25*s,.03,z,.10,1.18,0xffceae)
      const x=s*(12.2+rng()*6),k=.6+rng()*1.2
      groves.ball(0x415386,x,.05,z,1.6*k,.9*k,1.9*k)
      if(i%2){
        groves.add(trunk,0x173d77,x,.8,z,1,1,1)
        groves.cyl(i%3?0x17ae89:0xd45091,x,1.8,z,0,.88*k,2.4*k,5)
        groves.cyl(i%3?0x8bf8b0:0xffb0c9,x,2.8,z,0,.58*k,1.7*k,5)
      }
      if(i%3===1){
        groves.box(0x1a325f,s*10.8,.6,z,.3,1.2,.3)
        road.box(0xffdd8a,s*10.8,1.22,z,.42,.34,.42)
      }
    }
    if(i%3===1)arrow(road,0,.045,z,0x97faff)
    for(let j=0;j<4;j++)strip(road,(rng()-.5)*11,.03,z+rng(),.15+rng()*.33,.14,0x776ca9)
  }
  // The start arch doubles as the lap line. Three colour-coded splits.
  for(let i=0;i<4;i++){
    const z=-i*CIRCUIT/4,tint=[0xffca46,0x56fffb,0xff9cdc,0xb8fc56][i]
    for(const s of [-1,1]){
      groves.box(0x202a59,5.62*s,4,z,.48,8,.58)
      road.box(tint,5.62*s,4.07,z,.23,7.9,.68)
      road.ball(tint,5.62*s,8.34,z,.45)
      for(let k=0;k<3;k++)road.box(tint,s*5.62,1+k*.65,z,.72,.15,.84)
    }
    for(let q=0;q<20;q++){
      const x=(q-9.5)*.55
      for(let row=0;row<2;row++){
        const color=(q+row)%2?0x202353:i?tint:0xfff4dc
        const y=7.2+row*.51
        road.quad([x-.275,y,z],[x+.275,y,z],[x+.275,y+.51,z],[x-.275,y+.51,z],color)
        strip(road,x,.07,z+row*.55,.55,.55,color)
      }
      road.quad([x-.275,8.22,z],[x+.275,8.22,z],[x+.275,8.38,z],[x-.275,8.38,z],tint)
    }
  }
  scene.add(curved(road),curved(groves,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true})))
}

function platform(p,index){
  const b=new Batch(),{x,y,z,w,d,type}=p
  const ghost=type==='ghost',wall=type==='wall'
  const color=wall?0x803dea:ghost?0xbe8dff:type==='spring'?0xff8960:type==='ice'?0x99eaff:0x62dfb6
  const top=y+.035
  strip(b,x,top,z,w,d,color)
  if(y>0){
    // A single shell has no internal box ends or overlapping caps. Match
    // the edge samples of the top so the curvature cannot leave cracks.
    const bottom=ghost?top-.23:-.15
    const nx=Math.ceil(w/2),nz=Math.ceil(d/2)
    const purple=[0x513fc0,0x4939ab]
    const bands=wall?[[.37,...purple],[.55,0x2ad8ff],[top-.19,...purple],[top,color]]
      :[[top-.19,0x283876],[top,color]]
    if(ghost)strip(b,x,bottom,z,w,d,0x283876)
    for(const sign of [-1,1]){
      const side=x+sign*w/2,end=z+sign*d/2
      let low=bottom
      for(const [high,tint,alternate=tint] of bands){
        for(let i=0;i<nx;i++){
          const a=x-w/2+i*w/nx,c=a+w/nx
          b.quad([a,low,end],[c,low,end],[c,high,end],[a,high,end],tint)
        }
        for(let i=0;i<nz;i++){
          const a=z-d/2+i*d/nz,c=a+d/nz
          b.quad([side,low,a],[side,low,c],[side,high,c],[side,high,a],i%2?alternate:tint)
        }
        low=high
      }
      if(wall)for(let n=0;n<d;n+=3){
        const u=side+sign*.03,v=z-d/2+n+.5
        b.triangle([u,2.15,v-.4],[u,1.75,v+.35],[u,2.55,v+.35],0xadfaff)
      }
    }
  }
  if(type==='spring')for(let k=-1;k<2;k++)arrow(b,x,top+.03,z+k*.8,0xfff0bd)
  if(ghost)b.ball(0xebfaff,x,top+.35,z,.47,.78,.47)
  const mesh=curved(b,ghost?new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.58,side:T.DoubleSide}):paint)
  mesh.userData.index=index
  return mesh
}

export function buildOrbit(scene,camera,level){
  const rng=random(85)
  scene.add(new T.HemisphereLight(0xffe6ef,0xcab7ff,2.24))
  const sun=new T.DirectionalLight(0xffd49e,1.95)
  sun.position.set(-10,16,8)
  scene.add(sun)
  sky(scene,rng)
  planet(scene,rng)
  const pads=[],indices=[],blocks=new Batch()
  const hoop=new T.TorusGeometry(.73,.128,4,16)
  const amber=new T.MeshLambertMaterial({color:0xffc326,emissive:0x874710,flatShading:true})
  level.platforms.forEach((p,i)=>{
    if(p.type==='start'||p.type==='gate')return
    const block=platform(p,i)
    // Keep individual geometry for picking, submit opaque blocks in one draw.
    if(p.type==='ghost')scene.add(block)
    else{
      const attrs=block.geometry.attributes
      blocks.positions.push(...attrs.position.array)
      blocks.colors.push(...attrs.color.array)
    }
    pads.push(block)
    if(hasCoin(p))indices.push(i)
  })
  const ring=new T.Object3D(),rings=new T.InstancedMesh(hoop,amber,indices.length)
  rings.frustumCulled=false
  rings.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(blocks.mesh(paint),rings)
  const localFollow=chaseCamera(camera,level.platforms.filter(p=>p.type==='wall'))
  const q=new T.Quaternion(),center=new T.Vector3(),player=new T.Vector3()
  const wide=new T.Vector3(),look=new T.Euler(0,0,0,'YXZ')
  let overview=false,blend=0
  function follow(dt,p,yaw,angle,zoom){
    // Work in the tangent frame, then turn both camera and up axis by the
    // same quaternion. Never interpolate Euler angles across a pole.
    player.set(p.x,p.y,nearestZ(p.z,-CIRCUIT/2))
    localFollow(dt,{...p,z:player.z},yaw,angle+.27,zoom+.72)
    frame(q,p.x,p.z)
    project(center,p.x,p.y,p.z)
    camera.position.sub(player).applyQuaternion(q).add(center)
    camera.quaternion.premultiply(q)
    blend=T.MathUtils.damp(blend,overview?1:0,6,dt)
    if(blend>.001){
      q.multiply(rotation.setFromEuler(look.set(-1.98,yaw,0)))
      wide.set(0,0,Math.min(92,64/Math.min(1,camera.aspect*1.5))).applyQuaternion(q)
      wide.y-=RADIUS
      camera.position.lerp(wide,blend)
      camera.quaternion.slerp(q,blend)
    }
    camera.updateMatrixWorld()
  }
  const ray=new T.Raycaster(),uv=new T.Vector2(),hits=[]
  const ball=new T.Sphere(new T.Vector3(0,-RADIUS,0),RADIUS-.22),surface=new T.Vector3()
  const viewport=ringViewport(),sight=new T.Line3(),nearest=new T.Vector3()
  function pick(p,x,y,w,h,assist=0){
    const offsets=assist?[[0,0],[1,0],[-1,0],[0,1],[0,-1]]:[[0,0]]
    for(const [dx,dy] of offsets){
      ray.setFromCamera(uv.set(2*(x+assist*dx)/w-1,1-2*(y+assist*dy)/h),camera)
      hits.length=0
      ray.intersectObjects(pads,false,hits)
      const hit=hits[0]
      if(!hit||ray.ray.intersectSphere(ball,surface)&&surface.distanceTo(ray.ray.origin)<hit.distance)continue
      const point=unproject(hit.point,p.z)
      const i=hit.object.userData.index,b=level.platforms[i],z0=nearestZ(b.z,p.z)
      const target={i,x:T.MathUtils.clamp(point.x,b.x-b.w/2,b.x+b.w/2),y:Math.min(b.y,point.y),
        z:T.MathUtils.clamp(point.z,z0-b.d/2,z0+b.d/2)}
      return {point:target,valid:canAttach(p,level,target)}
    }
    return null
  }
  function update(time,camera,coins){
    let count=0
    viewport.update(camera)
    sight.start.copy(camera.position)
    for(const i of indices){
      if(coins.includes(i))continue
      const b=level.platforms[i]
      project(ring.position,b.x,b.y+1.22,b.z)
      if(!viewport.contains(ring.position))continue
      // Even with the widest camera, the other hemisphere is occluded.
      sight.end.copy(ring.position)
      sight.closestPointToPoint(ball.center,true,nearest)
      if(nearest.distanceToSquared(ball.center)<(ball.radius-.95)**2)continue
      frame(ring.quaternion,b.x,b.z).multiply(rotation.setFromAxisAngle(axisY,.54*sin(time*2+i)))
      ring.updateMatrix()
      rings.setMatrixAt(count++,ring.matrix)
    }
    rings.count=count
    rings.visible=!!count
    if(count)rings.instanceMatrix.needsUpdate=true
  }
  return {follow,update,pick,place,project,overview(value){overview=value}}
}
