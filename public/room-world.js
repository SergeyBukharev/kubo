import * as T from 'three'
import {createRunner} from './runner.js'
import {inventory} from './focus.js'

const {sin,cos,PI}=Math
const dark='#542d49', wood='#9f4945', honey='#df8950', cream='#ffdda4', jade='#327578', rose='#e25156'
const box=new T.BoxGeometry(),ball=new T.SphereGeometry(.5,8,5),round=new T.CylinderGeometry(.5,.5,1,12)
const lit=new T.MeshLambertMaterial({vertexColors:true,flatShading:true})
const bright=new T.MeshBasicMaterial({vertexColors:true})

// Bake all the planks and trim of each selectable object into a single mesh.
function furniture(build,material=lit){
  const pos=[],colors=[],index=[]
  const point=new T.Vector3(),tint=new T.Color(),mat=new T.Matrix4()
  function piece(color,x,y,z,w,h,d,rx=0,ry=0,rz=0,shape=box){
    mat.makeRotationFromEuler(new T.Euler(rx,ry,rz))
    mat.scale(point.set(w,h,d)).setPosition(x,y,z)
    tint.set(color)
    const base=pos.length/3,src=shape.attributes.position
    for(let i=0;i<src.count;i++){
      point.fromBufferAttribute(src,i).applyMatrix4(mat)
      pos.push(point.x,point.y,point.z)
      colors.push(tint.r,tint.g,tint.b)
    }
    for(const i of shape.index.array)index.push(base+i)
  }
  const disc=(c,x,y,z,w,h,d=w)=>piece(c,x,y,z,w,h,d,0,0,0,round)
  const puff=(c,x,y,z,w,h,d,rz=0)=>piece(c,x,y,z,w,h,d,0,0,rz,ball)
  build(piece,disc,puff)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return new T.Mesh(g,material)
}

function pot(b,d,p,x,y,z,s){
  d('#ffc890',x,y+.26*s,z,.7*s,.52*s)
  d('#f58363',x,y+.48*s,z,.8*s,.15*s)
  for(let i=0;i<8;i++){
    const a=2.4*i
    p(i%2?'#62b87e':'#24886d',x+sin(a)*.33*s,y+(.85+i*.06)*s,z+cos(a)*.29*s,.36*s,.98*s,.31*s,-.9*sin(a))
  }
}
function shell(b,d,p){
  b('#4b2b4a',0,-.32,0,7.34,.54,7.34)
  b(honey,0,-.16,0,7.38,.12,7.38)
  for(let i=0;i<14;i++){
    const z=-3.25+i*.5,x=(i*13%7-3)*.74
    b(['#dc8752','#e59961','#e99956','#f4a96b'][i%4],0,-.055,z,7.13,.109,.489)
    b('#a45544',x,.001,z,.024,.008,.48)
    b('#efb272',x+.49,.004,z-.14,.61,.009,.035)
  }
  b('#cc6a69',0,2.12,-3.54,7.3,4.3,.22)
  b('#a35264',-3.54,2.12,0,.22,4.3,7.3)
  for(let i=0;i<15;i++){
    const t=-3.38+i*.48
    b('#ec8471',t,2.6,-3.42,.08,3.14,.02)
    b('#b35e69',-3.42,2.6,t,.02,3.14,.09)
    b(wood,t,.48,-3.39,.45,.96,.11)
    b('#874356',-3.39,.48,t,.11,.96,.45)
  }
  for(const y of [.1,1,4.26]){
    const c=y>1?wood:honey
    b(c,0,y,-3.43,7.39,.16,.36)
    b(c,-3.43,y,0,.36,.16,7.39)
  }
  for(const [x,z] of [[-3.45,-3.45],[3.45,-3.45],[-3.45,3.45]]){
    b(wood,x,2.15,z,.34,4.36,.34)
    b(honey,x+.13,2.15,z+.13,.12,4.36,.12)
    b(cream,x,4.35,z,.42,.09,.42)
  }
  // Hearth, firebox and mantel.
  const cx=-1.56
  b('#844044',cx,2.4,-3.17,1.62,3.68,.52)
  for(let i=0;i<8;i++)for(let j=0;j<2;j++)
    b(['#c95e48','#b85a51','#d57853'][(i+j)%3],cx+(j-.5)*.79,2.1+i*.274,-2.88,.75,.246,.15)
  b('#4d2840',cx,.86,-2.89,2.29,1.7,1)
  for(const sign of [-1,1])for(let j=0;j<5;j++)
    b(j%2?'#df8157':'#ec9663',cx+sign*.97,.19+.31*j,-2.84,.44,.298,1.13)
  b('#8e4344',cx,1.68,-2.78,2.69,.24,1.28)
  b('#ffbc6f',cx,1.8,-2.78,2.81,.14,1.34)
  b('#63344b',cx,.11,-2.64,2.7,.22,1.6)
  for(let i=0;i<3;i++)b(wood,cx,.3+i*.1,-2.19,.96,.21,.28,0,.39*i, i*.12-.1)
  for(const s of [-1,1]){
    d('#fff1ab',cx+s*.92,2.09,-2.52,.22,.42)
    p('#ffb528',cx+s*.92,2.4,-2.52,.16,.32,.16)
  }
  for(let i=0;i<4;i++){
    b(['#3d6579','#ed9b49','#557e6d','#933e51'][i],cx-.48+.14*i,2.13,-2.59,.133,.51,.35)
  }
  // Built-in low bookcase, cushions and leaves.
  b(dark,-3,.72,-1.98,.68,1.44,2.41)
  for(const y of [.13,.76,1.48])b(honey,-3,y,-1.98,.92,.1,2.55)
  for(let i=0;i<12;i++)for(let j=0;j<2;j++){
    const h=.37+.14*((i+j*3)%4)/3
    b([rose,cream,jade,'#e79b46','#97b085'][(i+2*j)%5],-2.62,.2+.63*j+h/2,-3+i*.18,.24,h,.15)
  }
  pot(b,d,p,-2.85,1.53,-1.5,.68)
  pot(b,d,p,2.94,0,-2.64,1.16)
  for(let i=0;i<3;i++){
    b(i%2?jade:rose,-1.84,.18+.26*i,2.64,1.15,.25,.92,0,i*.24)
    b(cream,-1.84,.19+.26*i,2.64,1.16,.04,.93,0,i*.24)
  }
  // Fairy light cable.
  for(let i=0;i<34;i++){
    const x=i*.2-3.32,y=4.18-.39*cos(x*.88)**2
    b(dark,x,y,-2.72,.21,.04,.04)
    b(dark,-3.14,y,x,.04,.04,.21)
  }
}

