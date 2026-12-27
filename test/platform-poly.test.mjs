import {test} from 'node:test'
import assert from 'node:assert/strict'
import {platformMesh} from '../public/world.js'

const tile=type=>platformMesh({type,x:0,y:0,z:0,w:6,d:6})

test('each start pointer is one upward-facing triangle directed down the course',()=>{
  const m=tile('start'),{padStart,padEnd}=m.userData.webFaces
  assert.equal(padEnd-padStart,2)
  const {position,normal}=m.geometry.attributes
  for(let i=3*padStart;i<3*padEnd;i+=3){
    assert.equal(normal.getY(i),1)
    assert.ok(position.getZ(i)<position.getZ(i+1))
    assert.equal(position.getZ(i+1),position.getZ(i+2))
    assert.ok(position.getX(i+2)-position.getX(i+1)<1)
  }
})

test('ice, spring and checkpoint markings are compact and face the player above them',()=>{
  for(const [type,limit] of [['ice',6],['check',23],['spring',39]]){
    const m=tile(type),{padStart,padEnd}=m.userData.webFaces
    assert.ok(padEnd>padStart&&padEnd-padStart<=limit,type)
    assert.equal(m.geometry.attributes.normal.getY(3*padEnd-1),1,type)
  }
})

test('platform triangle limits include moving parts and keep the base sealed',()=>{
  for(const [type,limit] of Object.entries({normal:180,start:1000,check:280,finish:390,spikes:300,sweeper:400})){
    const m=tile(type)
    let count=0
    m.traverse(o=>count+=o.geometry.attributes.position.count/3)
    assert.ok(count<=limit,type+' uses '+count)
    const {normal}=m.geometry.attributes
    const {terrainFaces}=m.userData.webFaces
    let bottom=0
    for(let i=0;i<3*terrainFaces;i+=3)if(normal.getY(i)===-1)bottom++
    assert.equal(bottom,6,'one octagonal bottom')
  }
})
