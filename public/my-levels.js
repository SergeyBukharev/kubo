import {createLibrary} from './library.js'
import {telegram, shareLink, standalone} from './telegram.js'
import {prepareCourse, inviteNote} from './course-links.js'

// Telegram accounts may share a WebView. This is a local storage namespace,
// independent of the initData check used by the game server.
const user = telegram?.initDataUnsafe?.user?.id
export const owner = Number.isSafeInteger(user) && user>0 ? 'tg-'+user : 'local'
let storage
try { storage = window.localStorage } catch { /* Display a message on access. */ }
export const library = createLibrary(storage, owner)

const paths = {
  close:'M6 6l12 12M6 18 18 6',
  edit:'M4 16 17 3l4 4L8 20l-5 1 1-5Zm10-10 4 4',
  remove:'M4 7h16M9 7V3h6v4M6 7l1 14h10l1-14m-8 4v6m4-6v6',
  invite:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM19 7v6m-3-3h6',
  play:'M6 4v16l14-8Z',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  share:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  back:'M20 12H4m7-7-7 7 7 7'
}
const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"'+(key==='play'?' fill="currentColor"':'')+'/></svg>'
const $ = id => document.getElementById(id)
function platformCount(n) {
  const unit = n%10===1 && n!==11 ? 'платформа' :
    n%10>=2 && n%10<=4 && (n<12 || n>14) ? 'платформы' : 'платформ'
  return n+' '+unit
}

// Small projection of the saved geometry. Never store thumbnails or create
// extra WebGL contexts, including when there are many courses on the device.
function miniature({platforms,theme}) {
  const color = ['#a9ef62','#92ebff','#ffba65'][theme]
  const blocks = platforms.map(({x,y,z,w,d,type})=>({
    u:x-z*.68, v:(x*.68+z)*.59-y*.9, w,d,type
  })).sort((a,b)=>a.v-b.v)
  const left = Math.min(...blocks.map(b=>b.u-(b.w+b.d*.68)/2))
  const right = Math.max(...blocks.map(b=>b.u+(b.w+b.d*.68)/2))
  const top = Math.min(...blocks.map(b=>b.v-(b.d+b.w*.68)*.3))
  const bottom = Math.max(...blocks.map(b=>b.v+(b.d+b.w*.68)*.3))
  let art = ''
  for (const {u,v,w,d,type} of blocks) {
    const fill = type==='finish'?'#ffdf51':type==='ghost'?'#dcabff':color
    art += '<rect transform="matrix(1 .4 -.68 .59 '+u+' '+v+')" x="'+(-w/2)+'" y="'+(-d/2)+
      '" width="'+w+'" height="'+d+'" rx=".5" fill="'+fill+'" stroke="#173451" stroke-width=".23"/>'
  }
  return '<svg class="shelf-map" aria-hidden="true" viewBox="'+[left-1,top-1,right-left+2,bottom-top+2].join(' ')+'">'+art+'</svg>'
}

export function libraryBack() {
  const dialog = $('library')
  if (!dialog?.open) return false
  const back = dialog.querySelector('.shelf-back')
  if (back) back.click()
  else dialog.close()
  return true
}

