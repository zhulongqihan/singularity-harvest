import { icon, crystalIcon } from './icons'
import type { RunSummary, SaveData } from '../game/types'
import { overdriveBonuses, type Simulation } from '../game/simulation'
import { LORE } from '../game/lore'
import { ArchiveView } from './archiveView'

type Commands = {
  launch(): void
  tree(): void
  mute(): void
  volume(value: number): void
  reset(): void
  pause(): void
  resume(): void
  endEarly(): void
  archive(): void
  read(id:string): void
  ambient(enabled:boolean): void
  postcard(): Promise<void>
}
const catalog = [
  ['青晶星骸','CYAN SHARD','#4df0ff','10','4',LORE.specimens.cyan],
  ['金辉巨晶','GOLD GIANT','#ffd15c','34','22',LORE.specimens.gold],
  ['裂变红核','FISSION CORE','#ff4668','16','9',LORE.specimens.volatile],
  ['暗物质彗星','DARK COMET','#c86bff','44','38',LORE.specimens.comet]
]
const number = (n:number) => Math.floor(n).toLocaleString('en-US')
const serial = (n:number) => String(n).padStart(2,'0')
function tierBonuses(tier: number) {
  const {hpMultiplier,dustMultiplier}=overdriveBonuses(tier)
  return `星骸强度 +${Math.round((hpMultiplier-1)*100)}% · 星尘 +${Math.round((dustMultiplier-1)*100)}%`
}

export class Hud {
  readonly treeHost: HTMLElement
  readonly dialog: HTMLDialogElement
  readonly archive: ArchiveView
  private content: HTMLElement
  private tools: HTMLElement
  private muted = false
  private volume = .45
  private ambience = true
  private lastDust = 0
  private mode = ''
  private inputs = new Map<string,HTMLElement>()

