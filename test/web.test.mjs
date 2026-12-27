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

test('Releasing a diagonal thread preserves the velocity vector until steering or landing',()=>{
  const p=createPlayer(level)
  advance(p,{web:true,point:{i:1,x:1.8,y:0,z:-9}},4)
  const {vx,vy,vz}=p
  assert.ok(vx>0 && vy>0 && vz<0)
  advance(p,{x:-1})
  assert.ok(p.webTarget===-1 && !p.webPoint && !p.webHeld && p.webGlide)
  assert.equal(p.vx,vx)
  assert.equal(p.vz,vz)
  assert.ok(Math.abs(p.vy-(vy-24*TICK))<1e-8)
  advance(p,{},20)
  assert.equal(p.vx,vx)
  assert.equal(p.vz,vz)
  advance(p,{x:-1})
  assert.ok(p.vx<vx && p.vx>vx-.3)
  advance(p,{},24)
  assert.ok(p.grounded && !p.webGlide)
})

test('A jump on the cast frame cannot trigger a second jump when the web is released',()=>{
  const p=createPlayer(level)
  advance(p,{...cast,jump:true})
  const {vy,vz}=p
  advance(p,{})
  assert.equal(p.vz,vz)
  assert.ok(Math.abs(p.vy-(vy-24*TICK))<1e-8 && !p.airJumpUsed)
})

test('Dropping from a stationary ghost anchor adds no launch impulse',()=>{
  const p=createPlayer(level)
  Object.assign(p,{x:7,y:1,grounded:false,ground:-1})
  advance(p,{web:true,point:{i:2,x:7,y:4,z:0}},135)
  const {vx,vy,vz}=p
  assert.ok(p.webTarget===2 && Math.hypot(vx,vy,vz)<.01)
  advance(p,{})
  assert.equal(p.vx,vx)
  assert.equal(p.vz,vz)
  assert.ok(Math.abs(p.vy-(vy-24*TICK))<1e-8)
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
  assert.ok(!p.grounded && p.y<4 && Math.hypot(p.x-7,p.y+1.1-p.webPoint.y)<=p.webLength+.001)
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
  assert.equal(selectAnchor(p,level,0),3)
  const far={platforms:[...level.platforms.slice(0,3),{...level.platforms[3],z:-37}]}
  assert.equal(selectAnchor(p,far,0),-1)
  const point=webPoint(level.platforms[2])
  assert.ok(point.x===7 && point.z===0 && point.y>=4 && point.y<4.5)
})

test('A low ghost can be reached from a wide launch pad',()=>{
  const low=structuredClone(level)
  low.platforms[2].y=0
  low.platforms[2].x=10
  low.platforms[0].w=14
  const p=createPlayer(low)
  let passed=false
  for(let i=0;i<110;i++){
    stepPlayer(p,right,low,TICK,'spider')
    if(p.x>10&&p.y<0)passed=true
  }
  assert.ok(p.webTarget===2 && passed && !p.grounded)
})

