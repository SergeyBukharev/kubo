import * as T from 'three'

export function localHour(date = new Date()){
  return date.getHours()+date.getMinutes()/60+date.getSeconds()/3600
}

export function previewMinutes(query){
  const value=query.get('preview')
  return /^\d{1,4}$/.test(value)&&Number(value)<1440?Number(value):null
}

// A stylised east-to-west arc in the direction of the course, based only on the
// device clock. No geolocation permission or network request is needed.
export function solarCycle(hour){
  const h=((hour%24)+24)%24
  const t=(h-6)*Math.PI/12
  const elevation=Math.sin(t)
  return {
    day:T.MathUtils.smoothstep(elevation,-.13,.34),
    twilight:1-T.MathUtils.smoothstep(Math.abs(elevation),.015,.43),
    sun:new T.Vector3(-.29*Math.cos(t),.106*elevation,-1).normalize(),
    moon:new T.Vector3(.248*Math.cos(t)+.038,-.107*elevation,-1).normalize()
  }
}

const themes=[
  [0x1984ef,0x5fc8ff,0xfff6cf,0xbeeaff],
  [0x5537bc,0xae99ff,0xffd4ed,0xccc9ff],
  [0xe15d90,0xffa46e,0xffecad,0xffcd96]
]
const night=[0x0d1647,0x394483,0x9173b0,0x555a9b]
const dusk=[0x624fa5,0xff9473,0xffde9b,0xffb187]
const dawn=[0x4777c3,0xffb897,0xfff2cf,0xffd6bd]
const vertexShader=`
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=vec4(position.xy,1.0,1.0);
}`

// A nine-tap separable Gaussian. Each off-centre fetch interpolates two neighbours.
// The distant peaks share the clouds' depth buffer, so foreground wisps
// can cross their slopes without softening the playable islands.
const blurFragment=`
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 stepUV;
void main(){
  vec4 value=texture2D(source,vUv)*0.227027027;
  vec2 a=stepUV*1.3846153846;
  vec2 b=stepUV*3.2307692308;
  value+=(texture2D(source,vUv-a)+texture2D(source,vUv+a))*0.3162162162;
  value+=(texture2D(source,vUv-b)+texture2D(source,vUv+b))*0.0702702703;
  gl_FragColor=value;
}`

function cloudLayer(renderer,clouds,editor,mountains){
  const layer=new T.Scene()
  const light=new T.HemisphereLight(0xffffff,0xc7d8ff,1.95)
  const sun=new T.DirectionalLight(0xfff8df,1.85)
  if(!editor)layer.fog=new T.FogExp2(0xbeeaff,.014)
  layer.add(clouds,light,sun)
  if(mountains)layer.add(mountains)
  const config={depthBuffer:true,generateMipmaps:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter}
  const target=new T.WebGLRenderTarget(1,1,config)
  const scratch=new T.WebGLRenderTarget(1,1,{...config,depthBuffer:false})
  const uniforms={source:{value:null},stepUV:{value:new T.Vector2()}}
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader,fragmentShader:blurFragment,uniforms,depthTest:false,depthWrite:false
  }))
  const pass=new T.Scene()
  plane.frustumCulled=false
  pass.add(plane)
  const viewport=new T.Vector2(),clear=new T.Color()
  const world=new T.Matrix4(),projection=new T.Matrix4()
  let lastX=-Infinity
  function setLight(key,fill,mist,day){
    light.color.copy(fill.color)
    light.groundColor.copy(fill.groundColor)
    light.intensity=fill.intensity
    sun.color.copy(key.color)
    sun.intensity=key.intensity
    sun.position.subVectors(key.position,key.target.position)
    if(layer.fog)layer.fog.color.copy(mist)
    if(clouds.material.emissive)clouds.material.emissive.copy(mist).multiplyScalar(.14+.13*day)
    else clouds.material.color.copy(mist).lerp(clear.set(0xffffff),.15+.75*day)
  }
  function draw(camera,changed){
    renderer.getDrawingBufferSize(viewport)
    const ratio=Math.min(.44,560/Math.max(1,viewport.x,viewport.y))
    const w=Math.max(2,Math.round(viewport.x*ratio)),h=Math.max(2,Math.round(viewport.y*ratio))
    if(target.width!==w||target.height!==h){
      target.setSize(w,h)
      scratch.setSize(w,h)
    }else if(!changed&&world.equals(camera.matrixWorld)&&projection.equals(camera.projectionMatrix)
        &&Math.abs(lastX-clouds.position.x)<.025)return
    world.copy(camera.matrixWorld)
    projection.copy(camera.projectionMatrix)
    lastX=clouds.position.x
    const original=renderer.getRenderTarget()
    const alpha=renderer.getClearAlpha()
    renderer.getClearColor(clear)
    renderer.setClearColor(0,0)
    renderer.setRenderTarget(target)
    renderer.render(layer,camera)
    uniforms.source.value=target.texture
    uniforms.stepUV.value.set(1/w,0)
    renderer.setRenderTarget(scratch)
    renderer.render(pass,camera)
    uniforms.source.value=scratch.texture
    uniforms.stepUV.value.set(0,1/h)
    renderer.setRenderTarget(target)
    renderer.render(pass,camera)
    renderer.setRenderTarget(original)
    renderer.setClearColor(clear,alpha)
  }
  return {draw,setLight,texture:target.texture}
}

