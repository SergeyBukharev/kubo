import test from 'node:test'
import assert from 'node:assert/strict'
import {training} from '../public/training.js'
import {levels} from '../public/levels.js'
import {runOnWall,kickOffWall} from '../public/parkour.js'
import {TICK,createPlayer,stepPlayer,resetPlayer,respawn} from '../public/physics.js'

const forward={z:-1}
function advance(p,input={},ticks=1) {
  for(let i=0;i<ticks;i++)stepPlayer(p,input,training,TICK,'dash')
}
function startRun(delay=0) {
  const p=createPlayer(training)
  advance(p,forward,delay)
  advance(p,{...forward,jump:true})
  advance(p,forward,37)
  return p
}

test('Dash accelerates automatically along either wall axis while holding contact at 60 Hz',()=>{
  for(const [x,z,axis,along,input] of [
    [training.bounds.minX+.54,-14,'x','z',forward],
    [0,training.bounds.minZ+.54,'z','x',{x:1}]
  ]){
    const p=createPlayer(training)
    Object.assign(p,{x,y:2,z,grounded:false,ground:-1})
    const start=p[axis]
    let speed=0
    for(let tick=0;tick<36;tick++){
      advance(p,input)
      assert.ok(p.wallRun && Math.abs(p[axis]-start)<1e-6)
      const alongSpeed=p['v'+along]*input[along]
      assert.ok(alongSpeed>=speed && alongSpeed<=20)
      if(tick===0)assert.ok(alongSpeed>=14 && alongSpeed<16)
      if(tick===12)assert.ok(alongSpeed>16)
      speed=alongSpeed
    }
    assert.equal(speed,20)
    advance(p)
    assert.ok(!p.wallRun && Math.abs(p['v'+along])<speed)
  }
})

test('No jet boost on the floor, on landing, or for other skins',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:training.bounds.minX+.54,y:0,z:-14,ground:1})
  advance(p,forward,25)
  assert.ok(p.grounded && !p.wallRun && p.vz===-9)
  const other=structuredClone(p)
  for(let i=0;i<30;i++)stepPlayer(other,{...forward,jump:i===0},training,TICK,'cat')
  assert.ok(other.wallRun && other.vz===-14)
  advance(p,{...forward,jump:true})
  advance(p,forward,30)
  assert.ok(p.wallRun && p.vz===-20)
  p.y=.001
  advance(p,forward)
  assert.ok(p.grounded && !p.wallRun && p.vz===-9)
})

test('An angled wall redirects the jet along its tangent and the jump along its normal',()=>{
  const p=createPlayer(training)
  Object.assign(p,{grounded:false,ground:-1})
  const wall={nx:.6,nz:.8,gap:.54}
  for(let i=0;i<30;i++)runOnWall(p,wall,.8,-.6,TICK)
  assert.ok(Math.abs(p.vx-16)<1e-6 && Math.abs(p.vz+12)<1e-6)
  assert.ok(Math.abs(Math.sin(p.yaw)+.8)<1e-6 && Math.abs(Math.cos(p.yaw)-.6)<1e-6)
  kickOffWall(p,wall,10.3)
  assert.ok(!p.wallRun && p.vy>10 && p.wallLock>0)
  assert.ok(Math.abs(.6*p.vx+.8*p.vz-9)<1e-6)
  assert.ok(.8*p.vx-.6*p.vz>14)
})

test('Jumping straight ahead from rest or with a run-up rides the first wall across the gap',()=>{
  for (const delay of [0,28,49]) {
    const p=startRun(delay)
    assert.ok(p.wallRun && p.wallX===1 && p.wallZ===0)
    assert.ok(!p.grounded && p.vz< -12 && p.y>1.6)
    while(p.z> -23) {
      assert.ok(p.wallRun && p.vz< -12 && p.y>1.5)
      advance(p,forward)
    }
    assert.ok(p.x<0 && p.x> -1.1)
    advance(p)
    assert.ok(!p.wallRun && p.vy<0)
    advance(p,{},90)
    assert.ok(p.grounded && p.y===1.5 && p.falls===0)
  }
})

