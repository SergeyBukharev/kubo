import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {levels} from '../public/levels.js'
import {buildWorld} from '../public/world.js'
import {training} from '../public/training.js'
import {buildTrainingWorld} from '../public/training-world.js'
import {createWebPicker} from '../public/web-pick.js'

const renderer={
  domElement:{height:128},getDrawingBufferSize(size){return size.set(240,128)},
  getRenderTarget(){},setRenderTarget(){},getClearAlpha(){},getClearColor(){},setClearColor(){},render(){}
}

test('Each island theme keeps its own mist after dark, with one light batch that fades out by day',()=>{
  const mist=new Set(),camera=new PerspectiveCamera()
  for(const level of levels){
    for(const hour of [0,12]){
      const scene=new Scene()
      buildWorld(scene,level,renderer,hour)(0,camera,[])
      const lights=scene.children.filter(m=>m.isPoints&&m.visible)
      assert.equal(lights.length,hour===0?1:0)
      if(hour===0)mist.add(scene.fog.color.getHex())
    }
  }
  assert.equal(mist.size,levels.length)
})

test('The finish flag follows the marked training deck and cannot catch a web',()=>{
  const platforms=training.platforms.map(p=>({...p,goal:false}))
  const goal=platforms.find(p=>p.type==='deck'&&p.w>=5&&p.d>=8)
  goal.goal=true
  const level={...training,platforms},scene=new Scene()
  buildTrainingWorld(scene,level)
  const camera=new PerspectiveCamera(60,1,.1,150)
  camera.position.set(goal.x,goal.y+4.5,goal.z+3)
  camera.updateMatrixWorld()
  const meshes=scene.children.filter(m=>m.isMesh)
  const ray=new Raycaster()
  const shades=[]
  for(const offset of [-1.5,-.8,-.1,.6,1.3]){
    ray.set(new Vector3(goal.x+offset,goal.y+4.2,goal.z+3),new Vector3(0,0,-1))
    const hit=ray.intersectObjects(meshes,false)[0]
    assert.ok(hit&&Math.abs(hit.point.z-(goal.z-goal.d/2))<1)
    shades.push(new Color().fromBufferAttribute(hit.object.geometry.attributes.color,hit.face.a))
  }
  assert.ok(shades.some(c=>c.r>.8&&c.g>.35&&c.b<.25))
  assert.ok(shades.some(c=>c.r<.1&&c.b<.2))
  const target=createWebPicker(camera,level,meshes)({...goal,ground:-1},100,100,200,200)
  assert.ok(!target||target.point.z<goal.z-goal.d/2)
})