const skyFragment=`
varying vec2 vUv;
uniform vec3 sky, air, low, mist, sunDir, moonDir;
uniform float day,twilight;
uniform vec2 spread,offset;
uniform mat3 basis;
uniform sampler2D cloudTex;

vec3 hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yxz+33.33);
  return fract((p3.xxy+p3.yxx)*p3.zyx);
}
float stars(vec3 r){
  vec2 uv=r.xz/(1.0+max(-.75,r.y))*44.;
  vec3 noise=hash(floor(uv));
  float distance=length(fract(uv)-.16-.68*noise.xy);
  float size=0.016+noise.z*.038;
  return smoothstep(.55,.97,noise.z)*(1.-smoothstep(0.,size,distance))*smoothstep(-.16,.02,r.y);
}

void main(){
  vec3 ray=normalize(basis*vec3((vUv*2.-1.)*spread+offset,-1.));
  float h=ray.y;
  vec3 c=mix(air,sky,smoothstep(-.06,.32,h));
  c=mix(c,mist,1.-smoothstep(-.39,.025,h));
  c=mix(c,low,.63*(1.-smoothstep(-.7,-.17,h)));
  float sunDistance=length(ray-sunDir);
  float moonDistance=length(ray-moonDir);
  float light=smoothstep(-.02,.019,sunDir.y);
  float dark=smoothstep(-.016,.018,moonDir.y);
  if(day<1.0)c+=stars(ray)*(1.-day)*vec3(1.,.96,.92);
  vec3 glow=mix(vec3(1.,.86,.50),vec3(1.,.36,.12),twilight);
  c+=light*glow*(.44*exp(-8.*sunDistance)+.57*exp(-25.*sunDistance));
  c=mix(c,vec3(1.,.97,.76),light*(1.-smoothstep(.040,.043,sunDistance)));
  c+=dark*vec3(.26,.45,.91)*.68*exp(-12.*moonDistance);
  float disc=1.-smoothstep(.033,.035,moonDistance);
  float shade=1.-smoothstep(.032,.034,length(ray-moonDir-vec3(.015,.013,0.)));
  c=mix(c,vec3(.87,.97,1.),dark*disc*(1.-.88*shade));
  vec4 cloud=texture2D(cloudTex,vUv);
  gl_FragColor=vec4(cloud.rgb+c*(1.-cloud.a),1.);
  #include <colorspace_fragment>
}`

