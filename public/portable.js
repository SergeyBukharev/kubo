import {validateLevel} from './levels.js'

// Half-metre coordinates fit in one byte except Z. Keep 64 islands below 1 KB.
// The array index is part of the shared URL format. Append new types here.
const kinds=['start','normal','ice','check','spring','finish','ghost','spikes','sweeper','laser']
export function encodeMap(level){
  const error=validateLevel(level)
  if(error)throw new Error(error)
  const name=new TextEncoder().encode(level.name)
  const bytes=[level.theme,name.length,...name]
  for(const {x,y,z,w,d,type} of level.platforms){
    const depth=z*2+320
    bytes.push(x*2+80,y*2+12,depth>>8,depth&255,w*2,d*2,kinds.indexOf(type))
  }
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
export function decodeMap(token){
  if(!token||token.length>850||!/^[\w-]+$/.test(token))throw new Error('Повреждена ссылка на карту.')
  const bytes=Uint8Array.from(atob(token.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  const offset=bytes[1]+2
  const level={name:new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(2,offset)),theme:bytes[0],platforms:[]}
  for(let i=offset;i<bytes.length;i+=7){
    const [x,y,hi,lo,w,d,kind]=bytes.subarray(i,i+7)
    level.platforms.push({x:x/2-40,y:y/2-6,z:(hi*256+lo)/2-160,w:w/2,d:d/2,type:kinds[kind]})
  }
  const error=validateLevel(level)
  if(error)throw new Error(error)
  return level
}
