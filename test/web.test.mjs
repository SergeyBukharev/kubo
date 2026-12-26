import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import WebSocket from 'ws'
import {createPlayer,stepPlayer,respawn,resetPlayer,selectAnchor,webPoint,TICK} from '../public/physics.js'
import {levels,playableLevel} from '../public/levels.js'
import {startServer} from '../server.mjs'

const level = {platforms:[
  {type:'start',  x:0, y:0, z:0,  w:8, d:8},
  {type:'normal', x:0, y:0, z:-8, w:4, d:4},
  {type:'ghost',  x:7, y:4, z:0,  w:3, d:3},
  {type:'finish', x:0, y:0, z:-30,w:6, d:6}
]}
const cast = {web:true, aim:0}
const right = {web:true, aim:-Math.PI/2}
function advance(p, input, frames=1) {
  for(let i=0;i<frames;i++) stepPlayer(p,input,level,TICK,'spider')
}

test('Every runner passes through a ghost without landing, scoring or recharging',()=>{
  for (const skin of ['spider','human','cat','rabbit']) {
    const p = createPlayer(level)
    Object.assign(p,{x:7,y:4.05,vy:-5,grounded:false,ground:-1,airJumpUsed:true})
    stepPlayer(p,{},level,TICK,skin)
    assert.ok(p.y<4 && !p.grounded && p.ground===-1 && p.airJumpUsed)
    assert.deepEqual(p.coins,[])
    assert.equal(p.checkpoint,0)
  }
})

test('Only spider casts, starting the clock and preserving momentum on a quick release',()=>{
  for(const skin of [undefined,'cat','rabbit','human']) {
    const other = createPlayer(level)
    stepPlayer(other,cast,level,TICK,skin)
    assert.ok(!other.started && other.z===0 && other.grounded)
  }
  const p = createPlayer(level)
  advance(p,cast)
  assert.ok(p.started && p.elapsed>0 && !p.grounded && p.vy>0 && p.vz<0)
  assert.equal(p.webTarget,1)
  advance(p,{},15)
  assert.equal(p.webTarget,-1)
  assert.ok(p.z < -2 && p.vz<0 && p.y>0)
})

test('Holding pulls onto a solid platform, keeps the target through turns, then detaches',()=>{
  const p = createPlayer(level)
  advance(p,cast)
  advance(p,right,10)
  assert.equal(p.webTarget,1)
  advance(p,right,80)
  assert.equal(p.ground,1)
  assert.equal(p.webTarget,-1)
  assert.deepEqual(p.coins,[1])
})

test('A falling spider can hang from a ghost and jump away even after double jumping',()=>{
  const p = createPlayer(level)
  Object.assign(p,{y:-1,vy:-9,grounded:false,ground:-1,airJumpUsed:true})
  advance(p,right,100)
  assert.equal(p.webTarget,2)
  assert.ok(!p.grounded && p.x>6 && p.y>0 && p.y<4 && Math.abs(p.vy)<.1)
  assert.equal(p.falls,0)
  advance(p,{...cast,jump:true})
  assert.ok(p.vy>8 && p.vz<0 && p.webTarget===-1)
  advance(p,cast,6)
  assert.equal(p.webTarget,-1)
  assert.deepEqual(p.coins,[])
})

test('Changing skin, resetting or respawning clears the web',()=>{
  for (const clear of [respawn,resetPlayer,p=>stepPlayer(p,cast,level,TICK,'cat')]) {
    const p = createPlayer(level)
    advance(p,right)
    assert.equal(p.webTarget,2)
    clear(p,level)
    assert.equal(p.webTarget,-1)
  }
})

test('Aim ignores the current platform, targets behind the camera and distant islands',()=>{
  const p = createPlayer(level)
  assert.equal(selectAnchor(p,level,Math.PI),-1)
  assert.equal(selectAnchor(p,level,-Math.PI/2),2)
  assert.equal(selectAnchor(p,level,0),1)
  p.z=-8
  p.ground=1
  assert.equal(selectAnchor(p,level,0),-1)
  const point=webPoint(level.platforms[2])
  assert.ok(point.x===7 && point.z===0 && point.y>=4 && point.y<4.5)
})

test('A low ghost can be reached from a wide launch pad',()=>{
  const low=structuredClone(level)
  low.platforms[2].y=0
  low.platforms[2].x=10
  low.platforms[0].w=14
  const p=createPlayer(low)
  for(let i=0;i<110;i++) stepPlayer(p,right,low,TICK,'spider')
  assert.ok(p.webTarget===2 && p.x>9 && p.y<0 && !p.grounded)
})

