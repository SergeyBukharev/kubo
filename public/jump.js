// jump is a single press, jumpDown is the physical key/finger state. Keeping
// them separate also preserves taps shorter than one simulation step.
export const COYOTE_TIME = .120
export const JUMP_BUFFER = .145
const RELEASE_SPEED = .66

export function updateJump(p,input,dt) {
  const press=!!input.jump && !p.jumpHeld
  p.jumpHeld=!!input.jump
  p.buffer=press ? JUMP_BUFFER : Math.max(0,p.buffer-dt)
  p.grace=p.grounded ? COYOTE_TIME : Math.max(0,p.grace-dt)
  if(p.grounded)p.cuttable=false
  return press
}

export function launch(p,speed,manual=true) {
  p.vy=speed
  p.buffer=p.grace=0
  p.cuttable=manual
}

export function cutJump(p,input) {
  if(!p.cuttable)return
  if(p.vy<=0)p.cuttable=false
  // Older clients and scripted runners send only impulses. Their normal
  // arc is the fully held jump used by the editor's range estimate.
  else if(input.jumpDown===false){
    p.vy*=RELEASE_SPEED
    p.cuttable=false
  }
}
