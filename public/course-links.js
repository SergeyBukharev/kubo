import {encodeMap} from './portable.js'
import {standalone, initData, levelLink} from './telegram.js'

export function newRoom() {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), v => v.toString(16).padStart(2,'0')).join('').toUpperCase()
}

export function portableCourse(level) {
  const hash = '#map=' + encodeMap(level)
  return {href:'./?level=map'+hash, link:levelLink('map')+hash}
}

// Generate both addresses together, including when Telegram wraps the guest URL.
export async function prepareCourse(level, invite = false) {
  if (standalone) return portableCourse(level)
  const response = await fetch('/api/levels', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({level,initData}), signal:AbortSignal.timeout(12000)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Не удалось опубликовать трассу.')
  const room = invite ? newRoom() : ''
  const href = './?level=' + data.id + (room ? '&room='+room : '')
  return {href,link:levelLink(data.id,room)}
}

export function inviteNote(link) {
  if (standalone) return 'Карта записана в ссылке. Каждый сможет пройти её в одиночку.'
  if (['localhost','127.0.0.1','[::1]'].includes(new URL(link).hostname))
    return 'Ссылка работает только на этом устройстве. Для игры с друзьями откройте сервер по сетевому адресу.'
  return 'Отправьте ссылку друзьям и нажмите «Играть». Вы попадёте в одну комнату.'
}