export function createDaylight(scene,{renderer,clouds,mountains,editor=false}){
  const key=new T.DirectionalLight(0xfff0d4,2.1)
  const fill=new T.HemisphereLight(0xfff9f3,0xb3c5f8,2)
  if(!editor){
    scene.fog=new T.FogExp2(0xbeeaff,.017)
    key.castShadow=true
    Object.assign(key.shadow.camera,{left:-9,right:9,bottom:-9,top:9,near:.5,far:44})
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.mapSize.set(1024,1024)
    key.shadow.bias=-.0004
    key.shadow.normalBias=.024
    key.shadow.radius=2
  }
  const cloud=cloudLayer(renderer,clouds,editor,mountains)
  const colors=Array.from({length:4},()=>new T.Color())
  const [sky,air,low,mist]=colors
  const uniforms={
    sky:{value:sky},air:{value:air},low:{value:low},mist:{value:mist},
    sunDir:{value:new T.Vector3()},moonDir:{value:new T.Vector3()},
    day:{value:1},twilight:{value:0},spread:{value:new T.Vector2()},
    offset:{value:new T.Vector2()},basis:{value:new T.Matrix3()},cloudTex:{value:cloud.texture}
  }
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader,fragmentShader:skyFragment,uniforms,depthTest:true,depthWrite:false
  }))
  // Only shade uncovered pixels after opaque geometry has populated the depth buffer.
  quad.renderOrder=1000
  quad.frustumCulled=false
  scene.add(quad,key,key.target,fill)
  const tint=new T.Color(),direction=new T.Vector3(),tintDirection=new T.Vector3()
  const editorView=new T.Matrix4().makeRotationX(-.17)
  let lastHour,lastTheme,lastAspect,day=1
  function update(camera,hour,theme=0,target){
    const h=Number.isFinite(hour)?hour:localHour()
    const ortho=camera.isOrthographicCamera
    const aspect=ortho?(camera.right-camera.left)/(camera.top-camera.bottom):camera.aspect
    const changed=lastHour!==h||lastTheme!==theme||lastAspect!==aspect
    if(changed){
      lastHour=h
      lastTheme=theme
      lastAspect=aspect
      const cycle=solarCycle(h)
      const {twilight,sun,moon}=cycle
      day=cycle.day
      const palette=themes[theme]||themes[0]
      const edge=h<12?dawn:dusk
      for(const [i,color] of colors.entries()){
        color.set(night[i]).lerp(tint.set(palette[i]),day).lerp(tint.set(edge[i]),twilight*.91)
      }
      if(scene.fog)scene.fog.color.copy(mist)
      uniforms.day.value=day
      uniforms.twilight.value=twilight
      const arc=T.MathUtils.clamp(aspect*1.21,.51,1)
      uniforms.sunDir.value.set(sun.x*arc,sun.y,sun.z).normalize()
      uniforms.moonDir.value.set(moon.x*arc,moon.y,moon.z).normalize()
      fill.color.set(0xb2c6ff).lerp(tint.set(0xfff9f3),day).lerp(tint.set(0xffdecc),twilight*.45)
      fill.groundColor.set(0xb3a8f4).lerp(tint.set(0xb3c5f8),day)
      fill.intensity=1.82+.34*day
      key.color.set(0xafc6ff).lerp(tint.set(0xffeed0),day).lerp(tint.set(0xffac74),twilight*.75)
      key.intensity=1.27+.78*day
      direction.set(moon.x*2,Math.max(0,moon.y)*6,-.38)
        .lerp(tintDirection.set(sun.x*2,Math.max(0,sun.y)*7.7,-.38),day)
      direction.y+=.48
      direction.normalize().multiplyScalar(18)
    }
    const {x,y,z}=target||{x:0,y:0,z:0}
    key.target.position.set(Math.round(x),Math.round(y),Math.round(z))
    key.position.copy(key.target.position).add(direction)
    camera.updateMatrixWorld()
    uniforms.basis.value.setFromMatrix4(ortho?editorView:camera.matrixWorld)
    if(ortho){
      uniforms.spread.value.set(aspect*.53,.53)
      uniforms.offset.value.set(0,0)
    }else{
      // Invert the projected ray at z = -1, including the editor's view offset.
      const p=camera.projectionMatrix.elements
      uniforms.spread.value.set(1/p[0],1/p[5])
      uniforms.offset.value.set(p[8]/p[0],p[9]/p[5])
    }
    if(changed)cloud.setLight(key,fill,mist,day)
    cloud.draw(camera,changed)
  }
  return {update,get day(){return day}}
}
