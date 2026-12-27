import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlayer,stepPlayer,TICK,clearWeb,respawn} from '../public/physics.js'
import {playableLevel,levels} from '../public/levels.js'
import {orbit} from '../public/orbit.js'
import {training} from '../public/training.js'
import {ghostBottom} from '../public/web-swing.js'

const map=playableLevel(levels[0])
const hook={i:11,x:3.75,y:2.5,z:-7}
const arena={platforms:[{type:'start',x:0,y:0,z:12,w:3,d:3},
  {type:'ghost',x:0,y:8,z:0,w:3,d:3}]}
const overhead={i:1,x:0,y:8,z:0}
const shot={web:true,point:overhead}
const tick=(p,input=shot,level=arena)=>stepPlayer(p,input,level,TICK,'spider')
const airborne=(props={})=>Object.assign(createPlayer(arena),
  {grounded:false,ground:-1,z:0,y:3,...props})
const distance=(p,b)=>Math.hypot(p.x-b.x,p.y+1.1-b.y,p.z-b.z)
const speed=p=>Math.hypot(p.vx,p.vy,p.vz)

test('The editor estimates a ghost swing from the incoming span, matching the simulated rope',()=>{
  const a=map.platforms[11],start=map.platforms[0]
  const p=createPlayer(map)
  tick(p,{web:true,point:{i:11,x:a.x,y:a.y,z:a.z}},map)
  assert.equal(ghostBottom(a,start),a.y-1.1-p.webRest)
  assert.ok(ghostBottom(a,{...start,z:9})<ghostBottom(a,start))
  assert.equal(ghostBottom(start,a),start.y)
})

test('A mid-air cast adds no vertical boost or aim snap to a slack line',()=>{
  const p=airborne({vx:3,vy:4,vz:-5})
  tick(p)
  assert.ok(Math.abs(p.vy-3.6)<.01)
  assert.ok(Math.abs(p.vx-3)<.01&&Math.abs(p.vz+5)<.01)
  assert.ok(distance(p,overhead)<p.webLength)
  tick(p,{})
  assert.ok(Math.abs(p.vy-3.2)<.01)
  assert.equal(p.webLength,0)
})

test('A long overhead catch arrests the fall without an instant launch up the line',()=>{
  const p=airborne({y:-2,vy:-12})
  tick(p)
  assert.ok(p.vy>=-.01&&p.vy<1,String(p.vy))
  assert.ok(distance(p,overhead)<=p.webLength+.001)
})

test('Gravity swings a taut line past the bottom, back up, then reverses it without input',()=>{
  const p=airborne({x:-3.2,y:4.5})
  let crossed=false,rose=false,turned=false,bottomSpeed=0
  for(let i=0;i<145;i++){
    tick(p)
    assert.equal(p.webTarget,1)
    assert.ok(distance(p,overhead)<=p.webLength+.002)
    if(Math.abs(p.x)<.25)bottomSpeed=Math.max(bottomSpeed,speed(p))
    if(p.x>0)crossed=true
    if(crossed&&p.x>1&&p.vy>1)rose=true
    if(rose&&p.vx<-.5)turned=true
  }
  assert.ok(crossed&&rose&&turned&&bottomSpeed>4)
})

test('Stick pumping increases the arc in either horizontal axis without runaway speed',()=>{
  for(const axis of ['x','z']){
    const p=airborne()
    let reach=0
    for(let i=0;i<600;i++){
      tick(p,{...shot,[axis]:Math.sign(p['v'+axis])||1})
      assert.equal(p.webTarget,1)
      assert.ok(speed(p)<25)
      reach=Math.max(reach,Math.abs(p[axis]))
    }
    assert.ok(reach>1.5)
    respawn(p,arena)
    assert.equal(p.webLength,0)
  }
})

test('Releasing on the upswing retains three-dimensional momentum and gravity',()=>{
  const p=createPlayer(map)
  for(let i=0;i<140;i++){
    tick(p,{web:true,point:hook},map)
    if(p.z<hook.z&&p.vy>2)break
  }
  assert.ok(p.vy>2&&p.vx>0&&p.vz<0&&p.webTarget===hook.i)
  const {vx,vy,vz}=p
  tick(p,{},map)
  assert.equal(p.vx,vx)
  assert.equal(p.vz,vz)
  assert.ok(Math.abs(p.vy-vy+24*TICK)<1e-7)
  assert.ok(!p.webPoint&&p.webGlide&&p.webLength===0)
})

test('Swing state survives a server snapshot, including on a wall and the planet',()=>{
  for(const [level,point] of [[map,hook],[training,{i:2,x:-1.1,y:5.7,z:-14}],[orbit,{i:19,x:-1.23,y:4.5,z:-11}]]){
    const p=createPlayer(level)
    const input={web:true,point}
    let low=0,high=0
    for(let i=0;i<155;i++){
      const copy=JSON.parse(JSON.stringify(p))
      tick(copy,input,level)
      tick(p,input,level)
      assert.deepEqual(copy,p)
      assert.equal(p.webTarget,point.i,level.name+' @'+i)
      if(i>35){
        low=Math.min(low,p.z-point.z)
        high=Math.max(high,p.z-point.z)
      }
    }
    assert.ok(low<-.5&&high>.5,level.name)
    clearWeb(p)
    assert.equal(p.webLength,0)
  }
})

test('Skimming the floor on a long wall shot does not break the line before the swing',()=>{
  for(const [level,point] of [[training,{i:2,x:-1.1,y:6,z:-24}],[orbit,{i:19,x:-1.23,y:4.5,z:-18}]]){
    const p=createPlayer(level)
    let forward=false,reversed=false
    for(let i=0;i<270;i++){
      tick(p,{web:true,point},level)
      assert.equal(p.webTarget,point.i,level.name+' @'+i)
      assert.ok(p.y>=0)
      if(p.z<point.z&&p.vy>1)forward=true
      if(forward&&p.vz>1)reversed=true
    }
    assert.ok(forward&&reversed,level.name)
  }
})

test('The low arc of a valid long line is not a fall into the void',()=>{
  const level={platforms:[map.platforms[0],{type:'ghost',x:0,y:0,z:-26,w:3,d:3}]}
  const p=createPlayer(level)
  let low=0
  for(let i=0;i<240;i++){
    tick(p,{web:true,aim:0},level)
    assert.equal(p.webTarget,1)
    low=Math.min(low,p.y)
  }
  assert.ok(p.y>low+1)
  assert.equal(p.falls,0)
})
