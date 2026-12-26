import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlayer,stepPlayer,SPEED,TICK,jumpReach} from '../public/physics.js'

test('Single-jump estimate matches actual crossings at running speed',()=>{
  for(const spring of [true,false])for(const rise of [-1,0,.5,2,2.5,5,5.5]){
    const level={platforms:[{x:0,y:0,z:0,w:3,d:3,type:spring?'spring':'normal'}]}
    const p=createPlayer(level)
    if(spring)stepPlayer(p,{},level,TICK)
    p.vz=-SPEED
    let distance=null
    for(let i=0;i<110;i++){
      const last=p.y
      stepPlayer(p,{x:0,z:-1,jump:!spring&&i===0},level,TICK)
      if(p.vy<0&&p.y<=rise&&last>=rise){distance=-p.z;break}
    }
    const estimated=jumpReach(rise,spring)
    if(distance===null)assert.equal(estimated,null)
    else assert.ok(Math.abs(distance-estimated)<1e-6)
  }
})
