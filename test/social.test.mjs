import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const site='https://buharev.site/kubo/'
const assets=new URL('../public/',import.meta.url)

function jpegSize(url){
  const image=new URL(url)
  assert.ok(image.href.startsWith(site),'Preview must be hosted under '+site)
  const data=readFileSync(new URL(image.pathname.slice('/kubo/'.length),assets))
  assert.ok(data.length<600000,'Keep the preview small enough for messaging clients')
  assert.equal(data.readUInt16BE(0),0xffd8,'Expected JPEG: '+url)
  // Skip metadata segments until the baseline or progressive frame header.
  for(let i=2;i+9<=data.length;i+=2+data.readUInt16BE(i+2)){
    const marker=data.readUInt16BE(i)
    if(marker===0xffc0||marker===0xffc2)return [data.readUInt16BE(i+7),data.readUInt16BE(i+5)]
  }
  assert.fail('Missing JPEG frame header: '+url)
}

for(const file of ['index.html','editor.html']){
  test(file+' exposes a complete social preview without JavaScript',()=>{
    const html=readFileSync(new URL(file,assets),'utf8')
    const head=html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)[1]
      .replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    assert.match(head,/<title>\s*[^<\s]/i)
    const meta={}
    for(const [tag] of head.matchAll(/<(?:meta|link)\b[^>]*>/gi)){
      const attrs=Object.fromEntries(Array.from(tag.matchAll(/(\w+)\s*=\s*(["'])(.*?)\2/g),m=>[m[1],m[3].trim()]))
      if(attrs.rel==='canonical')meta.canonical=attrs.href
      if(attrs.property||attrs.name)meta[attrs.property||attrs.name]=attrs.content
    }
    for(const key of ['description','og:title','og:description','og:type','og:site_name','og:locale',
      'og:image','og:image:alt','twitter:title','twitter:description','twitter:image','twitter:image:alt']){
      assert.ok(meta[key],'Missing '+key)
    }
    assert.equal(meta.canonical,file==='index.html'?site:site+file)
    assert.equal(meta['og:url'],meta.canonical)
    assert.equal(meta['og:image:type'],'image/jpeg')
    assert.equal(meta['og:image:secure_url'],meta['og:image'])
    const size=jpegSize(meta['og:image'])
    assert.deepEqual(size,[1200,630])
    assert.deepEqual([Number(meta['og:image:width']),Number(meta['og:image:height'])],size)
    assert.equal(meta['twitter:card'],'summary_large_image')
    const [width,height]=jpegSize(meta['twitter:image'])
    assert.equal(width,1200)
    assert.ok(height===600||height===630)
  })
}
