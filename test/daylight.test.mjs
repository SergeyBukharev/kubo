import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localHour, solarCycle, previewMinutes} from '../public/daylight.js'

test('the editor can preview midnight without overriding the clock on ordinary links',()=>{
  for(const [text,minutes] of [['',null],['preview=',null],['preview=0',0],['preview=1439',1439],['preview=1440',null]]){
    assert.equal(previewMinutes(new URLSearchParams(text)),minutes)
  }
})

test('the local clock, including minutes, drives a full day and night',()=>{
  assert.equal(localHour(new Date(2026,5,12,19,30)),19.5)
  assert.equal(solarCycle(12).day,1)
  assert.equal(solarCycle(0).day,0)
  assert.ok(solarCycle(6).twilight>.8)
  assert.ok(solarCycle(18).twilight>.8)
  assert.deepEqual(solarCycle(24),solarCycle(0))
  assert.ok(solarCycle(9).sun.x<0)
  assert.ok(solarCycle(15).sun.x>0)
  assert.ok(solarCycle(6).sun.y<solarCycle(12).sun.y)
  assert.ok(solarCycle(22).sun.y<0)
})
