import {readdirSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,cpSync,unlinkSync} from 'node:fs'
import {join,resolve,relative,dirname} from 'node:path'

const here=import.meta.dirname
const required=['index.html','editor.html','room.html','licenses.html','room.js','game.js','editor.js','start.js',
  'cozy.mp3','ice.mp3','canyon.mp3','base.css','map-islands.svg','apple-touch-icon.png',
  'vendor/fonts/nunito-cyrillic-wght-normal.woff2','vendor/fonts/nunito-latin-wght-normal.woff2']

function files(root){
  return readdirSync(root,{recursive:true,withFileTypes:true})
    .filter(entry=>entry.isFile())
    .map(entry=>relative(root,join(entry.parentPath,entry.name)).replaceAll('\\','/'))
}

export function prepare({dist,out,version}){
  const match=/^(\d+\.\d+\.\d+)(?:-beta\.(\d+))?$/.exec(version)
  if(!match)throw Error('Expected x.y.z or x.y.z-beta.n')
  const assets=new Set(files(dist).filter(name=>
    /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(html|js|css|mjs|json|png|svg|webp|jpg|mp3|woff2)$/.test(name)&&
    !name.startsWith('about/')&&!/^kubo-.*\.jpg$/.test(name)
  ))
  for(const name of required)if(!assets.has(name))throw Error('Run npm run build. Missing '+name)
  for(const name of assets){
    if(!/\.(html|css|js)$/.test(name))continue
    const references=name.endsWith('.js')?/(?:from|import\(?)[ \t]*["'](\.\/[\w.-]+\.js)["']/g:
      /(?:src=["']|href=["']|url\(["']?)(\.\/[\w./-]+\.(?:js|css|svg|png|webp|woff2|mp3|html))/g
    for(const [,ref] of readFileSync(join(dist,name),'utf8').matchAll(references)){
      const file=new URL(ref,'https://localhost/'+name).pathname.slice(1)
      if(!assets.has(file))throw Error(name+' needs '+file)
    }
  }

  const web=join(out,'Web'),catalog=join(out,'Assets.xcassets')
  mkdirSync(web,{recursive:true})
  for(const name of files(web))if(!assets.has(name))unlinkSync(join(web,name))
  for(const name of assets){
    mkdirSync(dirname(join(web,name)),{recursive:true})
    copyFileSync(join(dist,name),join(web,name))
  }
  function asset(folder,data){
    mkdirSync(join(catalog,folder),{recursive:true})
    writeFileSync(join(catalog,folder,'Contents.json'),JSON.stringify({...data,info:{author:'xcode',version:1}},null,2))
  }
  asset('',{})
  cpSync(join(here,'AppIcon.appiconset'),join(catalog,'AppIcon.appiconset'),{recursive:true})
  asset('LaunchBackground.colorset',{colors:[{idiom:'universal',color:{'color-space':'srgb',components:{red:'0.086',green:'0.137',blue:'0.322',alpha:'1.000'}}}]})
  asset('LaunchCat.imageset',{images:[{idiom:'universal',scale:'1x'},{idiom:'universal',scale:'2x',filename:'Cat@2x.png'},{idiom:'universal',scale:'3x'}]})
  copyFileSync(join(dist,'apple-touch-icon.png'),join(catalog,'LaunchCat.imageset/Cat@2x.png'))
  writeFileSync(join(out,'Version.xcconfig'),'MARKETING_VERSION = '+match[1]+'\nCURRENT_PROJECT_VERSION = '+(match[2]||'1')+'\n')
  return assets.size
}

if(import.meta.main){
  const {version}=JSON.parse(readFileSync(resolve(here,'../package.json'),'utf8'))
  const count=prepare({dist:resolve(here,'../dist'),out:join(here,'generated'),version})
  console.log('Kubo iOS',version,count,'offline resources')
}
