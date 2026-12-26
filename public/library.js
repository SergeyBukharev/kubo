import {encodeMap, decodeMap} from './portable.js'

const validId = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id)

// Reuse the portable map format so each saved course occupies under 1 KB.
export function createLibrary(storage, owner = 'local') {
  const key = 'kubo.sky.library.v1.' + owner

  function read() {
    if (!storage) throw new Error('Локальное хранилище недоступно.')
    try {
      const rows = JSON.parse(storage.getItem(key) ?? '[]')
      if (Array.isArray(rows)) return rows
    } catch { /* Keep inaccessible or malformed data intact. */ }
    throw new Error('Не удалось прочитать библиотеку на этом устройстве.')
  }

  function write(rows) {
    try {
      storage.setItem(key, JSON.stringify(rows))
    } catch {
      throw new Error('Не удалось обновить библиотеку. Проверьте, хватает ли места на устройстве.')
    }
  }

  function list() {
    const result = []
    for (const row of read()) {
      if (!validId(row?.id) || !Number.isInteger(row.updated) || !Number.isFinite(new Date(row.updated).getTime())) continue
      const {id, map, updated} = row
      try {
        result.push({id, level:decodeMap(map), updated})
      } catch { /* Skip damaged maps without deleting them. */ }
    }
    return result
  }

  function save(level, id) {
    const map = encodeMap(level)
    const rows = read()
    if (id == null) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2,'0')).join('')
    } else {
      const index = validId(id) ? rows.findIndex(row => row?.id === id) : -1
      if (index < 0) throw new Error('Трасса не найдена. Сохраните её как новую.')
      rows.splice(index, 1)
    }
    const updated = Date.now()
    rows.unshift({id, map, updated})
    write(rows)
    return {id, level:decodeMap(map), updated}
  }

  function remove(id) {
    if (!validId(id)) return false
    const rows = read()
    const index = rows.findIndex(row => row?.id === id)
    if (index < 0) return false
    rows.splice(index, 1)
    write(rows)
    return true
  }

  return {list, save, remove}
}
