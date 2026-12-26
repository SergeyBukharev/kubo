import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from 'three'
import {levels,playableLevel,validateLevel} from '../public/levels.js'
import {jumpReach,hasCoin,createPlayer,stepPlayer,TICK,canAttach} from '../public/physics.js'
import {buildWorld,platformMesh} from '../public/world.js'
import {chaseCamera} from '../public/chase.js'
import {createWebPicker} from '../public/web-pick.js'

const custom={name:'Поворот',theme:1,platforms:[
  {x:-27,y:2,z:-35,w:14,d:8,type:'start'},
  {x:-15,y:3,z:-35,w:3,d:4,type:'normal'},
  {x:-11,y:4,z:-40,w:4,d:4,type:'ghost'},
  {x:-6,y:4,z:-36,w:7,d:4,type:'check'},
  {x:-6,y:5,z:-27,w:8,d:6,type:'finish'}
]}
const islands=level=>level.platforms.filter(p=>p.type==='island')
const gap=(a,b)=>Math.hypot(Math.max(0,Math.abs(a.x-b.x)-(a.w+b.w)/2),
  Math.max(0,Math.abs(a.z-b.z)-(a.d+b.d)/2))

test('Generated islands follow translated user routes, preserve editor data and skip training',()=>{
  const original=structuredClone(custom)
  const move=p=>({...p,x:p.x+30,y:p.y-4,z:p.z-60})
  const level=playableLevel(custom)
  assert.ok(islands(level).length>=2)
  assert.deepEqual(custom,original)
  assert.equal(validateLevel(custom),null)
  assert.deepEqual(level.platforms.slice(0,custom.platforms.length),custom.platforms)
  assert.deepEqual(playableLevel(original),level)
  assert.equal(playableLevel(level),level)
  assert.deepEqual(islands(playableLevel({...custom,platforms:custom.platforms.map(move)})),islands(level).map(move))
  const room={...custom,training:true}
  assert.equal(playableLevel(room),room)
})

test('Every island has room and a jump in both directions, even on dense courses',()=>{
  const dense={...custom,platforms:Array.from({length:64},(_,i)=>({
    x:10*(i%8)-35,z:-18*Math.floor(i/8),y:i%6,w:14,d:14,
    type:i===0?'start':i===63?'finish':'normal'
  }))}
  for(const course of [...levels,custom,dense]){
    const level=playableLevel(course), scenery=islands(level)
    assert.ok(scenery.length>=2&&scenery.length<=24)
    assert.ok(scenery.some(b=>b.mill))
    for(const b of scenery){
      assert.ok(level.platforms.every(a=>a===b||gap(a,b)>=2))
      assert.ok(course.platforms.some(a=>a.type!=='ghost'&&a.type!=='spring'&&
        gap(a,b)<jumpReach(Math.abs(a.y-b.y))))
      assert.ok(!hasCoin(b))
    }
  }
})

test('East-west routes get both banks of islands without mountain scenery cutting through them',()=>{
  const level=playableLevel({...custom,platforms:Array.from({length:11},(_,i)=>({
    x:-40+i*8,y:0,z:0,w:6,d:6,type:i===0?'start':i===10?'finish':'normal'
  }))})
  assert.ok(islands(level).some(p=>p.z<0)&&islands(level).some(p=>p.z>0))
  const renderer={
    domElement:{height:400},getDrawingBufferSize(size){return size.set(400,400)},
    getRenderTarget(){},setRenderTarget(){},getClearAlpha(){},getClearColor(){},setClearColor(){},
    render(scene){this.background??=scene}
  }
  buildWorld(new Scene(),level,renderer,12)(0,new PerspectiveCamera(),[])
  const mountains=renderer.background.children.find(m=>m.isMesh&&!m.isInstancedMesh)
  const vertices=mountains.geometry.attributes.position
  for(let i=0;i<vertices.count;i++){
    const point={x:vertices.getX(i),z:vertices.getZ(i),w:0,d:0}
    assert.ok(level.platforms.every(p=>gap(point,p)>2))
  }
})

test('A repeated spring pattern cannot starve a long route of safe side islands',()=>{
  const level=playableLevel({...custom,platforms:Array.from({length:27},(_,i)=>({
    x:0,y:0,z:-6*i,w:4,d:4,type:i===0?'start':i===26?'finish':i%2?'spring':'normal'
  }))})
  assert.ok(islands(level).some(p=>p.z>-20))
  assert.ok(islands(level).some(p=>p.z<-130))
})

test('Cliff bodies stop the camera and deep stone faces accept the spider web',()=>{
  const level=playableLevel(levels[0]), player=createPlayer(level)
  for(const type of ['start','island']){
    const i=level.platforms.findIndex(p=>p.type===type), b=level.platforms[i]
    const camera=new PerspectiveCamera()
    chaseCamera(camera,[{x:0,y:5.25,z:4,w:6,d:2,type}])(.016,player,0,0)
    assert.ok(camera.position.z<3)
    const mesh=platformMesh(b),pos=mesh.geometry.attributes.position
    let min=b.y
    for(let j=0;j<mesh.userData.webFaces.terrainFaces*3;j++)min=Math.min(min,pos.getY(j))
    assert.ok(min<b.y-3.36)
    const below={x:b.x,y:b.y-8,z:b.z,ground:-1}
    assert.ok(canAttach(below,level,{i,x:b.x,y:min,z:b.z}))
    assert.ok(!canAttach(below,level,{i,x:b.x,y:b.y-7,z:b.z}))
  }
})

test('Terrain meshes, spider hits and landings share the same index for every visible island',()=>{
  for(const course of [...levels,custom]){
    const level=playableLevel(course)
    const scene=new Scene(), meshes=[], camera=new PerspectiveCamera(57,1,.05,100)
    buildWorld(scene,level,{domElement:{height:400}},12,meshes)
    assert.equal(scene.children.filter(m=>m.material===meshes[0].material).length,
      level.platforms.filter(b=>b.type!=='ghost').length)
    const pick=createWebPicker(camera,level,meshes)
    for(const b of islands(level)){
      const p=createPlayer(level), i=level.platforms.indexOf(b)
      Object.assign(p,{x:b.x,y:b.y+1,z:b.z,ground:-1,grounded:false})
      camera.position.set(b.x,b.y+7,b.z+2)
      camera.lookAt(b.x,b.y,b.z)
      camera.updateMatrixWorld()
      const hit=pick(p,200,200,400,400,0)
      assert.ok(hit.valid)
      assert.equal(hit.point.i,i)
      for(let n=0;n<30;n++)stepPlayer(p,{},level,TICK)
      assert.ok(p.grounded&&!p.finished)
      assert.equal(p.ground,i)
      assert.deepEqual(p.coins,[])
    }
  }
})
