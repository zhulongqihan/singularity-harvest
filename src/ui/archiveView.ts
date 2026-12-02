import { ARCHIVES, MEDALS, isEarned, type CollectionItem } from '../game/archive'
import type { SaveData } from '../game/types'
import { icon } from './icons'
import { FOCUS_PLATE, FOCUS_RULE } from '../game/focusExposure'
import './archive.css'

const serial = (v:number) => String(v).padStart(2,'0')
export function medalProgressLabel(item:CollectionItem, save:SaveData):string {
  const value=Math.min(item.goal,item.progress(save))
  return (item.id==='exposure'?value.toFixed(1):Math.floor(value))+' / '+item.goal
}
const marks = [
  '<path d="M12 3 19 12 12 21 5 12Z"/><path d="M8 12h8"/>',
  '<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-38 12 12)"/><circle cx="12" cy="12" r="3"/>',
  '<path d="m2 17 6-9 4 8 5-11 5 8"/><circle cx="17" cy="5" r="2"/>',
  '<path d="m3 20 13-13m-9 14L19 9M3 15l9-9"/><path d="m17 3 4 4-4 4-4-4Z"/>',
  '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>',
  '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 0v20M3 7l18 10m0-10L3 17"/>',
  '<circle cx="12" cy="12" r="8"/><path d="M1 14c9 4 15 0 22-5M12 8v8"/>',
  '<path d="m2 15 5-7 5 7 5-7 5 7M2 19l5-7 5 7 5-7 5 7"/>',
]
const glyph = (i:number) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round" aria-hidden="true">${marks[i]}</svg>`
const plate = '<svg class="negative" viewBox="0 0 164 120" fill="none" aria-hidden="true"><g stroke="currentColor"><path d="M26 16h112v72l-17 16H26z" fill="#112a30"/><path d="M35 25h94v59l-11 11H35z" opacity=".45"/><circle cx="82" cy="61" r="24"/><circle cx="82" cy="61" r="18" opacity=".35"/><ellipse cx="82" cy="61" rx="44" ry="9" transform="rotate(-27 82 61)"/><path d="M12 61h12m116 0h12M82 4v10m0 94v8" opacity=".6"/></g></svg>'

export class ArchiveView {
  readonly dialog: HTMLDialogElement
  private tab: 'logs'|'medals'|'focus' = 'logs'
  private selected = ''
  private save!: SaveData

