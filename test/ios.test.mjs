import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {prepare} from '../ios/prepare.mjs'

// Exercise the wrapper with a disposable offline bundle. npm test also runs
// before dist exists, including on fresh checkouts.
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'kubo-ios-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const dist=join(dir,'dist'),out=join(dir,'ios')
  mkdirSync(join(dist,'vendor/fonts'),{recursive:true})
  mkdirSync(join(dist,'about'))
  for(const name of ['index.html','editor.html','room.html','licenses.html','room.js','game.js','editor.js','start.js','room.css','cozy.mp3','ice.mp3','canyon.mp3','base.css','map-islands.svg','apple-touch-icon.png','vendor/fonts/nunito-cyrillic-wght-normal.woff2','vendor/fonts/nunito-latin-wght-normal.woff2','kubo-v3.jpg','about/index.html','chunk-ABC.js','.env'])
    writeFileSync(join(dist,name),name)
  return {dist,out,version:'1.0.0-beta.18'}
}

test('iOS packages offline levels, music, fonts and native icon without marketing data',t=>{
  const settings=fixture(t),{out}=settings
  prepare(settings)
  for(const file of ['index.html','room.html','room.js','chunk-ABC.js','ice.mp3','vendor/fonts/nunito-latin-wght-normal.woff2'])
    assert.equal(readFileSync(join(out,'Web',file),'utf8'),file)
  for(const file of ['.env','kubo-v3.jpg','about/index.html'])assert.ok(!existsSync(join(out,'Web',file)))
  assert.deepEqual(readFileSync(join(out,'Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png')),readFileSync('ios/AppIcon.appiconset/AppIcon-1024.png'))
  const config=readFileSync(join(out,'Version.xcconfig'),'utf8')
  assert.match(config,/CURRENT_PROJECT_VERSION = 18\b/)
  assert.match(config,/MARKETING_VERSION = 1\.0\.0\b/)
})

test('iOS rejects missing timer entry point and dangling local resources',t=>{
  const settings=fixture(t)
  const room=join(settings.dist,'room.html')
  rmSync(room)
  assert.throws(()=>prepare(settings),/room\.html/)
  writeFileSync(room,'<script src="./missing.js"></script>')
  assert.throws(()=>prepare(settings),/missing\.js/)
})