test('A web pulls upward without accelerating a fall beyond free fall',()=>{
  const p=createPlayer(level)
  const free={...createPlayer(level),y:2,grounded:false,ground:-1}
  advance(free,{})
  advance(p,right)
  for(let i=0;i<90;i++) {
    const previous=p.vy
    advance(p,right)
    assert.ok(p.vy>=previous+free.vy-1e-9)
  }
})

test('Every ghost route lets the spider jump off its second anchor onto the main path',()=>{
  for(const course of levels) {
    const map=playableLevel(course), p=createPlayer(map)
    const first=map.platforms.findIndex(b=>b.type==='ghost')
    for(const index of [first,first+1]) {
      const b=map.platforms[index]
      const aim=Math.atan2(p.x-b.x,p.z-b.z)
      assert.equal(selectAnchor(p,map,aim),index,course.name)
      stepPlayer(p,{},map,TICK,'spider')
      for(let i=0;i<95;i++) stepPlayer(p,{web:true,aim},map,TICK,'spider')
      assert.equal(p.webTarget,index)
      assert.ok(Math.hypot(p.x-b.x,p.z-b.z)<.2 && p.y<b.y)
    }
    const landing=map.platforms[3]
    const aim=Math.atan2(p.x-landing.x,p.z-landing.z)
    for(let i=0;i<70;i++) stepPlayer(p,{web:true,aim,jump:i===0},map,TICK,'spider')
    assert.equal(p.ground,3)
    assert.equal(p.falls,0)
  }
})

async function serve(t) {
  const {url,close}=await startServer({host:'127.0.0.1',port:0,dbPath:':memory:',botToken:'',requireTelegram:false})
  t.after(close)
  return url
}

async function join(url,skin){
  const socket=new WebSocket(url.replace('http:','ws:')+'/ws')
  await once(socket,'open')
  const send=packet=>socket.send(JSON.stringify(packet))
  async function read(match=()=>true){
    const signal=AbortSignal.timeout(3000)
    for(;;){
      const [bytes]=await once(socket,'message',{signal})
      const packet=JSON.parse(bytes)
      if(packet.type==='error' || match(packet)) return packet
    }
  }
  send({type:'join',level:'1',skin})
  const welcome=await read()
  assert.equal(welcome.type,'welcome')
  return {send,read,id:welcome.id}
}

test('Peers see server-selected ghost, release and skin change, but cannot forge a web',async t=>{
  const url=await serve(t)
  const spider=await join(url,'spider')
  const cat=await join(url,'cat')
  const input={type:'input',x:0,z:0,web:true,aim:-.54,webTarget:3,seq:1}
  spider.send(input)
  cat.send(input)
  const shot=await cat.read(m=>m.players.every(p=>p.ack===1))
  const runner=packet=>packet.players.find(p=>p.id===spider.id)
  const state=runner(shot).state
  assert.equal(runner(shot).skin,'spider')
  assert.equal(state.webTarget,levels[0].platforms.length)
  assert.ok(state.x>0 && state.y>0 && state.z<0)
  assert.equal(shot.players.find(p=>p.id===cat.id).state.webTarget,-1)
  spider.send({...input,seq:2,web:false})
  assert.equal(runner(await cat.read(m=>runner(m).ack===2)).state.webTarget,-1)
  spider.send({...input,seq:3})
  assert.ok(runner(await cat.read(m=>runner(m).ack===3)).state.webTarget>=0)
  spider.send({type:'skin',skin:'human'})
  assert.equal(runner(await cat.read(m=>runner(m).skin==='human')).state.webTarget,-1)
})

test('A web tap between physics ticks preserves the original aim on release',async t=>{
  const url=await serve(t)
  const player=await join(url,'spider')
  const input={type:'input',x:0,z:0,web:true,aim:-.54,seq:1}
  player.send(input)
  player.send({...input,web:false,aim:0,seq:2})
  const shot=await player.read(m=>m.players[0].ack===2 && m.players[0].state.webTarget===-1)
  assert.ok(shot.players[0].state.vx>0 && shot.players[0].state.vy>0)
})

test('Rooms reject malformed web and aim inputs',async t=>{
  const url=await serve(t)
  for(const bad of [{web:1},{aim:null}]) {
    const other=await join(url,'cat')
    other.send({type:'input',x:0,z:0,seq:1,...bad})
    assert.equal((await other.read(m=>m.players.some(p=>p.ack===1))).type,'error')
  }
})
