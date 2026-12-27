import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,Vector3} from 'three'
import {createRunner} from '../public/runner.js'
import {createStrands} from '../public/web-strands.js'
import {project,frame} from '../public/orbit-world.js'

const position=new Vector3(0,0,0)
const anchor={x:0,y:1.1,z:-8}
const state={x:0,y:0,z:0,grounded:false,webTarget:1,webPoint:anchor,webLength:8}
function edge(mesh,index,tip=0){
  const matrix=new Matrix4()
  mesh.getMatrixAt(index,matrix)
  return new Vector3(0,0,tip).applyMatrix4(matrix)
}

test('Both strands droop, tighten and disconnect in one reusable draw',()=>{
  const runner=createRunner(0,'spider'),scene=new Group()
  runner.animate(.2,state)
  const web=createStrands(runner)
  scene.add(web.mesh)
  const mesh=web.mesh
  web.update(position,state,anchor,0)
  assert.ok(edge(mesh,0,1).z>-4,'the shot starts at the hands')
  web.update(position,state,anchor,.12)
  assert.equal(mesh.count,2)
  for(const side of [0,1]){
    assert.ok(edge(mesh,side).distanceTo(runner.webHand(new Vector3(),side))<1e-5)
    assert.ok(edge(mesh,side,1).distanceTo(anchor)<1e-5)
  }
  web.update(position,{...state,webLength:9},anchor,.16)
  assert.ok(mesh.count>2)
  assert.ok(edge(mesh,mesh.count/4).y<0)
  assert.ok(edge(mesh,mesh.count-1,1).distanceTo(anchor)<1e-5)
  web.update(position,state,null,.34)
  assert.equal(mesh.visible,false)
  web.update(position,state,new Vector3(0,1,-11),.41,.055)
  assert.equal(mesh.count,2)
  assert.ok(Math.abs(edge(mesh,0,1).z+5.8)<.4,'a miss retracts without locking')
  web.dispose()
  assert.equal(mesh.parent,null)
  runner.dispose()
})

test('On the far hemisphere loose silk sags toward the planet, still touching the anchor',()=>{
  const runner=createRunner(0,'spider')
  const p={...state,z:-60,webLength:10},point={...anchor,z:-68}
  project(runner.root.position,0,0,p.z)
  frame(runner.root.quaternion,0,p.z)
  const web=createStrands(runner,{project},true)
  web.update(p,p,point,0)
  const half=project(new Vector3(),0,1.1,-64)
  assert.ok(edge(web.mesh,web.mesh.count/4).y>half.y+1)
  assert.ok(edge(web.mesh,web.mesh.count-1,1).distanceTo(project(half,0,1.1,-68))<1e-5)
  web.dispose()
  runner.dispose()
})

test('Spider leans into the loaded web in local space and recovers after release',()=>{
  const runner=createRunner(0,'spider'),hip=runner.root.children[0].skeleton.bones[0]
  for(const [x,yaw,direction] of [[8,0,-1],[-8,0,1],[8,Math.PI,1]]){
    runner.animate(.4,{...state,yaw,webPoint:{x,y:1.1,z:0}})
    assert.ok(hip.rotation.z*direction>.19)
  }
  runner.animate(.45,{...state,webTarget:-1,webPoint:null})
  assert.ok(Math.abs(hip.rotation.z)<.01)
  runner.dispose()
})
