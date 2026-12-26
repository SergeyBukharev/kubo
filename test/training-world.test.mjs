import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {training} from '../public/training.js'
import {buildTrainingWorld} from '../public/training-world.js'

test('The training hall matches the collision layout and batches its paint and structure',()=>{
  const scene=new Scene()
  const update=buildTrainingWorld(scene,training)
  const {minX,minZ,maxX,maxZ,height}=training.bounds
  const camera=new PerspectiveCamera()
  update(1,camera,[],training.platforms[0])
  scene.updateMatrixWorld(true)
  const meshes=scene.children.filter(m=>m.isMesh)
  assert.ok(meshes.length>0&&meshes.length<=6)
  for(const mesh of meshes)assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
  const ray=new Raycaster()
  function distance(x,y,z,dx,dy,dz){
    ray.set(new Vector3(x,y,z),new Vector3(dx,dy,dz))
    return ray.intersectObjects(meshes,false)[0]?.distance
  }
  for(const {x,y,z,type} of training.platforms){
    if(type==='floor')continue
    assert.ok(Math.abs(distance(x,y+.5,z,0,-1,0)-.5)<.08,'Wrong height for '+[type,x,y,z])
  }
  assert.ok(Math.abs(distance(0,3,-6,-1,0,0)-1.1)<.08)
  assert.ok(Math.abs(distance(0,1,-14,0,-1,0)-1)<.02)
  for(const [x,z,dx,dz] of [[minX+1,0,-1,0],[maxX-1,0,1,0],[0,maxZ-1,0,1],[0,minZ+1,0,-1]]){
    assert.ok(Math.abs(distance(x,4.2,z,dx,0,dz)-1)<.1)
  }
  assert.ok(Math.abs(distance(0,height-2,0,0,1,0)-2)<1)
})
