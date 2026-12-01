import './style.css'
import { SoundSystem } from './audio/sound'
import { computePlayerStats, purchaseSkill } from './game/skills'
import { Simulation } from './game/simulation'
import { loadSave, resetSave, writeSave } from './game/storage'
import { Renderer } from './render/renderer'
import { Hud } from './ui/hud'
import { SkillTreeView } from './ui/skillTreeView'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const renderer = new Renderer(canvas)
const sound = new SoundSystem()
let save = loadSave()
let phase: 'title' | 'playing' | 'summary' | 'tree' | 'ending' | 'monument' = 'title'
let sim: Simulation | undefined
let endTime = 0
let betweenRuns = 0
let pointer: number | undefined
let spaceDown = false

const hud = new Hud(document.querySelector('#interface')!, {
  launch,
  tree: openTree,
  mute: toggleMute,
  volume(value) { save.volume = value; applyAudio(); writeSave(save) },
  reset() {
    releaseInputs()
    save = resetSave()
    sim = undefined
    betweenRuns = 0
    phase = 'title'
    tree.hide()
    hud.title(save)
    applyAudio()
  }
})
const tree = new SkillTreeView(hud.treeHost, {
  onLaunch: launch,
  onPurchase(id) {
    if (phase !== 'tree' || !purchaseSkill(save,id)) return false
    sound.shatter(1 + (save.levels[id] || 0))
    if (id === 'capstone_big_crunch') {
      save.totalTime += betweenRuns
      betweenRuns = 0
      phase = 'ending'
      tree.hide()
      hud.ending()
      sound.collapse(22)
      endTime = 0
    }
    writeSave(save)
    return true
  }
})

function applyAudio() {
  sound.setMuted(save.muted)
  sound.setVolume(save.volume)
  hud.audio(save)
}
function toggleMute() {
  save.muted = !save.muted
  applyAudio()
  writeSave(save)
}
function openTree() {
  if (phase !== 'summary' && phase !== 'title') return
  phase = 'tree'
  hud.tree()
  tree.show(save)
}
function launch() {
  if (!['title','tree','monument'].includes(phase)) return
  tree.hide()
  phase = 'playing'
  const stats = computePlayerStats(save.levels)
  sim = new Simulation(stats,canvas.clientWidth,canvas.clientHeight,Math.random,save.cores,save.endless ? 1 + (save.overdriveRuns || 0) : 0)
  hud.play(save.runs+1,save.endless)
  applyAudio()
}
function finishRun(run: Simulation) {
  const summary = run.summary()
  releaseInputs()
  save.dust += summary.dust
  save.cores += summary.cores
  save.totalKills += summary.kills
  save.totalTime += summary.duration + betweenRuns
  betweenRuns = 0
  save.bestCombo = Math.max(save.bestCombo, summary.maxCombo)
  save.runs++
  if (save.endless) save.overdriveRuns = (save.overdriveRuns || 0) + 1
  writeSave(save)
  phase = 'summary'
  hud.report(summary,save.runs)
}
function releaseInputs() {
  pointer = undefined
  spaceDown = false
  sim?.setCharging(false)
  sound.charge(false)
}
function move(e:PointerEvent) {
  const r=canvas.getBoundingClientRect()
  sim?.setPointer(e.clientX-r.left,e.clientY-r.top)
}
canvas.addEventListener('pointerdown', e=>{
  if (phase==='summary') {openTree();return}
  if (phase!=='playing'||e.button!==0||pointer!==undefined) return
  pointer=e.pointerId
  move(e)
  sim?.setCharging(true)
})
canvas.addEventListener('pointermove', e=>{
  if (phase==='playing' && (pointer===undefined||pointer===e.pointerId))move(e)
})
function releasePointer(e:PointerEvent) {
  if(e.pointerId!==pointer)return
  pointer=undefined
  sim?.setCharging(spaceDown)
}
for(const type of ['pointerup','pointercancel','pointerleave'] as const)canvas.addEventListener(type,releasePointer)
window.addEventListener('pointerup',releasePointer)
window.addEventListener('blur',releaseInputs)
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseInputs()})
document.addEventListener('pointerdown',()=>{void sound.unlock()}, {capture:true})
document.addEventListener('keydown',e=>{
  void sound.unlock()
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||hud.dialog.open)return
  if(e.code==='KeyM'){toggleMute();return}
  if(e.code==='KeyR' && phase==='tree'){tree.center();return}
  if(e.code!=='Space')return
  // Preserve native keyboard activation when a visible control has focus.
  const target=e.target as HTMLElement
  if(target.closest('button,input') && target.getClientRects().length)return
  e.preventDefault()
  if(phase==='title'||phase==='tree'||phase==='monument')launch()
  else if(phase==='summary')openTree()
  else if(phase==='playing'){spaceDown=true;sim?.setCharging(true)}
})
window.addEventListener('keyup', e=>{
  if(e.code==='Space' && spaceDown){e.preventDefault();spaceDown=false;sim?.setCharging(pointer!==undefined)}
})
new MutationObserver(()=>{if(hud.dialog.open)releaseInputs()}).observe(hud.dialog,{attributes:true,attributeFilter:['open']})
function resize() {
  renderer.resize()
  sim?.resize(canvas.clientWidth,canvas.clientHeight)
}
window.addEventListener('resize',resize)
resize()
applyAudio()
hud.title(save)
let last: number | undefined
let visualTime = 0
function frame(now:number) {
  const dt=last===undefined?0:Math.min(.05,(now-last)/1000)
  last=now
  if (!document.hidden && !hud.dialog.open) {
    visualTime+=dt
    if(phase==='playing' && sim) {
      sim.update(dt)
      for (const evt of sim.drainEvents()) {
        switch(evt.type) {
          case 'charge': sound.charge(true);break
          case 'release': sound.charge(false);break
          case 'collapse': sound.collapse(evt.value);hud.collapse(sim.lastCombo);break
          case 'shatter': sound.shatter(sim.lastCombo);break
          case 'comet': sound.comet();break
        }
      }
      renderer.play(sim,visualTime)
      hud.tick(sim,save)
      if(sim.phase==='done')finishRun(sim)
    } else if (phase==='ending') {
      endTime+=dt
      renderer.endgame(Math.min(endTime/4,1),visualTime)
      if(endTime>=4){phase='monument';hud.monument(save)}
    } else if(phase==='title') renderer.title(visualTime)
    else if(phase==='tree'){betweenRuns+=dt}
    else if(phase==='summary'){betweenRuns+=dt;if(sim)renderer.play(sim,visualTime)}
    else renderer.endgame(1,visualTime)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

