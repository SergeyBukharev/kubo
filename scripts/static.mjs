import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,cpSync,copyFileSync,readdirSync,unlinkSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {inlineStyles} from './styles.mjs'

const solo=!process.argv.includes('--server')
const out=solo?'dist':'build'
mkdirSync(out+'/vendor/fonts',{recursive:true})
for(const old of readdirSync(out))if(/^chunk-[A-Z0-9]+\.js(\.gz)?$/.test(old))unlinkSync(out+'/'+old)
const result=await build({
  entryPoints:['public/start.js','public/game.js','public/editor.js','public/room.js'],outdir:out,bundle:true,
  splitting:true,chunkNames:'chunk-[hash]',format:'esm',target:'es2022',minify:true,metafile:true,
  define:{'globalThis.KUBO_STANDALONE':String(solo)}
})
for(const subset of ['latin','cyrillic']){
  const file='nunito-'+subset+'-wght-normal.woff2'
  copyFileSync('node_modules/@fontsource-variable/nunito/files/'+file,out+'/vendor/fonts/'+file)
}
for(const file of readdirSync('public')){
  const source='public/'+file
  if(/\.(png|jpg|svg|mp3)$/.test(file))copyFileSync(source,out+'/'+file)
  if(!/\.(html|css)$/.test(file))continue
  const bundle=file==='index.html'?'game':file==='room.html'?'room':'editor'
  const preload=result.metafile.outputs[out+'/'+bundle+'.js'].imports
    .filter(entry=>entry.kind!=='dynamic-import')
    .map(({path})=>'<link rel="modulepreload" href="./'+path.slice(out.length+1)+'">').join('')
  const code=readFileSync(source,'utf8')
    .replace(/<script type="importmap">[^]*?<\/script>/,preload)
    .replace(/((?:src|href)="|url\()\/(?!\/)/g,'$1./')
  writeFileSync(out+'/'+file,solo && file.endsWith('.html') ? inlineStyles(code) : code)
}
cpSync('public/about',out+'/about',{recursive:true})
if(solo)writeFileSync('dist/.nojekyll','')
else for(const file of readdirSync(out,{recursive:true})){
  if(/\.(js|css|html|svg)$/.test(file))writeFileSync(out+'/'+file+'.gz',gzipSync(readFileSync(out+'/'+file)))
}
console.log('KUBO → '+out+'/ · '+(solo?'Pages / APK':'Node + WebSocket'))
