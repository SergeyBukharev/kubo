import test from 'node:test'
import assert from 'node:assert/strict'
import {startServer} from '../server.mjs'
import {validateLevel,playableLevel} from '../public/levels.js'
import {encodeMap,decodeMap} from '../public/portable.js'
import {createLibrary} from '../public/library.js'
import {createPlayer,stepPlayer,SPEED,TICK,hasCoin} from '../public/physics.js'
import * as T from 'three'
import {platformMesh,buildWorld} from '../public/world.js'

const hazards=['spikes','sweeper','laser']
const course={
  name:'Полоса препятствий',theme:1,
  platforms:['start','check',...hazards,'finish'].map((type,i)=>({x:2,y:1,z:0-8*i,w:7,d:7,type}))
}

test('Obstacles survive map links, library saves, editing and play without extra rings',()=>{
  assert.equal(validateLevel(course),null)
  assert.deepEqual(decodeMap(encodeMap(course)),course)
  const data=new Map()
  const library=createLibrary({getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)})
  const {id}=library.save(course)
  const [{level}]=library.list()
  assert.deepEqual(level,course)
  assert.deepEqual(playableLevel(level).platforms.slice(0,6),course.platforms)
  assert.ok(!level.platforms.slice(2,5).some(hasCoin))
  level.platforms[2].type='normal'
  library.save(level,id)
  assert.deepEqual(library.list()[0].level,level)
})

test('Published courses accept obstacles between, never instead of, start and finish',async t=>{
  const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',requireTelegram:false,botToken:'',botUsername:''})
  t.after(close)
  const publish=level=>fetch(url+'/api/levels',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({level})
  })
  const result=await publish(course)
  assert.equal(result.status,201)
  const {id}=await result.json()
  assert.deepEqual(await (await fetch(url+'/api/levels/'+id)).json(),{level:course})
  for(const [index,type] of [[0,'laser'],[-1,'spikes'],[2,'unknown']]){
    const invalid=structuredClone(course)
    invalid.platforms.at(index).type=type
    assert.equal((await publish(invalid)).status,400)
    assert.throws(()=>encodeMap(invalid))
  }
})

test('A spherical course keeps its own terrain without adding floating islands',()=>{
  const planet={...course,sphere:true}
  assert.equal(playableLevel(planet),planet)
})

test('Moving an obstacle over a spawn point cannot trap a runner in an endless fall',()=>{
  for(const index of [0,1])for(const type of hazards){
    const level=structuredClone(course)
    const spawn=level.platforms[index]
    const obstacle=level.platforms.find(b=>b.type===type)
    obstacle.z=spawn.z+(type==='sweeper'?2:0)
    assert.ok(validateLevel(level),type)
    obstacle.x+=6
    assert.equal(validateLevel(level),null)
  }
})

function onPlatform(type,dx=0,dz=0,time=0) {
  const ground=course.platforms.findIndex(b=>b.type===type)
  const {x,y,z}=course.platforms[ground]
  return {...createPlayer(course),ground,x:x+dx,y,z:z+dz,checkpoint:1,started:true,obstacleTime:time}
}

test('Every obstacle returns a runner to the flag on contact but can be cleared in one jump',()=>{
  for(const type of hazards) {
    const p=onPlatform(type)
    stepPlayer(p,{},course,TICK)
    assert.equal(p.falls,1,type)
    assert.equal(p.ground,1,type)
    assert.equal(p.z,-8,type)
    const runner=onPlatform(type,0,3)
    runner.vz=-SPEED
    const start=runner.z
    for(let i=0;i<54;i++)stepPlayer(runner,{z:-1,jump:i===0},course,TICK)
    assert.equal(runner.falls,0,type)
    assert.equal(runner.grounded,true,type)
    assert.ok(runner.z<start-6,type)
  }
})

test('Spikes leave room at the sides and cannot hit a runner below the island',()=>{
  const side=onPlatform('spikes',3)
  const under=onPlatform('spikes')
  under.y-=2
  for(const p of [side,under]){
    stepPlayer(p,{},course,TICK)
    assert.equal(p.falls,0)
  }
})

test('The rotating arm sweeps from the X-axis to the Z-axis as the laser switches off',()=>{
  for(const [type,x,z,time,falls] of [
    ['sweeper',2,0,0,1],['sweeper',0,2,0,0],
    ['sweeper',1.5,-1.5,.5,1],['sweeper',1.5,1.5,.5,0],
    ['sweeper',2,0,1,0],['sweeper',0,2,1,1],
    ['laser',0,0,1,1],['laser',0,0,2,0],['laser',0,0,3.5,1]
  ]){
    const p=onPlatform(type,x,z,time)
    stepPlayer(p,{},course,TICK)
    assert.equal(p.falls,falls,`${type} at ${time} s (${x},${z})`)
  }
})

test('Slow motion delays the beam cycle and pause freezes it',()=>{
  const p=onPlatform('laser',0,1)
  for(let i=0;i<120;i++)stepPlayer(p,{ability:true},course,TICK)
  assert.ok(p.obstacleTime>.89 && p.obstacleTime<.91)
  assert.ok(p.elapsed>1.99)
  p.paused=true
  const time=p.obstacleTime
  stepPlayer(p,{},course,TICK)
  assert.equal(p.obstacleTime,time)
  p.paused=false
  p.z-=1
  stepPlayer(p,{},course,TICK)
  assert.equal(p.falls,1)
})

// Measure the visible obstruction at the player's feet without depending on
// mesh names or on how the low-poly scenery is batched.
function barrier(mesh,b,x=0,z=0) {
  mesh.updateMatrixWorld()
  const ray=new T.Raycaster(new T.Vector3(b.x+x,b.y+2,b.z+z),new T.Vector3(0,-1,0))
  const visible=[]
  mesh.traverseVisible(o=>visible.push(o))
  return ray.intersectObjects(visible,false).some(hit=>hit.point.y>b.y+.25)
}

test('The editor shows all hazards in their active positions even at minimum size',()=>{
  for(const type of hazards){
    const b={x:4,y:2,z:-8,w:2,d:2,type}
    assert.ok(barrier(platformMesh(b),b),type)
  }
})

test('Arm and beam geometry follow the simulation clock even if scenery keeps moving',()=>{
  const camera=new T.PerspectiveCamera(),meshes=[]
  const renderer={
    domElement:{height:300,width:600},getDrawingBufferSize(size){size.set(600,300)},
    getRenderTarget(){},setRenderTarget(){},
    getClearColor(){},getClearAlpha(){},render(){},setClearColor(){}
  }
  const draw=buildWorld(new T.Scene(),course,renderer,12,meshes)
  const arm=(x,z)=>barrier(meshes[3],course.platforms[3],x,z)
  const beam=()=>barrier(meshes[4],course.platforms[4])
  const me=onPlatform('sweeper')
  draw(1,camera,[],me)
  assert.ok(arm(2,0) && !arm(0,2) && beam())
  me.obstacleTime=.5
  draw(1.5,camera,[],me)
  assert.ok(arm(1.5,-1.5) && !arm(1.5,1.5))
  me.obstacleTime=1
  draw(2,camera,[],me)
  assert.ok(!arm(2,0) && arm(0,2) && beam())
  draw(4,camera,[],me)
  assert.ok(arm(0,2) && beam())
  me.obstacleTime=2
  draw(5,camera,[],me)
  assert.ok(arm(2,0) && !beam())
})
