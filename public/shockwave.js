import * as T from 'three'
import {paletteShader} from './retro.js'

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
${paletteShader}
vec3 sampleWave(){
  if(front<0.)return texture2D(frame,vUv).rgb;
  // Distance and outward normal from the rounded popup in CSS pixels.
  vec2 p=vUv*viewport-center;
  vec2 n=p-clamp(p,-core,core);
  float r=length(n);
  n/=max(r,.001);
  float d=r-corner;
  float phase=(d-front)/band;
  float pulse=energy*smoothstep(0.,5.,d)*(1.-smoothstep(.0,1.,abs(phase)));
  float shift=sin(phase*5.2)*pulse*band*.27;
  vec3 color=texture2D(frame,vUv-n*shift/viewport).rgb;
  float crest=1.-smoothstep(0.,.19,abs(phase));
  return mix(color,vec3(1.),pulse*crest*.18);
}
void main(){
  vec3 color=sRGBTransferOETF(vec4(sampleWave(),1.)).rgb;
  gl_FragColor=vec4(rgb555(color),1.);
}`

export function createShockwave(renderer,motion=matchMedia('(prefers-reduced-motion: reduce)')){
  const pass=new T.Scene()
  // Draw straight into one small target. Both the wave and the colour
  // conversion sample it in the same pass, even while the camera moves.
  const target=new T.WebGLRenderTarget(1,1,{
    colorSpace:T.SRGBColorSpace,generateMipmaps:false,
    magFilter:T.NearestFilter,minFilter:T.NearestFilter
  })
  const viewport=new T.Vector2(),center=new T.Vector2(),core=new T.Vector2()
  const uniforms={
    viewport:{value:viewport},center:{value:center},core:{value:core},frame:{value:target.texture},
    corner:{value:0},front:{value:-1},band:{value:1},energy:{value:0},grainFrame:{value:0}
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
    const {width,height}=renderer.domElement
    target.setSize(width,height)
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    const now=performance.now()
    uniforms.grainFrame.value=motion.matches?0:Math.floor(now/100)%64
    if(start!==null&&(now-start>=duration||motion.matches))start=null
    if(start===null)uniforms.front.value=-1
    else{
      const progress=(now-start)/duration
      uniforms.front.value=reach*progress*(1.35-.35*progress)
      uniforms.energy.value=1-.43*progress
    }
    renderer.render(pass,camera)
  }
  return {trigger,render,get active(){return start!==null}}
}
