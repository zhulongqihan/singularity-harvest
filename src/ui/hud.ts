import { CRYSTALS } from '../game/crystals'
import { PLAY_URL } from './share'
import { icon, crystalIcon } from './icons'
import type { RunSummary, SaveData } from '../game/types'
import { overdriveBonuses, type Simulation } from '../game/simulation'
import { LORE } from '../game/lore'
import { ArchiveView } from './archiveView'
import { FOCUS_GOAL, FOCUS_RULE, FOCUS_PLATE } from '../game/focusExposure'
import './focusExposure.css'
import { practiceNames, type PracticeKind } from '../game/practice'
import './practice.css'

type Commands = {
  feedbackProgress(): Pick<SaveData,'runs'|'coreMilestones'|'focusExposure'>
  saveSettings?(host: HTMLElement): void
  launch(): void
  practice(kind:PracticeKind): void
  title(): void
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
  holdExposure(held:boolean): void
  expose(): void
  skipEnding(): void
  replayEnding(): void
  postcard(): Promise<void>
}
const catalog = [
  ['青晶星骸','CYAN SHARD','cyan'],
  ['金辉巨晶','GOLD GIANT','gold'],
  ['裂变红核','FISSION CORE','volatile'],
  ['暗物质彗星','DARK COMET','comet'],
] as const
const number = (n:number) => Math.floor(n).toLocaleString('en-US')
const serial = (n:number) => String(n).padStart(2,'0')
const firstGuide = {
  touch: '按住拖过星骸，看捕获数，松手坍缩',
  mouse: '按住左键移过星骸，看捕获数，松手坍缩',
  keyboard: '移动鼠标瞄准，按住空格吸积，看捕获数后松开',
}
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
  private completedCampaign = false
  private practiceKind?: PracticeKind
  private guideDevice: keyof typeof firstGuide = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'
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
        case 'focus-info':
          this.modal('同焦曝光', `<p>${FOCUS_RULE} 套准后，本次坍缩倍率 ×1.5。</p><p>每次使用同一组星骸和引力装置。首次达标将显影特别底片《${FOCUS_PLATE}》。挑战收益仅供比较。</p>
            <button class="launch" data-act="focus-exposure">开始 5.5 秒曝光</button>`)
          break
        case 'saw-immediate': case 'saw-release': case 'focus-exposure':
          cmd.practice(button.dataset.act); break
        case 'leave-practice': cmd.title(); break
        case 'launch': cmd.launch(); break
        case 'tree': cmd.tree(); break
        case 'mute': cmd.mute(); break
        case 'settings': if (this.mode==='playing') cmd.pause(); else this.settings(); break
        case 'archive': cmd.archive(); break
        case 'resume': cmd.resume(); break
        case 'end-early': cmd.endEarly(); break
        case 'share-link': void this.copyPlayLink(button); break
        case 'replay-ending': this.dialog.close(); cmd.replayEnding(); break
        case 'skip-ending': cmd.skipEnding(); break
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
    this.completedCampaign=save.endless
    this.practiceKind=undefined
    const candidate=document.querySelector<HTMLMetaElement>('meta[name="game-version"]')?.content.includes('-rc.')
    const legend=catalog.map(([name,en,type],i)=>`<button data-act="specimen" data-idx="${i}" style="--crystal:${CRYSTALS[type].color}" aria-label="查看${name}图鉴">
      ${crystalIcon(i)}<span>${name}<small>${en}</small></span></button>`).join('')
    this.page('title',`<div class="brand">${icon('orbit',30)}<b>SINGULARITY</b><i></i><span>奇点收割</span></div>
      <section class="title-copy"><h1>奇点收割</h1><div class="title-en" lang="en">SINGULARITY</div>
      <p>${LORE.tagline.replace('。','。<br>')}</p>
      ${candidate?'<p class="candidate-note">公开候选版 · 真机与首次玩家验收待完成</p>':''}
      <div class="title-actions"><button class="launch" data-act="launch">${save.endless?'无尽超载':save.runs?'继续收割':'启动奇点'}${icon('arrow',22)}</button>
      ${save.runs?'<button class="secondary" data-act="tree">技能星图</button>':''}</div>
      ${save.endless?'<button class="focus-link" data-act="focus-info">同焦曝光挑战 →</button>':''}<div class="keyhint"><kbd>SPACE</kbd> 或点击开始</div></section>
      <div class="object-tag">事件视界 <span>EVENT HORIZON</span></div>
      <aside class="field-guide"><div class="guide-heading">星骸图鉴 <span>FIELD GUIDE</span></div><div class="specimens">${legend}</div></aside>`)
  }
  play(run:number,tier:number,practice?:PracticeKind) {
    this.practiceKind=practice
    this.lastDust=0
    this.page('playing',`<div class="balances"><div><span data-field="dust" class="dust-target">${icon('dust')}</span><b data-field="dust-value">0</b><small>星尘</small></div>
      <div>${icon('core',17)}<b data-field="cores">0</b><small>暗核</small></div></div>
      <div class="clock"><small>${practice?practiceNames[practice]:tier?'无尽超载 / Tier '+tier:'收割航次 / '+serial(run)}</small><strong data-field="time"></strong><div><i data-field="bar"></i></div>
        ${tier?`<p class="tier-bonuses">${tierBonuses(tier)}</p>`:''}</div>
      <div data-field="combo" class="combo"></div>${run===1?`<div data-field="guide" class="first-guide">${firstGuide[this.guideDevice]}</div>`:''}
      <div class="run-caption"><i></i>${practice?'<b data-field="practice-progress"></b>':'引力场在线 <span>GRAVITY FIELD</span>'}</div>
      <div class="capture">吸积盘 <b data-field="count">00</b> 星骸</div>`)
  }
  tick(sim:Simulation, save:SaveData, focusProgress='') {
    if(this.mode!=='playing')return
    const get=(id:string)=>this.inputs.get(id)!
    const set=(id:string,v:string)=>{const el=get(id);if(el.textContent!==v)el.textContent=v}
    set('dust-value',number((this.practiceKind?0:save.dust)+sim.dust));set('cores',number((this.practiceKind?0:save.cores)+sim.cores))
    if(this.practiceKind) set('practice-progress',this.practiceKind==='focus-exposure'?focusProgress:
      this.practiceKind==='saw-release'?'待兑现 +'+number(sim.saw.pending):'切割 +'+number(sim.saw.earned))
    set('time',Math.max(0,sim.remaining).toFixed(1)+'s');set('count',serial(sim.effectiveCaptured))
    get('bar').style.transform=`scaleX(${Math.max(0,sim.remaining/(sim.remaining+sim.elapsed||1))})`
    if(sim.dust>this.lastDust) {get('dust-value').animate([{transform:'scale(1.12)'},{transform:'scale(1)'}],160);this.lastDust=sim.dust}
  }
  guideInput(device:keyof typeof firstGuide) {
    if (device===this.guideDevice) return
    this.guideDevice=device
    const guide=this.inputs.get('guide')
    if (guide) guide.textContent=firstGuide[device]
  }
  collapse(combo:number, firstManualCapture=false) {
    if (firstManualCapture) this.inputs.get('guide')?.classList.add('dismissed')
    const badge=this.inputs.get('combo')
    if(badge && combo>=1.18) {badge.textContent='COLLAPSE ×'+combo.toFixed(1);badge.animate([{opacity:0},{opacity:1,offset:.12},{opacity:1,offset:.65},{opacity:0}],1150)}
  }
  report(s:RunSummary, save:SaveData, details:{tier:number;collapses:number;records:string[];excerpt?:string;sawDust?:number}) {
    const {tier,collapses,records}=details
    const showCores=save.levels.eco_comet>0 || s.cores>0
    this.page('summary',`<section class="report"><span class="report-orbit">${icon('orbit',52)}</span><small>HARVEST LOG / ${serial(save.runs)}</small><h2>航次结算</h2>
      ${tier?`<p class="report-tier">无尽超载 · Tier ${tier}<small>${tierBonuses(tier)}</small></p>`:''}
      <div class="harvested">${icon('dust',29)} +${number(s.dust)} <span>星尘</span></div>
      ${records.length?`<div class="record-badge" title="${records.join('、')}">NEW RECORD · 破纪录</div><small class="record-fields">${records.join(' / ')}</small>`:''}
      <dl><div><dt>${showCores?'暗核':'坍缩次数'}</dt><dd>${showCores?'+'+number(s.cores):number(collapses)}</dd></div><div><dt>击碎星骸</dt><dd>${number(s.kills)}</dd></div><div><dt>最高坍缩</dt><dd>${collapses?'×'+s.maxCombo.toFixed(1):'—'}</dd></div></dl>
      ${details.sawDust===undefined?'':'<p class="saw-income">其中切割所得　+'+number(details.sawDust)+' 星尘</p>'}
      <button class="launch" data-act="tree">展开技能星图 ${icon('arrow')}</button>
      ${records.length?'<button class="card-export" data-act="postcard">保存纪念卡 ↓</button>':''}
      <button class="card-export" data-act="share-link">复制试玩链接</button><input aria-label="可手动复制的试玩地址" data-share-url hidden readonly value="${PLAY_URL}">
      ${details.excerpt?`<blockquote class="run-excerpt">${details.excerpt}</blockquote>`:''}</section>`)
  }
  tree() { this.page('tree','') }
  practiceReport(run:Simulation, kind:PracticeKind, focusBody:string) {
    const saw=kind!=='focus-exposure'
    const other=kind==='saw-release'?'saw-immediate':'saw-release'
    this.page('summary',`<section class="report practice-report"><small>${practiceNames[kind]}</small><h2>${saw?'切割试验结算':'挑战结算'}</h2>
      ${saw?`<div class="harvested">+${number(run.dust)} <span>试验星尘</span></div>
      <dl><div><dt>其中切割所得</dt><dd>+${number(run.saw.earned)}</dd></div><div><dt>坍缩次数</dt><dd>${run.collapseCount}</dd></div>
      <div><dt>最高坍缩</dt><dd>${run.collapseCount?'×'+run.maxCombo.toFixed(1):'—'}</dd></div></dl>
      ${run.saw.pending?'<p>收尾未兑现　'+number(run.saw.pending)+' 星尘</p>':''}
      <button class="launch" data-act="${other}">换试${practiceNames[other]}</button>`:focusBody}
      <div class="practice-actions"><button class="secondary" data-act="${kind}">再试同一场</button>
      <button class="secondary" data-act="leave-practice">返回开屏</button></div></section>`)
  }
  ending(stage:'shutter'|'developing') {
    this.page('ending',`<section class="last-exposure" aria-label="周目最后曝光">
      ${stage==='shutter'?`<h2>最后一次快门</h2><p>按住积光，松开曝光。轻点也能完成。</p>
      <button class="launch shutter" data-act="expose">曝光</button>`:'<p>底片显影中</p>'}
      <button class="card-export" data-act="skip-ending">跳过演出</button></section>`)
    const shutter=this.content.querySelector<HTMLButtonElement>('[data-act=expose]')
    if (!shutter) return
    let pointer:number|undefined
    let completedPointer=false
    shutter.onclick=e=>{
      if (e.detail===0 || completedPointer) this.cmd.expose()
    }
    shutter.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return
      pointer=e.pointerId
      completedPointer=false
      shutter.setPointerCapture(pointer)
      this.cmd.holdExposure(true)
    }
    shutter.onpointerup=e=>{
      if (pointer!==e.pointerId) return
      completedPointer=shutter.classList.contains('held')
      pointer=undefined
      // Keep the button in place for the compatibility click. WebKit otherwise
      // retargets a tap to the skip button that replaces the shutter on release.
      this.cmd.holdExposure(false)
    }
    shutter.onlostpointercapture=shutter.onpointercancel=()=>{pointer=undefined;this.cmd.holdExposure(false)}
    shutter.onkeydown=e=>{
      if (e.code!=='Space' && e.key!=='Enter') return
      e.preventDefault()
      if (!e.repeat) this.cmd.holdExposure(true)
    }
    shutter.onkeyup=e=>{
      if (e.code!=='Space' && e.key!=='Enter') return
      e.preventDefault(); if (shutter.classList.contains('held')) this.cmd.expose()
    }
    shutter.onblur=()=>this.cmd.holdExposure(false)
    shutter.focus({preventScroll:true})
  }
  shutterHeld(held:boolean) {
    const shutter=this.content.querySelector<HTMLButtonElement>('[data-act=expose]')
    if (!shutter) return
    shutter.classList.toggle('held',held)
    shutter.textContent=held?'松开曝光':'曝光'
  }
  monument(save:SaveData) {
    const sec=Math.round(save.totalTime)
    this.page('monument',`<div class="brand">${icon('orbit',30)}<b>SINGULARITY</b><i></i><span>周目纪念碑</span></div>
      <section class="monument"><h2>宇宙大坍缩</h2><small>THE BIG CRUNCH</small>
      <p>${LORE.ending.join('<br>')}</p>
      <dl><div><dt>收割用时</dt><dd>${Math.floor(sec/60)}<em>m</em> ${sec%60}<em>s</em></dd></div><div><dt>总击碎</dt><dd>${number(save.totalKills)}</dd></div><div><dt>最高倍率</dt><dd>×${save.bestCombo.toFixed(1)}</dd></div></dl>
      <button class="launch" data-act="launch">进入无尽超载 ${icon('arrow')}</button><button class="card-export" data-act="postcard">保存纪念卡 ↓</button>
      <button class="focus-link" data-act="focus-info">同焦曝光挑战 · 环内捕获 ${FOCUS_GOAL} 颗 →</button></section>`)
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
    this.cmd.saveSettings?.(this.dialog)
    this.dialog.querySelector<HTMLInputElement>('[data-ambience]')!.onchange=e=>this.cmd.ambient((e.target as HTMLInputElement).checked)
    this.dialog.querySelector<HTMLInputElement>('[type=range]')!.oninput=e=>{const value=Number((e.target as HTMLInputElement).value);this.dialog.querySelector('output')!.textContent=value+'%';this.cmd.volume(value/100)}
  }
  pause() {
    this.modal('航次暂停',`${this.audioControls()}<div class="pause-actions"><button class="launch" data-act="resume">继续收割 ${icon('arrow')}</button>
      <button class="secondary" data-act="end-early">${this.practiceKind?'结束本次试验':'提前结束并进入星图'}</button>${this.practiceKind?'':'<button class="secondary" data-act="archive">查看档案</button>'}</div>`)
    this.wireAudio()
    this.dialog.querySelector<HTMLButtonElement>('[data-act=resume]')!.focus()
  }
  private settings() {
    this.modal('引力场设置',`${this.audioControls()}
      ${this.mode==='title'?`<details class="practice-choice"><summary>切割环试验 · 20 秒</summary>
      <p>同一片星域，借用切割环 I。试验收入单独统计。先按住拖过星群，再找准时机松手。</p>
      <button class="secondary" data-act="saw-immediate">即时切割</button><p>切碎时获得全部切割星尘。</p>
      <button class="secondary" data-act="saw-release">释放兑现</button><p>切碎时获基础星尘，有效坍缩时兑现累积加成。暂停保留加成，结束时未兑现部分作废。</p></details>`:''}
      ${this.mode==='title' && this.completedCampaign?'<button class="replay-ending" data-act="replay-ending">重看最后曝光</button>':''}
      <dl class="controls-list"><div><dt>蓄力 / 释放</dt><dd>${firstGuide[this.guideDevice]}</dd></div><div><dt>切换声音</dt><dd>M</dd></div><div><dt>星图居中</dt><dd>R</dd></div></dl>
      <details class="feedback"><summary>版本与试玩反馈</summary>
        <p data-build></p><label>遇到的问题<textarea data-problem rows="2" placeholder="当时做了什么？原本期待看到什么？"></textarea></label>
        <button type="button" class="secondary" data-copy-feedback>复制版本、进度与问题描述</button>
        <p role="status" data-copy-status></p><textarea data-manual-copy aria-label="可手动复制的反馈信息" rows="4" readonly hidden></textarea>
      </details><button data-act="reset" class="danger">重置本机存档</button>`)
    this.wireAudio()
    const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content
    const build = `奇点收割 ${meta('game-version') ?? '开发预览'} · ${meta('game-revision') ?? '本地'}`
    this.dialog.querySelector<HTMLElement>('[data-build]')!.textContent = build
    const status = this.dialog.querySelector<HTMLElement>('[data-copy-status]')!
    const manual = this.dialog.querySelector<HTMLTextAreaElement>('[data-manual-copy]')!
    const problem = this.dialog.querySelector<HTMLTextAreaElement>('[data-problem]')!
    this.dialog.querySelector<HTMLButtonElement>('[data-copy-feedback]')!.onclick = async () => {
      const {runs,coreMilestones,focusExposure}=this.cmd.feedbackProgress()
      const route=[coreMilestones.costSeen,coreMilestones.cometUnlocked,coreMilestones.cometCaught,coreMilestones.coreEarned]
      const text = [build, `视口 ${innerWidth} × ${innerHeight} CSS px`, `已结算航次 ${runs}`,
        '暗核首次航次（见价 / 解锁彗星 / 截获 / 入账）　'+route.map(n=>n??'—').join(' / '),
        `同焦挑战　尝试 ${focusExposure.attempts} 次，成功 ${focusExposure.successes} 次，最高 ${focusExposure.bestCapture} 颗`,
        `问题描述　${problem.value.trim() || '待补充'}`].join('\n')
      try {
        await navigator.clipboard.writeText(text)
        manual.hidden = true
        status.textContent = '已复制，可粘贴给开发者。'
      } catch {
        manual.hidden = false
        manual.value = text
        manual.select()
        status.textContent = '请复制下方已选中的文字。'
      }
    }
  }
  private confirmReset() {
    const temporary = this.dialog.querySelector('[data-act=reset]')?.getAttribute('data-temporary') === 'true'
    const message = temporary ? '仅清除当前页面的临时进度。' : '全部星尘、暗核、星图等级、备份与航次记录将被清除。'
    this.modal(temporary ? '重置本次试玩？' : '重置收割记录？','<p>'+message+'</p><div class="modal-actions"><button class="secondary" data-act="close">保留存档</button><button class="danger" data-act="confirm">确认重置</button></div>')
  }
  private async copyPlayLink(button: HTMLButtonElement) {
    try {
      await navigator.clipboard.writeText(PLAY_URL)
      button.textContent='试玩链接已复制'
    } catch {
      const field=this.host.querySelector<HTMLInputElement>('[data-share-url]')!
      field.hidden=false
      field.select()
    }
  }
  private specimen(i:number) {
    const [name,en,type]=catalog[i]
    const {color,hp,dust}=CRYSTALS[type]
    const desc=LORE.specimens[type]
    this.modal(name,`<div class="catalog-art" style="color:${color}">${crystalIcon(i)}<small>${en}</small></div><p>${desc}</p><dl><div><dt>耐久</dt><dd>${hp}</dd></div><div><dt>基础星尘</dt><dd>${dust}</dd></div></dl>`)
  }
}

