import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {platformMesh} from '../public/world.js'
import {createWebPicker} from '../public/web-pick.js'

const pad={type:'normal',x:0,y:0,z:-7,w:4,d:4}
const ghost={...pad,x:4.5,type:'ghost'}
const player={x:0,y:0,z:0,ground:-1}

function setup(platforms,position=[0,4,5],w=844,h=390){
  const camera=new PerspectiveCamera(57,w/h,.075,190)
  camera.position.set(...position)
  camera.lookAt(0,0,-7)
  camera.updateMatrixWorld()
  const meshes=platforms.map(p=>platformMesh(p))
  const pick=createWebPicker(camera,{platforms},meshes)
  return {
    pixel(x,y,z){
      const ndc=new Vector3(x,y,z).project(camera)
      return [(ndc.x+1)*w/2,(1-ndc.y)*h/2]
    },
    shot:(x,y,assist=0,p=player)=>pick(p,x,y,w,h,assist)
  }
}

test('The cursor selects distinct exact coordinates on a single island in both orientations',()=>{
  for(const [w,h] of [[390,844],[844,390]]){
    const {pixel,shot}=setup([pad],[0,4,5],w,h)
    for(const x of [-1.1,.75]){
      const {point,valid}=shot(...pixel(x,0,-6.3))
      assert.ok(valid)
      assert.equal(point.i,0)
      assert.ok(Math.hypot(point.x-x,point.y,point.z+6.3)<1e-5)
    }
  }
})

test('Ray hits the island wall, underside and raised ghost crystal in world space',()=>{
  const front=setup([pad],[0,-.1,5])
  const side=front.shot(...front.pixel(.5,-.1,-5))
  assert.ok(side.valid&&Math.abs(side.point.z+5)<.02&&side.point.y<0)
  const below=setup([pad],[0,-6,-7])
  const underside=below.shot(...below.pixel(0,-1.51,-7))
  assert.ok(underside.valid&&underside.point.y<-1.5)
  const {pixel,shot}=setup([pad,ghost])
  const crystal=shot(...pixel(ghost.x,.5,ghost.z))
  assert.equal(crystal.point.i,1)
  assert.ok(crystal.valid&&crystal.point.y>.3)
})

test('A nearer platform occludes the farther one, even when it cannot be used',()=>{
  const {pixel,shot}=setup([pad,{...pad,y:2}],[0,10,-7])
  const xy=pixel(0,0,-7)
  const blocked=shot(...xy,16,{...player,ground:1})
  assert.equal(blocked.point.i,1)
  assert.equal(blocked.valid,false)
  assert.equal(shot(...xy,0,{...player,z:16}).valid,true)
  assert.equal(shot(...xy,0,{...player,z:26}).valid,false)
})

test('Touch assists a near miss at the edge without snapping a direct hit or selecting a distant pad',()=>{
  const {pixel,shot}=setup([pad,ghost],[0,10,-7])
  const [x,y]=pixel(2,0,-7)
  assert.equal(shot(x+4,y),null)
  const assisted=shot(x+4,y,14)
  assert.ok(assisted.valid&&assisted.point.i===0&&assisted.point.x>1.5)
  const precise=pixel(1.8,0,-7)
  assert.deepEqual(shot(...precise,14),shot(...precise))
  assert.equal(shot(x+16,y,10).point.i,1)
  assert.equal(shot(...pixel(-2.5,0,-7),10),null)
  assert.equal(shot(x+4,y,14,{...player,z:26}),null)
})

test('The nearest edge wins in a narrow gap even when another island is to the right',()=>{
  const {pixel,shot}=setup([pad,ghost],[0,10,-7])
  const [x,y]=pixel(2,0,-7)
  assert.equal(shot(x+7,y,18).point.i,0)
  assert.equal(shot(x+7,y,7.1).point.i,0)
  assert.equal(shot(x+10,y,18).point.i,1)
})

test('Aiming through a flag does not hook its fabric, and the spring surface can be picked',()=>{
  const {pixel,shot}=setup([{...pad,type:'check'}],[0,2,5])
  assert.equal(shot(...pixel(-1.1,2.4,pad.z-.88)),null)
  const top=setup([{...pad,type:'spring'}],[0,8,-7])
  const hit=top.shot(...top.pixel(0,0,pad.z))
  assert.ok(hit.valid&&hit.point.y>.18)
})
