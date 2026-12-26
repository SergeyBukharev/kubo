import test from 'node:test'
import assert from 'node:assert/strict'
import {levels} from '../public/levels.js'
import {createLibrary} from '../public/library.js'

function memory() {
  const data = new Map()
  return {
    data,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value)
  }
}

test('Same-name levels survive reload, keep independent IDs and update newest first', () => {
  const store = memory()
  const library = createLibrary(store)
  const level = structuredClone(levels[0])
  level.platforms[1].type = 'ghost'
  const first = library.save(level)
  level.platforms[1].w += .5
  const second = library.save(level)
  assert.equal(typeof first.id, 'string')
  assert.notEqual(first.id, second.id)
  assert.ok(Number.isInteger(second.updated) && second.updated >= first.updated)
  assert.notEqual(first.level.platforms[1].w, second.level.platforms[1].w)
  const reopened = createLibrary(store)
  assert.deepEqual(reopened.list(), [second, first])
  const edited = library.save({...first.level, name:'Мой маршрут'}, first.id)
  assert.equal(edited.id, first.id)
  assert.deepEqual(reopened.list(), [edited, second])
  assert.equal(reopened.remove(first.id), true)
  assert.equal(reopened.remove(first.id), false)
  assert.throws(() => library.save(level, first.id), /найдена/)
  assert.deepEqual(library.list(), [second])
})

test('Accounts sharing one device cannot edit each other’s courses or the editor draft', () => {
  const store = memory()
  store.setItem('kubo.sky.editor.v1', 'draft')
  const a = createLibrary(store, 71)
  const b = createLibrary(store, 72)
  const saved = a.save(levels[0])
  assert.deepEqual(b.list(), [])
  assert.deepEqual(createLibrary(store).list(), [])
  assert.equal(b.remove(saved.id), false)
  assert.throws(() => b.save(levels[1], saved.id), /найдена/)
  assert.deepEqual(createLibrary(store, '71').list(), [saved])
  assert.equal(store.getItem('kubo.sky.editor.v1'), 'draft')
})

test('Invalid maps and failed writes leave the existing library intact', () => {
  const store = memory()
  const library = createLibrary(store)
  const saved = library.save(levels[2])
  assert.throws(() => library.save({...levels[1], platforms:[]}, saved.id), /платформ/)
  store.setItem = () => { throw new Error('quota') }
  assert.throws(() => library.save(levels[0], saved.id), /места/)
  assert.throws(() => library.remove(saved.id), /места/)
  assert.deepEqual(library.list(), [saved])
  assert.throws(() => createLibrary(null).save(levels[0]), /хранилище/)
})

test('Unreadable data is never replaced by an empty library on save', () => {
  const store = memory()
  const library = createLibrary(store)
  library.save(levels[0])
  const [key] = store.data.keys()
  for (const raw of ['{', 'null', '{}']) {
    store.setItem(key, raw)
    assert.throws(() => library.list(), /библиотеку/)
    assert.throws(() => library.save(levels[1]), /библиотеку/)
    assert.equal(store.getItem(key), raw)
  }
})

test('A damaged map does not hide the remaining levels and is preserved on disk', () => {
  const store = memory()
  const library = createLibrary(store)
  const saved = library.save(levels[0])
  const [key] = store.data.keys()
  const rows = JSON.parse(store.getItem(key))
  const broken = {...rows[0], id:'ac246886abc18901', map:'invalid'}
  const invalid = [null, {...rows[0], id:'?'}, {...rows[0], updated:Number.MAX_SAFE_INTEGER}]
  store.setItem(key, JSON.stringify([broken, ...rows, ...invalid]))
  assert.deepEqual(library.list(), [saved])
  assert.equal(library.remove(), false)
  library.save(levels[1])
  assert.deepEqual(JSON.parse(store.getItem(key))[1], broken)
})
