const query=new URLSearchParams(location.search)
const hash=new URLSearchParams(location.hash.slice(1))
const initial=hash.has('tgWebAppData')||hash.has('tgWebAppVersion')
let fromTelegram=initial
try {
  if(initial) sessionStorage.setItem('kubo.tg','1')
  else fromTelegram=sessionStorage.getItem('kubo.tg')==='1'
} catch {}
export const standalone=!!globalThis.KUBO_STANDALONE
// The bot handle only affects invitations. Never delay gameplay to read it.
let botUsername
if(!standalone)fetch('/api/config').then(r=>r.json()).then(data=>{botUsername=data.botUsername}).catch(()=>{})
if(fromTelegram && !window.Telegram?.WebApp) {
  await new Promise(done=>{
    const script=document.createElement('script')
    script.src='https://telegram.org/js/telegram-web-app.js?65'
    script.onload=script.onerror=done
    document.head.append(script)
    setTimeout(done,4000)
  })
}
export const telegram=window.Telegram?.WebApp
export const initData=telegram?.initData||hash.get('tgWebAppData')||''
const start=query.get('tgWebAppStartParam')||(initial&&telegram?.initDataUnsafe?.start_param)||''
export const launch=/^([1-6]|[0-9a-f]{10})(?:_([0-9A-Z]{4,10}))?$/.exec(start)
const supports=v=>telegram?.isVersionAtLeast?.(v)

export function setupTelegram(back) {
  if(back)window.addEventListener?.('kubo-back',e=>{if(back()!==false)e.preventDefault()})
  if(!telegram) return
  function resize(){
    for (const k of ['top','right','bottom','left']) {
      const inset=(telegram.safeAreaInset?.[k]||0)+(telegram.contentSafeAreaInset?.[k]||0)
      document.documentElement.style.setProperty('--tg-'+k,inset+'px')
    }
  }
  telegram.ready()
  telegram.expand()
  if(supports('7.7')) telegram.disableVerticalSwipes()
  if(supports('6.1')&&back) telegram.BackButton.onClick(back).show()
  telegram.onEvent('safeAreaChanged',resize)
  telegram.onEvent('contentSafeAreaChanged',resize)
  resize()
}
export function haptic(style='light') {
  if(supports('6.1')) telegram.HapticFeedback.impactOccurred(style)
}
export function levelLink(id,room='OPEN'){
  if(standalone){
    const base=location.hostname==='localhost'?'https://buharev.site/kubo/':new URL('./',location.href).href
    return base+'?level='+id
  }
  const invite=room&&room!=='OPEN'
  if(botUsername) return 'https://t.me/'+botUsername+'?startapp='+id+(invite?'_'+room:'')
  return location.origin+'/?level='+id+(invite?'&room='+room:'')
}
export async function shareLink(url,text){
  if(supports('6.1')) {
    telegram.openTelegramLink('https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent(text))
    return true
  }
  if(navigator.share) {
    try { await navigator.share({text,url});return true } catch {return false}
  }
  try { await navigator.clipboard.writeText(url);return true } catch { return false }
}
