import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {chaseCamera} from '../public/chase.js'
import {levels} from '../public/levels.js'
import {createPlayer} from '../public/physics.js'

test('Camera holds the horizon at takeoff and leads in the direction of travel',()=>{
  const p=createPlayer(levels[0])
  const camera=new PerspectiveCamera()
  const follow=chaseCamera(camera,levels[0].platforms)
  p.started=true
  follow(12,p,0,0)
  const y=camera.position.y
  Object.assign(p,{grounded:false,y:.4})
  follow(1/60,p,0,0)
  assert.equal(camera.position.y,y)
  Object.assign(p,{started:true,vx:7})
  for(let i=0;i<60;i++)follow(1/60,p,0,0)
  assert.ok(camera.position.x>.4&&camera.position.x<1)
})

test('A raised island behind the runner pushes the camera forward, then it eases out',()=>{
  const camera=new PerspectiveCamera()
  const follow=chaseCamera(camera,[{x:0,y:4,z:4,w:6,d:2}])
  const p=createPlayer(levels[0])
  follow(.016,p,0,0)
  assert.ok(camera.position.z<3)
  follow(.016,p,Math.PI,0)
  assert.ok(camera.position.z>-4)
  for(let i=0;i<50;i++)follow(.016,p,Math.PI,0)
  assert.ok(camera.position.z< -5.5)
})
