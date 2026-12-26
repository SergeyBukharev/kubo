import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createPlayer} from '../public/physics.js'
import {training} from '../public/training.js'
import {chaseCamera} from '../public/chase.js'
import {createWebPicker} from '../public/web-pick.js'

const player=createPlayer(training)

test('Training casts from spawn hit the long wall and far platform at the exact cursor in both orientations',()=>{
  for(const [w,h] of [[390,844],[844,390],[1280,720]]){
    const camera=new PerspectiveCamera(57+Math.min(1,Math.max(0,1.28-w/h))*20,w/h,.075,190)
    chaseCamera(camera,training.platforms,training.bounds)(1,player,0,0)
    const pick=createWebPicker(camera,training,[])
    for(const [index,x,y,z,valid] of [[2,-1.1,3,-17,true],[3,1.5,1.5,-24,true],[5,6.6,4,-32,false]]){
      const v=new Vector3(x,y,z).project(camera)
      const px=(v.x+1)*w/2,py=(1-v.y)*h/2
      for(const tolerance of [0,16]){
        const hit=pick(player,px,py,w,h,tolerance)
        assert.equal(hit?.point.i,index)
        assert.equal(hit.valid,valid)
        assert.ok(new Vector3(x,y,z).distanceTo(hit.point)<1e-5)
      }
    }
  }
})

test('A blocked wall still occludes farther targets and a near miss can pick its edge on touch',()=>{
  const level={training:true,platforms:[
    {type:'floor',x:0,y:0,z:-10,w:40,d:40},
    {type:'deck',x:0,y:4,z:-18,w:3,d:1},
    {type:'wall',x:0,y:7,z:-8,w:4,d:1}
  ]}
  const camera=new PerspectiveCamera(57,1,.075,190)
  camera.position.set(0,3,0)
  camera.updateMatrixWorld()
  const pick=createWebPicker(camera,level,[])
  const p={...player,ground:0}
  const blocked=pick({...p,ground:2},200,200,400,400,16)
  assert.equal(blocked?.point.i,2)
  assert.equal(blocked.valid,false)
  const left=(new Vector3(-2,3,-7.5).project(camera).x+1)*200
  assert.equal(pick(p,left-5,200,400,400),null)
  const assisted=pick(p,left-5,200,400,400,10)
  assert.equal(assisted?.point.i,2)
  assert.ok(assisted.valid && Math.abs(assisted.point.x+2)<.01)
  assert.equal(pick(p,left-12,200,400,400,10),null)
  assert.equal(pick(p,200,390,400,400),null)
})