export function openLibrary({edit,save,removed,saved}={}) {
  const dialog = document.createElement('dialog')
  const stamps = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  dialog.id = 'library'
  dialog.setAttribute('aria-labelledby','shelf-title')
  document.body.append(dialog)
  dialog.onclose = () => dialog.remove()
  dialog.oncancel = event => {event.preventDefault(); libraryBack()}
  let version = 0
  function screen(title,html,detail=false) {
    version++
    dialog.innerHTML = '<div class="shelf-heading">'+
      (detail?'<button class="shelf-back" aria-label="К списку трасс">'+icon('back')+'</button>':'')+
      '<h2 id="shelf-title">'+title+'</h2><button class="shelf-close" aria-label="Закрыть">'+icon('close')+'</button></div>'+
      '<div class="shelf-body">'+html+'</div><p id="shelf-status" role="status"></p>'
    dialog.querySelector('.shelf-close').onclick = () => dialog.close()
    if (detail) dialog.querySelector('.shelf-back').onclick = list
    if (dialog.open) dialog.querySelector('button').focus({preventScroll:true})
  }
  function status(text) {
    const node = dialog.querySelector('#shelf-status')
    if (node) node.textContent = text
  }
  function list() {
    screen('Мои трассы','<p>Сохранены на этом устройстве</p><div id="shelf-list"></div>')
    let entries
    try {entries = library.list()} catch (error) {status(error.message);return}
    const container = $('shelf-list')
    if (!entries.length) {
      container.innerHTML = '<div class="shelf-empty"><img src="./island.svg" width="72" height="72" alt="">'+
        '<h3>Здесь пока нет трасс</h3><p>Сохрани карту в конструкторе, чтобы вернуться к ней или пригласить друзей.</p>'+
        '<button class="shelf-primary">'+(save?'Сохранить трассу':'В конструктор')+'</button></div>'
      container.querySelector('button').onclick = () => {
        dialog.close()
        if (save) save()
        else location.assign('./editor.html')
      }
    }
    for (const entry of entries) {
      const {id,level,updated} = entry
      const item = document.createElement('article')
      item.className = 'shelf-row'
      item.innerHTML = '<div class="shelf-info">'+miniature(level)+'<div><h3></h3><p></p></div></div>'+
        '<div class="shelf-actions"><button data-play class="shelf-primary" aria-label="Играть">'+icon('play')+'<span>Играть</span></button>'+
        '<button data-invite>'+icon('invite')+'Пригласить</button>'+
        '<button data-edit title="Изменить" aria-label="Изменить">'+icon('edit')+'</button>'+
        '<button data-delete title="Удалить" aria-label="Удалить">'+icon('remove')+'</button></div>'
      item.querySelector('h3').textContent = level.name
      item.querySelector('p').textContent = platformCount(level.platforms.length)+' · '+stamps.format(updated)
      item.querySelector('[data-edit]').onclick = () => {
        dialog.close()
        if (edit) edit(entry)
        else location.assign('./editor.html?local='+encodeURIComponent(id))
      }
      item.querySelector('[data-delete]').onclick = () => confirmDelete(entry)
      item.querySelector('[data-play]').onclick = () => launch(level,false)
      item.querySelector('[data-invite]').onclick = () => launch(level,true)
      container.append(item)
    }
  }
  function confirmDelete({id,level}) {
    screen('Удалить трассу?',
      '<p id="shelf-confirm"></p><div class="shelf-actions"><button id="shelf-cancel">Отмена</button>'+
      '<button id="shelf-remove">Удалить</button></div>',true)
    $('shelf-confirm').textContent = '«'+level.name+'» исчезнет из библиотеки на этом устройстве. Отправленные ссылки останутся рабочими.'
    $('shelf-cancel').onclick = list
    $('shelf-remove').onclick = () => {
      try { library.remove(id); removed?.(id); list() }
      catch (error) { status(error.message) }
    }
  }
  async function launch(level,invite) {
    const current = ++version
    const body = dialog.querySelector('.shelf-body')
    body.inert = true
    status('Готовим трассу…')
    try {
      const {href,link} = await prepareCourse(level,invite)
      if (!dialog.open || version!==current) return
      const same = new URL(href,location.href).href===location.href
      if (!invite) return same ? location.reload() : location.assign(href)
      screen(standalone?'Ссылка на трассу':'Пригласить друзей',
        '<h3 id="shelf-name"></h3><p id="shelf-tip"></p>'+
        '<input id="shelf-link" aria-label="Ссылка на трассу" readonly>'+
        '<div class="shelf-actions"><button id="shelf-copy">'+icon('copy')+'Копировать</button>'+
        '<button id="shelf-share">'+icon('share')+'Поделиться</button></div>'+
        '<a id="shelf-play" class="shelf-primary">'+icon('play')+'Играть</a>',true)
      $('shelf-name').textContent = level.name
      $('shelf-tip').textContent = inviteNote(link)
      $('shelf-play').href = href
      if (same) $('shelf-play').onclick = event => {event.preventDefault();location.reload()}
      const field = $('shelf-link')
      field.value = link
      field.onclick = () => field.select()
      const manual = () => {
        field.focus()
        field.select()
        status('Скопируйте выделенную ссылку вручную.')
      }
      $('shelf-copy').onclick = async () => {
        try {await navigator.clipboard.writeText(link);status('Ссылка скопирована')}
        catch {manual()}
      }
      $('shelf-share').hidden = !telegram && !navigator.share
      $('shelf-share').onclick = async () => {
        try {
          if (!await shareLink(link,'Пройди мою трассу «'+level.name+'» в KUBO!')) manual()
        } catch {manual()}
      }
    } catch (error) {
      if (dialog.open && version===current) status(error.name==='Error'?error.message:'Не удалось подключиться к серверу. Повторите попытку.')
    } finally {body.inert = false}
  }
  list()
  if (saved) status('Трасса сохранена')
  dialog.showModal()
}
