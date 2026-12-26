import test from 'node:test'
import assert from 'node:assert/strict'
import {levels} from '../public/levels.js'
import {decodeMap} from '../public/portable.js'

test('Shared level links use the selected map and matching room for host and guest',async t=>{
  const requests=[]
  const mocks={
    window:{}, location:new URL('https://game.example/editor.html'),
    fetch:async(path,options)=>{
      if(path==='/api/config')return Response.json({})
      requests.push({path,body:JSON.parse(options.body)})
      return Response.json({id:'aa003367ef'})
    }
  }
  for(const [key,value] of Object.entries(mocks)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  const {prepareCourse,portableCourse}=await import('../public/course-links.js')
  const level=levels[1]
  const solo=portableCourse(level)
  assert.deepEqual(requests,[])
  assert.equal(solo.href,'./?level=map'+new URL(solo.link).hash)
  assert.deepEqual(decodeMap(new URL(solo.link).hash.slice(5)),level)
  const together=await prepareCourse(level,true)
  assert.match(together.href,/^\.\/\?level=aa003367ef&room=[0-9A-F]{8}$/)
  assert.equal(new URL(together.href,location).href,together.link)
  assert.deepEqual(requests,[{path:'/api/levels',body:{level,initData:''}}])
  assert.equal((await prepareCourse(level)).href,'./?level=aa003367ef')
})
