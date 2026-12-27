import * as T from 'three'

// Build the low-poly scenery into batches. Transform primitive templates once, at load time.
const box=new T.BoxGeometry(), sphere=new T.OctahedronGeometry(1,0)
const primitives=new Map()
const cache=(key,fn)=>{
  if(!primitives.has(key)) primitives.set(key, fn())
  return primitives.get(key)
}
const transform=new T.Matrix4(),euler=new T.Euler(),quat=new T.Quaternion()
const point=new T.Vector3(),scale=new T.Vector3(),color=new T.Color()
export const matte=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})

// An instanced draw has one shared bounding box. Remove individual rings
// outside the viewport before uploading the active matrices.
export function ringViewport(){
  const clip=new T.Matrix4(),frustum=new T.Frustum(),bounds=new T.Sphere(new T.Vector3(),.95)
  return {
    update(camera){frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))},
    contains(center){bounds.center.copy(center);return frustum.intersectsSphere(bounds)}
  }
}
export class Batch {
  positions=[]
  colors=[]
  add(geo,tint,x,y,z,w,h,d,rz=0,ry=0,rx=0){
    transform.compose(point.set(x,y,z),quat.setFromEuler(euler.set(rx,ry,rz,'YXZ')),scale.set(w,h,d))
    color.set(tint)
    const v=geo.attributes.position,idx=geo.index
    for(let i=0,n=idx?idx.count:v.count;i<n;i++){
      point.fromBufferAttribute(v,idx?idx.getX(i):i).applyMatrix4(transform)
      this.positions.push(point.x,point.y,point.z)
      this.colors.push(color.r,color.g,color.b)
    }
  }
  triangle(a,b,c,tint){
    this.positions.push(...a,...b,...c)
    color.set(tint)
    for(let i=0;i<3;i++)this.colors.push(color.r,color.g,color.b)
  }
  quad(a,b,c,d,tint){
    this.triangle(a,b,c,tint)
    this.triangle(c,d,a,tint)
  }
  box(...args){this.add(box,...args)}
  ball(tint,x,y,z,w,h=w,d=w,rz=0,ry=0){
    this.add(sphere,tint,x,y,z,w,h,d,rz,ry)
  }
  cyl(tint,x,y,z,top,bottom,height,sides=6,rz=0,ry=0,rx=0,open=false){
    const ratio=bottom>0?top/bottom:1
    this.add(cache('column'+ratio+'n'+sides+open,()=>new T.CylinderGeometry(ratio,1,1,sides,1,open)),tint,x,y,z,bottom,height,bottom,rz,ry,rx)
  }
  // Octagonal footprint, cut corners and a tapered cross-section.
  slab(x,y,z,w,d,h,cut,ratio,top,side=top,bottom=side) {
    const a=w/2,b=d/2,c=Math.min(cut,a*.8,b*.8)
    const vertices=[[-a+c,-b],[-a,-b+c],[-a,b-c],[-a+c,b],[a-c,b],[a,b-c],[a,-b+c],[a-c,-b]]
    const high=vertices.map(([u,v])=>[x+u,y,z+v])
    const low=vertices.map(([u,v])=>[x+u*ratio,y-h,z+v*ratio])
    for(let i=1;i<7;i++){
      if(top!==null)this.triangle(high[0],high[i],high[i+1],top)
      if(bottom!==null)this.triangle(low[0],low[i+1],low[i],bottom)
    }
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      this.quad(high[j],high[i],low[i],low[j],side)
    }
  }
  mesh(material=matte,normals=!material.isMeshBasicMaterial){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    if(normals)g.computeVertexNormals()
    g.computeBoundingSphere()
    return new T.Mesh(g,material)
  }
}
export function random(seed=99){
  return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
}
