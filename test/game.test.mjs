import test from 'node:test'
import assert from 'node:assert/strict'
import {levels, validateLevel} from '../public/levels.js'
import {createPlayer, stepPlayer, respawn, resetPlayer} from '../public/physics.js'

const tick = (p, input, level=levels[0]) => stepPlayer(p,input,level,1/60)
const idle = {x:0,z:0,jump:false}
const jump = {...idle,jump:true}

test('A stationary runner stays on the start until the first input',()=>{
  const player = createPlayer(levels[0])
  for(let i=0;i<60;i++) tick(player,idle)
  assert.equal(player.elapsed,0)
  assert.equal(player.grounded,true)
  tick(player,{...idle,jump:true})
  assert.ok(player.y>0 && !player.grounded)
  const up=player.vy
  tick(player,{...idle,jump:true})
  assert.ok(player.vy<up)
})

test('Holding jump never triggers a second impulse or an automatic hop on landing',()=>{
  const p=createPlayer(levels[0])
  for(let i=0;i<70;i++){
    tick(p,jump)
    assert.equal(p.airJumpUsed,false)
  }
  assert.equal(p.grounded,true)
})

test('A second press boosts an airborne runner once, with a fresh charge after landing',()=>{
  const p=createPlayer(levels[0])
  tick(p,jump)
  for(let i=0;i<22;i++)tick(p,idle)
  assert.ok(p.vy<2)
  tick(p,jump)
  assert.ok(p.vy>9 && p.airJumpUsed)
  for(let i=0;i<12;i++)tick(p,idle)
  const before=p.vy
  tick(p,jump)
  assert.ok(p.vy<before)
  for(let i=0;i<70;i++)tick(p,idle)
  assert.ok(p.grounded && !p.airJumpUsed)
  tick(p,jump)
  assert.ok(p.vy>9 && !p.airJumpUsed)
})

test('A late jump just before landing is buffered after using the air jump',()=>{
  const p=createPlayer(levels[0])
  tick(p,jump)
  for(let i=0;i<15;i++)tick(p,idle)
  tick(p,jump)
  for(let i=0;i<90 && (p.vy>0 || p.y>.25);i++)tick(p,idle)
  assert.ok(!p.grounded && p.airJumpUsed)
  tick(p,jump)
  for(let i=0;i<3;i++)tick(p,idle)
  assert.ok(!p.grounded && p.vy>8 && !p.airJumpUsed)
})

test('Coyote time gives a normal takeoff without spending the extra jump',()=>{
  const p=createPlayer(levels[0])
  Object.assign(p,{x:4.88,vx:7})
  tick(p,{x:1,z:0})
  assert.ok(!p.grounded)
  tick(p,jump)
  assert.ok(p.vy>9 && !p.airJumpUsed)
  tick(p,idle)
  tick(p,jump)
  assert.equal(p.airJumpUsed,true)
})

test('Spring contact recharges the air jump and pressing early preserves the launch',()=>{
  const level=levels[0]
  const block=level.platforms.find(b=>b.type==='spring')
  const p=createPlayer(level)
  Object.assign(p,{x:block.x,y:block.y+.05,z:block.z,vy:-4,ground:-1,grounded:false,airJumpUsed:true})
  tick(p,idle)
  assert.ok(!p.grounded && p.vy>15 && !p.airJumpUsed)
  tick(p,jump)
  assert.ok(p.airJumpUsed && p.vy>15)
  respawn(p,level)
  assert.ok(p.grounded && !p.airJumpUsed)
})

test('A paused player freezes in midair until resume, restart or respawn',()=>{
  const p=createPlayer(levels[0])
  tick(p,jump)
  p.paused=true
  const before=structuredClone(p)
  for(let i=0;i<60;i++)tick(p,{x:1,z:0,jump:true})
  assert.deepEqual(p,before)
  respawn(p,levels[0])
  assert.equal(p.paused,false)
  p.paused=true
  resetPlayer(p,levels[0])
  assert.equal(p.paused,false)
})

test('Walking off the island respawns the runner, and reset clears the run',()=>{
  const p=createPlayer(levels[0])
  for(let i=0;i<140;i++) tick(p,{x:1,z:0})
  assert.ok(p.falls>0)
  respawn(p,levels[0])
  assert.equal(p.x,0)
  assert.equal(p.grounded,true)
  resetPlayer(p,levels[0])
  assert.deepEqual(p,createPlayer(levels[0]))
})

test('Hostile, malformed or impossible data structures do not become courses',()=>{
  for(const bad of [null,{},false,{...levels[0],name:'   '},{...levels[0],theme:-1},
    {...levels[0],platforms:[null,null,null]},{...levels[0],platforms:Array(65).fill({})}]){
    assert.ok(validateLevel(bad))
  }
  const copy=structuredClone(levels[0])
  copy.platforms[1].x=0.3
  assert.ok(validateLevel(copy))
})

for(const level of levels)test('A runner can finish '+level.name+' with normal movement and jumping',()=>{
  assert.equal(validateLevel(level),null)
  const p=createPlayer(level)
  let previous=0
  for(let i=1;i<level.platforms.length;i++){
    const dest=level.platforms[i]
    let landed=false
    for(let frame=0;frame<300;frame++){
      const dx=dest.x-p.x,dz=dest.z-p.z
      const length=Math.hypot(dx,dz)
      const input={x:dx/Math.max(1.15,length),z:dz/Math.max(1.15,length),jump:false}
      const boost=level.platforms[previous].type==='spring'
      if(!boost && p.grounded && length<5.7)input.jump=true
      tick(p,input,level)
      if(p.ground===i || p.finished || (dest.type==='spring' && p.vy>12)){
        previous=i
        landed=true
        break
      }
    }
    assert.ok(landed, 'Cannot reach platform '+i+' from '+previous)
  }
  assert.ok(p.finished)
  assert.equal(p.falls,0)
  assert.ok(p.checkpoint>0)
  assert.ok(p.coins.length>0)
  const final=p.elapsed
  tick(p,idle,level)
  assert.equal(p.elapsed,final)
})
