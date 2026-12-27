import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Batch, random } from './geometry.js'
import { platformMesh } from './world.js'
import { generateIslands } from './islands.js'
import { createReachView } from './reach-view.js'
import { createDaylight, localHour, previewMinutes } from './daylight.js'
import { hasCoin, abilityReach, WEB_RANGE } from './physics.js'
import { ghostBottom } from './web-swing.js'
import { createRunner } from './runner.js'
import { createShockwave } from './shockwave.js'
import { createRetroView } from './retro.js'
import { validateLevel, levels as courses } from './levels.js'
import { telegram, setupTelegram, shareLink, standalone } from './telegram.js'
import { encodeMap, decodeMap } from './portable.js'
import { prepareCourse, inviteNote } from './course-links.js'
import { owner, library, openLibrary, libraryBack } from './my-levels.js'

const $ = id => document.getElementById(id)
const types = {start:'Старт', normal:'Обычная', check:'Чекпоинт', spring:'Пружина', ice:'Лёд', ghost:'Призрак',
  spikes:'Шипы', sweeper:'Вращающаяся балка', laser:'Пульсирующий лазер', finish:'Финиш'}
const obstacleHints = {
  spikes:'Обойдите шипы по краю или перепрыгните их.',
  sweeper:'Перепрыгните балку, когда она повернётся к вам.',
  laser:'Перепрыгните луч или дождитесь, пока он погаснет.'
}
const fields = {
  w: ['Ширина, м', 2, 14],
  d: ['Длина, м', 2, 14],
  x: ['Вправо (X), м', -40, 40],
  z: ['Назад (Z), м', -160, 20],
  y: ['Высота, м', -6, 25]
}
const draftKey = 'kubo.sky.editor.v1' + (owner==='local' ? '' : '.'+owner)
const historyStack = [], future = []
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function initialDraft() {
  return {
    level: {name:'Моя трасса', theme:0, platforms:[
      {x:0, y:0, z:0, w:7, d:7, type:'start'},
      {x:0, y:0.5, z:-7.5, w:5, d:5, type:'normal'},
      {x:-3, y:1, z:-14, w:5, d:5, type:'check'},
      {x:0, y:1, z:-20.5, w:5, d:5, type:'normal'},
      {x:1, y:1.5, z:-28, w:7, d:7, type:'finish'}
    ]},
    index: 2, savedId: null
  }
}

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey))
    if (!validateLevel(draft?.level) && Number.isInteger(draft.index) && draft.level.platforms[draft.index]) {
      return draft
    }
  } catch { /* Local storage may be unavailable in a web view. */ }
  return initialDraft()
}

let state = readDraft()
let preview, noticeTimer
function save() {
  try {
    localStorage.setItem(draftKey, JSON.stringify(state))
    $('saved').innerHTML = 'Черновик<span> сохранён</span>'
  } catch {
    $('saved').textContent = 'Не сохранено'
  }
}

function notice(message, persistent = false) {
  clearTimeout(noticeTimer)
  $('notice').hidden = !message
  $('notice').textContent = message
  if (message && !persistent) preview?.pulse($('notice'))
  if (message && !persistent) noticeTimer = setTimeout(() => notice(''), 4500)
}

function commit(next, fit = false) {
  const error = validateLevel(next.level)
  if (error) return notice(error)
  historyStack.push(state)
  if (historyStack.length > 100) historyStack.shift()
  future.length = 0
  state = {savedId:state.savedId,...next}
  refresh(fit)
}

function undo(from, to) {
  if (!from.length) return
  to.push(state)
  state = from.pop()
  refresh(true)
}

function updatePlatform(values) {
  const {level, index} = state
  const platforms = level.platforms.slice()
  const previous = platforms[index]
  if (Object.keys(values).every(key => values[key] === previous[key])) return
  platforms[index] = {...previous, ...values}
  commit({level:{...level, platforms}, index})
}

function snap(key,value) {
  return clamp(Math.round(value*2)/2,fields[key][1],fields[key][2])
}

const arrows = {
  ArrowLeft:  {button:$('move-left'), delta:-.5, move:'x', size:'w', symbol:'←', labels:['Влево','Уменьшить ширину']},
  ArrowRight: {button:$('move-right'),delta: .5, move:'x', size:'w', symbol:'→', labels:['Вправо','Увеличить ширину']},
  ArrowUp:    {button:$('raise'),     delta: .5, move:'y', size:'d', symbol:'↑', labels:['Поднять','Увеличить длину']},
  ArrowDown:  {button:$('lower'),     delta:-.5, move:'y', size:'d', symbol:'↓', labels:['Опустить','Уменьшить длину']}
}
let sizeMode = false, shiftHeld = false, moveAxis = 'y'

function updateArrows(p) {
  const sizing = sizeMode || shiftHeld
  const metric = value => value.toLocaleString('ru-RU')
  $('height-value').textContent = sizing ? metric(p.w)+' × '+metric(p.d) : moveAxis.toUpperCase()+' '+metric(p[moveAxis])+' м'
  for (const arrow of Object.values(arrows)) {
    const key = sizing ? arrow.size : arrow.move
    const [,min,max] = fields[key]
    arrow.button.disabled = arrow.delta > 0 ? p[key] >= max : p[key] <= min
  }
}

