// Both ends use the same limit. Count Unicode characters without splitting surrogate pairs.
export function cleanNickname(value){
  if(typeof value!=='string')return ''
  const name=value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu,'').replace(/\s+/gu,' ').trim()
  return Array.from(name).slice(0,16).join('').trimEnd()
}
