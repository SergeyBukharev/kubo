import test from 'node:test'
import assert from 'node:assert/strict'
import * as physics from '../public/physics.js'

const {TICK,SPEED,createPlayer,stepPlayer,jumpsLeft,clearAbility,abilityReach,respawn}=physics
const level={platforms:[{type:'start',x:0,y:0,z:0,w:6,d:6}]}
const advance=(p,skin,input,ticks=1)=>{
  for(let i=0;i<ticks;i++)stepPlayer(p,input,level,TICK,skin)
}
const close=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<epsilon,`${a} ≠ ${b}`)

test('Cat time dilation affects motion and gravity but not the race clock or other skins',()=>{
  const p=createPlayer(level), other=createPlayer(level)
  p.vz=other.vz=-SPEED
  for(const [runner,skin] of [[p,'cat'],[other,'rabbit']])
    advance(runner,skin,{ability:true,jump:true,z:-1},30)
  assert.ok(p.slow && !other.slow)
  close(p.z,other.z*.45)
  close(p.elapsed,.5)
  assert.ok(p.vy>0 && other.vy<0)
  const z=p.z
  advance(p,'cat',{z:-1})
  assert.equal(p.slow,false)
  close(z-p.z,SPEED*TICK)
})

test('Glider opens only in flight, moves along the heading, turns and returns to free fall',()=>{
  const p=createPlayer(level)
  advance(p,'human',{ability:true})
  assert.ok(!p.gliding && !p.started)
  p.yaw=-Math.PI/2
  advance(p,'human',{ability:true,jump:true},55)
  assert.ok(p.gliding && p.x>4 && p.y>0 && p.vy<0 && p.vy>=-3)
  close(p.z,0)
  advance(p,'human',{ability:true,z:-1},21)
  assert.ok(p.vz<-3)
  const vy=p.vy
  advance(p,'human',{},5)
  assert.ok(!p.gliding && p.vy<vy-1)
  Object.assign(p,{x:0,z:0,y:.01})
  advance(p,'human',{ability:true})
  assert.ok(p.grounded && !p.gliding)
})

test('Rabbit has three independent jumps, recharged only after touching down',()=>{
  for(const skin of ['cat','human','rabbit','spider']){
    const p=createPlayer(level)
    const count=skin==='rabbit'?3:2
    assert.equal(jumpsLeft(p,skin),count)
    for(let left=count-1;left>=0;left--){
      advance(p,skin,{jump:true})
      assert.ok(p.vy>9)
      assert.equal(jumpsLeft(p,skin),left)
      advance(p,skin,{jump:true},8)
      assert.equal(jumpsLeft(p,skin),left)
      advance(p,skin,{})
    }
    const vy=p.vy
    advance(p,skin,{jump:true})
    assert.ok(p.airJumpUsed && p.vy<vy)
    clearAbility(p)
    assert.equal(jumpsLeft(p,skin),0)
    advance(p,skin,{},100)
    assert.ok(p.grounded && !p.airJumpUsed)
    assert.equal(jumpsLeft(p,skin),count)
  }
})

test('Clearing powers on pause or a skin change preserves flight, respawning restores jumps',()=>{
  const p=createPlayer(level)
  for(const skin of ['cat','human','spider']){
    advance(p,skin,{ability:true,jump:true})
    const {vx,vy,vz}=p
    clearAbility(p)
    assert.ok(!p.slow && !p.gliding && !p.webGlide && p.webTarget===-1)
    assert.deepEqual([p.vx,p.vy,p.vz],[vx,vy,vz])
    advance(p,skin,{})
  }
  advance(p,'rabbit',{jump:true})
  assert.equal(jumpsLeft(p,'rabbit'),0)
  respawn(p,level)
  assert.equal(jumpsLeft(p,'rabbit'),3)
})

test('Editor reach at full speed agrees with timed repeat jumps and gliding',()=>{
  for(const skin of ['cat','rabbit','human']){
    const p=createPlayer(level)
    p.vz=-SPEED
    const arcs=skin==='rabbit'?3:2
    for(let i=0;i<arcs;i++){
      advance(p,skin,{ability:skin==='human',jump:true,z:-1})
      while(p.y>0)advance(p,skin,{ability:skin==='human',z:-1})
    }
    close(abilityReach(skin),-p.z,TICK*SPEED*arcs)
    assert.ok(abilityReach(skin,-2)>abilityReach(skin))
    assert.ok(abilityReach(skin,0,true)>abilityReach(skin))
    assert.equal(abilityReach(skin,12),null)
  }
  assert.equal(abilityReach('cat',5),null)
  assert.ok(abilityReach('rabbit',5)>0)
  close(abilityReach('spider'),28)
  close(abilityReach('spider',-7),Math.sqrt(28**2-7**2))
  assert.equal(abilityReach('spider',29),null)
})