function setArrowMode(size, shift = false) {
  sizeMode = size
  shiftHeld = shift
  const sizing = size || shift
  $('resize-mode').setAttribute('aria-pressed',sizing)
  $('move-mode').setAttribute('aria-pressed',!sizing)
  $('handles').classList.toggle('sizing',sizing)
  for (const [key,{button,labels,symbol}] of Object.entries(arrows)) {
    const label = labels[Number(sizing)]+' на 0,5 м'
    button.title = label+' ('+(sizing?'Shift + ':'')+symbol+')'
    button.setAttribute('aria-label',label)
    button.setAttribute('aria-keyshortcuts',(sizing?'Shift+':'')+key)
  }
  updateArrows(state.level.platforms[state.index])
}

function stepArrow(arrow) {
  const key = sizeMode || shiftHeld ? arrow.size : arrow.move
  moveAxis = arrow.move
  updatePlatform({[key]:snap(key,state.level.platforms[state.index][key]+arrow.delta)})
}

function select(index) {
  if (!state.level.platforms[index] || state.index === index) return
  state = {...state, index}
  refresh()
}

// Insert before the next landing and move the remaining section as a unit.
// Prefer the course direction. At the map boundary turn along a free axis.
function insert() {
  const {level, index} = state
  const platforms = level.platforms
  const at = Math.min(index + 1, platforms.length - 1)
  const p = platforms[at], prev = platforms[at - 1]
  const directions = [[0,-1],[1,0],[-1,0],[0,1]]
  const progress = ([dx,dz]) => dx * (p.x - prev.x) + dz * (p.z - prev.z)
  directions.sort((a,b) => progress(b) - progress(a))
  for (const [dx,dz] of directions) {
    const step = (dx ? p.w : p.d) + 2
    const tail = platforms.slice(at).map(item => ({...item, x:item.x+dx*step, z:item.z+dz*step}))
    const overlaps = tail.some(a => platforms.slice(0, at).some(b =>
      Math.abs(a.x-b.x)*2 < a.w+b.w && Math.abs(a.z-b.z)*2 < a.d+b.d && Math.abs(a.y-b.y) < 2))
    const next = {...level, platforms:[...platforms.slice(0, at), {...p, type:'normal'}, ...tail]}
    if (overlaps || validateLevel(next)) continue
    commit({level:next, index:at}, true)
    return
  }
  notice('Места для сдвига не хватает. Переместите платформы или добавьте остров в другом месте.')
}

function remove() {
  const {level, index} = state
  const platforms = level.platforms.slice()
  const [old] = platforms.splice(index, 1)
  const dx = old.x-platforms[index].x, dz = old.z-platforms[index].z
  const shifted = platforms.map((p,i) => i < index ? p : {...p, x:p.x+dx, z:p.z+dz})
  const next = {...level, platforms:shifted}
  commit({level:validateLevel(next) ? {...level, platforms} : next, index}, true)
}

function distanceHint(previous, p, origin) {
  const label = $('distance')
  label.classList.remove('warn')
  const ghost = p.type === 'ghost'
  const web = ghost || previous?.type === 'ghost'
  label.classList.toggle('web', web)
  if (!previous) {
    label.textContent = 'Начало трассы'
    return
  }
  if (web) {
    const launch = ghostBottom(previous,origin)
    const distance = Math.hypot(previous.x-p.x, previous.z-p.z, launch-p.y)
    const metres = distance.toLocaleString('ru-RU', {maximumFractionDigits:1}) + ' м'
    if(distance>WEB_RANGE){
      label.classList.add('warn')
      label.textContent = 'До цели ' + metres + ' · паутина до ' + WEB_RANGE + ' м'
    } else label.textContent = ghost ? 'Паутина · ' + metres + '. Стоять нельзя.' : 'От призрака внизу дуги · ≈ ' + metres
    return
  }
  const gapX = Math.abs(previous.x-p.x) - (previous.w+p.w)/2
  const gapZ = Math.abs(previous.z-p.z) - (previous.d+p.d)/2
  const gap = Math.hypot(Math.max(0, gapX), Math.max(0, gapZ))
  const rise = p.y - previous.y
  const spring = previous.type === 'spring'
  const reach = abilityReach(preview?.reach.skin ?? 'cat',rise,spring)
  const metres = value => value.toLocaleString('ru-RU', {maximumFractionDigits:1}) + ' м'
  const overlap = gapX < 0 && gapZ < 0 && Math.abs(rise) < 2
  label.classList.toggle('warn', overlap || reach === null || gap > reach*.8)
  if(overlap) label.textContent = 'Платформы пересекаются'
  else if(reach === null) label.textContent = 'Перепад ' + metres(rise) + ' · проверьте в тесте'
  else if(gap > reach) label.textContent = 'Зазор ' + metres(gap) + ' · предел ' + metres(reach)
  else label.textContent = 'Зазор от №' + state.index + ' · ' + metres(gap) + ' (до ' + metres(reach) + ')'
}

function makeField(key, [name, min, max]) {
  const field = $('stepper').content.cloneNode(true)
  const input = field.querySelector('input'), label = field.querySelector('label')
  label.textContent = name
  label.htmlFor = input.id = key
  input.min = min
  input.max = max
  input.onchange = () => {
    const value = input.valueAsNumber
    if (Number.isFinite(value)) updatePlatform({[key]:snap(key,value)})
    input.value = state.level.platforms[state.index][key]
  }
  input.onkeydown = event => {
    if (event.key === 'Enter') input.blur()
    if (event.key === 'Escape') {
      input.value = state.level.platforms[state.index][key]
      input.blur()
    }
  }
  const [minus, plus] = field.querySelectorAll('button')
  minus.id = key+'-minus'
  plus.id = key+'-plus'
  minus.setAttribute('aria-label', name + ' −0,5')
  plus.setAttribute('aria-label', name + ' +0,5')
  minus.onclick = () => updatePlatform({[key]:state.level.platforms[state.index][key]-0.5})
  plus.onclick = () => updatePlatform({[key]:state.level.platforms[state.index][key]+0.5})
  $('fields').insertBefore(field, $('distance'))
}

