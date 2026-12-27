import * as THREE from 'three'
import { abilityReach } from './physics.js'
import { ghostBottom } from './web-swing.js'

const heroes = {
  cat: ['Кот','Замедление времени','#c1fb66'],
  human: ['Человек','Планер','#ffce70'],
  rabbit: ['Кролик','Тройной прыжок','#ffb4db'],
  spider: ['Паук','Паутина','#79faff']
}
const $ = id => document.getElementById(id)
const metres = value => value.toLocaleString('ru-RU',{maximumFractionDigits:1}) + ' м'

// A launch is possible anywhere on the platform. Offset its whole rectangular
// footprint by the horizontal range, including a circular arc at each corner.
// Use one plane, not a new geometry for every half-metre step of a drag.
function envelope() {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{
      extent:{value:new THREE.Vector2()}, radius:{value:0}, accent:{value:new THREE.Color()}
    },
    vertexShader:`
      varying vec2 offset;
      uniform vec2 extent;
      uniform float radius;
      void main() {
        offset = position.xy * 2. * (extent + radius);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 offset;
      uniform vec2 extent;
      uniform vec3 accent;
      uniform float radius;
      void main() {
        float r = length(max(abs(offset) - extent, 0.));
        float px = max(.075,fwidth(r));
        if (r > radius || r == 0.) discard;
        float edge = (radius - r) / px;
        float glow = smoothstep(.6,1.,r / radius);
        gl_FragColor = vec4(accent, .10 + .18 * glow);
        if (edge < 3.) gl_FragColor = vec4(accent,.98);
        if (edge < 1.) gl_FragColor = vec4(.008,.03,.075,.85);
        #include <colorspace_fragment>
      }`
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(),material)
  mesh.rotation.x = -Math.PI/2
  mesh.renderOrder = 1
  return mesh
}

export function createReachView(scene, changeHero) {
  let skin = 'cat'
  try {
    const saved = localStorage.getItem('kubo.skin')
    if (Object.hasOwn(heroes,saved)) skin = saved
  } catch { /* The editor also runs without storage. */ }
  const zone = envelope()
  scene.add(zone)
  const dialog = $('heroes'), toggle = $('show-reach')
  const choices = $('hero-choices')
  for (const [id,[name,ability,color]] of Object.entries(heroes)) {
    const button = document.createElement('button')
    button.dataset.hero = id
    button.style.setProperty('--accent',color)
    button.innerHTML = `<img src="${id}.png" width="40" height="40" alt=""><span>${name}<small>${ability}</small></span><strong></strong>`
    button.onclick = () => {
      dialog.close()
      skin = id
      toggle.setAttribute('aria-pressed','true')
      changeHero(skin)
    }
    choices.append(button)
  }
  $('hero').onclick = () => dialog.showModal()
  toggle.onclick = () => {
    toggle.setAttribute('aria-pressed',toggle.getAttribute('aria-pressed') !== 'true')
    changeHero(skin)
  }

  let lastMeasure
  function update(p,index,next,previous) {
    const ghost = p.type === 'ghost'
    const y = next?.y ?? p.y
    const rise = y - ghostBottom(p,previous)
    zone.position.set(p.x,y+.06,p.z)
    const key = [skin, index, p.type, p.w, p.d, rise, toggle.getAttribute('aria-pressed')].join(':')
    if (lastMeasure === key) return
    lastMeasure = key
    const height = rise === 0 ? 'на той же высоте' : (rise > 0 ? 'выше на ' : 'ниже на ') + metres(Math.abs(rise))
    const info = next ? `Дальность от края №${index+1} по горизонтали. Платформа №${index+2} ${height}.`
      : 'Дальность от края финиша на той же высоте.'
    $('reach-info').textContent = ghost ? 'На призраке нельзя стоять. Зона рассчитана для нижней точки дуги. На раскачке дальность меняется.' : info
    const [name,ability,color] = heroes[skin]
    let radius
    for (const button of choices.children) {
      const id = button.dataset.hero
      const max = ghost && id !== 'spider' ? null : abilityReach(id,rise,p.type === 'spring')
      button.querySelector('strong').textContent = max === null ? '—' : metres(max)
      button.setAttribute('aria-pressed',id === skin)
      if (id === skin) radius = max
    }
    $('hero').parentElement.style.setProperty('--accent',color)
    if ($('hero-portrait').getAttribute('src') !== skin+'.png') $('hero-portrait').src = skin+'.png'
    $('reach-label').textContent = 'Зона №' + (index+1)
    $('reach-value').textContent = radius === null ? (ghost ? 'Призрак' : 'Вне зоны') : metres(radius)
    $('hero').title = `${name} · ${ability}. ${$('reach-info').textContent} Выбрать героя`
    $('hero').setAttribute('aria-label', $('hero').title + ' · ' + $('reach-value').textContent)
    zone.visible = radius > 0 && toggle.getAttribute('aria-pressed') === 'true'
    if (!zone.visible) return
    zone.scale.set(p.w+2*radius,p.d+2*radius,1)
    const {extent,accent,radius:limit} = zone.material.uniforms
    extent.value.set(p.w/2,p.d/2)
    accent.value.set(color)
    limit.value = radius
  }
  return {update, zone, get skin() { return skin }}
}
