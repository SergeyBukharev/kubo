import {createLoading} from './loading.js'

// Keep this entry independent of Three, Telegram and the game bundle.
const loading=createLoading()
const id=new URLSearchParams(location.search).get('level')||'1'
loading.show(/^[1-6]$/.test(id)?'Уровень '+id:'Своя трасса')
try{
  const {boot}=await import('./game.js')
  await boot(loading)
}catch(error){
  console.error(error)
  loading.hide()
  document.getElementById('status').hidden=true
  const panel=document.getElementById('panel')
  for(const section of panel.querySelectorAll('section'))section.hidden=section.id!=='error'
  panel.querySelector('.close').hidden=true
  document.getElementById('title').textContent='Не удалось начать'
  document.getElementById('reason').textContent='Не удалось загрузить игру. Проверьте соединение.'
  document.getElementById('reload').onclick=()=>location.reload()
  panel.showModal()
}
