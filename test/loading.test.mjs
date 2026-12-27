import test from 'node:test'
import assert from 'node:assert/strict'
import {pixelMask,advanceURL} from '../public/loading.js'

test('the next document has the same address for idle preload and actual travel',()=>{
  assert.equal(advanceURL(2,'OPEN',true),'./?level=2')
  assert.equal(advanceURL(3,'FAST',false),'./?level=3&room=FAST')
  assert.equal(advanceURL(2,'A&B',false),'./?level=2&room=A%26B')
})

test('the pixel mask clears from the centre, never repainting a revealed tile',()=>{
  for(const [width,height] of [[390,844],[844,390],[1920,1080],[320,500]]){
    let last=Infinity
    for(let i=0;i<=16;i++){
      const mask=pixelMask(width,height,i/16)
      const rects=[...mask.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+Z/g)]
      const area=rects.reduce((sum,[,,,w,h])=>sum+w*h,0)
      assert.ok(area<=last)
      if(i===0)assert.equal(area,width*height)
      if(i===8){
        assert.ok(area>0&&area<width*height)
        assert.ok(!rects.some(([,x,y,w,h])=>+x<=width/2&&+x + +w>width/2&&+y<=height/2&&+y + +h>height/2))
      }
      if(i===16)assert.equal(area,0)
      last=area
    }
  }
})