function refresh(fit = false) {
  const {level, index} = state
  const items = level.platforms, p = items[index]
  const fixed = index === 0 || index === items.length-1
  $('title').textContent = level.name
  $('position').textContent = (index+1) + ' / ' + items.length
  $('platform').replaceChildren(...items.map((item,i) => new Option((i+1) + '. ' + types[item.type], i, false, i===index)))
  $('undo').disabled = !historyStack.length
  $('redo').disabled = !future.length
  $('previous').disabled = index === 0
  $('next').disabled = index === items.length-1
  $('remove').disabled = items.length <= 3 || fixed
  $('add').disabled = items.length >= 64
  $('types').hidden = fixed
  $('obstacle').hidden = !obstacleHints[p.type]
  $('obstacle-hint').textContent = obstacleHints[p.type] ?? ''
  $('fixed').hidden = !fixed
  $('fixed').textContent = types[p.type] + ' · Тип этой платформы закреплён'
  for (const button of $('types').children) {
    button.setAttribute('aria-pressed', button.dataset.type === p.type)
  }
  for (const [key,[,min,max]] of Object.entries(fields)) {
    $(key).value = p[key]
    $(key+'-minus').disabled = p[key] <= min
    $(key+'-plus').disabled = p[key] >= max
  }
  updateArrows(p)
  distanceHint(items[index-1], p, items[index-2])
  save()
  preview?.update(level, index, fit)
}

for (const [key, spec] of Object.entries(fields)) makeField(key, spec)
$('platform').onchange = event => select(Number(event.target.value))
$('previous').onclick = () => select(state.index-1)
$('next').onclick = () => select(state.index+1)
$('add').onclick = insert
$('remove').onclick = remove
$('undo').onclick = () => undo(historyStack, future)
$('redo').onclick = () => undo(future, historyStack)
$('resize-mode').onclick = () => setArrowMode(true)
$('move-mode').onclick = () => setArrowMode(false)
for (const arrow of Object.values(arrows)) arrow.button.onclick = () => stepArrow(arrow)
setArrowMode(false)
for (const button of $('types').children) button.onclick = () => updatePlatform({type:button.dataset.type})
$('clear-obstacle').onclick = () => {
  updatePlatform({type:'normal'})
  $('types').querySelector('[data-type="normal"]').focus({preventScroll:true})
}
document.addEventListener('keydown', event => {
  if (event.target.matches('input, select') || document.querySelector('dialog[open]') || document.body.inert) return
  if ((event.ctrlKey || event.metaKey) && ['KeyZ','KeyY'].includes(event.code)) {
    event.preventDefault()
    $(event.shiftKey || event.code === 'KeyY' ? 'redo' : 'undo').click()
  }
})

let theme
function chooseTheme(value) {
  theme = value
  for (const button of $('themes').children) button.setAttribute('aria-pressed', Number(button.dataset.theme) === value)
}
$('settings').onclick = () => {
  $('name').value = state.level.name
  chooseTheme(state.level.theme)
  $('problem').hidden = true
  $('properties').showModal()
}
for (const button of $('themes').children) button.onclick = () => chooseTheme(Number(button.dataset.theme))
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close()
$('options').onsubmit = event => {
  event.preventDefault()
  const name = $('name').value.trim()
  const level = {...state.level, name, theme}
  const error = validateLevel(level)
  if (error) {
    $('problem').hidden = false
    $('problem').textContent = error
    return
  }
  $('properties').close()
  if (name !== state.level.name || theme !== state.level.theme) commit({level, index:state.index})
}
$('new').onclick = () => $('reset').showModal()
$('confirm').onclick = () => {
  $('reset').close()
  $('properties').close()
  commit(initialDraft(), true)
}

function showLibrary(saved=false) {
  openLibrary({
    saved, edit:openSaved, save:showSave,
    removed(id) {
      if (id===state.savedId) {
        state = {...state,savedId:null}
        save()
      }
    }
  })
}
function showSave() {
  try {
    const existing = state.savedId && library.list().find(row => row.id===state.savedId)
    $('save-title').textContent = existing ? 'Обновить трассу' : 'Сохранить трассу'
    $('save-confirm').textContent = existing ? 'Обновить' : 'Сохранить'
    $('save-copy').hidden = !existing
    $('save-error').hidden = true
    $('save-name').value = state.level.name
    $('save-dialog').showModal()
    $('save-name').select()
  } catch (error) { notice(error.message) }
}
function saveCourse(copy) {
  try {
    const level = {...state.level, name:$('save-name').value.trim()}
    const saved = library.save(level,copy ? null : state.savedId)
    state = {level,index:state.index,savedId:saved.id}
    refresh()
    $('save-dialog').close()
    showLibrary(true)
  } catch (error) {
    $('save-error').hidden = false
    $('save-error').textContent = error.message
  }
}
function openSaved({id,level}) {
  const open = () => commit({level,index:1,savedId:id},true)
  try {
    // Compare content, not the selected platform or the camera position.
    const current = state.savedId && library.list().find(item=>item.id===state.savedId)
    const map = encodeMap(state.level)
    if (map===encodeMap(level) || map===encodeMap(current?.level || initialDraft().level)) return open()
    $('switch-error').hidden = true
    $('switch-dialog').showModal()
    $('discard-switch').onclick = () => {
      $('switch-dialog').close()
      open()
    }
    $('save-switch').onclick = () => {
      try {
        library.save(state.level)
        $('discard-switch').click()
      } catch (error) {
        $('switch-error').hidden = false
        $('switch-error').textContent = error.message
      }
    }
  } catch (error) { notice(error.message) }
}
$('my-levels').onclick = () => showLibrary()
$('save-course').onclick = showSave
$('save-form').onsubmit = event => { event.preventDefault(); saveCourse($('save-copy').hidden) }
$('save-copy').onclick = () => saveCourse(true)
document.addEventListener('keydown',event => {
  if (!(event.ctrlKey||event.metaKey) || event.code!=='KeyS') return
  event.preventDefault()
  if (!event.repeat && !document.querySelector('dialog[open]') && !document.body.inert) showSave()
})

