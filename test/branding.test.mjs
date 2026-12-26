import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('The launcher, Apple touch icon and iOS catalog use square opaque PNGs',()=>{
  const catalog='ios/AppIcon.appiconset/'
  const read=path=>readFileSync(new URL('../'+path,import.meta.url))
  const [asset]=JSON.parse(read(catalog+'Contents.json')).images
  assert.equal(asset.platform,'ios')
  for(const [file,side] of [[catalog+asset.filename,1024],['android/res/drawable-nodpi/kubo.png',432],
    ['public/apple-touch-icon.png',180],['public/kubo-48.png',48]]){
    const png=read(file)
    assert.equal(png.toString('ascii',1,4),'PNG')
    assert.equal(png.readUInt32BE(16),side)
    assert.equal(png.readUInt32BE(20),side)
    assert.equal(png[25],2,'Expected truecolour with no alpha channel')
  }
  assert.match(read('android/res/mipmap-anydpi-v26/island.xml').toString(),/@drawable\/kubo/)
})
