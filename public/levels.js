import {generateIslands} from './islands.js'
import {hitsObstacle} from './obstacles.js'

// Coordinates refer to the top centre of a platform, in metres.
function course(name, theme, rows) {
  const platforms = rows.map(([x, y, z, w, d, type = 'normal']) => ({x, y, z, w, d, type}))
  return {name, theme, platforms}
}

export const levels = [
  course('Небесные сады', 0, [
    [0, 0, 0, 9, 9, 'start'],
    [0, 0, -8, 5, 5],
    [2, .5, -14, 5, 4.5],
    [5, 1, -20, 5, 5, 'check'],
    [2.5, 1, -26, 4, 4],
    [-1, 1.5, -31.5, 4.5, 4],
    [-1, 2, -37, 4, 4, 'spring'],
    [-1, 4, -45.5, 6, 6, 'check'],
    [2, 4.5, -52, 4, 4],
    [5, 4.5, -57.5, 4, 4],
    [5, 5, -65, 8, 7, 'finish']
  ]),
  course('Ледяные пики', 1, [
    [0, 0, 0, 8, 8, 'start'],
    [0, .5, -7.5, 4, 4, 'ice'],
    [-3, 1, -13, 4, 4],
    [-6, 1.5, -18, 4, 3.5, 'ice'],
    [-6, 2.5, -24, 5, 4, 'check'],
    [-2, 3, -28.5, 3.5, 4, 'ice'],
    [2.5, 3, -33, 4, 3.5],
    [3, 3.5, -38, 4, 4, 'spring'],
    [3, 6.5, -46, 5, 5, 'check'],
    [0, 6, -52, 3.5, 4, 'ice'],
    [-4, 5.5, -56.5, 3.5, 4],
    [-4, 6.5, -62, 4, 4, 'ice'],
    [-2, 7, -69, 7, 6, 'finish']
  ]),
  course('Медный каньон', 2, [
    [0, 0, 0, 8, 8, 'start'],
    [0, 1, -7.5, 4, 4],
    [4, 2, -12, 3.5, 3.5],
    [8, 3, -16, 3, 3],
    [8, 3, -22, 4.5, 4, 'check'],
    [5, 2, -27, 3.5, 3.5, 'spring'],
    [1, 5.5, -33.5, 5, 5],
    [-3, 6, -38, 3.5, 3.5],
    [-6, 7, -43, 3, 3],
    [-6, 7, -49, 5, 5, 'check'],
    [-3, 7.5, -54, 3, 3],
    [1, 7, -58, 3.5, 3.5, 'spring'],
    [5, 10, -65, 4.5, 4.5],
    [5, 10.5, -71, 3, 3],
    [2, 11, -76, 3.5, 3.5],
    [0, 12, -83, 7, 7, 'finish']
  ])
]

// Append the optional web routes only to built-in courses at play time. This
// keeps checkpoint and coin indices stable and the editable finish last.
const webRoutes = new Map([
  [levels[0], [[4.5,2.5,-7.5], [8.5,4.5,-14]]],
  [levels[1], [[-5,2.5,-7.5], [-7.5,5,-13]]],
  [levels[2], [[5,3,-6.5], [8.5,5,-11.5]]]
])
export function playableLevel(level) {
  if (level.training || level.sphere || level.platforms.some(p=>p.type==='island')) return level
  const route = webRoutes.get(level) ?? []
  const ghosts = route.map(([x,y,z]) => ({x,y,z,w:3,d:3,type:'ghost'}))
  const playable = {...level, platforms:[...level.platforms,...ghosts]}
  playable.platforms.push(...generateIslands(playable))
  return playable
}

const limits = {x:[-40,40], y:[-6,25], z:[-160,20], w:[2,14], d:[2,14]}
export function validateLevel(level) {
  if (!level || typeof level.name !== 'string' || !level.name.trim() ||
      level.name.length > 36 || /[\x00-\x1f\x7f]/.test(level.name)) return 'Укажите название до 36 символов.'
  if (![0, 1, 2].includes(level.theme)) return 'Выберите тему.'
  const platforms = level.platforms
  if (!Array.isArray(platforms) || platforms.length < 3 || platforms.length > 64) return 'На трассе должно быть от 3 до 64 платформ.'
  for (const [i, platform] of platforms.entries()) {
    if (!platform || typeof platform !== 'object') return 'Проверьте платформу '+(i+1)
    const allowed = i === 0 ? ['start'] : i === platforms.length-1 ? ['finish'] : ['normal','ice','check','spring','ghost','spikes','sweeper','laser']
    if (!allowed.includes(platform.type)) return 'Проверьте тип платформы '+(i+1)
    for (const [key,[min,max]] of Object.entries(limits)) {
      const value = platform[key]
      if (!Number.isFinite(value) || value<min || value>max || !Number.isInteger(value*2)) {
        return 'Проверьте размеры и координаты платформы '+(i+1)
      }
    }
  }
  for(const [i,spawn] of platforms.entries()){
    if((spawn.type==='start'||spawn.type==='check') && platforms.some(b=>hitsObstacle(spawn,b,true))){
      return 'Освободите место появления игрока на платформе '+(i+1)+'.'
    }
  }
  return null
}
