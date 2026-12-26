import {Box3,Vector3,Ray,MathUtils} from 'three'

// The same yaw drives movement and orbit. Only the framing drifts, never the controls.
export function chaseCamera(camera,platforms,bounds){
  const rocks=platforms.filter(p=>p.type!=='ghost'&&p.type!=='floor').map(({x,y,z,w,d})=>new Box3(
    new Vector3(x-w/2-.12,bounds?0:y-1.65,z-d/2-.12),
    new Vector3(x+w/2+.12,y+.18,z+d/2+.12)))
  const ray=new Ray(),hit=new Vector3()
  const shoulder=new Vector3(),goal=new Vector3()
  let y,leadX=0,leadZ=0,run=0,drop=0,reach=7,falls
  return (dt,p,yaw,tilt)=>{
    if(y===undefined||falls!==p.falls||!p.started||Math.abs(p.y-y)>5){
      y=p.y
      leadX=leadZ=drop=0
      shoulder.set(0,0,0)
      falls=p.falls
    }
    const target=p.grounded?p.y:MathUtils.clamp(y,p.y-.65,p.y+.2)
    y=MathUtils.damp(y,target,p.grounded?14:p.vy<0?9:5,dt)
    run=MathUtils.damp(run,p.started?1:0,4,dt)
    leadX=MathUtils.damp(leadX,p.vx*.115,6,dt)
    leadZ=MathUtils.damp(leadZ,p.vz*.115,6,dt)
    const portrait=camera.aspect<.86
    // Reveal the landing area on descent. Keep a manual orbit in control.
    const falling=p.grounded?0:MathUtils.clamp((-p.vy-2)*.013,0,.11)
    drop=MathUtils.damp(drop,falling,7,dt)
    const pitch=(portrait?.29:.237)+tilt+run*.172+drop*Math.max(0,1-Math.abs(tilt)*4)
    const targetLength=portrait?6.7:6.08
    const cos=Math.cos(pitch)
    ray.origin.set(p.x+leadX,y+2.05,p.z+leadZ)
    ray.direction.set(cos*Math.sin(yaw),Math.sin(pitch),cos*Math.cos(yaw))
    if(bounds){
      // Move the camera away from the contact face to show the stride.
      // The boom starts at the runner, so look-ahead cannot push it through a wall.
      const {minX,maxX,minZ,maxZ,height}=bounds
      shoulder.lerp(goal.set(p.wallX||0,0,p.wallZ||0),1-Math.exp(-dt*7))
      goal.copy(ray.origin).addScaledVector(ray.direction,targetLength).addScaledVector(shoulder,2.1)
      goal.x=MathUtils.clamp(goal.x,minX+.3,maxX-.3)
      goal.z=MathUtils.clamp(goal.z,minZ+.3,maxZ-.3)
      goal.y=MathUtils.clamp(goal.y,.65,height-1.35)
      ray.origin.set(p.x,Math.min(p.y+1.12,height-1.45),p.z)
      ray.direction.subVectors(goal,ray.origin)
      let limit=ray.direction.length()
      ray.direction.normalize()
      for(const rock of rocks)if(ray.intersectBox(rock,hit))
        limit=Math.min(limit,Math.max(.04,hit.distanceTo(ray.origin)-.1))
      reach=Math.min(limit,MathUtils.damp(reach,limit,8,dt))
      camera.position.copy(ray.origin).addScaledVector(ray.direction,reach)
      // When backed into a corner, rise above the runner instead of hiding them.
      camera.position.y=Math.min(height-1.35,camera.position.y+Math.max(0,3.3-reach))
      const blend=Math.min(1,reach/4)
      camera.lookAt(p.x+(leadX+shoulder.x*.65)*blend,ray.origin.y+(.76+y-p.y)*blend,p.z+(leadZ+shoulder.z*.65)*blend)
      camera.updateMatrixWorld()
      return
    }
    let limit=targetLength
    for(const rock of rocks){
      if(ray.intersectBox(rock,hit)&&!rock.containsPoint(ray.origin))
        limit=Math.min(limit,Math.max(1.8,hit.distanceTo(ray.origin)-.2))
    }
    reach=Math.min(limit,MathUtils.damp(reach,targetLength,6,dt))
    camera.position.copy(ray.origin).addScaledVector(ray.direction,reach)
    camera.rotation.set(-pitch,yaw,0,'YXZ')
    camera.updateMatrixWorld()
  }
}
