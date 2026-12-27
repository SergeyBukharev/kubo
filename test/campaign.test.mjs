import assert from 'node:assert/strict'
import test from 'node:test'
import {levels} from '../public/levels.js'
import {training} from '../public/training.js'
import {orbit} from '../public/orbit.js'
import {createPlayer,stepPlayer,resetPlayer,TICK} from '../public/physics.js'

test('the five built-in levels have consecutive names in existing link order',()=>{
  const all=[...levels,training,orbit]
  assert.equal(all.length,5)
  all.forEach((track,index)=>assert.equal(track.name,'Уровень '+(index+1)))
})

for(const hero of ['spider','dash'])test(hero+' earns a training record on landing and can keep moving',()=>{
  const targets=training.platforms.filter(b=>b.goal)
  assert.equal(targets.length,1)
  const player=createPlayer(training),{x,y,z}=targets[0]
  Object.assign(player,{x,y:y+.7,z,vy:-2,ground:-1,grounded:false,started:true,elapsed:8})
  const input={x:0,z:0}
  stepPlayer(player,input,training,TICK,hero)
  assert.equal(player.goalTime,0)
  for(let i=0;i<40;i++)stepPlayer(player,input,training,TICK,hero)
  const time=player.goalTime
  assert.ok(time>8&&time<player.elapsed)
  assert.equal(player.finished,false)
  for(let i=0;i<15;i++)stepPlayer(player,{x:0,z:1},training,TICK,hero)
  assert.ok(player.z>z)
  assert.equal(player.goalTime,time)
  resetPlayer(player,training)
  assert.equal(player.goalTime,0)
})
