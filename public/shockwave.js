import * as T from 'three'

const duration=760
const vertexShader=`
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`

const fragmentShader=`
varying vec2 vUv;
uniform sampler2D frame;
uniform vec2 viewport,center,core;
uniform float corner,front,band,energy;
void main(){
  // Distance and outward normal from the rounded popup in CSS pixels.
  vec2 p=vUv*viewport-center;
  vec2 n=p-clamp(p,-core,core);
  float r=length(n);
  n/=max(r,.001);
  float d=r-corner;
  float phase=(d-front)/band;
  float pulse=energy*smoothstep(0.,5.,d)*(1.-smoothstep(.0,1.,abs(phase)));
  float shift=sin(phase*5.2)*pulse*band*.27;
  // The framebuffer is already display encoded. A second sRGB conversion
  // here would brighten the entire scene, even outside the moving crest.
  vec4 color=texture2D(frame,vUv-n*shift/viewport);
  float crest=1.-smoothstep(0.,.19,abs(phase));
  color.rgb=mix(color.rgb,vec3(1.),pulse*crest*.18);
  gl_FragColor=color;
}`

export function createShockwave(renderer,motion=matchMedia('(prefers-reduced-motion: reduce)')){
  const pass=new T.Scene()
  const viewport=new T.Vector2(),center=new T.Vector2(),core=new T.Vector2()
  const uniforms={
    viewport:{value:viewport},center:{value:center},core:{value:core},frame:{value:null},
    corner:{value:0},front:{value:0},band:{value:0},energy:{value:0}
  }
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false
  }))
  quad.frustumCulled=false
  pass.add(quad)
  let start=null,reach=0
  function trigger(popup){
    if(motion.matches)return
    const box=popup.getBoundingClientRect?.()??popup
    const canvas=renderer.domElement.getBoundingClientRect()
    if(!box.width||!box.height||!canvas.width||!canvas.height)return
    const w=box.width/2,h=box.height/2
    const radius=popup.nodeType===1?parseFloat(getComputedStyle(popup).borderTopLeftRadius):h
    const corner=Math.min(w,h,radius)
    viewport.set(canvas.width,canvas.height)
    center.set(box.left-canvas.left+w,canvas.height-(box.top-canvas.top+h))
    core.set(w-corner,h-corner)
    uniforms.corner.value=corner
    const band=uniforms.band.value=T.MathUtils.clamp(Math.min(canvas.width,canvas.height)*.13,44,96)
    // Pass the farthest corner with the trailing edge, even in portrait mode.
    reach=Math.hypot(Math.max(center.x,viewport.x-center.x)-core.x,
      Math.max(center.y,viewport.y-center.y)-core.y)-corner+band
    start=performance.now()
  }
  function render(scene,camera){
    renderer.render(scene,camera)
    if(start===null)return
    const progress=(performance.now()-start)/duration
    const frame=uniforms.frame
    if(progress>=1||motion.matches){
      start=null
      frame.value?.dispose()
      frame.value=null
      return
    }
    const {width,height}=renderer.domElement
    if(frame.value?.image.width!==width||frame.value.image.height!==height){
      frame.value?.dispose()
      frame.value=new T.FramebufferTexture(width,height)
      frame.value.minFilter=frame.value.magFilter=T.LinearFilter
    }
    uniforms.front.value=reach*progress*(1.35-.35*progress)
    uniforms.energy.value=1-.43*progress
    renderer.copyFramebufferToTexture(frame.value)
    renderer.render(pass,camera)
  }
  return {trigger,render,get active(){return start!==null}}
}
