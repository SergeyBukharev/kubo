import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createPlayer,stepPlayer,TICK,canAttach,respawn,resetPlayer} from '../public/physics.js'
import {orbit,CIRCUIT,orbitPad} from '../public/orbit.js'
import {playableLevel} from '../public/levels.js'
import {Vector3,Quaternion,PerspectiveCamera,Scene} from 'three'
import {project,frame,unproject,buildOrbit} from '../public/orbit-world.js'

test('Orbit skips hidden rings and keeps the initial scenery below 22k triangles',()=>{
  const camera=new PerspectiveCamera(57,1.55,.075,190),scene=new Scene()
  const view=buildOrbit(scene,camera,orbit),p=createPlayer(orbit)
  view.follow(1,p,0,0,0)
  view.update(0,camera,[],p)
  const rings=scene.children.find(m=>m.isInstancedMesh)
  assert.ok(rings.count>0&&rings.count<14)
  const initial=rings.count
  const triangles=scene.children.filter(m=>m.isMesh).reduce((sum,m)=>
    sum+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*m.count,0)
  assert.ok(triangles<22000,String(triangles))
  view.update(0,camera,[4],p)
  assert.equal(rings.count,initial-1)
  view.follow(1,{...p,z:-CIRCUIT},0,0,0)
  view.update(0,camera,[],p)
  assert.equal(rings.count,initial)
})

test('The track and the local up vector curve through 360° with no seam',()=>{
  const start=project(new Vector3(),0,0,0)
  for(const z of [0,-30,-60,-90,-119.9,-120,-170,12]){
    const up=new Vector3(0,1,0).applyQuaternion(frame(new Quaternion(),5,z))
    const point=project(new Vector3(),5,2,z)
    const base=project(new Vector3(),5,0,z)
    assert.ok(point.distanceTo(base.addScaledVector(up,2))<1e-6)
    assert.ok(unproject(point,z).distanceTo(new Vector3(5,2,z))<1e-6)
  }
  assert.ok(start.distanceTo(project(new Vector3(),0,0,-CIRCUIT))<1e-6)
  assert.ok(new Vector3(0,1,0).applyQuaternion(frame(new Quaternion(),0,-60)).y<-.99)
})

test('Camera rolls with gravity, and the spider can pick the same surface each lap',()=>{
  const camera=new PerspectiveCamera(60,1,.075,190),scene=new Scene()
  const view=buildOrbit(scene,camera,orbit)
  for(const z of [0,-CIRCUIT,-2*CIRCUIT]){
    const p=Object.assign(createPlayer(orbit),{z})
    view.follow(5,p,0,0,0)
    view.update(0,camera,[],p)
    scene.updateMatrixWorld()
    const point=project(new Vector3(),0,0,-7).project(camera)
    const hit=view.pick(p,400*(1+point.x),400*(1-point.y),800,800,0)
    assert.ok(hit?.valid)
    assert.ok(Math.abs(hit.point.z-z+7)<.3)
  }
})

test('Every hero can complete two continuous circuits, including across the seam',()=>{
  assert.equal(playableLevel(orbit),orbit)
  for(const skin of ['cat','human','rabbit','dash','spider']){
    const p=createPlayer(orbit)
    for(let i=0;i<2500&&p.laps<2;i++)stepPlayer(p,{z:-1},orbit,TICK,skin)
    assert.equal(p.laps,2,skin)
    assert.ok(p.lastLap>10&&p.lapStart>p.lastLap&&!p.finished&&!p.falls)
    assert.ok(Math.abs(p.z+2*CIRCUIT)<.2&&p.checkpoint===0)
    respawn(p,orbit)
    assert.equal(p.z,-2*CIRCUIT)
    resetPlayer(p,orbit)
    assert.equal(p.laps,0)
  }
})

test('Going back and forth at the start cannot farm laps, the web wraps by the shortest arc',()=>{
  const p=createPlayer(orbit)
  for(let i=0;i<12;i++)for(const z of [1,-1])for(let j=0;j<25;j++)stepPlayer(p,{z},orbit,TICK,'spider')
  assert.equal(p.laps,0)
  p.z=-CIRCUIT+2
  const i=orbit.platforms.findIndex(b=>b.type==='normal')
  const block=orbitPad(orbit.platforms[i],p.z)
  assert.ok(block.z<p.z&&canAttach(p,orbit,{i,x:block.x,y:block.y,z:block.z}))
  stepPlayer(p,{web:true,point:{i,x:block.x,y:block.y,z:block.z}},orbit,TICK,'spider')
  assert.equal(p.webTarget,i)
})

test('Dash alone can use the jetpack on a curved wall and kick off it',()=>{
  const wall=orbit.platforms.find(b=>b.type==='wall')
  for(const skin of ['cat','dash']){
    const p=Object.assign(createPlayer(orbit),{x:wall.x+wall.w/2+.54,z:wall.z+wall.d/2-.1})
    for(let i=0;i<22;i++)stepPlayer(p,{z:-1,jump:i===0,jumpDown:true},orbit,TICK,skin)
    assert.equal(!!p.wallRun,skin==='dash')
    if(skin==='dash'){
      assert.ok(p.vz< -15)
      stepPlayer(p,{z:-1,jump:true,jumpDown:true},orbit,TICK,skin)
      assert.ok(p.vx>7&&!p.wallRun&&p.vy>9)
    }
  }
})
