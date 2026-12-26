import * as T from 'three'

// The overview needs a finer grid to pick small islands on a long course.
export function rasterSize(w,h,overview=false){
  const scale=Math.min(1,(overview?360:192)/Math.min(w,h),(overview?864:432)/Math.max(w,h))
  return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))]
}

export function createRetroView(canvas){
  const scene=new T.Scene()
  const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false})
  const grid=new T.Vector2()
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  canvas.style.imageRendering='pixelated'
  function fitRaster(overview=false){
    const [w,h]=rasterSize(canvas.clientWidth,canvas.clientHeight,overview)
    if(grid.x===w&&grid.y===h)return
    grid.set(w,h)
    renderer.setSize(w,h,false)
  }

  // Snap scenery after projection. Keep faces, editor guides and hit tests
  // stable, even when the player is only a few dozen pixels tall.
  function compile(shader){
    shader.uniforms.raster={value:grid}
    shader.vertexShader='uniform vec2 raster;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      if(isPerspectiveMatrix(projectionMatrix) && gl_Position.w>0.0){
        vec2 pixel=(gl_Position.xy/gl_Position.w+1.0)*raster*0.5;
        gl_Position.xy+=(floor(pixel+0.5)-pixel)*2.0*gl_Position.w/raster;
      }
      #ifdef USE_MAP
        vMapUv*=1.0+0.09*gl_Position.w;
      #endif
    `)
    // Blend toward affine UV interpolation without stretching the entire
    // landing surface when an island intersects the near plane.
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      T.ShaderChunk.map_fragment.replace('map, vMapUv','map, vMapUv/(1.0+0.09/gl_FragCoord.w)'))
  }
  scene.addEventListener('childadded',({child})=>child.traverse(object=>{
    if(object.material?.isMeshLambertMaterial&&!object.isSkinnedMesh&&!motion.matches)object.material.onBeforeCompile=compile
  }))
  fitRaster()
  return {scene,renderer,fitRaster}
}

// Signed 4x4 offsets in screen space, applied before the RGB555 truncation.
export const paletteShader=`
uniform float grainFrame;
const mat4 bias=mat4(
  -4., 0.,-3., 1.,
   2.,-2., 3.,-1.,
  -3., 1.,-4., 0.,
   3.,-1., 2.,-2.);
float grain(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z)-.5;
}
vec3 rgb555(vec3 rgb){
  vec2 p=floor(gl_FragCoord.xy);
  ivec2 cell=ivec2(mod(p,4.));
  float d=bias[3-cell.y][cell.x];
  float grit=grain(p)*11.+grain(p+vec2(grainFrame,11.))*4.;
  vec3 code=clamp(rgb*255.+d*1.6+grit,0.,255.);
  return floor(code/8.)/31.;
}`