test('A web cannot accelerate a fall while the chest is below the anchor',()=>{
  const p=createPlayer(level)
  const free={...createPlayer(level),y:2,grounded:false,ground:-1}
  advance(free,{})
  advance(p,right)
  for(let i=0;i<90;i++) {
    const previous=p.vy
    advance(p,right)
    if(p.y+1.1<p.webPoint.y)assert.ok(p.vy>=previous+free.vy-1e-9)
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
      // Transfer on the first upswing, then jump near the second peak.
      // Waiting at a fixed coordinate would require a hovering character.
      const lift=index===first?2:6
      for(let i=0;i<150;i++){
        stepPlayer(p,{web:true,aim},map,TICK,'spider')
        if(p.z<b.z&&p.vy>lift)break
      }
      assert.equal(p.webTarget,index)
      assert.ok(p.z<b.z&&p.vy>lift&&p.y<b.y,course.name)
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

const edge={i:1,x:1.25,y:-.2,z:-6.05}
const ghost={i:2,x:7.95,y:4,z:1.2}
test('A clicked side pulls to its own coordinates, climbs the ledge and stays released on landing',()=>{
  const p=createPlayer(level)
  const input={...right,point:edge}
  advance(p,input)
  assert.equal(p.webTarget,1)
  assert.deepEqual(p.webPoint,edge)
  advance(p,input,90)
  assert.equal(p.ground,1)
  assert.equal(p.webPoint,null)
  assert.ok(Math.abs(p.x-edge.x)<.25 && Math.abs(p.z-edge.z)<.25)
  advance(p,{...input,point:ghost})
  assert.deepEqual(p.webPoint,ghost)
})

test('Explicit aim stays in world space and switches to a different point on the same ghost',()=>{
  const p=createPlayer(level)
  const point={...ghost}
  advance(p,{...cast,point})
  point.x=6
  assert.deepEqual(p.webPoint,ghost)
  advance(p,{web:true,aim:2,point:ghost},100)
  assert.ok(Math.hypot(p.x-ghost.x,p.z-ghost.z,p.y+1.1-ghost.y)<=p.webLength+.001)
  advance(p,{...cast,point},100)
  assert.deepEqual(p.webPoint,point)
  assert.ok(Math.hypot(p.x-point.x,p.z-point.z,p.y+1.1-point.y)<=p.webLength+.001)
  advance(p,{...cast,point,jump:true})
  advance(p,{...cast,point:{...point}},5)
  assert.equal(p.webTarget,-1)
  assert.equal(p.webPoint,null)
  advance(p,{...cast,point:ghost})
  assert.equal(p.webTarget,2)
  advance(p,cast)
  assert.equal(p.webTarget,1)
})

test('Invalid explicit points cannot fall back to an island in the camera direction',async()=>{
  const {canAttach}=await import('../public/physics.js')
  const p=createPlayer(level)
  for(const point of [null,{}, {...ghost,i:0},{...ghost,i:1.5},{...ghost,i:12},
    {...ghost,x:NaN},{...ghost,x:9},{...ghost,y:5},{...ghost,y:3.5},
    {...edge,y:2},{...edge,y:-5},{...edge,x:-6},{i:3,x:0,y:0,z:-30}]){
    assert.equal(canAttach(p,level,point),false)
    advance(p,{...cast,point})
    assert.equal(p.webTarget,-1)
    assert.equal(p.webPoint,null)
    assert.ok(!p.started)
  }
  assert.equal(canAttach(p,level,{i:2,x:7,y:4.8,z:0}),true)
  assert.equal(canAttach(p,level,{...edge,y:-2.2,z:-8}),true)
  const far={platforms:[level.platforms[0],{...level.platforms[1],z:-28}]}
  assert.equal(canAttach(p,far,{i:1,x:0,y:0,z:-28}),true)
  assert.equal(canAttach(p,far,{i:1,x:0,y:0,z:-28.01}),false)
})

test('A stale held point cannot pull the player back after automatic respawn',()=>{
  const p=createPlayer(level)
  Object.assign(p,{y:-12,ground:-1,grounded:false})
  const input={...cast,point:ghost}
  advance(p,input,5)
  assert.equal(p.falls,1)
  assert.equal(p.webPoint,null)
  assert.equal(p.ground,0)
  advance(p,{})
  advance(p,input)
  assert.deepEqual(p.webPoint,ghost)
})

test('A jump wins over a simultaneous change of aim and does not automatically recast',()=>{
  for(const next of [cast,{...cast,point:edge}]){
    const p=createPlayer(level)
    advance(p,{...cast,point:ghost},12)
    advance(p,{...next,jump:true})
    advance(p,next,3)
    assert.equal(p.webTarget,-1)
    assert.equal(p.webPoint,null)
  }
})

test('Room peers see the precise point, immediate retarget and cleanup on pause',async t=>{
  const url=await serve(t)
  const spider=await join(url,'spider')
  const peer=await join(url,'cat')
  const input={type:'input',x:0,z:0,web:true,aim:0}
  const runner=packet=>packet.players.find(p=>p.id===spider.id)
  const shot=async(seq,point)=>{
    spider.send({...input,seq,point})
    return runner(await peer.read(m=>runner(m).ack===seq)).state
  }
  const target={i:11,x:5,y:2.5,z:-6.5}
  assert.deepEqual((await shot(1,{...target,extra:'discard'})).webPoint,target)
  const other={...target,x:3.75}
  assert.deepEqual((await shot(2,other)).webPoint,other)
  // The exact nearest island depends on elapsed simulation ticks between packets.
  const auto=await shot(3,undefined)
  const targetBlock=playableLevel(levels[0]).platforms[auto.webTarget]
  assert.ok(targetBlock)
  assert.deepEqual(auto.webPoint,{i:auto.webTarget,...webPoint(targetBlock)})
  assert.deepEqual((await shot(4,target)).webPoint,target)
  spider.send({type:'pause',paused:true})
  const paused=runner(await peer.read(m=>runner(m).state.paused)).state
  assert.equal(paused.webTarget,-1)
  assert.equal(paused.webPoint,null)
  assert.equal(paused.webHeld,false)
})

test('A fast explicit tap retains its target until consumed and misses remain misses',async t=>{
  const url=await serve(t)
  const player=await join(url,'spider')
  const input={type:'input',x:0,z:0,web:true,aim:0}
  player.send({...input,point:{i:11,x:99,y:0,z:0},seq:1})
  const miss=await player.read(m=>m.players[0].ack===1)
  assert.equal(miss.players[0].state.started,false)
  player.send({...input,web:false,seq:2})
  player.send({...input,point:{i:11,x:5,y:2.5,z:-6.5},seq:3})
  player.send({...input,web:false,seq:4})
  const tap=await player.read(m=>m.players[0].ack===4)
  const p=tap.players[0].state
  assert.ok(p.vx>0 && p.vz<0)
  assert.equal(p.webPoint,null)
})

test('Retargeting then releasing in a single network tick preserves the second pull',async t=>{
  const url=await serve(t)
  const player=await join(url,'spider')
  const input={type:'input',x:0,z:0,web:true,aim:0}
  player.send({...input,point:{i:1,x:0,y:0,z:-8},seq:1})
  await player.read(m=>m.players[0].ack===1)
  player.send({...input,point:{i:11,x:5,y:2.5,z:-6.5},seq:2})
  player.send({...input,web:false,seq:3})
  const release=await player.read(m=>m.players[0].ack===3)
  const p=release.players[0].state
  assert.ok(p.vx>0 && p.vz<0)
  assert.equal(p.webPoint,null)
})