async function request(path) {
  if (standalone) {
    if (path === '/map') return {level:decodeMap(new URLSearchParams(location.hash.slice(1)).get('map'))}
    return {level:courses[Number(path.slice(1))-1]}
  }
  const response = await fetch('/api/levels' + path, {signal:AbortSignal.timeout(12000)})
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Не удалось открыть трассу.')
  return data
}

async function busy(message, action) {
  if (document.body.inert) return
  document.body.inert = true
  notice(message, true)
  try {
    const result = await action()
    notice('')
    return result
  } catch (error) {
    notice(error.name === 'Error' ? error.message : 'Нет связи с сервером. Попробуйте ещё раз.')
  } finally {
    document.body.inert = false
  }
}

async function publish(test) {
  const result = await busy('Готовим трассу…', () => prepareCourse(state.level, !test))
  if (!result) return
  if (test) {
    const url = new URL(result.href,location.href)
    url.searchParams.set('test','1')
    if (preview) url.searchParams.set('hero',preview.reach.skin)
    if ($('now').getAttribute('aria-pressed') === 'false') url.searchParams.set('preview',$('time').value)
    location.assign(url)
    return
  }
  $('link').value = result.link
  $('publish-tip').textContent = inviteNote(result.link)
  $('play').href = result.href
  $('copy-status').textContent = ''
  $('published').showModal()
}

$('test').onclick = () => publish(true)
$('publish').onclick = () => publish(false)
$('link').onclick = () => $('link').select()
function manualCopy() {
  $('link').focus()
  $('link').select()
  $('copy-status').textContent = 'Скопируйте выделенную ссылку вручную.'
}
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('link').value)
    $('copy-status').textContent = 'Ссылка скопирована'
  } catch { manualCopy() }
}
$('share').onclick = async () => {
  if (!telegram && !navigator.share) return $('copy').click()
  try {
    if (!await shareLink($('link').value, 'Пройди мою трассу «' + state.level.name + '» в KUBO!')) manualCopy()
  } catch { manualCopy() }
}


// Lighting is a preview preference, independent of both draft and undo history.
function previewClock(render) {
  const start = previewMinutes(new URLSearchParams(location.search))
  let automatic = start === null, timer
  const slider = $('time')
  if (!automatic) slider.value = start
  function sync() {
    clearTimeout(timer)
    if (automatic) {
      slider.value = Math.floor(localHour()*60)
      timer = setTimeout(sync,60000-Date.now()%60000+10)
    }
    const minutes = slider.valueAsNumber
    const text = [Math.floor(minutes/60), minutes%60].map(v => String(v).padStart(2,'0')).join(':')
    const night = minutes < 360 || minutes >= 1080
    $('light-icon').setAttribute('href',night ? '#moon-icon' : '#sun-icon')
    slider.parentElement.classList.toggle('night',night)
    $('time-display').textContent = text
    slider.setAttribute('aria-valuetext',text)
    $('now').setAttribute('aria-pressed',automatic)
    render()
  }
  slider.oninput = () => { automatic = false; sync() }
  $('now').onclick = () => { automatic = true; sync() }
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) clearTimeout(timer)
    else sync()
  })
  sync()
}