  constructor(private host: HTMLElement, private cmd: Commands) {
    host.innerHTML = `<div class="overlay-content"></div><div id="tree" hidden></div>
      <div class="tools"><button class="tool archive-key" data-act="archive" aria-label="观测档案">${icon('archive')}</button><button class="tool" data-act="mute" aria-label="静音 (M)"></button>
      <button class="tool" data-act="settings" aria-label="设置">${icon('settings')}</button></div>
      <div class="notices" aria-live="polite"><div data-toast="anomaly" hidden></div><div data-toast="unlock" hidden></div></div><dialog class="panel"></dialog>`
    this.content = host.querySelector('.overlay-content')!
    this.treeHost = host.querySelector('#tree')!
    this.dialog = host.querySelector('dialog')!
    this.tools = host.querySelector('.tools')!
    this.archive = new ArchiveView(host,id=>cmd.read(id))
    host.addEventListener('click', e => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]')
      if (!button) return
      switch(button.dataset.act) {
        case 'launch': cmd.launch(); break
        case 'tree': cmd.tree(); break
        case 'mute': cmd.mute(); break
        case 'settings': if (this.mode==='playing') cmd.pause(); else this.settings(); break
        case 'archive': cmd.archive(); break
        case 'resume': cmd.resume(); break
        case 'end-early': cmd.endEarly(); break
        case 'postcard': {
          button.disabled=true
          void cmd.postcard().catch(()=>this.notify('unlock','纪念卡未能保存，请再试一次')).finally(()=>{button.disabled=false})
          break
        }
        case 'close': this.dialog.close(); break
        case 'reset': this.confirmReset(); break
        case 'confirm': this.dialog.close(); cmd.reset(); break
        case 'specimen': this.specimen(Number(button.dataset.idx)); break
      }
    })
    this.dialog.addEventListener('click', e => {
      if(e.target!==this.dialog) return
      const r=this.dialog.getBoundingClientRect()
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) this.dialog.close()
    })
  }
  audio(save:SaveData) {
    this.muted=save.muted; this.volume=save.volume; this.ambience=save.ambience
    const b=this.tools.querySelector<HTMLButtonElement>('[data-act=mute]')!
    b.innerHTML=icon(this.muted?'mute':'audio')
    b.setAttribute('aria-label',this.muted?'开启声音 (M)':'静音 (M)')
    b.setAttribute('aria-pressed', String(this.muted))
  }
  unread(save:SaveData) {
    const unread=save.archiveIds.some(id=>!save.readArchive.includes(id))
    const key=this.tools.querySelector<HTMLButtonElement>('.archive-key')!
    key.classList.toggle('has-unread',unread)
    key.setAttribute('aria-label',unread?'观测档案，有未读底片':'观测档案')
  }
  private noticeTimers = new Map<string,number>()
  notify(kind:'anomaly'|'unlock',message:string) {
    const el=this.host.querySelector<HTMLElement>(`[data-toast="${kind}"]`)!
    clearTimeout(this.noticeTimers.get(kind))
    el.textContent=message
    el.hidden=false
    const duration=kind==='unlock'?2400:1800
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const animation of el.getAnimations()) animation.cancel()
      el.animate([{opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'none',offset:.1},{opacity:1,offset:.9},{opacity:0}],duration)
    }
    this.noticeTimers.set(kind,window.setTimeout(()=>{el.hidden=true},duration))
  }
  private page(mode:string, html:string) {
    this.mode=mode
    this.host.dataset.phase=mode
    this.content.innerHTML=html
    this.inputs.clear()
    this.content.querySelectorAll<HTMLElement>('[data-field]').forEach(el=>this.inputs.set(el.dataset.field!,el))
  }
  title(save: SaveData) {
    const legend=catalog.map(([name,en,color],i)=>`<button data-act="specimen" data-idx="${i}" style="--crystal:${color}" aria-label="查看${name}图鉴">
      ${crystalIcon(i)}<span>${name}<small>${en}</small></span></button>`).join('')
    this.page('title',`<div class="brand">${icon('orbit',30)}<b>SINGULARITY</b><i></i><span>奇点收割</span></div>
      <section class="title-copy"><h1>奇点收割</h1><div class="title-en" lang="en">SINGULARITY</div>
      <p>${LORE.tagline.replace('。','。<br>')}</p>
      <div class="title-actions"><button class="launch" data-act="launch">${save.endless?'无尽超载':save.runs?'继续收割':'启动奇点'}${icon('arrow',22)}</button>
      ${save.runs?'<button class="secondary" data-act="tree">技能星图</button>':''}</div>
      <div class="keyhint"><kbd>SPACE</kbd> 或点击开始</div></section>
      <div class="object-tag">事件视界 <span>EVENT HORIZON</span></div>
      <aside class="field-guide"><div class="guide-heading">星骸图鉴 <span>FIELD GUIDE</span></div><div class="specimens">${legend}</div></aside>`)
  }
  play(run:number,tier:number) {
    this.lastDust=0
    this.page('playing',`<div class="balances"><div><span data-field="dust" class="dust-target">${icon('dust')}</span><b data-field="dust-value">0</b><small>星尘</small></div>
      <div>${icon('core',17)}<b data-field="cores">0</b><small>暗核</small></div></div>
      <div class="clock"><small>${tier?'无尽超载 / Tier '+tier:'收割航次 / '+serial(run)}</small><strong data-field="time"></strong><div><i data-field="bar"></i></div>
        ${tier?`<p class="tier-bonuses">${tierBonuses(tier)}</p>`:''}</div>
      <div data-field="combo" class="combo"></div>${run===1?'<div data-field="guide" class="first-guide">按住左键或空格吸积 · 松手触发坍缩</div>':''}
      <div class="run-caption"><i></i>引力场在线 <span>GRAVITY FIELD</span></div>
      <div class="capture">吸积盘 <b data-field="count">00</b> 星骸</div>`)
  }
  tick(sim:Simulation, save:SaveData) {
    if(this.mode!=='playing')return
    const get=(id:string)=>this.inputs.get(id)!
    const set=(id:string,v:string)=>{const el=get(id);if(el.textContent!==v)el.textContent=v}
    set('dust-value',number(save.dust+sim.dust));set('cores',number(save.cores+sim.cores))
    set('time',Math.max(0,sim.remaining).toFixed(1)+'s');set('count',serial(sim.effectiveCaptured))
    get('bar').style.transform=`scaleX(${Math.max(0,sim.remaining/(sim.remaining+sim.elapsed||1))})`
    if(sim.dust>this.lastDust) {get('dust-value').animate([{transform:'scale(1.12)'},{transform:'scale(1)'}],160);this.lastDust=sim.dust}
  }
  collapse(combo:number) {
    this.inputs.get('guide')?.classList.add('dismissed')
    const badge=this.inputs.get('combo')
    if(badge && combo>=1.18) {badge.textContent='COLLAPSE ×'+combo.toFixed(1);badge.animate([{opacity:0},{opacity:1,offset:.12},{opacity:1,offset:.65},{opacity:0}],1150)}
  }
  report(s:RunSummary, save:SaveData, details:{tier:number;collapses:number;records:string[];excerpt?:string}) {
    const {tier,collapses,records}=details
    const showCores=save.levels.eco_comet>0 || s.cores>0
    this.page('summary',`<section class="report"><span class="report-orbit">${icon('orbit',52)}</span><small>HARVEST LOG / ${serial(save.runs)}</small><h2>航次结算</h2>
      ${tier?`<p class="report-tier">无尽超载 · Tier ${tier}<small>${tierBonuses(tier)}</small></p>`:''}
      <div class="harvested">${icon('dust',29)} +${number(s.dust)} <span>星尘</span></div>
      ${records.length?`<div class="record-badge" title="${records.join('、')}">NEW RECORD · 破纪录</div><small class="record-fields">${records.join(' / ')}</small>`:''}
      <dl><div><dt>${showCores?'暗核':'坍缩次数'}</dt><dd>${showCores?'+'+number(s.cores):number(collapses)}</dd></div><div><dt>击碎星骸</dt><dd>${number(s.kills)}</dd></div><div><dt>最高倍率</dt><dd>×${s.maxCombo.toFixed(1)}</dd></div></dl>
      <button class="launch" data-act="tree">展开技能星图 ${icon('arrow')}</button>
      ${records.length?'<button class="card-export" data-act="postcard">保存纪念卡 ↓</button>':''}
      ${details.excerpt?`<blockquote class="run-excerpt">${details.excerpt}</blockquote>`:''}</section>`)
  }
  tree() { this.page('tree','') }
  ending() {this.page('ending','')}
  monument(save:SaveData) {
    const sec=Math.round(save.totalTime)
    this.page('monument',`<div class="brand">${icon('orbit',30)}<b>SINGULARITY</b><i></i><span>周目纪念碑</span></div>
      <section class="monument"><h2>宇宙大坍缩</h2><small>THE BIG CRUNCH</small>
      <p>${LORE.ending.join('<br>')}</p>
      <dl><div><dt>收割用时</dt><dd>${Math.floor(sec/60)}<em>m</em> ${sec%60}<em>s</em></dd></div><div><dt>总击碎</dt><dd>${number(save.totalKills)}</dd></div><div><dt>最高倍率</dt><dd>×${save.bestCombo.toFixed(1)}</dd></div></dl>
      <button class="launch" data-act="launch">进入无尽超载 ${icon('arrow')}</button><button class="card-export" data-act="postcard">保存纪念卡 ↓</button></section>`)
  }
  private modal(title:string, body:string) {
    this.dialog.setAttribute('aria-label',title)
    this.dialog.innerHTML=`<header><h2>${title}</h2><button data-act="close" class="tool" aria-label="关闭">${icon('close')}</button></header>${body}`
    if(!this.dialog.open)this.dialog.showModal()
  }
  private audioControls() {
    return `<label class="volume">主音量 <output>${Math.round(this.volume*100)}%</output><input aria-label="主音量" type="range" min="0" max="100" value="${Math.round(this.volume*100)}"></label>
      <label class="ambient-control">深空氛围音 <input data-ambience type="checkbox" ${this.ambience?'checked':''}></label>`
  }
  private wireAudio() {
    this.dialog.querySelector<HTMLInputElement>('[data-ambience]')!.onchange=e=>this.cmd.ambient((e.target as HTMLInputElement).checked)
    this.dialog.querySelector<HTMLInputElement>('[type=range]')!.oninput=e=>{const value=Number((e.target as HTMLInputElement).value);this.dialog.querySelector('output')!.textContent=value+'%';this.cmd.volume(value/100)}
  }
  pause() {
    this.modal('航次暂停',`${this.audioControls()}<div class="pause-actions"><button class="launch" data-act="resume">继续收割 ${icon('arrow')}</button>
      <button class="secondary" data-act="end-early">提前结束并进入星图</button><button class="secondary" data-act="archive">查看档案</button></div>`)
    this.wireAudio()
    this.dialog.querySelector<HTMLButtonElement>('[data-act=resume]')!.focus()
  }
  private settings() {
    this.modal('引力场设置',`${this.audioControls()}
      <dl class="controls-list"><div><dt>蓄力 / 释放</dt><dd>按住 / 松开左键或空格</dd></div><div><dt>切换声音</dt><dd>M</dd></div><div><dt>星图居中</dt><dd>R</dd></div></dl>
      <button data-act="reset" class="danger">重置本机存档</button>`)
    this.wireAudio()
  }
  private confirmReset() {
    this.modal('重置收割记录？','<p>全部星尘、暗核、星图等级与航次记录将被清除。</p><div class="modal-actions"><button class="secondary" data-act="close">保留存档</button><button class="danger" data-act="confirm">确认重置</button></div>')
  }
  private specimen(i:number) {
    const [name,en,color,hp,dust,desc]=catalog[i]
    this.modal(name,`<div class="catalog-art" style="color:${color}">${crystalIcon(i)}<small>${en}</small></div><p>${desc}</p><dl><div><dt>耐久</dt><dd>${hp}</dd></div><div><dt>基础星尘</dt><dd>${dust}</dd></div></dl>`)
  }
}

