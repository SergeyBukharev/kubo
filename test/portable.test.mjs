import test from 'node:test'
import assert from 'node:assert/strict'
import {encodeMap,decodeMap} from '../public/portable.js'
import {levels} from '../public/levels.js'

test('A shared map opens on a fresh device without a database',()=>{
  for(const level of levels){
    const token=encodeMap(level)
    assert.match(token,/^[\w-]+$/)
    assert.deepEqual(decodeMap(token),level)
  }
  const long={...levels[0],name:'Карта из 64 островов 🏝',platforms:[levels[0].platforms[0],...Array(62).fill(levels[0].platforms[1]),levels[0].platforms.at(-1)]}
  assert.ok(encodeMap(long).length<1700)
  assert.deepEqual(decodeMap(encodeMap(long)),long)
  assert.throws(()=>encodeMap({...long,platforms:[]}))
  assert.throws(()=>decodeMap('not-a-map'))
  assert.throws(()=>decodeMap('a'.repeat(2500)))
})