// Keep the overview framing while inspecting the start in perspective.
// Neither camera needs a render loop while the editor is idle.
function createPreview() {
  const canvas = $('scene')
  const {scene,renderer,fitRaster} = createRetroView(canvas)
  const wave = createShockwave(renderer)
  let nextFrame
  function pulse(element) {
    wave.trigger(element)
    if (wave.active && !nextFrame) nextFrame = requestAnimationFrame(animate)
  }
  function animate() {
    nextFrame = null
    render()
    if (wave.active) nextFrame = requestAnimationFrame(animate)
  }
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0.1,1000)
  const controls = new OrbitControls(camera, canvas)
  controls.minPolarAngle = .12
  controls.maxPolarAngle = 1.42
  controls.minZoom = .35
  controls.maxZoom = 18
  controls.enablePan = true
  const chase = new THREE.PerspectiveCamera(57,1,.075,260)
  const playerView = new OrbitControls(chase,canvas)
  playerView.enabled = false
  playerView.enablePan = false
  playerView.minDistance = 4.6
  playerView.maxDistance = 20
  playerView.minPolarAngle = .44
  playerView.maxPolarAngle = 1.55
  let current = controls
  const reach = createReachView(scene,changeHero)
  let skin = reach.skin
  let runner = createRunner(0,skin)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.63,32).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0x12233e, transparent:true, opacity:.26, depthWrite:false}))
  shadow.position.y = .045
  shadow.scale.z = .8
  runner.root.add(shadow)
  scene.add(runner.root)
  function changeHero(next) {
    if (next !== skin) {
      scene.remove(runner.root)
      runner.dispose()
      skin = next
      runner = createRunner(0,skin)
      runner.root.add(shadow)
      scene.add(runner.root)
    }
    updateReach()
    distanceHint(course.platforms[active-1],course.platforms[active],course.platforms[active-2])
    if (!playerView.enabled && reach.zone.visible) frameZone(reach.zone)
    render()
  }
  const grid = new THREE.GridHelper(440, 110, 0xffffff, 0xffffff)
  grid.material.transparent = true
  grid.material.opacity = .29
  grid.position.set(0, -8, -68)
  scene.add(grid)
  const clouds = new Batch()
  const rng = random(26)
  for (let i=0;i<170;i++) {
    const x = rng()*164-82, z = rng()*240-190
    const y = -10-rng()*8
    const s = rng()*4+2
    clouds.ball(0xe3f4ff,x,y,z,s*1.5,s*.65,s)
    clouds.ball(0xf7fbff,x+s*.85,y,z+s*.3,s,s*.54,s*.9)
    clouds.ball(0xfffaff,x-s*.9,y,z-s*.3,s*.9,s*.53,s*.8)
  }
  const clear = new THREE.MeshBasicMaterial({vertexColors:true})
  const cloudBank = clouds.mesh(clear)
  const lighting = createDaylight(scene,{editor:true,renderer,clouds:cloudBank})
  const islands = []
  // The extra scenery is walkable in the game but isn't an editable route
  // node. Keep it out of raycasting, framing, undo and saved level data.
  const scenery = new Map()
  function updateScenery(level) {
    const remaining = new Set(scenery.keys())
    for (const island of generateIslands(level)) {
      const key = level.theme + JSON.stringify(island)
      if (remaining.delete(key)) continue
      const mesh = platformMesh(island,level.theme)
      scenery.set(key,mesh)
      scene.add(mesh)
    }
    for (const key of remaining) {
      const mesh = scenery.get(key)
      scene.remove(mesh)
      mesh.geometry.dispose()
      scenery.delete(key)
    }
  }
  const marker = $('marker')
  const spawn = $('spawn')
  let free, bounds
  function placeLabel(element,p,dy) {
    const label = center(p)
    label.y += dy
    label.project(current.object)
    const x = (label.x+1)*canvas.clientWidth/2
    element.hidden = Math.abs(label.z)>1 || x<0 || x>free || label.y< -1 || label.y>1
    element.style.left = x+'px'
    element.style.top = Math.max(30,(1-label.y)*canvas.clientHeight/2-6)+'px'
  }
  // Follow the visible footprint of the selected island at any orbit and zoom.
  // Keep the centre clear for dragging and all four hit targets on screen.
  function placeHandles(p) {
    $('handles').hidden = !!drag?.started || !bounds
    if ($('handles').hidden) return
    const {width,height,left,right,top,bottom} = bounds
    const point = center(p).project(current.object)
    const x = (1+point.x)*width/2, y = (1-point.y)*height/2
    const cx = clamp(x,left+52,right-52), cy = clamp(y,top+44,bottom-44)
    let rx = 64, ry = 64
    for (const dx of [-.5,.5]) for (const dz of [-.5,.5]) {
      point.set(p.x+dx*p.w,p.y,p.z+dz*p.d).project(current.object)
      rx = Math.max(rx,Math.abs((1+point.x)*width/2-x)+26)
      ry = Math.max(ry,Math.abs((1-point.y)*height/2-y)+26)
    }
    const label = active === 0 ? spawn : marker
    const labelY = parseFloat(label.style.top)
    const above = label.hidden ? cy-ry : Math.min(cy-ry,labelY-55)
    const up = Math.max(top,above)
    // Keep the spawn label readable when several islands share a small view.
    const spawnX = parseFloat(spawn.style.left), spawnY = parseFloat(spawn.style.top)
    function atSide(x) {
      if (spawn.hidden || !active || Math.abs(spawnX-x)>54 || spawnY<cy-23 || spawnY>cy+54) return cy
      return Math.max(top,spawnY-56)
    }
    function place(button,x,y) {
      button.style.left = Math.round(x)+'px'
      button.style.top = Math.round(y)+'px'
    }
    const l = Math.max(left,cx-rx), r = Math.min(right,cx+rx)
    const avoidLabel = !label.hidden && up>labelY-53 && up<labelY+22
    const down = Math.min(bottom,cy+ry)
    const avoidPlayer = playerView.enabled && Math.abs(cx-free/2)<54 && down>height*.5 && down<height*.85
    place($('move-left'),l,atSide(l))
    place($('move-right'),r,atSide(r))
    place($('raise'),avoidLabel ? cx+(spawnX<cx?46:-46) : cx,up)
    place($('lower'),avoidPlayer ? cx-50 : cx,down)
  }
  const render = () => {
    if (!course) return
    const p = drag?.position ?? course.platforms[active]
    const start = active === 0 ? p : course.platforms[0]
    runner.root.position.copy(start)
    runner.root.rotation.y = playerView.enabled ? 0 : Math.PI
    lighting.update(current.object,$('time').valueAsNumber/60,course.theme,current.target)
    wave.render(scene,current.object)
    if (playerView.enabled) spawn.hidden = true
    else placeLabel(spawn,start,2.18)
    if (active === 0) marker.hidden = true
    else placeLabel(marker,p,p.type === 'finish' ? 4.5 : p.type === 'check' ? 4.15 : 2.2)
    if (!marker.hidden && !spawn.hidden) {
      const dx = parseFloat(marker.style.left)-parseFloat(spawn.style.left)
      const dy = parseFloat(marker.style.top)-parseFloat(spawn.style.top)
      if (Math.abs(dx)<49 && Math.abs(dy)<34) marker.style.top = parseFloat(spawn.style.top)-36+'px'
    }
    marker.textContent = active+1
    placeHandles(p)
  }
  controls.addEventListener('change', render)
  playerView.addEventListener('change', render)
  const rect = new THREE.Box3()
  const projected = new THREE.Vector3()
  let course, active, overlay, selection, drag

  function followStart(reset) {
    const target = center(course.platforms[0])
    target.y += 2.05
    if (reset) {
      // Use the same framing and portrait adjustment as the game camera.
      const aspect = free/canvas.clientHeight
      const pitch = aspect < .86 ? .29 : .237
      const distance = aspect < .86 ? 6.7 : 6.08
      chase.fov = 57+clamp(1.28-aspect,0,1)*20
      chase.setViewOffset(free,canvas.clientHeight,0,0,canvas.clientWidth,canvas.clientHeight)
      chase.position.set(0,distance*Math.sin(pitch),distance*Math.cos(pitch)).add(target)
    } else {
      chase.position.add(target.clone().sub(playerView.target))
    }
    playerView.target.copy(target)
    playerView.update()
  }

  function switchView(thirdPerson) {
    fitRaster(!thirdPerson)
    current = thirdPerson ? playerView : controls
    playerView.enabled = thirdPerson
    controls.enabled = grid.visible = !thirdPerson
    $('third-person').setAttribute('aria-pressed',thirdPerson)
    $('third-person').title = thirdPerson ? 'Вернуться к обзору' : 'Показать трассу со старта от третьего лица'
    updateReach()
    if (thirdPerson) followStart(true)
    render()
  }

  function updateReach() {
    const i = playerView.enabled ? 0 : active
    const at = index => index === active && drag ? drag.position : course.platforms[index]
    reach.update(at(i),i,at(i+1),at(i-1))
  }

  function frameZone(zone) {
    const shift = zone.position.clone().sub(controls.target)
    controls.target.add(shift)
    camera.position.add(shift)
    const {extent,radius} = zone.material.uniforms
    const span = 2*(extent.value.length()+radius.value)
    const pixels = Math.min(free-108,(canvas.clientHeight-174)/Math.cos(controls.getPolarAngle()))
    camera.zoom = clamp(pixels*(camera.right-camera.left)/canvas.clientWidth/span,.01,controls.maxZoom)
    controls.minZoom = Math.min(.35,camera.zoom)
    centerOverview((free-80)/2,canvas.clientHeight/2)
    controls.update()
  }

  // A view offset keeps the pivot in the unobstructed part of the screen at
  // every zoom. An asymmetric frustum alone would drift behind the inspector.
  function centerOverview(x,y) {
    const width = canvas.clientWidth, height = canvas.clientHeight
    camera.setViewOffset(width,height,width/2-x,height/2-y,width,height)
  }

  function fit() {
    if (!course) return
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const panel = document.querySelector('.panel').getBoundingClientRect()
    free = panel.left > width/3 ? panel.left : width
    const top = Math.min(height*.32, width <= 740 || height <= 540 ? 58 : 32)
    const bottom = width > 940 && height > 540 && free < width ? 80
      : height < 330 || (width <= 690 && free < width) ? 64 : 8
    $('view').style.setProperty('--free',free+'px')
    const light = document.querySelector('.lighting')
    bounds = {
      width,height,left:28,right:document.querySelector('.elevation').offsetLeft-26,
      top:light.offsetTop+light.offsetHeight+24, bottom:document.querySelector('.camera').offsetTop-24
    }
    fitRaster(!playerView.enabled)
    if (playerView.enabled) followStart(true)
    controls.target.copy(center(course.platforms[active]))
    const side = clamp(.75*free/Math.max(1,height-top-bottom),.93,2.2)
    camera.position.set(side,1.17,1).setLength(360).add(controls.target)
    camera.lookAt(controls.target)
    camera.updateMatrixWorld()
    rect.makeEmpty()
    for (const p of course.platforms) {
      for (const x of [-p.w/2,p.w/2]) for (const z of [-p.d/2,p.d/2]) {
        for (const dy of [p.type === 'start' ? -4.3 : -2.3, p.type === 'finish' ? 4.2 : 1.8]) {
          projected.set(p.x+x,p.y+dy,p.z+z).applyMatrix4(camera.matrixWorldInverse)
          rect.expandByPoint(projected)
        }
      }
    }
    const midpoint = rect.getCenter(new THREE.Vector3())
    const offset = midpoint.setZ(0).applyQuaternion(camera.quaternion)
    camera.position.add(offset)
    controls.target.add(offset)
    const units = rect.getSize(new THREE.Vector3())
    const usable = free < 375 ? free-44 : free
    const scale = Math.max(.1, Math.min((usable-32)/units.x, (height-top-bottom-12)/units.y) * .98)
    const x0 = usable/2, y0 = (height+top-bottom)/2
    camera.right = width/(2*scale)
    camera.left = -camera.right
    camera.top = height/(2*scale)
    camera.bottom = -camera.top
    camera.zoom = 1
    controls.minZoom = .35
    centerOverview(x0,y0)
    controls.update()
    render()
  }

  function center(p) { return new THREE.Vector3(p.x,p.y,p.z) }
  function zoom(factor) {
    if (playerView.enabled) {
      chase.position.sub(playerView.target).divideScalar(factor).add(playerView.target)
      playerView.update()
      return
    }
    const shift = center(course.platforms[active]).sub(controls.target)
    controls.target.add(shift)
    camera.position.add(shift)
    camera.zoom = clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom)
    camera.updateProjectionMatrix()
    controls.update()
    render()
  }

  function update(level, index, reset) {
    const previous = course
    course = level
    active = index
    if (level.platforms !== previous?.platforms || level.theme !== previous?.theme) updateScenery(level)
    for (let i=0;i<Math.max(islands.length,level.platforms.length);i++) {
      const p = level.platforms[i]
      if (previous?.theme === level.theme && previous.platforms[i] === p) continue
      if (islands[i]) {
        scene.remove(islands[i])
        islands[i].traverse(node => node.geometry.dispose())
      }
      if (p) {
        const mesh = platformMesh(p,level.theme,random(13+i))
        mesh.userData.index = i
        islands[i] = mesh
        scene.add(mesh)
      }
    }
    islands.length = level.platforms.length
    if (overlay) {
      scene.remove(overlay)
      overlay.geometry.dispose()
    }
    const marks = new Batch()
    for (const [i,p] of level.platforms.entries()) {
      if (i !== active) addCoin(marks,p)
      if (i !== active && i-1 !== active) connect(marks,level.platforms[i-1],p)
    }
    overlay = marks.mesh(clear)
    scene.add(overlay)
    drawSelection(level.platforms[active])
    if (playerView.enabled) {
      if (!drag && previous?.platforms[0] !== level.platforms[0]) followStart(false)
      render()
    }
    else if (drag) render()
    else if (reset || !previous) fit()
    else {
      const point = center(level.platforms[index]).project(camera)
      const left = (point.x+1)*canvas.clientWidth/2
      if (left < 30 || left > free-30 || Math.abs(point.y) > .84) zoom(1)
      else render()
    }
  }

  function addCoin(marks,p) {
    if (!hasCoin(p)) return
    marks.add(ring,0xffb000,p.x,p.y+1.17,p.z,1,1,1,0,.54)
    marks.add(highlight,0xffe552,p.x+.057,p.y+1.17,p.z+.092,1,1,1,0,.54)
  }

  function connect(marks,p,q) {
    if (!p || !q) return
    const web = p.type === 'ghost' || q.type === 'ghost'
    const count = clamp(Math.round(Math.hypot(p.x-q.x,p.z-q.z)*2),8,36)
    for (let j=0;j<count;j++) {
      const t = j/count, u = 1-t
      const px = p.x*u + q.x*t, pz = p.z*u + q.z*t
      if (Math.abs(p.x-px) <= p.w/2 && Math.abs(p.z-pz) <= p.d/2) continue
      if (Math.abs(q.x-px) <= q.w/2 && Math.abs(q.z-pz) <= q.d/2) continue
      marks.ball(web ? 0x48ffff : 0xffffff,px,p.y*u+q.y*t+.14,pz,.12)
    }
  }

  // A drag only rebuilds the selection rim, the coin and its two adjacent paths.
  function drawSelection(p) {
    updateReach()
    if (selection) {
      scene.remove(selection)
      selection.geometry.dispose()
    }
    const marks = new Batch()
    const {x,y,z,w,d} = p
    if (p.type === 'ghost') {
      // Leave the centre open so selection never makes a ghost look solid.
      for (const side of [-1,1]) {
        marks.box(0xc1fb66,x,y,z+side*(d/2+.24),w+.64,.12,.16)
        marks.box(0xc1fb66,x+side*(w/2+.24),y,z,.16,.12,d+.32)
      }
    } else {
      marks.slab(x,y-.08,z,w+1,d+1,.24,.48,1,0x182e47)
      marks.slab(x,y-.04,z,w+.72,d+.72,.15,.39,1,0xc1fb66)
    }
    addCoin(marks,p)
    connect(marks,course.platforms[active-1],p)
    connect(marks,p,course.platforms[active+1])
    selection = marks.mesh(clear)
    scene.add(selection)
  }

  const ray = new THREE.Raycaster()
  const plane = new THREE.Plane(new THREE.Vector3(0,1,0))
  function aim(event) {
    const box = canvas.getBoundingClientRect()
    ray.setFromCamera({
      x:2*(event.clientX-box.left)/box.width-1,
      y:1-2*(event.clientY-box.top)/box.height
    },current.object)
  }

  function previewPosition(p) {
    const base = course.platforms[active]
    islands[active].position.set(p.x-base.x,p.y-base.y,p.z-base.z)
    $('x').value = p.x
    $('y').value = p.y
    $('z').value = p.z
    updateArrows(p)
    distanceHint(course.platforms[active-1],p,course.platforms[active-2])
    drawSelection(p)
    render()
  }

  function endDrag(commitMove) {
    if (!drag) return
    const {position} = drag
    drag = null
    canvas.classList.remove('lifting')
    $('handles').hidden = false
    current.enableRotate = current.enableZoom = true
    current.enablePan = current === controls
    const base = course.platforms[active]
    if (position.x === base.x && position.y === base.y && position.z === base.z) return
    if (commitMove) updatePlatform({x:position.x,y:position.y,z:position.z})
    // A drop onto a spawn point can be rejected by the level validator.
    if (course.platforms[active] === base) previewPosition(base)
  }

  function lift(position) {
    // Project one metre once, before moving, so dragging stays stable at every zoom.
    const bottom = center(position).project(current.object)
    const top = center(position)
    top.y++
    top.project(current.object)
    drag.pixels = clamp((top.y-bottom.y)*canvas.clientHeight/2,12,100)
    canvas.classList.add('lifting')
  }

  // OrbitControls still owns pointer capture and tracks both fingers for pinch zoom.
  // Disable single-pointer rotation before its pointerdown handler runs.
  document.addEventListener('pointerdown', event => {
    if (drag) endDrag(false)
    if (event.target !== canvas || !event.isPrimary || ![0,1].includes(event.button) || event.shiftKey) return
    const vertical = event.button === 1 || event.ctrlKey || event.metaKey
    if (document.activeElement.matches('input')) document.activeElement.blur()
    aim(event)
    const [hit] = ray.intersectObjects(islands,true)
    if (!hit) return
    const index = hit.object.userData.index ?? hit.object.parent.userData.index
    const position = course.platforms[index]
    plane.constant = -position.y
    const origin = ray.ray.intersectPlane(plane,new THREE.Vector3())
    if (!vertical && !origin) return
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, origin, position}
    if (vertical) {
      event.preventDefault()
      lift(position)
    }
    current.enableRotate = current.enableZoom = current.enablePan = false
    select(index)
  }, true)
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    if (!drag.started && Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 5) return
    drag.started = true
    const base = course.platforms[active]
    if (drag.pixels) {
      const y = snap('y',base.y+(drag.y-event.clientY)/drag.pixels)
      if (drag.position.y !== y) {
        drag.position = {...base,y}
        previewPosition(drag.position)
      }
      return
    }
    aim(event)
    const point = ray.ray.intersectPlane(plane,new THREE.Vector3())
    if (!point) return
    const x = snap('x',base.x+point.x-drag.origin.x)
    const z = snap('z',base.z+point.z-drag.origin.z)
    if (drag.position.x === x && drag.position.z === z) return
    drag.position = {...base,x,z}
    previewPosition(drag.position)
  })
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(type,event => {
      if (event.pointerId === drag?.id) endDrag(type === 'pointerup')
    })
  }
  function releaseShift() {
    if (shiftHeld) setArrowMode(sizeMode)
  }
  window.addEventListener('blur', () => { endDrag(false); releaseShift() })
  document.addEventListener('keyup', event => {
    if (event.key === 'Shift') releaseShift()
  })
  document.addEventListener('keydown', event => {
    if (event.target.matches('input, select, textarea, [contenteditable]') || document.querySelector('dialog[open]') || document.body.inert) return
    if (drag && !drag.started && event.key === 'Control') lift(drag.position)
    if (!drag && event.key === 'Shift' && !shiftHeld) setArrowMode(sizeMode,true)
    const arrow = arrows[event.key]
    if (arrow) {
      if (event.altKey || (!drag && (event.ctrlKey || event.metaKey))) return
      event.preventDefault()
      if (!drag) {
        // Keyboard shortcuts always use Shift for size, even after a touch edit.
        if (event.shiftKey !== shiftHeld || (!event.shiftKey && sizeMode)) setArrowMode(false,event.shiftKey)
        stepArrow(arrow)
      } else if (drag.pixels && arrow.move === 'y' && !event.shiftKey) {
        const delta = arrow.delta
        const y = snap('y',drag.position.y+delta)
        drag.y += (y-drag.position.y)*drag.pixels
        drag.position = {...drag.position,y}
        previewPosition(drag.position)
      }
    } else if (event.key === 'Escape') {
      if (drag) endDrag(false)
      else if (playerView.enabled) switchView(false)
    } else if (drag && (event.ctrlKey || event.metaKey) && ['KeyZ','KeyY'].includes(event.code)) {
      endDrag(false)
    }
  },true)
  new ResizeObserver(fit).observe(canvas)
  $('third-person').onclick = () => switchView(!playerView.enabled)
  $('fit').onclick = () => {
    if (playerView.enabled) switchView(false)
    fit()
  }
  $('zoom-in').onclick = () => zoom(1.35)
  $('zoom-out').onclick = () => zoom(1/1.35)
  previewClock(render)
  return {update,pulse,reach}
}

