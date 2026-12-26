import * as T from 'three'
import {paletteShader} from './retro.js'

const crossing=1600, duration=2400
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
  // Quantize the wave independently of the HUD and the game's base raster.
  // One moving tile covers three by three native pixels of the small target.
  vec2 tile=3.*viewport/vec2(textureSize(frame,0));
  vec2 pos=(floor(vUv*viewport/tile)+.5)*tile;
  vec2 p=pos-center;
  vec2 n=p-clamp(p,-core,core);
  float r=length(n);
  n/=max(r,.001);
  float d=r-corner;
  float phase=(d-front)/band;
  // Let the wide envelope emerge from the popup. Limit displacement so
  // widening the wave never stretches a whole platform across the screen.
  float ahead=1.-smoothstep(front,front+max(1.,front*.65),d);
  float pulse=energy*ahead*smoothstep(0.,8.,d)*(1.-smoothstep(0.,1.,abs(phase)));
  if(pulse<.01)return texture2D(frame,vUv).rgb;
  float shift=sin(phase*8.)*pulse*band*.061;
  vec2 offset=floor(n*shift/tile+.5)*tile;
  vec3 color=texture2D(frame,(pos-offset)/viewport).rgb;
  color=mix(texture2D(frame,vUv).rgb,color,smoothstep(.0,.28,pulse));
  float crest=floor(5.*(1.-smoothstep(0.,.19,abs(phase))))*.2;
  return mix(color,vec3(.82,1.,1.),pulse*crest*.23);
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
    uniforms.band.value=8*T.MathUtils.clamp(Math.min(canvas.width,canvas.height)*.13,44,96)
    // Time the crest independently of the width, then fade the trailing wave.
    reach=Math.hypot(Math.max(center.x,viewport.x-center.x)-core.x,
      Math.max(center.y,viewport.y-center.y)-core.y)-corner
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
      const elapsed=now-start
      uniforms.front.value=reach*elapsed/crossing
      uniforms.energy.value=T.MathUtils.smoothstep(elapsed,0,160)*(1-T.MathUtils.smoothstep(elapsed,crossing,duration))
    }
    renderer.render(pass,camera)
  }
  return {trigger,render,get active(){return start!==null}}
}