  constructor(host:HTMLElement, private read:(id:string)=>void) {
    this.dialog = document.createElement('dialog')
    this.dialog.className = 'panel archive-panel'
    this.dialog.setAttribute('aria-label','观测档案')
    host.append(this.dialog)
    this.dialog.addEventListener('click', e => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button')
      if (button?.dataset.act==='focus-info') { this.dialog.close();return }
      if (button?.hasAttribute('data-archive-close')) { this.dialog.close();return }
      if (e.target===this.dialog) {
        const r=this.dialog.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)this.dialog.close()
        return
      }
      if (button?.dataset.tab) {
        this.tab = button.dataset.tab==='focus'?'focus':button.dataset.tab==='medals'?'medals':'logs'
        this.render()
        this.dialog.querySelector<HTMLButtonElement>(`[data-tab="${this.tab}"]`)?.focus()
      } else if (button?.dataset.archiveId) {
        this.selected = button.dataset.archiveId
        if (this.save.archiveIds.includes(this.selected)) this.read(this.selected)
        this.renderSelection()
      }
    })
  }
  show(save:SaveData) {
    this.save = save
    this.tab = 'logs'
    this.selected = ARCHIVES.find(item=>save.archiveIds.includes(item.id) && !save.readArchive.includes(item.id))?.id
      ?? ARCHIVES.find(item=>save.archiveIds.includes(item.id))?.id ?? ARCHIVES[0].id
    if (save.archiveIds.includes(this.selected)) this.read(this.selected)
    this.render()
    this.dialog.showModal()
  }
  private render() {
    const s = this.save
    this.dialog.innerHTML = `<header><div><small>CONTACT SHEET</small><h2>观测档案</h2></div><button data-archive-close class="tool" aria-label="关闭档案">${icon('close')}</button></header>
      <nav class="archive-tabs" aria-label="档案分类"><button data-tab="logs" aria-pressed="${this.tab==='logs'}">底片记录 <b>${serial(s.archiveIds.length)} / ${ARCHIVES.length}</b></button><button data-tab="medals" aria-pressed="${this.tab==='medals'}">勋章 <b>${serial(s.medalIds.length)} / ${serial(MEDALS.length)}</b></button>${s.endless?`<button data-tab="focus" aria-pressed="${this.tab==='focus'}">特别底片</button>`:''}</nav>
      ${this.tab==='logs'?`<div class="archive-pages"><div class="archive-index">${ARCHIVES.map((item,i)=>`<button data-archive-id="${item.id}"><b>${serial(i+1)}</b><span>${s.archiveIds.includes(item.id)?item.title:'未显影'}</span><i></i></button>`).join('')}</div><article class="archive-print"></article></div>
        <button class="medal-strip" data-medal-index aria-label="查看观测勋章进度"><span>观测勋章</span>${MEDALS.map((m,i)=>`<i class="${s.medalIds.includes(m.id)?'earned':''}" title="${m.title}">${glyph(i)}</i>`).join('')}</button>`
      :this.tab==='focus'?this.focusPlate():`<div class="medals-grid">${MEDALS.map((item,i)=>{
        const earned = isEarned(item,s)
        return `<article class="medal ${earned?'earned':''}">${glyph(i)}<div><h3>${item.title}</h3><p>${item.hint}</p><small>${earned?'已取得':medalProgressLabel(item,s)}</small></div></article>`
      }).join('')}</div>`}`
    if (this.tab==='logs') this.renderSelection()
    this.dialog.querySelector<HTMLButtonElement>('[data-medal-index]')?.addEventListener('click',()=>this.dialog.querySelector<HTMLButtonElement>('[data-tab=medals]')!.click())
  }
  private focusPlate() {
    const {attempts, successes, bestCapture} = this.save.focusExposure
    const canStart = ['title', 'tree', 'monument'].includes(this.dialog.parentElement?.dataset.phase ?? '')
    const developed = `<svg class="negative" viewBox="0 0 164 120" fill="none" aria-hidden="true">
      <path d="M15 13h134v78l-17 17H15z" fill="#10272e" stroke="#ba9c69"/>
      <circle cx="77" cy="61" r="32" stroke="#75dfe4"/><circle cx="85" cy="61" r="32" stroke="#e1ba75"/>
      <path d="M81 20v13m0 55v12M40 61h14m55 0h15" stroke="#86bbb8"/>
      <g fill="#f6d695"><circle cx="57" cy="46" r="2"/><circle cx="77" cy="32" r="2"/>
      <circle cx="106" cy="47" r="2"/><circle cx="105" cy="76" r="2"/>
      <circle cx="85" cy="90" r="2"/><circle cx="57" cy="75" r="2"/></g></svg>`
    return `<article class="focus-plate">${successes?developed:''}<h3>${successes?FOCUS_PLATE:'尚未显影'}</h3>
      <p>${successes?'我把青影和金影各描了一遍。两条线在缺口处相接，指尖的铅粉终于只印下一枚指纹。':FOCUS_RULE+' 达标后，这张底片将留在暗房。'}</p>
      <small>尝试 ${attempts} 次 · 成功 ${successes} 次 · 环内单次最高 ${bestCapture} 颗</small>
      ${canStart?'<button class="focus-link" data-act="focus-info">进入同焦曝光挑战 →</button>':''}</article>`
  }
  private renderSelection() {
    const i = ARCHIVES.findIndex(entry=>entry.id===this.selected)
    const item = ARCHIVES[i]
    const unlocked = this.save.archiveIds.includes(item.id)
    this.dialog.querySelectorAll<HTMLButtonElement>('[data-archive-id]').forEach(btn=>{
      const id = btn.dataset.archiveId!
      btn.setAttribute('aria-pressed',String(id===this.selected))
      btn.classList.toggle('unread',this.save.archiveIds.includes(id) && !this.save.readArchive.includes(id))
    })
    this.dialog.querySelector('.archive-print')!.innerHTML = `${plate}<small>NEGATIVE / ${serial(i+1)}</small><h3>${unlocked?item.title:'尚未显影'}</h3><p>${unlocked?item.body:item.hint}</p>`
  }
}
