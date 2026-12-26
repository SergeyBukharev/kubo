import test from 'node:test'
import assert from 'node:assert/strict'
import {training} from '../public/training.js'
import {levels} from '../public/levels.js'
import * as physics from '../public/physics.js'

const {TICK,stepPlayer,createPlayer,canAttach,selectAnchor,respawn} = physics
const wall = {i:2,x:-1.1,y:2,z:-20}
const deck = {i:3,x:1.2,y:1.5,z:-26}
const shoot = point => ({web:true,point})
function advance(p,input,n=1,skin='spider') {
  for (let i=0;i<n;i++) stepPlayer(p,input,training,TICK,skin)
}

test('Training web reaches 28 m and matches walls and raised surfaces, never the floor or interior',()=>{
  const p=createPlayer(training)
  assert.equal(physics.webRange(training),28)
  assert.equal(physics.webRange(levels[0]),14)
  for(const point of [wall,deck,{i:2,x:-1.7,y:7,z:-15},{i:3,x:0,y:1,z:-22},{i:2,x:-1.7,y:0,z:-2}])
    assert.equal(canAttach(p,training,point),true,JSON.stringify(point))
  const edge={i:3,x:0,y:1.5,z:-Math.sqrt(28**2-.5**2)}
  assert.ok(canAttach(p,training,edge))
  for(const point of [{...edge,z:edge.z-.001},{...wall,y:-.1},{...wall,y:7.1},{...wall,x:-1.6},
      {...wall,z:-1},{...deck,y:1},{i:1,x:4,y:0,z:-10},{i:0,x:0,y:1,z:-4}])
    assert.equal(canAttach(p,training,point),false,JSON.stringify(point))
  Object.assign(p,{ground:1,x:3,y:0,z:0})
  assert.ok(canAttach(p,training,{i:0,x:1.1,y:.2,z:0}))
})

test('Training spider pulls onto a high wall from a low hit and onto a distant deck',()=>{
  for(const point of [wall,deck]) {
    const p=createPlayer(training)
    const shot=shoot(point)
    advance(p,shot)
    assert.equal(p.webTarget,point.i)
    assert.deepEqual(p.webPoint,point)
    assert.ok(p.started && p.elapsed>0 && !p.grounded)
    advance(p,shot,195)
    assert.equal(p.ground,point.i)
    assert.ok(p.grounded && p.y===training.platforms[point.i].y)
    assert.ok(Math.hypot(p.x-point.x,p.z-point.z)<.25)
    assert.ok(p.webTarget===-1 && !p.webPoint && !p.wallRun)
    assert.ok(p.falls===0 && !p.finished)
  }
})

test('Directional training shot reaches a visible wall and can retarget, kick, release and recast',()=>{
  const p=createPlayer(training)
  assert.equal(selectAnchor(p,training,0),2)
  advance(p,{web:true,aim:0},5)
  assert.equal(p.webTarget,2)
  advance(p,shoot(deck),3)
  assert.deepEqual(p.webPoint,deck)
  advance(p,{...shoot(deck),jump:true,x:1})
  assert.ok(p.webTarget===-1 && p.vy>9 && p.vx>5)
  advance(p,shoot(deck),2)
  assert.equal(p.webTarget,-1)
  advance(p,{})
  advance(p,shoot(wall))
  assert.equal(p.webTarget,2)
  advance(p,{})
  assert.equal(p.webTarget,-1)
  respawn(p,training)
  assert.ok(!p.webPoint && p.falls===0 && p.grounded)
})

test('Only Dash wall-runs and only the spider can pull, even when switching heroes mid-action',()=>{
  const p=createPlayer(training)
  advance(p,shoot(wall),1,'dash')
  assert.ok(!p.started && p.webTarget===-1)
  advance(p,{z:-1,jump:true},1,'dash')
  advance(p,{z:-1},36,'dash')
  assert.ok(p.wallRun)
  advance(p,{z:-1})
  assert.ok(!p.wallRun && !p.wallX && !p.wallZ)
  advance(p,shoot(wall))
  assert.equal(p.webTarget,2)
  advance(p,{},1,'dash')
  assert.equal(p.webTarget,-1)
  const spider=createPlayer(training)
  advance(spider,{z:-1,jump:true})
  advance(spider,{z:-1},36)
  assert.ok(!spider.wallRun && !spider.grounded)
  advance(spider,{jump:true})
  assert.ok(spider.airJumpUsed && spider.vy>9)
})

test('Neither an explicit shot nor directional aim can hook a deck behind the next wall',()=>{
  const p=Object.assign(createPlayer(training),{ground:3,x:1.25,y:1.5,z:-26})
  const point={i:9,x:10,y:2,z:-17}
  assert.equal(canAttach(p,training,point),false)
  assert.notEqual(selectAnchor(p,training,4*Math.PI/3),9)
  advance(p,shoot(point))
  assert.equal(p.webTarget,-1)
  assert.equal(p.started,false)
})

test('Training web cannot pull through solids or out of the room',()=>{
  const p=createPlayer(training)
  const {minX,maxX,minZ,maxZ,height}=training.bounds
  for(let i=0;i<4200;i++) {
    const index=Math.floor(i/50)%training.platforms.length
    const {x,y,z}=training.platforms[index]
    const a=Math.floor(i/71)*1.57
    advance(p,{x:Math.cos(a),z:Math.sin(a),web:i%50<42,point:{i:index,x,y,z},jump:i%89===0})
    assert.ok(p.x>minX && p.x<maxX && p.z>minZ && p.z<maxZ)
    assert.ok(p.y>=0 && p.y+1.7<=height && !p.wallRun && p.falls===0)
    for(const b of training.platforms)
      if(Math.abs(p.x-b.x)<b.w/2+.399 && Math.abs(p.z-b.z)<b.d/2+.399)assert.ok(p.y>=b.y)
  }
})
