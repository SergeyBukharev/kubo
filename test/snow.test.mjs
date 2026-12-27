import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,MeshLambertMaterial} from 'three'
import {levels,playableLevel} from '../public/levels.js'
import {createPlayer} from '../public/physics.js'
import {createSnow,snowDepth} from '../public/snow.js'

const level=playableLevel(levels[1])
function field(){
  const scene=new Scene(),me=createPlayer(level)
  const snow=createSnow(scene,level,new MeshLambertMaterial())
  snow.update(0,me)
  const surface=scene.getObjectByName('powder-0').geometry
  const {position,color}=surface.attributes
  const height=(x,z)=>{
    let y=Infinity
    for(let i=0;i<position.count;i++){
      if(Math.hypot(position.getX(i)-x,position.getZ(i)-z)<.28)y=Math.min(y,position.getY(i))
    }
    return y
  }
  return {scene,me,snow,height,position,color}
}

test('Snow covers soft landings and some side islands, keeping ice, hazards and markings clear',()=>{
  const {scene}=field()
  for(const b of level.platforms){
    if(b.type==='start'||b.type==='normal'||b.type==='finish'||b.mill)assert.ok(snowDepth(b)>.1)
    else assert.equal(snowDepth(b),0)
  }
  const flakes=scene.getObjectByName('snowfall')
  assert.ok(flakes.isPoints&&flakes.geometry.attributes.position.count<=512)
  assert.equal(scene.getObjectByName('powder-1'),undefined)
  assert.equal(scene.getObjectByName('powder-12'),undefined,'distant finish has no active grid')
})

test('Only grounded feet press the grid, hold it down, then leave a depression which fills completely',()=>{
  const {me,snow,height,position,color}=field()
  const before=height(0,0),terrain=position.array.slice(),tint=color.array.slice()
  const hero={}
  snow.press(hero,{...me,grounded:false},me,1)
  snow.update(1,me)
  assert.equal(height(0,0),before)
  for(let t=2;t<=10;t++){
    snow.press(hero,me,me,t)
    snow.update(t,me)
  }
  const deep=height(0,0)
  assert.ok(deep>=0&&before-deep>.09)
  assert.equal(height(1,0),before)
  assert.notDeepEqual(color.array,tint)
  snow.update(14,me)
  assert.ok(height(0,0)>deep&&height(0,0)<before)
  snow.update(20,me)
  assert.deepEqual(position.array,terrain)
  assert.deepEqual(color.array,tint)
  const revision=position.version
  snow.update(21,me)
  assert.equal(position.version,revision,'an idle island does not upload its grid')
})

test('Separate runners leave spaced impressions, without stamping across jumps and teleports',()=>{
  const {me,snow,height}=field(),a={},b={}
  const initial=height(0,0)
  for(let t=0;t<8;t++){
    const pos={...me,z:2-.58*t}
    snow.press(a,pos,pos,t*.08)
    snow.press(b,me,{...me,x:2},t*.08)
    snow.update(t*.08,me)
  }
  assert.ok(height(2,0)<initial-.08,'remote projected position')
  assert.ok(height(0,0)<initial-.06&&height(0,2)<initial-.08,'footsteps')
  assert.equal(height(1,0),initial)
  snow.press(b,me,{...me,x:-2},1)
  snow.update(1,me)
  assert.ok(height(-2,0)<initial-.08)
  assert.equal(height(-1,0),initial)
})

test('A short final step keeps the actual contact point pressed until the hero moves again',()=>{
  const {me,snow,height}=field(),hero={}
  const before=height(.5,0)
  snow.press(hero,me,me,0)
  snow.update(0,me)
  me.x=.5
  for(let t=1;t<=10;t++){
    snow.press(hero,me,me,t)
    snow.update(t,me)
  }
  assert.ok(height(.5,0)<before-.09)
})

test('Distant clean grids are freed and can be revisited',()=>{
  const {me,snow,scene}=field()
  const finish=level.platforms[12]
  const first=scene.getObjectByName('powder-0')
  let disposed=false
  first.geometry.addEventListener('dispose',()=>{disposed=true})
  snow.update(2,finish)
  assert.ok(disposed)
  assert.ok(scene.getObjectByName('powder-12'))
  snow.update(3,me)
  assert.ok(scene.getObjectByName('powder-0'))
})

test('Untouched and recovered snow uses coarse faces, while active prints get the detailed grid',()=>{
  const {scene,snow,me}=field(),geometry=scene.getObjectByName('powder-0').geometry
  const idle=geometry.drawRange.count/3
  assert.ok(idle>0&&idle<=120)
  snow.press({},me,me,0)
  snow.update(0,me)
  assert.ok(geometry.drawRange.count/3>idle)
  let count=0
  scene.traverseVisible(o=>{if(o.isMesh)count+=o.geometry.drawRange.count/3})
  assert.ok(count<3000,'initial snow budget '+count)
  snow.update(10,me)
  assert.equal(geometry.drawRange.count/3,idle)
})
