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

// Zenith, horizon, valley and mist. Keep some local colour in the shadows
// even after the sun has set, especially on the snowy course.
const themes=[
  {day:[0x629ce4,0xbbe4f5,0xffe9b9,0xffd6ce],night:[0x211c53,0x474582,0xb67f98,0x79689d]},
  {day:[0x8274cd,0xe1c3f6,0xffe1c8,0xffc4d3],night:[0x1b1c55,0x3d4b94,0x997ec0,0x686caa]},
  {day:[0xd17c9c,0xffbe83,0xffdfaa,0xffbf9b],night:[0x2e1d53,0x684379,0xd28577,0x91618a]}
]
const dusk=[0x614f9f,0xff9981,0xffdeb1,0xfdaab1]
const dawn=[0x747fca,0xffb7aa,0xffefd2,0xffcec0]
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

function cloudLayer(renderer,clouds,editor,mountains,selectClouds){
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
    if(clouds.material.emissive){
      clouds.material.color.set(0x9782bf).lerp(clear.set(0xffebf5),day)
      clouds.material.emissive.copy(mist).multiplyScalar(.12+.09*day)
    }else clouds.material.color.copy(mist).lerp(clear.set(0xffffff),.15+.75*day)
  }
  function draw(camera,changed){
    renderer.getDrawingBufferSize(viewport)
    const ratio=Math.min(1,480/Math.max(1,viewport.x,viewport.y))
    const w=Math.max(2,Math.round(viewport.x*ratio)),h=Math.max(2,Math.round(viewport.y*ratio))
    if(target.width!==w||target.height!==h){
      target.setSize(w,h)
      scratch.setSize(w,h)
    }else if(!changed&&world.equals(camera.matrixWorld)&&projection.equals(camera.projectionMatrix)
        &&Math.abs(lastX-clouds.position.x)<.025)return
    world.copy(camera.matrixWorld)
    projection.copy(camera.projectionMatrix)
    lastX=clouds.position.x
    selectClouds?.(camera)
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
  vec3 c=mix(air,sky,smoothstep(-.015,.29,h));
  c=mix(c,mist,1.-smoothstep(-.31,.055,h));
  c=mix(c,low,.63*(1.-smoothstep(-.7,-.17,h)));
  float sunDistance=length(ray-sunDir);
  float moonDistance=length(ray-moonDir);
  float light=smoothstep(-.02,.019,sunDir.y);
  float dark=smoothstep(-.016,.018,moonDir.y);
  if(day<1.0)c+=stars(ray)*(1.-day)*vec3(1.,.85,.64);
  vec3 glow=mix(vec3(1.,.61,.23),vec3(1.,.36,.12),twilight);
  c+=light*glow*(.55*exp(-6.*sunDistance)+.58*exp(-24.*sunDistance));
  c=mix(c,vec3(1.,.98,.74),light*(1.-smoothstep(.047,.050,sunDistance)));
  c+=dark*vec3(.47,.45,.93)*.6*exp(-10.*moonDistance);
  float disc=1.-smoothstep(.033,.035,moonDistance);
  float shade=1.-smoothstep(.032,.034,length(ray-moonDir-vec3(.015,.013,0.)));
  c=mix(c,vec3(.87,.97,1.),dark*disc*(1.-.88*shade));
  vec4 cloud=texture2D(cloudTex,vUv);
  gl_FragColor=vec4(cloud.rgb+c*(1.-cloud.a),1.);
  #include <colorspace_fragment>
}`

export function createDaylight(scene,{renderer,clouds,mountains,selectClouds,editor=false}){
  const key=new T.DirectionalLight(0xfff0d4,2.1)
  const fill=new T.HemisphereLight(0xfff9f3,0xb3c5f8,2)
  if(!editor){
    scene.fog=new T.FogExp2(0xbeeaff,.017)
  }
  const cloud=cloudLayer(renderer,clouds,editor,mountains,selectClouds)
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
        color.set(palette.night[i]).lerp(tint.set(palette.day[i]),day).lerp(tint.set(edge[i]),twilight*.78)
      }
      if(scene.fog)scene.fog.color.copy(mist)
      uniforms.day.value=day
      uniforms.twilight.value=twilight
      const arc=T.MathUtils.clamp(aspect*1.21,.51,1)
      uniforms.sunDir.value.set(sun.x*arc,sun.y,sun.z).normalize()
      uniforms.moonDir.value.set(moon.x*arc,moon.y,moon.z).normalize()
      fill.color.set(0xc4c4ff).lerp(tint.set(0xfff3f1),day).lerp(tint.set(0xffdecc),twilight*.45)
      fill.groundColor.set(0xdfafce).lerp(tint.set(0xe1c1e3),day)
      fill.intensity=1.94+.14*day
      key.color.set(0xffddbc).lerp(tint.set(0xffdfac),day).lerp(tint.set(0xffad74),twilight*.75)
      key.intensity=1.05+.95*day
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