const items={
  rug(b,d){
    for(const [i,c] of [wood,'#faf0a6','#bd4054','#ed7363','#ffcf83','#df525d'].entries())
      d(c,.04,.016+i*.009,.65,4.18-[0,.11,.23,.43,.59,.71][i],.024)
    for(let i=0;i<16;i++)b(cream,.04+1.48*sin(i*PI/8),.079,.65+1.48*cos(i*PI/8),.17,.01,.17,0,i*PI/8+.77)
  },
  sofa(b){
    b('#004b59',-2.58,.36,.63,1.36,.58,2.91)
    for(let i=-1;i<2;i++){
      b('#52b9ab',-2.47,.7,.63+i*.8,1.25,.31,.77)
      b('#339792',-3,1.17,.63+i*.8,.4,1.27,.79,0,0,.11)
    }
    for(const s of [-1,1]){
      b('#227f85',-2.58,.76,.63+s*1.36,1.45,.91,.34)
      b(s<0?cream:rose,-2.54,1.16,.63+s*.74,.36,.69,.7,.18,0,.3)
    }
  },
  lamp(b,d){
    d(dark,-2.89,.065,2.75,.67,.13)
    d(honey,-2.89,1.25,2.75,.092,2.48)
    d('#fc9a38',-2.89,2.46,2.75,.94,.67)
    d(cream,-2.89,2.17,2.75,.96,.1)
    d(cream,-2.89,2.83,2.75,.86,.09)
  },
  shelf(b,d,p){
    b(honey,-3.07,2.57,1,.77,.12,2.66)
    for(let i=0;i<6;i++)b([rose,cream,jade][i%3],-3,2.94,.07+.18*i,.5,.57-.06*(i%3),.16)
    pot(b,d,p,-3,2.64,1.8,.55)
  },
  clock(b){
    b(wood,-3.22,2.91,-1.38,1.19,.14,1.19,0,0,PI/2,round)
    b(cream,-3.14,2.91,-1.38,1.05,.08,1.05,0,0,PI/2,round)
    b(dark,-3.08,3.06,-1.38,.06,.4,.076)
    b(rose,-3.07,2.84,-1.54,.06,.075,.42,-.5)
  },
  window(b){
    b(cream,1.51,2.62,-3.23,2.67,2.06,.23)
    b('#738ac8',1.51,2.62,-3.08,2.46,1.84,.08)
    for(const s of [-1,1])b(rose,1.51+s*1.25,2.67,-2.94,.37,2.2,.25)
    b(cream,1.51,2.56,-2.91,2.2,.09,.08)
    b(cream,1.51,2.56,-2.91,.09,1.93,.08)
    b(honey,1.51,1.56,-3,2.87,.13,.62)
  },
  table(b,d){
    for(const x of [1.94,3.03])for(const z of [-.91,.07])b(wood,x,.48,z,.15,.96,.15)
    b(honey,2.48,1,-.42,1.53,.19,1.34)
    d(cream,2.87,1.28,-.75,.34,.39)
    d(dark,2.87,1.48,-.75,.28,.01)
    b(rose,2.08,1.15,-.33,.51,.1,.7,0,.23)
  },
  chair(b){
    for(const x of [2.12,2.82])for(const z of [.55,1.2])b(wood,x,.32,z,.11,.64,.13)
    b(honey,2.47,.61,.87,.93,.15,.95)
    b(honey,2.47,1.13,1.27,.93,.99,.12)
    b(rose,2.47,.73,.78,.84,.12,.68)
  },
  tv(b){
    b(wood,1.19,.34,-2.62,2.08,.63,.75)
    b(honey,1.19,.67,-2.62,2.2,.07,.81)
    for(let i=0;i<3;i++)b(cream,.5+.69*i,.34,-2.23,.59,.36,.05)
    b(dark,1.19,1.19,-2.57,1.45,1,.61)
  },
  robot(b,d){
    d('#413052',0,.14,0,.7,.24)
    d(cream,0,.26,0,.68,.08)
    d(rose,0,.32,0,.21,.08)
    b(jade,0,.16,.34,.24,.06,.035)
  },
  console(b,d){
    b('#8e74da',1.92,.15,2.67,.71,.27,1.12)
    b(dark,1.92,.3,2.49,.52,.1,.47)
    d('#ffcf52',1.92,.37,2.49,.2,.04)
    for(let i=0;i<2;i++)b(dark,1.77,.31,2.98,i?.1:.29,.08,i?.29:.1)
    d(rose,2.11,.32,2.96,.16,.09)
  },
  poster(b){
    b(dark,-3.29,2.63,2.83,.12,1.55,.99)
    for(let i=0;i<6;i++)b(['#8442ac','#c3579e','#f58185','#fcab57','#fe674d','#b74379'][i],-3.19,3.15-i*.214,2.83,.06,.22,.79)
    b(cream,-3.1,2.57,2.77,.06,.35,.35)
  },
  believe(b){
    b(dark,-1.58,3.04,-2.73,1.22,1.24,.11)
    b(jade,-1.58,3.04,-2.65,1.06,1.08,.08)
    for(let i=0;i<3;i++)b('#ffd955',-1.58,3.04,-2.59,.21,.84,.04,0,0,i*PI/3)
  }
}

