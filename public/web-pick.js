import {Matrix4,Raycaster,Vector2,Vector3} from 'three'
import {canAttach,WEB_RANGE} from './physics.js'

function surface(mesh,index){
  const faces=mesh.userData.webFaces
  return !faces||index<faces.terrainFaces||(index>=faces.padStart&&index<faces.padEnd)
}

// Aim in CSS pixels. The low-resolution WebGL framebuffer and device pixel
// ratio never enter the calculation.
export function createWebPicker(camera,level,meshes){
  const ray=new Raycaster(),ndc=new Vector2(),hits=[]
  const clip=new Matrix4(),tri=[new Vector3(),new Vector3(),new Vector3()]
  for(const mesh of meshes)mesh.geometry.computeBoundingBox()
  function cast(player,x,y,w,h){
    if(x<0||x>w||y<0||y>h)return null
    ray.setFromCamera(ndc.set(2*x/w-1,1-2*y/h),camera)
    hits.length=0
    ray.intersectObjects(meshes,false,hits)
    for(const {object,faceIndex,point} of hits){
      if(!surface(object,faceIndex))continue
      const target={i:meshes.indexOf(object),x:point.x,y:point.y,z:point.z}
      return {point:target,valid:canAttach(player,level,target)}
    }
    return null
  }
  return (player,x,y,w,h,assist=0)=>{
    if(!(w>0&&h>0&&x>=0&&x<=w&&y>=0&&y<=h))return null
    const hit=cast(player,x,y,w,h)
    // A direct hit always wins, even if the platform is out of range.
    if(hit||!(assist>0))return hit
    // A near miss can touch either side of a narrow gap. Find the closest
    // projected surface, then cast once more to check range and occlusion.
    let closest=assist*assist,px,py
    for(let i=0;i<meshes.length;i++){
      if(i===player.ground)continue
      const mesh=meshes[i],bounds=mesh.geometry.boundingSphere
      // Batches store positions in world space. Skip distant or off-ray pads.
      if(bounds.center.distanceTo(player)>WEB_RANGE+bounds.radius)continue
      const far=bounds.center.distanceTo(ray.ray.origin)+bounds.radius
      const margin=2*far*assist/(h*camera.projectionMatrix.elements[5])
      if(ray.ray.distanceToPoint(bounds.center)>bounds.radius+margin)continue
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld)
      const pos=mesh.geometry.attributes.position
      for(let j=0;j<pos.count;j+=3){
        if(!surface(mesh,j/3))continue
        for(let k=0;k<3;k++){
          const v=tri[k].fromBufferAttribute(pos,j+k).applyMatrix4(clip)
          v.x=(1+v.x)*w/2-x
          v.y=(1-v.y)*h/2-y
        }
        if(tri.some(v=>Math.abs(v.z)>1))continue
        for(let k=0;k<3;k++){
          const a=tri[k],b=tri[(k+1)%3],c=tri[(k+2)%3]
          const dx=b.x-a.x,dy=b.y-a.y
          const t=Math.max(0,Math.min(1,-(a.x*dx+a.y*dy)/(dx*dx+dy*dy||1)))
          const u=a.x+t*dx,v=a.y+t*dy,d2=u*u+v*v
          if(d2>=closest)continue
          closest=d2
          // Nudge into the triangle so rounding cannot miss a silhouette edge.
          px=x+u+(a.x+b.x+c.x-3*u)*.00001
          py=y+v+(a.y+b.y+c.y-3*v)*.00001
        }
      }
    }
    const nearby=px===undefined?null:cast(player,px,py,w,h)
    return nearby?.valid?nearby:null
  }
}
