// All lengths in metres. Rendering and simulation share the same dimensions
// and per-runner clock, including pauses and the cat's slow motion.
export const spikeHalfWidth=b=>Math.min(2.25,b.w*.32)
export const armRadius=b=>Math.min(3,Math.min(b.w,b.d)*.43)
export const beamHalfWidth=b=>b.w/2-.28
export const armAngle=time=>time*Math.PI/2
export const laserOn=time=>time%3.2<1.6

// A little more forgiving than the full footprint used to catch ledges.
const radius=.27
export function hitsObstacle(p,b,anyPhase=false) {
  if(b.type!=='spikes' && b.type!=='sweeper' && b.type!=='laser')return false
  const y=p.y-b.y
  if(y<-.14 || y>.8)return false
  const x=p.x-b.x,z=p.z-b.z
  if(b.type==='spikes')return y<.73 && Math.abs(z)<.33+radius && Math.abs(x)<spikeHalfWidth(b)+radius
  if(b.type==='laser')return (anyPhase || laserOn(p.obstacleTime)) && Math.abs(z)<.1+radius && Math.abs(x)<beamHalfWidth(b)+radius
  // A spawn point must be safe for the entire revolution of the arm.
  if(anyPhase)return y<.61 && Math.hypot(x,z)<Math.hypot(armRadius(b)+radius,.14+radius)
  const a=armAngle(p.obstacleTime),c=Math.cos(a),s=Math.sin(a)
  // Rotate the foot into the bar's local frame (Three's positive Y rotation).
  return y<.61 && Math.abs(x*s+z*c)<.14+radius && Math.abs(x*c-z*s)<armRadius(b)+radius
}
