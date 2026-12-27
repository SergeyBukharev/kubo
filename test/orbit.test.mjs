import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createPlayer,stepPlayer,TICK,canAttach,respawn,resetPlayer} from '../public/physics.js'
import {orbit,CIRCUIT,orbitPad} from '../public/orbit.js'
import {playableLevel} from '../public/levels.js'
import {Color,Vector3,Quaternion,PerspectiveCamera,Scene} from 'three'
import {project,frame,unproject,buildOrbit} from '../public/orbit-world.js'

test('Orbit skips hidden rings and keeps the initial scenery below 14k triangles',()=>{
  const camera=new PerspectiveCamera(57,1.55,.075,190),scene=new Scene()
  const view=buildOrbit(scene,camera,orbit),p=createPlayer(orbit)
  view.follow(1,p,0,0,0)
  view.update(0,camera,[],p)
  const rings=scene.children.find(m=>m.isInstancedMesh)
  assert.ok(rings.count>0&&rings.count<14)
  const initial=rings.count
  const triangles=scene.children.filter(m=>m.isMesh).reduce((sum,m)=>
    sum+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*m.count,0)
  assert.ok(triangles<14000,String(triangles))
  view.update(0,camera,[4],p)
  assert.equal(rings.count,initial-1)
  view.follow(1,{...p,z:-CIRCUIT},0,0,0)
  view.update(0,camera,[],p)
  assert.equal(rings.count,initial)
})

test('Each road, spring and wall marking uses one forward-facing triangle',()=>{
  const scene=new Scene(),color=new Color()
  buildOrbit(scene,new PerspectiveCamera(),orbit)
  const counts=new Map([[0x97faff,0],[0xfff0bd,0],[0xadfaff,0]])
  for(const m of scene.children){
    const g=m.geometry,colors=g?.attributes.color
    if(!colors)continue
    for(let i=0;i<(g.index?.count??colors.count);i+=3){
      const vertex=j=>g.index?g.index.getX(i+j):i+j
      const tint=color.fromBufferAttribute(colors,vertex(0)).getHex()
      if(!counts.has(tint))continue
      const [tip,left,right]=[0,1,2].map(j=>
        unproject(new Vector3().fromBufferAttribute(g.attributes.position,vertex(j)),0))
      assert.ok(tip.z<left.z&&Math.abs(left.z-right.z)<1e-4)
      assert.ok(left.distanceTo(right)<1.6)
      counts.set(tint,counts.get(tint)+1)
    }
  }
  const walls=orbit.platforms.filter(p=>p.type==='wall')
  const arrows=walls.reduce((n,p)=>n+2*Math.ceil(p.d/3),0)
  assert.deepEqual([...counts.values()],[20,3,arrows])
})

test('Web rays still hit curved wall sides, caps and roof after removing interior faces',()=>{
  const camera=new PerspectiveCamera(60,1,.075,190)
  const view=buildOrbit(new Scene(),camera,orbit)
  const index=orbit.platforms.findIndex(p=>p.type==='wall')
  const {x,y,z,w,d}=orbit.platforms[index]
  for(const [dx,dy,dz] of [[w/2,2.15,0],[-w/2,.46,0],[0,3,-d/2],[0,3,d/2],[0,y,0]]){
    const target=project(new Vector3(),x+dx,dy,z+dz)
    camera.position.copy(project(new Vector3(),x+dx*4,dy===y?y+2:dy,z+dz*1.25))
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const hit=view.pick({...createPlayer(orbit),x,z},400,400,800,800)
    assert.ok(hit?.valid)
    assert.equal(hit.point.i,index)
    assert.ok(Math.hypot(hit.point.x-x-dx,hit.point.y-dy,hit.point.z-z-dz)<.1)
  }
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
