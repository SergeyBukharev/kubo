import * as T from 'three'

const forward=new T.Vector3(0,0,1),segments=8

// One draw for both strands. Straight shots use just one cylinder per hand.
export function createStrands(runner,planet,reduced=false){
  const thread=new T.CylinderGeometry(.046,.046,1,5,1,true).rotateX(Math.PI/2).translate(0,0,.5)
  const mesh=new T.InstancedMesh(thread,new T.MeshBasicMaterial({color:0xeaffff}),segments*2)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled=mesh.visible=false
  const part=new T.Object3D(),dir=new T.Vector3(),next=new T.Vector3()
  const hand=new T.Vector3(),offset=new T.Vector3(),last=new T.Vector3()
  let start=0

  function update(pos,p,point,time,miss=0){
    if(!point){mesh.visible=false;return}
    if(!mesh.visible||!last.equals(point)){
      last.copy(point)
      start=time
    }
    mesh.visible=true
    const length=miss?Math.max(0,1-Math.abs(miss-.11)/.11)
      :reduced?1:Math.min(1,.18+(time-start)*10)
    // Estimate a parabolic sag from the spare length of the physical tether.
    // Using the chest avoids introducing slack when the hands move.
    const d2=(point.x-p.x)**2+(point.y-p.y-1.1)**2+(point.z-p.z)**2
    const sag=miss?0:Math.min(2.5,.42*Math.sqrt(Math.max(0,(p.webLength||0)**2-d2)))
    const curved=planet&&!miss
    const steps=curved||sag>.04?segments:1
    mesh.count=0
    for(let side=0;side<2;side++){
      runner.webHand(hand,side)
      part.position.copy(hand)
      if(curved)offset.subVectors(hand,planet.project(next,pos.x,pos.y+1.1,pos.z))
      for(let i=1;i<=steps;i++){
        const t=length*i/steps,drop=4*t*(1-t)*sag
        if(curved){
          // Local height points away from the planet even on its far side.
          const y=(pos.y+1.1)*(1-t)+point.y*t-drop
          planet.project(next,pos.x+(point.x-pos.x)*t,Math.max(0,y),pos.z+(point.z-pos.z)*t)
          next.addScaledVector(offset,1-t)
        }else next.lerpVectors(hand,point,t).y-=drop
        dir.subVectors(next,part.position)
        part.scale.z=dir.length()
        if(part.scale.z>.0001){
          part.quaternion.setFromUnitVectors(forward,dir.divideScalar(part.scale.z))
          part.updateMatrix()
          mesh.setMatrixAt(mesh.count++,part.matrix)
        }
        part.position.copy(next)
      }
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    mesh.removeFromParent()
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
  return {mesh,update,dispose}
}
