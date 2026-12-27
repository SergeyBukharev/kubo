import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Vector3} from 'three'
import {training} from '../public/training.js'
import {buildTrainingWorld} from '../public/training-world.js'

const scene=new Scene()
buildTrainingWorld(scene,training)
const meshes=scene.children.filter(m=>m.isMesh)
const count=g=>(g.index?.count??g.attributes.position.count)/3
const hall=meshes.find(m=>m.material.vertexColors).geometry

test('The training hall and painted floor stay within two draws and 4k triangles',()=>{
  assert.equal(meshes.length,2)
  assert.ok(meshes.reduce((n,m)=>n+count(m.geometry),0)<4000)
})

// The stroke is lifted slightly off the base to avoid z-fighting. Verify
// the paint from both playable sides, including the winding for culling.
test('Each training arrow is one compact front-facing triangle',()=>{
  function marks(axis,plane,normal){
    const arrows=[]
    for(let i=0;i<count(hall)*3;i+=3){
      const points=[i,i+1,i+2].map(j=>new Vector3().fromBufferAttribute(
        hall.attributes.position,hall.index?.getX(j)??j))
      if(!points.every(p=>Math.abs(p[axis]-plane)<.0001))continue
      const [a,b,c]=points
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a))[axis]*normal>0)
      arrows.push(points)
    }
    return arrows
  }
  const start=marks('y',1.026,1).filter(tri=>tri.every(v=>Math.abs(v.x)<1.1))
  assert.equal(start.length,6)
  for(const tri of start){
    assert.ok(tri.every(p=>Math.abs(p.x)<.76))
    const [tip,left,right]=tri.sort((a,b)=>Math.abs(b.z)-Math.abs(a.z))
    assert.equal(left.z,right.z)
    assert.ok(Math.abs(tip.x)<.001)
  }
  const deck=training.platforms.find(p=>p.type==='deck')
  const deckMarks=marks('y',deck.y+.026,1).filter(tri=>tri.every(v=>
    Math.abs(v.x-deck.x)<deck.w/2&&Math.abs(v.z-deck.z)<deck.d/2))
  assert.equal(deckMarks.length,2)
  for(const tri of deckMarks){
    const [tip,a,b]=tri.sort((a,b)=>Math.abs(b.z-deck.z)-Math.abs(a.z-deck.z))
    assert.equal(a.z,b.z)
    assert.equal(tip.x,deck.x)
  }
  const wall=training.platforms.find(p=>p.type==='wall')
  for(const side of [-1,1]){
    const plane=wall.x+side*(wall.w/2+.026)
    const arrows=marks('x',plane,side)
    assert.equal(arrows.length,2*Math.floor(wall.d/4))
    for(const tri of arrows){
      const [tip,a,b]=tri.sort((a,b)=>a.z-b.z)
      assert.equal(a.z,b.z)
      assert.ok(tip.z<a.z&&Math.abs(a.y-b.y)<2.4)
    }
  }
})
