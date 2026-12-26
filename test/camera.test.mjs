import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {chaseCamera} from '../public/chase.js'
import {levels} from '../public/levels.js'
import {training} from '../public/training.js'
import {createPlayer} from '../public/physics.js'

test('Fast flights widen the framing, respect manual zoom and cap sideways anticipation',()=>{
  const camera=new PerspectiveCamera()
  const follow=chaseCamera(camera,[])
  const p={...createPlayer(levels[0]),started:true}
  follow(5,p,0,0)
  const start=camera.position.z
  Object.assign(p,{grounded:false,gliding:true,vx:21})
  follow(.016,p,0,0)
  assert.ok(Math.abs(camera.position.z-start)<.3)
  follow(5,p,0,0)
  assert.ok(camera.position.z>start+1)
  assert.ok(camera.position.x>0&&camera.position.x<1.6)
  follow(5,p,0,0,-20)
  assert.ok(camera.position.z>2&&camera.position.z<start)
  follow(5,p,0,0,100)
  assert.ok(camera.position.z<12)
})

test('Close ledges behind the head cannot swallow the camera at speed',()=>{
  const camera=new PerspectiveCamera()
  const follow=chaseCamera(camera,[{x:0,y:2.5,z:2,w:4,d:2}])
  follow(5,{...createPlayer(levels[0]),started:true,vz:10},0,0)
  assert.ok(camera.position.z<1&&camera.position.y>2)
})

test('Training camera stays in the gym and pulls clear of tall walls and the ceiling',()=>{
  const camera=new PerspectiveCamera(60,1.5)
  const follow=chaseCamera(camera,training.platforms,training.bounds)
  const p={...createPlayer(training),started:true}
  for(const [x,y,z] of [[-.56,1.5,-15],[-15.6,0,-59.6],[23.6,13,9.6],[6.15,4,-31],[0,1,0]]){
    Object.assign(p,{x,y,z})
    for(let i=0;i<16;i++){
      follow(.05,p,i*Math.PI/8,i%2?.72:0)
      const pos=camera.position
      const {minX,maxX,minZ,maxZ,height}=training.bounds
      assert.ok(pos.x>minX&&pos.x<maxX&&pos.z>minZ&&pos.z<maxZ&&pos.y>0&&pos.y<height-1)
      for(const b of training.platforms)
        assert.ok(pos.y>b.y||Math.abs(pos.x-b.x)>b.w/2||Math.abs(pos.z-b.z)>b.d/2)
    }
  }
})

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
