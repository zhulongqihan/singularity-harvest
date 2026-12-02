import { SKILLS, canPurchaseSkill, getNodeCost, getVisibleNodes, isUnlocked } from '../game/skills'
import type { SaveData, SkillBranch, SkillNodeDef } from '../game/types'
import { selectTier } from '../game/archive'
import { catalystPreview, flightAdvice, nextCometNode } from '../game/coreProgress'
import { overdriveBonuses } from '../game/simulation'
import { icon } from './icons'
import './tree.css'

type TreeActions = { onViewCoreCost?: () => void; onPurchase: (id: string) => boolean; onLaunch: () => void; onTierChange?: (tier:number)=>void }
const sectors: Record<SkillBranch, string> = {
  core: '源点', gravity: '引力奇点', weapon: '吸积武装', ecology: '星域生态', automation: '自动收割',
}
const symbols: Record<SkillBranch, string> = {
  core: '<circle r="6"/><ellipse rx="15" ry="4.5" transform="rotate(-28)"/>',
  gravity: '<ellipse rx="13" ry="6" transform="rotate(-25)"/><ellipse rx="8" ry="3.5" transform="rotate(-25)"/><circle r="1.4" fill="currentColor"/>',
  weapon: '<path d="m-10 10 7-13 13-7-7 13zm7-13 6 6m-15 4 3 5 5 2"/>',
  ecology: '<path d="M-8-10H8M-8 10H8M-6-9q0 5 6 9-6 4-6 9M6-9q0 5-6 9 6 4 6 9M-4 6l4-3 4 3"/>',
  automation: '<circle r="3"/><path d="M-8 6a10 10 0 0 1 13-14M8-6A10 10 0 0 1-5 9"/><path d="m-12 4 4 2 1-4m14-4 1-4 4 2"/>',
}
const glyphs: Record<string,string> = {
  grav_vortex:'<path d="M12-2C12-13-9-14-11-1s17 17 20 6S-5-6-6 1s9 8 10 2-5-6-5-2"/>',
  grav_well_mult:'<path d="m-13-9 7 7-1-5m0 0 2 6-6-2m24 12-7-7 1 5m0 0-2-6 6 2"/><circle r="2.6"/>',
  grav_auto_nova:'<path d="m2-13 3 9 8 1-6 6 1 9-8-5-8 5 2-9-7-6 9-1z"/>',
  grav_aftershock:'<path d="M-13 1h5l2-5 4 12 3-18 4 15 2-4h6"/>',
  grav_binary:'<ellipse rx="15" ry="7" transform="rotate(-30)"/><circle cx="-7" cy="3" r="3"/><circle cx="8" cy="-3" r="2"/>',
  wpn_shrapnel:'<path d="M-12 10 1-8-4 6zm8 2 14-18-6 14zm-10-8 7-13-1 7z"/>',
  wpn_lightning:'<path d="M3-13-9 2h8l-3 11L10-5H2z"/>',
  wpn_double_ring:'<circle cx="-3" cy="1" r="8"/><circle cx="4" cy="-2" r="9"/>',
  wpn_arc_overload:'<path d="m-12 8 9-15-1 8 6-3-8 15 1-8zm12-13 7-8-1 6 6-2-7 9 1-6z"/>',
  wpn_supernova:'<path d="m-13 10 12-14L8-8l-4 9zm11-6L11-9M8-12l3 3 2 1"/>',
  eco_density:'<circle cx="-7" cy="5" r="2"/><circle cx="4" cy="9" r="1.6"/><circle cx="8" cy="-6" r="2"/><path d="m-6-11 1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>',
  eco_volatile:'<path d="m0-12 5 9 8 7-9 1-4 7-4-7-9-1 8-7zM0-4l4 6h-8z"/>',
  eco_gold:'<path d="m0-13 4 8 7 2-1 6-6 3-4 8-4-8-6-3-1-6 7-2zM-7 0l7-7 7 7-7 7z"/>',
  eco_comet:'<path d="m-9 12 2-9 19-16L3 5zM-12 2 6-12M0 11l11-12"/>',
  eco_chain_feast:'<circle cx="-7" cy="-5" r="4"/><circle cx="8" cy="-5" r="3"/><circle cx="1" cy="8" r="4"/><path d="m-5-1 4 5m4 0 4-6M-3-5h8"/>',
  auto_drone:'<path d="m0-8 5 8-5 8-5-8zm-6 5-6-3v8l6 2m12-7 6-3v8L6 4"/>',
  auto_fever:'<path d="M0 12C-13 9-9 0-5-4c0 4 2 4 2 4 0-5 7-8 5-13C14 0 12 10 0 12z"/>',
  auto_dark_amp:'<path d="m0-12 10 6v12L0 12l-10-6V-6zM-5 0l5-6 5 6-5 6z"/>',
  capstone_big_crunch:'<circle r="5"/><path d="M-14 0h7m14 0h7M0-14v7m0 14v7m-10-24 5 5m10 10 5 5m0-20-5 5M-5 5l-5 5"/>',
}
const glyph = (node:SkillNodeDef) => glyphs[node.id] ?? symbols[node.branch]
const nodeById = new Map(SKILLS.map(node => [node.id, node]))
const nfmt = new Intl.NumberFormat('en-US')
const svg = (body:string, cls='') => `<svg class="${cls}" viewBox="-24 -24 48 48" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
function diagram(node: SkillNodeDef) {
  const ticks = Array.from({length:60}, (_,i) => `<path d="M0 -61v${i%5===0?5:2}" transform="rotate(${i*6})"/>`).join('')
  return `<svg class="atlas-plate" aria-hidden="true" viewBox="-110 -70 220 140"><g fill="none" stroke="currentColor">
    <g opacity=".42" stroke-width=".7">${ticks}<circle r="49" stroke-dasharray="1 5"/>
    <path d="M-110 0h56m108 0h56M0-70v13m0 114v13"/><ellipse rx="84" ry="25" transform="rotate(-29)"/></g>
    <circle r="33" opacity=".6"/><circle r="29" opacity=".35"/><g stroke-width="1.2" transform="scale(1.7)">${glyph(node)}</g>
    <circle cx="69" cy="-39" r="2.5" fill="currentColor"/><circle cx="-49" cy="46" r="1.6" fill="currentColor"/>
    </g></svg>`
}
function edgePath(parent: SkillNodeDef, child: SkillNodeDef) {
  if (child.requiredParents) {
    if (parent.branch === 'weapon') return `M${parent.x} ${parent.y}H760V-620H-900V0H${child.x}`
    return `M${parent.x} ${parent.y}H${child.x}V0`
  }
  // The ecology route approaches from the east and never crosses the gold node.
  return `M${parent.x} ${parent.y}L${child.x} ${child.y}`
}
function chartMarks() {
  const rings = [78, 146, 238, 362, 530, 690].map(r => `<circle r="${r}"/>`).join('')
  const ticks = Array.from({length:144}, (_, i) => `<path d="M0 -238v${i%6===0?6:2}" transform="rotate(${i*2.5})"/>`).join('')
  const stars = Array.from({length:480}, (_,i) => {
    const hash=(salt:number) => {const t=Math.sin(i*97.89+salt*17.17)*43758.545;return t-Math.floor(t)}
    return `<circle cx="${(hash(3)-.5)*2350}" cy="${(hash(7)-.5)*1950}" r="${.48+hash(2)*.88}" opacity="${.12+hash(4)*.5}"/>`
  }).join('')
  return `<g fill="#a1dfe7">${stars}</g><g stroke="#a6d4db" fill="none" stroke-width=".65" opacity=".17">
    ${rings}${ticks}<path d="M-980 0H980M0-790V800" stroke-dasharray="2 8"/><path d="M-610-610 610 610M-610 610 610-610" opacity=".5" stroke-dasharray="3 14"/>
    </g>`
}
const marks = chartMarks()

export class SkillTreeView {
  private save?: SaveData
  private selected = 'grav_horizon'
  private previewedNode?: string
  private followingCorePath = false
  private scale = 1
  private panX = 0
  private panY = 0
  private initial = {x:0, y:0, px:0, py:0, id:-1}
  private dragged = false
  private centerFrame = 0
  private purchasedOnFirstClick = false
  private map: SVGSVGElement
  private world: SVGGElement
  private inspector: HTMLElement
  private tip: HTMLElement
  private scaleLabel: HTMLOutputElement

  constructor(private host: HTMLElement, private actions: TreeActions) {
    host.classList.add('atlas')
    host.hidden = true
    host.innerHTML = `<header class="atlas-head">
      <div class="atlas-heading">${icon('orbit',32)}<h1>技能星图</h1><span>Stellar atlas</span></div>
      <div class="atlas-tier" hidden><div class="tier-stepper"><span>无尽层级</span>
      <button type="button" data-map="tier-down" aria-label="降低无尽层级">−</button>
      <label>T<input type="number" min="1" step="1" inputmode="numeric" data-map="tier" aria-label="选择无尽层级"></label>
      <button type="button" data-map="tier-up" aria-label="提高无尽层级">+</button></div><small data-tier-bonus></small></div>
      <div class="atlas-bank"></div></header>
      <div class="atlas-body"><div class="atlas-field">
      <svg class="atlas-map" aria-label="技能节点星图"><g class="atlas-world">${marks}<g class="atlas-edges"></g><g class="atlas-nodes"></g></g></svg>
      <div class="atlas-legend"><span><i></i>已点亮</span><span class="ready-key"><i></i>可升级</span><span><i></i>迷雾</span></div>
      <button type="button" class="atlas-locate" data-map="capstone" hidden>定位宇宙大坍缩 ${icon('arrow',14)}</button><div class="atlas-nav"><button type="button" data-map="out" aria-label="缩小星图">−</button>
      <button type="button" data-map="center" aria-label="居中星图 (R)">${svg('<circle r="8"/><path d="M0-15v5m0 20v5M-15 0h5m20 0h5"/>')}</button>
      <button type="button" data-map="in" aria-label="放大星图">+</button><output data-map="scale" aria-label="缩放比例"></output></div>
      <div class="atlas-tip" role="tooltip" hidden></div></div>
      <aside class="atlas-inspector" aria-label="技能详情"></aside></div>
      <footer class="atlas-foot"><div><span class="atlas-count"></span><small>节点已点亮</small></div>
      <span class="atlas-help">再次点击节点升级 <i></i> 拖拽平移 <i></i> 滚轮缩放 <i></i> R 居中</span>
      <button type="button" class="atlas-launch" data-map="launch">再次跃迁 ${icon('arrow')}</button></footer>`
    this.map = host.querySelector('.atlas-map')!
    this.world = host.querySelector('.atlas-world')!
    this.inspector = host.querySelector('.atlas-inspector')!
    this.tip = host.querySelector('.atlas-tip')!
    this.scaleLabel = host.querySelector('[data-map=scale]')!
    this.map.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      this.stopCenter()
      this.dragged = false
      this.initial = {x:e.clientX, y:e.clientY, px:this.panX, py:this.panY, id:e.pointerId}
      this.tip.hidden = true
    })
    this.map.addEventListener('pointermove', e => {
      const p = this.initial
      if (p.id === e.pointerId && e.buttons === 1) {
        const dx=e.clientX-p.x, dy=e.clientY-p.y
        if (Math.hypot(dx,dy) > 4) {
          this.dragged = true
          this.map.setPointerCapture(e.pointerId)
          this.tip.hidden = true
          this.panX=p.px+dx; this.panY=p.py+dy; this.position()
        }
        return
      }
      if (e.pointerType !== 'touch') this.hover(e)
    })
    this.map.addEventListener('focusin', e => {
      const node = (e.target as Element).closest<SVGGElement>('[data-node]')
      if (!node || !node.matches(':focus-visible')) return
      const bounds = node.getBoundingClientRect(), map = this.map.getBoundingClientRect()
      if (bounds.left < map.left || bounds.right > map.right || bounds.top < map.top || bounds.bottom > map.bottom) this.locate(node.dataset.node!)
    })
    const end = () => { this.initial.id = -1 }
    this.map.addEventListener('pointerup', end)
    this.map.addEventListener('pointercancel', () => { this.dragged = true; end() })
    this.map.addEventListener('pointerleave', () => { this.tip.hidden = true })
    this.map.addEventListener('wheel', e => {
      e.preventDefault()
      this.zoom(this.scale * Math.exp(-Math.sign(e.deltaY)*.13), e.clientX, e.clientY)
    }, {passive:false})
    host.addEventListener('click', e => {
      const el = e.target as Element
      const id = el.closest<SVGGElement>('[data-node]')?.dataset.node
      if (id && !this.dragged) {
        if (e.detail <= 1) this.purchasedOnFirstClick = false
        if (this.previewedNode !== id || this.selected !== id) {
          this.followingCorePath=false
          this.select(id,true)
          this.previewedNode = id
        }
        else if (!this.purchasedOnFirstClick) this.purchasedOnFirstClick = this.buy()
      }
      const act = el.closest<HTMLElement>('[data-map]')?.dataset.map
      if (act === 'buy' && e.detail <= 1) this.buy()
      if (act === 'capstone') {
        this.followingCorePath=false
        this.locate('capstone_big_crunch',true)
      }
      if (act === 'core-path' && this.save) {
        const next = nextCometNode(this.save.levels)
        if (next) {
          this.followingCorePath=true
          this.locate(next.id,true)
          this.world.querySelector<SVGGElement>('[data-node="'+next.id+'"]')?.focus({preventScroll:true})
        }
      }
      if (act === 'center') this.center()
      if (act === 'in') this.zoom(this.scale * 1.25)
      if (act === 'out') this.zoom(this.scale / 1.25)
      if ((act === 'tier-up' || act === 'tier-down') && this.save?.endless) {
        this.setTier(this.save.selectedTier + (act === 'tier-up' ? 1 : -1))
      }
      if (act === 'launch') this.actions.onLaunch()
    })
    const input = host.querySelector<HTMLInputElement>('[data-map=tier]')!
    input.addEventListener('change',()=>this.setTier(input.valueAsNumber))
    input.addEventListener('keydown',e=>{
      if(e.key==='Enter'){ e.preventDefault();input.blur() }
    })
    this.map.addEventListener('keydown', e => {
      const id = (e.target as Element).closest<SVGGElement>('[data-node]')?.dataset.node
      if ((e.key === 'Enter' || e.key === ' ') && id) {
        e.preventDefault(); e.stopPropagation(); this.followingCorePath=false; this.select(id,true)
        this.inspector.querySelector('button')?.focus()
      }
    })
    new ResizeObserver(() => { if (!host.hidden) this.position() }).observe(this.map)
  }

  show(save:SaveData) {
    this.previewedNode = undefined
    this.followingCorePath=false
    this.host.hidden = false
    if (!getVisibleNodes(save.levels).some(n => n.id === this.selected)) this.selected='grav_horizon'
    this.refresh(save)
    this.center(false)
  }
  hide() { this.stopCenter(); this.host.hidden = true; this.tip.hidden = true }
  private stopCenter() {
    cancelAnimationFrame(this.centerFrame)
    this.centerFrame = 0
  }
  center(animate = true) {
    this.stopCenter()
    this.tip.hidden = true
    const visible = this.save ? getVisibleNodes(this.save.levels) : []
    const width = this.map.clientWidth, height = this.map.clientHeight
    if (!width || !height) return
    const narrow = width < 510
    const halfWidth = Math.max(narrow ? 1 : 390, ...visible.map(node => Math.abs(node.x) + 115))
    const halfHeight = Math.max(275, ...visible.map(node => Math.abs(node.y) + 77))
    const fit = Math.min(1.12, width/(halfWidth*2), height/(halfHeight*2))
    let target = fit
    if (narrow) {
      // Keep the original reading size when the actual glyphs and labels fit.
      const readingScale = Math.max(.55,Math.min(1,width/535))
      const fits = visible.every(node => {
        const box = this.world.querySelector<SVGGElement>(`[data-node="${node.id}"]`)!.getBBox()
        return Math.max(Math.abs(node.x + box.x), Math.abs(node.x + box.x + box.width)) * readingScale <= width/2
          && Math.max(Math.abs(node.y + box.y), Math.abs(node.y + box.y + box.height)) * readingScale <= height/2
      })
      target = fits ? readingScale : Math.min(readingScale, fit)
    }
    const fromX=this.panX, fromY=this.panY, fromScale=this.scale
    const render = (fraction: number) => {
      const remaining = (1 - fraction) ** 3
      this.panX = fromX * remaining
      this.panY = fromY * remaining
      this.scale = target + (fromScale - target) * remaining
      this.position()
    }
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { render(1); return }
    const start = performance.now()
    const tick = (now: number) => {
      const fraction = Math.min(1, (now - start) / 240)
      render(fraction)
      this.centerFrame = fraction < 1 ? requestAnimationFrame(tick) : 0
    }
    this.centerFrame = requestAnimationFrame(tick)
  }
  private zoom(value:number, x?:number, y?:number) {
    this.stopCenter()
    const next = Math.min(2.0, Math.max(Math.min(.34,this.scale), value))
    const r = this.map.getBoundingClientRect()
    const ax = x === undefined ? 0 : x-r.left-r.width/2
    const ay = y === undefined ? 0 : y-r.top-r.height/2
    this.panX=ax-(ax-this.panX)*next/this.scale
    this.panY=ay-(ay-this.panY)*next/this.scale
    this.scale=next; this.tip.hidden=true; this.position()
  }
  private position() {
    this.panX = Math.max(-1050*this.scale,Math.min(1050*this.scale,this.panX))
    this.panY = Math.max(-850*this.scale,Math.min(850*this.scale,this.panY))
    this.map.style.setProperty('--atlas-label-size', Math.max(13,Math.min(19,13/this.scale))+'px')
    this.map.style.setProperty('--atlas-level-size', Math.max(8.5,Math.min(13,8.5/this.scale))+'px')
    this.world.setAttribute('transform',`translate(${this.map.clientWidth/2+this.panX} ${this.map.clientHeight/2+this.panY}) scale(${this.scale})`)
    this.scaleLabel.value = Math.round(this.scale * 100) + '%'
  }

  refresh(save:SaveData) {
    this.save=save
    this.showTier()
    const visible=new Set(getVisibleNodes(save.levels).map(n=>n.id))
    this.host.querySelector<HTMLButtonElement>('[data-map=capstone]')!.hidden = !visible.has('capstone_big_crunch') || save.endless
    const lit = SKILLS.filter(n=>(save.levels[n.id]||0)>0).length
    this.host.querySelector('.atlas-count')!.textContent=String(lit).padStart(2,'0')+' / 24'
    this.host.querySelector('.atlas-bank')!.innerHTML=`<span>${icon('dust',17)} 星尘 <b>${nfmt.format(save.dust)}</b></span><span>${icon('core',17)} 暗核 <b>${nfmt.format(save.cores)}</b></span>`
    const edges=SKILLS.flatMap(n=>n.parents.map(id=>{
      const both=visible.has(id)&&visible.has(n.id)
      if(n.requiredParents && !both) return ''
      const parent=nodeById.get(id)!
      const lit=save.levels[n.id]&&save.levels[id]
      return `<path class="atlas-edge ${lit?'lit':both?'front':'fog'}" d="${edgePath(parent,n)}"/>`
    })).join('')
    this.world.querySelector('.atlas-edges')!.innerHTML=edges
    const group = this.world.querySelector('.atlas-nodes')!
    for (const n of SKILLS) {
      // Keep the actual event target alive across purchases. Native multi-click counts
      // and keyboard focus both depend on stable element identity.
      let el = group.querySelector<SVGGElement>(`[data-star="${n.id}"]`)
      if (!el) {
        el = document.createElementNS('http://www.w3.org/2000/svg', 'g')
        el.dataset.star = n.id
        el.setAttribute('transform', `translate(${n.x} ${n.y})`)
        group.append(el)
      }
      if (!visible.has(n.id)) {
        if (!el.classList.contains('atlas-fog')) {
          el.setAttribute('class','atlas-fog')
          for (const attr of ['data-node','tabindex','role','aria-label']) el.removeAttribute(attr)
          el.innerHTML = '<circle r="5" fill="none" stroke-dasharray="1 3"/><circle r="1.5" fill="currentColor"/>'
        }
        continue
      }
      if (!el.hasAttribute('data-node')) {
        el.dataset.node=n.id
        el.setAttribute('role','button')
        el.setAttribute('tabindex','0')
        el.innerHTML=`<rect x="-62" y="-31" width="124" height="94" fill="transparent"/>
          <circle class="atlas-halo" r="35"/><circle class="atlas-rim" r="29"/><circle class="atlas-medal" r="23"/>
          <circle class="atlas-ready-ring" r="32.5"/><circle class="atlas-ready-dot" cx="22" cy="-22" r="3.4"/>
          <g class="atlas-glyph">${glyph(n)}</g>
          <text class="atlas-label" y="48" text-anchor="middle">${n.name}</text>
          <text class="atlas-level" y="62" text-anchor="middle"></text>`
      }
      const level=save.levels[n.id]||0, full=level >= n.maxLevel
      const affordable=canPurchaseSkill(n,save)
      el.setAttribute('class',['atlas-node', level?'lit':'', full?'maxed':'', affordable?'affordable':'', n.id===this.selected?'selected':''].join(' '))
      el.setAttribute('aria-label',`${n.name}，等级 ${level} / ${n.maxLevel}${full?'，已满级':affordable?'，可升级':''}`)
      el.querySelector('.atlas-level')!.textContent = full ? 'MAX' : `LV. ${level} / ${n.maxLevel}`
    }
    this.details()
  }
  private setTier(value:number) {
    if(!this.save?.endless) return
    const before=this.save.selectedTier
    selectTier(this.save,value)
    this.showTier()
    if(this.save.selectedTier!==before)this.actions.onTierChange?.(this.save.selectedTier)
  }
  private showTier() {
    const save=this.save!
    this.host.classList.toggle('has-tier',save.endless)
    this.host.querySelector<HTMLElement>('.atlas-tier')!.hidden=!save.endless
    if(!save.endless)return
    const input=this.host.querySelector<HTMLInputElement>('[data-map=tier]')!
    input.value=String(save.selectedTier)
    input.max=String(save.highestTier)
    input.style.width=Math.min(17,Math.max(2,input.value.length))+'ch'
    this.host.querySelector<HTMLButtonElement>('[data-map=tier-down]')!.disabled=save.selectedTier<=1
    this.host.querySelector<HTMLButtonElement>('[data-map=tier-up]')!.disabled=save.selectedTier>=save.highestTier
    const {hpMultiplier,dustMultiplier}=overdriveBonuses(save.selectedTier)
    this.host.querySelector('[data-tier-bonus]')!.textContent=`耐久 +${Math.round((hpMultiplier-1)*100)}% · 产出 +${Math.round((dustMultiplier-1)*100)}%`
  }
  private buy(): boolean {
    const id = this.selected
    if (!this.save) return false
    const wasCentered = Math.abs(this.panX) <= 6 && Math.abs(this.panY) <= 6
    const prior = new Set(getVisibleNodes(this.save.levels).map(n => n.id))
    if (!this.actions.onPurchase(id)) return false
    if (!this.host.hidden) {
      this.refresh(this.save)
      if (wasCentered) {
        const field = this.map.getBoundingClientRect()
        const clipped = getVisibleNodes(this.save.levels).some(n => {
          if (prior.has(n.id)) return false
          const box = this.world.querySelector<SVGGElement>(`[data-node="${n.id}"]`)!.getBoundingClientRect()
          return box.left < field.left || box.right > field.right || box.top < field.top || box.bottom > field.bottom
        })
        if (clipped) this.center(true)
      }
      const node = this.world.querySelector(`[data-node="${id}"]`)!
      const ripple = document.createElementNS('http://www.w3.org/2000/svg','circle')
      ripple.setAttribute('class','atlas-ripple')
      ripple.setAttribute('r','25')
      ripple.addEventListener('animationend', () => ripple.remove(), {once:true})
      node.append(ripple)
    }
    return true
  }
  private locate(id:string, intentional=false) {
    this.stopCenter()
    const node=nodeById.get(id)!
    this.panX=-node.x*this.scale; this.panY=-node.y*this.scale
    this.position(); this.select(id,intentional)
  }
  private select(id:string, intentional=false) {
    this.previewedNode = undefined
    this.selected=id
    this.tip.hidden=true
    this.world.querySelector('.selected')?.classList.remove('selected')
    this.world.querySelector(`[data-node="${id}"]`)?.classList.add('selected')
    this.details()
    if (intentional && this.save) {
      const node = nodeById.get(id)!, level = this.save.levels[id] || 0
      if (node.baseCores && level < node.maxLevel) this.actions.onViewCoreCost?.()
    }
  }
  private hover(e:PointerEvent) {
    const id=(e.target as Element).closest<SVGGElement>('[data-node]')?.dataset.node
    if(!id||!this.save){this.tip.hidden=true; return}
    const n=nodeById.get(id)!
    const lv=this.save.levels[id]||0
    this.tip.innerHTML=`<strong>${n.name}</strong><span>${lv<n.maxLevel?'下一级 · ':''}${n.effect(Math.min(n.maxLevel,lv+1))}</span>`
    this.tip.hidden=false
    const box=this.map.getBoundingClientRect()
    const x=e.clientX-box.left+18
    const y=e.clientY-box.top-this.tip.offsetHeight-16
    this.tip.style.left=Math.max(8, Math.min(box.width-this.tip.offsetWidth-8,x))+'px'
    this.tip.style.top=Math.max(8,Math.min(box.height-this.tip.offsetHeight-8,y))+'px'
  }
  private details() {
    if(!this.save) return
    const n=nodeById.get(this.selected)!, s=this.save
    const level=s.levels[n.id]||0
    const cost=getNodeCost(n,level), full=level>=n.maxLevel, open=isUnlocked(n,s.levels)
    const afford=s.dust>=cost.dust && s.cores>=cost.cores
    const state=full?'已达上限':!open?'前置节点未点亮':!afford?'资源不足':level?'升级节点':'点亮节点'
    const short = !full && cost.cores > s.cores
    const path = short || this.followingCorePath ? nextCometNode(s.levels) : undefined
    const preview = catalystPreview(s,n)
    const missing=n.parents.filter(id=>!s.levels[id])
    const requirement = n.requiredParents
      ? `顶层分支已点亮 ${n.parents.length - missing.length} / ${n.parents.length} · ${n.parents.map(id=>nodeById.get(id)!.name).join('、')} 中至少需要 ${n.requiredParents} 项。`
      : (!open ? '需点亮 · ' + missing.map(id=>nodeById.get(id)!.name).join('、') : '')
    if (!this.inspector.firstElementChild) {
      this.inspector.innerHTML = '<div class="atlas-info"></div><div class="atlas-order"><div class="atlas-price"></div><button type="button" data-map="buy"><span></span>' + icon('arrow',17) + '</button></div>'
    }
    this.inspector.querySelector('.atlas-info')!.innerHTML=`<div class="atlas-technical"><span>${sectors[n.branch]}</span><span>LV. ${level} / ${n.maxLevel}</span></div>
      ${diagram(n)}<div class="atlas-node-title"><h2>${n.name}</h2><span>${n.english}</span></div>
      <div class="atlas-pips" aria-hidden="true">${Array.from({length:n.maxLevel},(_,i)=>`<i class="${i<level?'on':''}"></i>`).join('')}</div>
      <p class="atlas-effect">${n.effect(Math.min(n.maxLevel,level+1))}</p>
      ${n.id==='capstone_big_crunch' && full ? '<p class="atlas-advice">开屏设置中可重看最后曝光。</p>' : `<p class="atlas-advice">${n.id==='capstone_big_crunch'?'最后曝光':'下一航次'} · ${flightAdvice[n.id]}</p>`}
      ${short ? `<div class="core-path">暗核尚缺 ${cost.cores - s.cores} 枚。击碎暗物质彗星获得。${path ? `<button type="button" data-map="core-path">定位 · ${path.name}</button>` : '看到紫色预警后，迎向彗星来路。'}</div>` : ''}
      ${!short && this.followingCorePath && path ? `<div class="core-path">${path.id===n.id ? '点亮此节点，继续显影彗星路径。' : `追踪彗星路径 <button type="button" data-map="core-path">定位 · ${path.name}</button>`}</div>` : ''}
      ${preview ? `<p class="atlas-catalyst">${preview}</p>` : ''}
      <p class="atlas-flavor">${n.flavor}</p>
      ${requirement && !full?`<p class="atlas-req">${requirement}</p>`:''}`
    const price=this.inspector.querySelector<HTMLElement>('.atlas-price')!
    price.hidden=full
    price.innerHTML=`<span>研究费用</span><b>${icon('dust',15)} ${nfmt.format(cost.dust)}</b>${cost.cores?`<b>${icon('core',15)} ${cost.cores}</b>`:''}`
    const button=this.inspector.querySelector<HTMLButtonElement>('[data-map=buy]')!
    button.disabled=full||!open||!afford
    button.querySelector('span')!.textContent=state
  }
}