test('A wall jump kicks out with forward momentum, then catches the opposite wall',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:8.35,y:0,z:-26,ground:1})
  advance(p,{...forward,jump:true})
  advance(p,forward,16)
  assert.ok(p.wallRun && p.wallX===1)
  advance(p,{...forward,jump:true})
  assert.ok(!p.wallRun && p.vx>7 && p.vz< -8 && p.vy>9)
  advance(p,forward,12)
  assert.ok(!p.wallRun && p.x>9.5)
  advance(p,forward,20)
  assert.ok(p.wallRun && p.wallX===-1 && p.x>11)
  advance(p,{...forward,jump:true})
  assert.ok(p.vx< -7 && p.vy>9)
})

test('The outer walls also support running and kicking away from the boundary',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:training.bounds.minX+.55,y:0,z:-14,ground:1})
  advance(p,{...forward,jump:true})
  advance(p,forward,16)
  assert.ok(p.wallRun && p.wallX===1)
  advance(p,{jump:true})
  assert.ok(!p.wallRun && p.vx>7 && p.vy>9)
})

test('Jump pressed on the first frame of wall contact kicks off immediately',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:8.4,y:2,z:-24,vz:-9,grounded:false,ground:-1})
  advance(p,{...forward,jump:true})
  assert.ok(p.vx>7 && p.vy>9 && !p.wallRun && !p.airJumpUsed)
})

test('Dashing into a low lip vaults it, but a high wall stops a head-on run',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:0,y:0,z:9.4,ground:1})
  for(let tick=0;tick<50;tick++){
    advance(p,forward)
    assert.equal(p.grounded,p.ground>=0)
  }
  assert.ok(p.grounded && p.ground===0 && p.z<6)
  Object.assign(p,{x:10,y:0,z:-27,ground:1})
  advance(p,{x:1},80)
  assert.ok(p.grounded && !p.wallRun && p.x>=11 && p.x<12.2 && p.vx===0)
})

test('A free double jump is available between walls and resets safely on the floor',()=>{
  const p=createPlayer(training)
  Object.assign(p,{x:4,y:0,z:-13,ground:1})
  advance(p,{jump:true})
  advance(p,{},22)
  advance(p,{jump:true})
  assert.ok(p.airJumpUsed && p.vy>9)
  advance(p,{},120)
  assert.ok(p.grounded && !p.airJumpUsed && p.y===0 && p.falls===0)
})

test('Pause, manual return and restart cannot leave a pending wall action or a penalty',()=>{
  const p=startRun()
  p.paused=true
  const before=structuredClone(p)
  advance(p,{jump:true},15)
  assert.deepEqual(p,before)
  respawn(p,training)
  assert.ok(!p.paused && !p.wallRun && p.y===1 && p.falls===0)
  resetPlayer(p,training)
  assert.deepEqual(p,createPlayer(training))
  const ordinary=createPlayer(levels[0])
  stepPlayer(ordinary,{jump:true},levels[0],TICK,'dash')
  assert.equal(ordinary.wallRun,undefined)
})

test('The training volume and every solid stay closed under repeated jumps and abrupt turns',()=>{
  const p=createPlayer(training)
  const {minX,maxX,minZ,maxZ,height}=training.bounds
  for(let i=0;i<11000;i++) {
    const a=Math.floor(i/91)*2.39
    const {x,z}=p
    advance(p,{x:Math.cos(a),z:Math.sin(a),jump:i%23===0})
    // 20 m/s tangential thrust plus at most 5 m/s of contact correction.
    assert.ok(Math.hypot(p.x-x,p.z-z)<=Math.hypot(20,5)*TICK+1e-8)
    assert.ok(p.x>minX && p.x<maxX && p.z>minZ && p.z<maxZ)
    assert.ok(p.y>=0 && p.y+1.7<=height)
    assert.ok(!p.finished && p.falls===0 && !p.coins.length)
    for(const b of training.platforms){
      if(Math.abs(p.x-b.x)<b.w/2+.399 && Math.abs(p.z-b.z)<b.d/2+.399)assert.ok(p.y>=b.y)
    }
  }
})
