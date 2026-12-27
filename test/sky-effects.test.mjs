import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {levels} from '../public/levels.js'
import {buildWorld} from '../public/world.js'
import {createDaylight} from '../public/daylight.js'
import {createShockwave} from '../public/shockwave.js'
import {rasterSize} from '../public/retro.js'

function recorder(){
  const draws=[],copies=[],targets=[]
  return {
    draws,copies,targets,
    domElement:{width:640,height:1280,getBoundingClientRect:()=>({left:20,top:30,width:320,height:640})},
    getDrawingBufferSize(size){return size.set(this.domElement.width,this.domElement.height)},
    getRenderTarget(){return null},setRenderTarget(target){targets.push(target)},
    getClearColor(){},getClearAlpha(){return 1},setClearColor(){},
    render(scene){draws.push(scene)},
    copyFramebufferToTexture(frame){copies.push(frame)}
  }
}

test('clouds occlude mountains in the same depth pass and drift independently',()=>{
  const renderer=recorder(),camera=new T.OrthographicCamera(-500,500,500,-500,.1,1400)
  camera.position.z=500
  const world=buildWorld(new T.Scene(),levels[0],renderer,12)
  world(0,camera,[])
  const landscape=renderer.draws[0].children.filter(node=>node.isMesh)
  assert.equal(landscape.length,2)
  assert.ok(landscape.every(m=>m.material.depthTest&&m.material.depthWrite))
  world(20,camera,[])
  const moving=landscape.filter(mesh=>mesh.position.x!==0)
  assert.equal(moving.length,1)
  const [clouds]=moving
  const range=landscape.find(mesh=>mesh!==clouds).geometry
  range.computeBoundingBox()
  const inverse=Array.from({length:clouds.count},(_,i)=>{
    const matrix=new T.Matrix4()
    clouds.getMatrixAt(i,matrix)
    return matrix.invert()
  })
  // Check the whole base rim at both extremes of the wind. Leave margin
  // inside each octahedron, whose faces have constant Manhattan distance.
  const vertices=range.attributes.position,point=new T.Vector3(),local=new T.Vector3()
  for(const drift of [-3,3]){
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i)
      if(point.y!==range.boundingBox.min.y)continue
      point.x-=drift
      assert.ok(inverse.some(m=>local.copy(point).applyMatrix4(m).manhattanLength()<1.06))
    }
  }
})

test('cloud instances follow the camera and reappear in a full overview',()=>{
  const renderer=recorder(),camera=new T.PerspectiveCamera(60,.5,.1,250)
  camera.position.set(0,4,6)
  const world=buildWorld(new T.Scene(),levels[0],renderer,12)
  world(0,camera,[])
  const bank=renderer.draws[0].children.find(m=>m.isInstancedMesh)
  const total=bank.instanceMatrix.count
  assert.ok(bank.count>10&&bank.count<total*.65)
  const visible=bank.count
  camera.rotation.y=Math.PI
  world(0,camera,[])
  assert.ok(bank.count<visible)
  const wide=new T.OrthographicCamera(-500,500,500,-500,.1,1400)
  wide.position.z=500
  world(0,wide,[])
  assert.equal(bank.count,total)
  assert.equal(bank.geometry.attributes.position.count/3,8)
})

test('sky follows an off-centre perspective camera in the editor',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.1,200)
  const sky=createDaylight(scene,{renderer:recorder(),clouds:new T.Mesh(),editor:true})
  camera.setViewOffset(900,600,0,100,700,500)
  camera.rotation.y=.6
  sky.update(camera,12)
  const uniforms=scene.children.find(child=>child.isMesh).material.uniforms
  const ray=new T.Vector3(0,0,-1).unproject(camera).normalize()
  const {x,y}=uniforms.offset.value
  const sample=new T.Vector3(x,y,-1).applyMatrix3(uniforms.basis.value).normalize()
  assert.ok(sample.distanceTo(ray)<1e-6)
})

test('Rings share one draw and picking them up or restarting updates the batch',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const world=buildWorld(scene,levels[0],recorder(),12)
  const batch=scene.children.find(mesh=>mesh.name==='rings'&&mesh.isInstancedMesh)
  assert.ok(batch)
  assert.ok(batch.geometry.attributes.position.count/3<=100)
  for(const [coins,n] of [[[],6],[[1,2],4],[[1,2,4,5,8,9],0],[[],6]]){
    world(0,camera,coins)
    assert.equal(batch.count,n)
  }
})

test('The coarser game raster follows the aspect ratio, including portrait and wide phones',()=>{
  assert.deepEqual(rasterSize(1280,960),[171,128])
  assert.deepEqual(rasterSize(1280,720),[228,128])
  assert.deepEqual(rasterSize(390,844),[128,277])
  assert.deepEqual(rasterSize(2400,900),[288,108])
  assert.deepEqual(rasterSize(0,0),[1,1])
})

test('The editor overview keeps its finer grid even on wide screens',()=>{
  assert.deepEqual(rasterSize(1280,720,true),[640,360])
  assert.deepEqual(rasterSize(2400,900,true),[864,324])
})

test('One filterable target handles the palette and wave without a framebuffer copy',t=>{
  const renderer=recorder(),scene=new T.Scene(),camera=new T.Camera()
  let time=50
  t.mock.method(performance,'now',()=>time)
  const motion={matches:false}
  const wave=createShockwave(renderer,motion)
  const popup={left:100,top:200,width:160,height:40}
  wave.render(scene,camera)
  assert.equal(renderer.copies.length,0)
  const buffer=renderer.targets[0]
  assert.equal(buffer.samples,0)
  assert.equal(buffer.texture.magFilter,T.LinearFilter)
  assert.equal(buffer.texture.minFilter,T.LinearFilter)
  assert.equal(renderer.targets[1],null)
  assert.equal(renderer.draws[0],scene)
  wave.trigger(popup)
  wave.render(scene,camera)
  const u=renderer.draws.at(-1).children[0].material.uniforms
  assert.deepEqual(u.center.value.toArray(),[160,450])
  assert.deepEqual(u.viewport.value.toArray(),[320,640])
  assert.equal(u.front.value,0)
  assert.equal(u.frame.value,buffer.texture)
  assert.equal(buffer.width,640)
  assert.equal(u.band.value,44*8)
  const far=Math.hypot(160-60,450)-20
  time+=760
  wave.render(scene,camera)
  assert.ok(u.front.value>0&&u.front.value<far*.6)
  time+=850
  wave.render(scene,camera)
  assert.ok(u.front.value>far*.5&&u.front.value<far*.7)
  time+=1200
  wave.render(scene,camera)
  assert.ok(u.front.value>=far)
  time+=1300
  wave.render(scene,camera)
  assert.equal(u.front.value,-1)
  assert.equal(wave.active,false)
  for(const size of [500,1080]){
    renderer.domElement.getBoundingClientRect=()=>({left:0,top:0,width:size*1.8,height:size})
    wave.trigger(popup)
    assert.equal(u.band.value,8*Math.min(96,size*.13))
  }
  motion.matches=true
  renderer.domElement.width=320
  wave.trigger(popup)
  wave.render(scene,camera)
  assert.equal(renderer.copies.length,0)
  assert.equal(renderer.draws.at(-2),scene)
  assert.equal(renderer.targets.at(-2),buffer)
  assert.equal(buffer.width,320)
  assert.equal(u.front.value,-1)
})