export function makeRoom(canvas,onTouch){
  const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:true})
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-6,6,4,-4,.1,60)
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const sky=new T.HemisphereLight(0xffebde,0xffafaa,1.53)
  const sun=new T.DirectionalLight(0xffeee0,1.87)
  sun.position.set(4,9,5)
  const light=new T.PointLight(0xffa14a,8,7,1.6)
  light.position.set(-1.42,1,-1.76)
  const lamp=new T.PointLight(0xffc265,0,6,1.65)
  lamp.position.set(-2.89,2.27,2.75)
  scene.add(sky,sun,light,lamp,furniture(shell))
  const hero=createRunner(0,'cat')
  hero.root.scale.setScalar(1.68)
  hero.root.position.set(.19,.1,.75)
  scene.add(hero.root)
  const shadow=furniture((b,d)=>d('#76404a',0,0,0,1.65,.03,1.06))
  shadow.position.set(.2,.09,.74)
  scene.add(shadow)
  const yarn=furniture((b,d,p)=>{
    p('#ef476a',0,0,0,.78,.78,.78)
    for(let i=-1;i<2;i++)b('#ffad8f',0,0,i*.134,.74,.08,.11,0,0,.4)
  })
  scene.add(yarn)
  const groups={}
  for(const {id} of inventory){
    const mesh=groups[id]=furniture(items[id])
    mesh.name=id
    scene.add(mesh)
  }
  const bulbs=furniture((b,d,p)=>{
    for(let i=0;i<11;i++){
      const x=-3.27+.65*i,y=4.05-.39*cos(x*.88)**2
      const c=['#ffdd57','#fff5ad','#ff9566'][i%3]
      p(c,x,y,-2.71,.2,.25,.2)
      p(c,-3.13,y,x,.2,.25,.2)
    }
  },bright)
  scene.add(bulbs)
  const flames=furniture((b,d,p)=>{
    for(let i=0;i<5;i++)p(i%2?'#ff8d28':'#ffe055',(i-2)*.19,.34,0,.38,i%2?.92:.71,.28,(i-2)*.18)
    p('#fff199',0,.23,.22,.52,.78,.13)
  },bright)
  flames.position.set(-1.54,.55,-2.23)
  scene.add(flames)
  const screen=furniture(b=>{
    b('#63cedc',1.19,1.23,-2.25,1.22,.75,.07)
    b('#589c58',1.19,.99,-2.18,1.18,.23,.05)
    b('#ffe18a',1.5,1.38,-2.17,.24,.24,.05)
    b(cream,.86,1.26,-2.16,.37,.19,.05)
  },bright)
  groups.tv.add(screen)
  const moon=furniture((b,d,p)=>{
    p('#ffeea9',1.98,3.06,-3,.43,.43,.07)
    for(let j=0;j<9;j++)b(cream,.58+(j*.57%1.88),1.99+(j*.78%1.45),-2.99,.044,.044,.04)
  },bright)
  groups.window.add(moon)
  let angle=.91,target=angle,cheer=0,playing=false,night=false,needs=true
  function display(s,preview){
    for(const [id,obj] of Object.entries(groups))obj.visible=s.placed.includes(id)||preview===id
    lamp.intensity=groups.lamp.visible&&s.lamp?10:0
    night=groups.window.visible&&s.night
    sky.intensity=night?.79:1.58
    sun.intensity=night?.94:1.89
    screen.visible=s.channel===0
    moon.visible=night
    playing=!!s.timer
    needs=true
  }
  function fit(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const size=Math.max(10.93*h/w,9.54)
    camera.left=-(camera.right=size*w/h/2)
    camera.bottom=-(camera.top=size/2)
    camera.updateProjectionMatrix()
    const scale=Math.min(1,312/Math.min(w,h),620/Math.max(w,h))
    renderer.setSize(Math.round(w*scale),Math.round(h*scale),false)
    needs=true
  }
  new ResizeObserver(fit).observe(canvas)
  fit()
  let last=-100
  const look=new T.Vector3(0,1.68,0)
  function frame(ms){
    requestAnimationFrame(frame)
    if(document.hidden||(!needs&&ms-last<(reduced.matches?200:1000/25-1)))return
    const dt=Math.min(.08,(ms-last)/1000)
    last=ms
    const t=reduced.matches?0:ms/1000
    angle=T.MathUtils.damp(angle,target,16,dt)
    camera.position.set(13*sin(angle),8.35,13*cos(angle))
    camera.lookAt(look)
    hero.root.rotation.y=PI+angle+(playing?.14*sin(t*2):0)
    hero.animate(reduced.matches?0:dt,{finished:ms<cheer,grounded:true,vx:playing?.8:0})
    flames.scale.y=1+.12*sin(t*9)+.06*cos(t*15)
    light.intensity=(night?12:8)*flames.scale.y
    yarn.position.set((playing?1.15*sin(t*2):.94),.47,1.76)
    yarn.rotation.z=-yarn.position.x*2
    groups.robot.position.set(2.62*cos(t*.54),0,2.05+sin(t*.54)*.81)
    renderer.render(scene,camera)
    needs=false
  }
  const ray=new T.Raycaster(),mouse=new T.Vector2()
  let drag
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return
    canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,angle:target}
  }
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return
    target=T.MathUtils.clamp(drag.angle-(e.clientX-drag.x)*.005,.12,1.41)
    needs=true
  }
  canvas.onpointercancel=()=>{drag=null}
  canvas.onpointerup=e=>{
    if(!drag||!e.isPrimary)return
    const tap=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<8
    drag=null
    if(!tap)return
    const r=canvas.getBoundingClientRect()
    mouse.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2)
    ray.setFromCamera(mouse,camera)
    const hit=ray.intersectObjects([hero.root,yarn,...Object.values(groups).filter(o=>o.visible)],true)[0]
    if(!hit)return
    let o=hit.object
    while(o.parent!==scene)o=o.parent
    if(o===hero.root||o===yarn){cheer=performance.now()+850;onTouch('cat')}
    else onTouch(o.name)
  }
  requestAnimationFrame(frame)
  return {display,celebrate(){cheer=performance.now()+1450;needs=true}}
}
