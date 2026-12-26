import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {chaseCamera} from '../public/chase.js'
import {levels} from '../public/levels.js'
import {createPlayer} from '../public/physics.js'

test('Ghost anchors never obstruct the chase camera',()=>{
  const camera=new PerspectiveCamera()
  chaseCamera(camera,[{x:0,y:4,z:4,w:6,d:2,type:'ghost'}])(.016,createPlayer(levels[0]),0,0)
  assert.ok(camera.position.z>5.5)
})

test('The view tilts down during a fall at any frame rate and resets on respawn',()=>{
  function drop(rate) {
    const camera=new PerspectiveCamera()
    const follow=chaseCamera(camera,[])
    const p={...createPlayer(levels[0]),started:true}
    follow(10,p,.5,0)
    const pitch=camera.rotation.x
    Object.assign(p,{grounded:false,vy:-11})
    for(let i=0;i<rate/2;i++)follow(1/rate,p,.5,0)
    assert.equal(camera.rotation.y,.5)
    const angle=pitch-camera.rotation.x
    assert.ok(angle>.05&&angle<.13)
    follow(1/rate,{...p,grounded:true,vy:0,falls:1},.5,0)
    assert.ok(Math.abs(camera.rotation.x-pitch)<1e-6)
    return angle
  }
  assert.ok(Math.abs(drop(30)-drop(120))<1e-6)
})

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
