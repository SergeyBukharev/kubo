import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlayer,stepPlayer,respawn,jumpsLeft,TICK} from '../public/physics.js'
import {training} from '../public/training.js'

const top={x:0,y:0,z:0,w:4,d:4,type:'start'}
const level={platforms:[top]}
const falling=(state={})=>Object.assign(createPlayer(level),{
  y:.04,vy:-5,ground:-1,grounded:false,started:true,airJumpUsed:true,...state
})
function step(p,input={},skin='cat',map=level){
  stepPlayer(p,input,map,TICK,skin)
}

test('Partial foot contact catches all four edges and holds the player without input',()=>{
  for(const key of ['x','z'])for(const dir of [-1,1])for(const skin of ['cat','rabbit','human','spider']){
    const p=falling({[key]:dir*2.34})
    for(let i=0;i<30;i++)step(p,{},skin)
    assert.ok(p.grounded&&p.ground===0&&p.y===0,skin+' '+key+dir)
    assert.ok(Math.abs(p[key])<=2.01,'feet are supported, not hovering')
    assert.equal(jumpsLeft(p,skin),skin==='rabbit'?3:2)
  }
})

test('Catch the lip at the instant of crossing, even if fast movement ends outside foot range',()=>{
  const p=falling({x:2.31,vx:13,y:.01,webGlide:true})
  step(p,{},'spider')
  assert.equal(p.ground,0)
  assert.ok(p.vx>12,'edge correction keeps running momentum')
})

test('A small descending undershoot is recoverable only on approach, never from deep below or when departing',()=>{
  const p=falling({x:2.43,y:-.035,vy:-4,vx:-7})
  step(p,{x:-1})
  assert.equal(p.ground,0)
  for(const state of [{x:2.43,y:-.3,vx:-7},{x:2.27,y:-.05,vx:7},
      {x:2.43,y:-.05,vx:-7,vy:2},{x:2.34,z:2.34},{x:2.5}]){
    const miss=falling(state)
    step(miss)
    assert.equal(miss.ground,-1,JSON.stringify(state))
  }
})

test('Edge contact works for user platforms, checkpoints, ice, islands, springs and finish, excluding ghosts',()=>{
  for(const type of ['normal','ice','check','island','spring','finish','ghost']){
    const p=falling({x:2.31})
    step(p,{jumpDown:false},'cat',{platforms:[{...top,z:15},{...top,type}]})
    if(type==='ghost')assert.ok(!p.grounded&&p.y<0)
    else if(type==='spring')assert.ok(!p.grounded&&p.vy===16)
    else assert.ok(p.grounded&&p.ground===1)
    assert.equal(p.checkpoint,type==='check'?1:0)
    assert.equal(p.finished,type==='finish')
  }
})

test('The last step off the ledge starts a 120 ms ground-jump window, used exactly once',()=>{
  for(const delay of [1,7,8,10]){
    const p=Object.assign(createPlayer(level),{vx:7,x:1.95})
    for(let i=0;p.grounded&&i<10;i++)step(p,{x:1})
    assert.ok(!p.grounded)
    for(let i=1;i<delay;i++)step(p,{x:1})
    step(p,{jump:true,jumpDown:true})
    assert.equal(p.airJumpUsed,delay>7,'delay ticks '+delay)
    assert.equal(p.grace,0)
    assert.equal(jumpsLeft(p),Number(delay<=7))
  }
})

function height(hold,skin='cat',map=level){
  const p=createPlayer(map)
  const y=p.y
  let peak=0
  for(let i=0;i<75;i++){
    step(p,{jump:i===0,jumpDown:i<hold},skin,map)
    peak=Math.max(peak,p.y-y)
  }
  assert.ok(p.grounded&&!p.airJumpUsed)
  return peak
}

test('Press duration continuously sets jump height across characters and training, without auto-repeat',()=>{
  for(const skin of ['cat','rabbit','spider','human','dash','gymSpider']){
    const map=skin==='dash'||skin==='gymSpider'?training:level
    const heights=[0,4,9,16,75].map(frames=>height(frames,skin==='gymSpider'?'spider':skin,map))
    assert.ok(heights[0]>.8&&heights[0]<1.05,skin+heights)
    assert.ok(heights.slice(1).every((h,i)=>h>heights[i]))
    assert.ok(Math.abs(heights.at(-1)-2.125)<1e-6)
  }
})

test('Releasing only cuts once on each ascent, with fresh control on the second and third jumps',()=>{
  const p=createPlayer(level)
  for(let i=0;i<3;i++){
    step(p,{jump:true,jumpDown:true},'rabbit')
    const launch=p.vy
    step(p,{jumpDown:false},'rabbit')
    assert.ok(p.vy>4&&p.vy<launch*.75)
    const cut=p.vy
    step(p,{jumpDown:false},'rabbit')
    assert.ok(Math.abs(p.vy-(cut-24*TICK))<1e-6)
  }
  assert.equal(jumpsLeft(p,'rabbit'),0)
  respawn(p,level)
  assert.ok(p.grounded&&!p.cuttable)
})

test('A buffered tap launches low on landing and a spring cannot be shortened on release',()=>{
  const p=falling({y:.14})
  step(p,{jump:true,jumpDown:false})
  for(let i=0;i<3;i++)step(p,{jumpDown:false})
  assert.ok(!p.grounded&&!p.airJumpUsed&&p.vy>4&&p.vy<7)
  const spring={platforms:[{...top,type:'spring'}]}
  const q=falling()
  step(q,{},'cat',spring)
  step(q,{jumpDown:false},'cat',spring)
  assert.ok(q.vy>15)
})