const ring = new THREE.TorusGeometry(.56,.15,4,12)
const highlight = new THREE.TorusGeometry(.56,.06,4,12)

setupTelegram(() => {
  if (libraryBack()) return
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1)
  if (dialog) dialog.close()
  else location.assign($('back').href)
})
try {
  preview = createPreview()
} catch (error) {
  console.warn('Предпросмотр недоступен', error)
  document.querySelector('.camera').hidden = true
  document.querySelector('.reach').hidden = true
  document.querySelector('.elevation').hidden = true
  document.querySelector('.lighting').hidden = true
  $('hint').textContent = 'Для 3D-предпросмотра нужен WebGL 2. Выбирайте платформы стрелками.'
  $('hint').classList.add('unavailable')
}
refresh(true)
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('toggle',()=>{if(dialog.open)preview?.pulse(dialog)})
}
const params = new URLSearchParams(location.search)
const source = params.get('level')
if (params.has('local')) {
  try {
    const entry = library.list().find(item=>item.id===params.get('local'))
    if (entry) openSaved(entry)
    else notice('Трасса не найдена на этом устройстве.')
  } catch (error) { notice(error.message) }
  history.replaceState(null,'','./editor.html'+location.hash)
} else if (source) {
  await busy('Открываем трассу…', async () => {
    const {level} = await request('/' + encodeURIComponent(source))
    const error = validateLevel(level)
    if (error) throw new Error(error)
    $('back').href = './?level=' + encodeURIComponent(source) + (standalone && source==='map'?location.hash:'')
    if (JSON.stringify(level) !== JSON.stringify(state.level)) {
      commit({level, index:1, savedId:null}, true)
    }
    history.replaceState(null, '', './editor.html' + (standalone?'':location.hash))
  })
}
