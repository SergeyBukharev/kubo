import test from 'node:test'
import assert from 'node:assert/strict'
import {levels,playableLevel,validateLevel} from '../public/levels.js'
import {encodeMap,decodeMap} from '../public/portable.js'
import {hasCoin} from '../public/physics.js'
import {platformMesh} from '../public/world.js'

test('Web shortcuts preserve all original platform indices and stay out of custom maps',()=>{
  for(const level of levels){
    const original=structuredClone(level)
    const playable=playableLevel(level)
    assert.deepEqual(level,original)
    assert.deepEqual(playable.platforms.slice(0,level.platforms.length),original.platforms)
    const path=playable.platforms.filter(p=>p.type==='ghost')
    assert.equal(path.length,2)
    assert.deepEqual(playable.platforms.slice(original.platforms.length,original.platforms.length+2),path)
    for(const ghost of path){
      assert.equal(ghost.type,'ghost')
      assert.equal(hasCoin(ghost),false)
      assert.ok(original.platforms.every(p=>Math.abs(ghost.x-p.x)>=(p.w+ghost.w)/2 ||
        Math.abs(ghost.z-p.z)>=(p.d+ghost.d)/2))
    }
    assert.equal(playableLevel(playable),playable)
    assert.ok(!playableLevel(original).platforms.some(p=>p.type==='ghost'))
  }
})

test('Map links preserve old type codes and allow ghost anchors between start and finish',()=>{
  const old='ABnQndC10LHQtdGB0L3Ri9C1INGB0LDQtNGLUAwBQBISAFAMATAKCgFUDQEkCgkBWg4BGAoKA1UOAQwICAFODwEBCQgBThAA9ggIBE4UAOUMDANUFQDYCAgBWhUAzQgIAVoWAL4QDgU'
  const legacy={...levels[0],name:'Небесные сады'}
  assert.deepEqual(decodeMap(old),legacy)
  assert.equal(encodeMap(legacy),old)
  const level=structuredClone(levels[0])
  level.platforms[1].type='ghost'
  assert.equal(validateLevel(level),null)
  assert.deepEqual(decodeMap(encodeMap(level)),level)
  assert.deepEqual(playableLevel(level).platforms.filter(p=>p.type!=='island'),level.platforms)
  for(const index of [0,-1]){
    const invalid=structuredClone(level)
    invalid.platforms.at(index).type='ghost'
    assert.throws(()=>encodeMap(invalid))
  }
})

test('A ghost has a translucent pixel surface and a raised web anchor in every theme',()=>{
  for(const level of levels){
    const ghost=playableLevel(level).platforms.find(p=>p.type==='ghost')
    const {geometry,material}=platformMesh(ghost,level.theme)
    assert.ok(material.transparent)
    assert.equal(material.depthWrite,false)
    assert.ok(material.map.image.data.some((v,i)=>i%4===3&&v>0&&v<255))
    assert.equal(geometry.attributes.uv.count,geometry.attributes.position.count)
    geometry.computeBoundingBox()
    assert.ok(geometry.boundingBox.max.y>ghost.y+.15)
  }
})
