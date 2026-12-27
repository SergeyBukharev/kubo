import test from 'node:test'
import assert from 'node:assert/strict'
import {updateFinish} from '../server/finish.mjs'
import {cleanNickname} from '../public/nickname.js'
import * as hud from '../public/finish.js'

const cat={id:1,name:'Тихон',skin:'cat'}
const fox={id:2,name:'Рыж',skin:'rabbit'}
const room=()=>({members:new Map(),finishers:[]})

test('nickname cleanup handles invalid input, Unicode controls and complete characters',()=>{
  assert.equal(cleanNickname({name:'someone'}),'')
  assert.equal(cleanNickname('\u2066  \u0000\ud800\ufeff'),'')
  assert.equal(cleanNickname('  ёлка\n   42  '),'ёлка 42')
  assert.equal(cleanNickname('👻'.repeat(20)),'👻'.repeat(16))
})

test('sphere counts the first circuit once and a new run can qualify again',()=>{
  const r=room(),state={finished:false,laps:0}
  const member={player:{...cat,state}}
  const lap=n=>{
    state.laps=n
    updateFinish(r,member,8)
    return r.finishers
  }
  assert.deepEqual(lap(0),[])
  assert.deepEqual(lap(1),[cat])
  assert.deepEqual(lap(3),[cat])
  assert.equal(state.finished,false)
  assert.deepEqual(lap(0),[])
  assert.deepEqual(lap(1),[cat])
})

test('a public room keeps the first finisher and active runners as new guests cycle through',()=>{
  const r=room()
  const finish=id=>{
    const member={player:{...cat,id,state:{finished:true}}}
    r.members.set(id,member)
    updateFinish(r,member,3)
  }
  finish(1)
  r.members.delete(1)
  finish(2)
  for(let i=3;i<=50;i++){
    finish(i)
    r.members.delete(i)
  }
  assert.deepEqual(r.finishers.map(p=>p.id),[1,2,50])
})

test('compact finish view switches from winner to own avatar without changing race order',()=>{
  const players=[{...fox,state:{finished:false}}]
  const waiting=hud.finishRows(players,fox.id,[cat])
  assert.deepEqual(waiting.filter(r=>r.featured).map(r=>r.name),['Тихон'])
  const finished=hud.finishRows(players,fox.id,[cat,fox])
  assert.deepEqual(finished.map(r=>r.name),['Тихон','Рыж'])
  assert.deepEqual(finished.filter(r=>r.featured).map(r=>[r.place,r.skin]),[[2,'rabbit']])
})

test('solo finish view is empty until the first lap or the finish platform',()=>{
  const state={finished:false,laps:0}
  const rows=()=>hud.finishRows([{...cat,state}],cat.id)
  assert.deepEqual(rows(),[])
  state.laps=1
  assert.equal(rows()[0].place,1)
  state.laps=0
  state.finished=true
  assert.equal(rows()[0].skin,'cat')
})
