import './style.css'
import { SoundSystem } from './audio/sound'
import { ARCHIVES, MEDALS, finishTier, markRead, recordObservations, syncArchive } from './game/archive'
import { LORE } from './game/lore'
import { SKILLS, computePlayerStats, purchaseSkill } from './game/skills'
import { Simulation } from './game/simulation'
import { loadSave, resetSave, writeSave } from './game/storage'
import { Renderer } from './render/renderer'
import { downloadPostcard } from './render/postcard'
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
let previousBestCombo = save.bestCombo
let runEntries: string[] = []
const anomalies = {
  rewind:'回卷 · 片带倒走，星骸向片心汇聚',
  focus:'同焦 · 在青金环内松手，倍率 ×1.5',
  leak:'漏光 · 高价值星骸加倍涌入',
}

const hud = new Hud(document.querySelector('#interface')!, {
  launch,
  tree: openTree,
  mute: toggleMute,
  pause: pauseRun,
  resume: resumeRun,
  endEarly() {
    if (phase!=='playing' || !sim?.paused) return
    sim.endEarly()
    hud.dialog.close()
    finishRun(sim)
    openTree()
  },
  archive() {
    if (phase==='playing' && !sim?.paused) pauseRun()
    hud.archive.show(save)
  },
  read(id) {markRead(save,id);hud.unread(save);writeSave(save)},
  ambient(enabled) {save.ambience=enabled;applyAudio();writeSave(save)},
  async postcard() {
    if (phase!=='summary' && phase!=='monument') return
    const run=phase==='summary'?sim?.summary():undefined
    await downloadPostcard({kind:run?'run':'monument',run:save.runs,dust:run?.dust??save.bestRunDust,kills:run?.kills??save.totalKills,
      combo:run?.maxCombo??save.bestCombo,cores:run?.cores??save.cores,duration:run?.duration??save.totalTime,
      nodes:SKILLS.filter(n=>save.levels[n.id]>0).length,archives:save.archiveIds.length,quote:LORE.poster})
  },
  volume(value) { save.volume = value; applyAudio(); writeSave(save) },
  reset() {
    releaseInputs()
    save = resetSave()
    sim = undefined
    betweenRuns = 0
    phase = 'title'
    tree.hide()
    hud.title(save)
    hud.unread(save)
    sound.setAmbientScene('title')
    applyAudio()
  }
})
const tree = new SkillTreeView(hud.treeHost, {
  onLaunch: launch,
  onTierChange() { writeSave(save) },
  onPurchase(id) {
    if (phase !== 'tree' || !purchaseSkill(save,id)) return false
    const level = save.levels[id]
    sound.purchase(level,level === SKILLS.find(node=>node.id===id)?.maxLevel)
    updateArchive()
    if (id === 'capstone_big_crunch') {
      save.totalTime += betweenRuns
      betweenRuns = 0
      phase = 'ending'
      tree.hide()
      hud.ending()
      sound.setAmbientScene('paused')
      sound.endgame()
      endTime = 0
    }
    writeSave(save)
    return true
  }
})

function applyAudio() {
  sound.setAmbient(save.ambience)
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
  sound.setAmbientScene('tree')
}
function updateArchive() {
  const {entries,medals}=syncArchive(save)
  if (!entries.length && !medals.length) return
  if (phase==='playing') runEntries.push(...entries)
  const titles = [...entries.map(id=>ARCHIVES.find(a=>a.id===id)!.title),...medals.map(id=>MEDALS.find(m=>m.id===id)!.title)]
  const remaining=titles.length>1?'  +'+(titles.length-1):''
  hud.notify('unlock',`${entries.length?'底片显影':'观测勋章'} · ${titles[0]}${remaining}`)
  hud.unread(save)
  writeSave(save)
}
function launch() {
  if (!['title','tree','monument'].includes(phase)) return
  tree.hide()
  phase = 'playing'
  const stats = computePlayerStats(save.levels)
  const runNumber = save.runs + 1
  const tier = save.endless ? save.selectedTier : 0
  previousBestCombo=save.bestCombo
  runEntries=[]
  sim = new Simulation(stats,canvas.clientWidth,canvas.clientHeight,Math.random,save.cores,tier,runNumber)
  hud.play(runNumber,tier)
  hud.tick(sim,save)
  sound.setAmbientScene('play')
  syncCollectTarget()
  applyAudio()
}
function finishRun(run: Simulation) {
  const summary = run.summary()
  if (phase!=='playing') return
  const records = [summary.dust > save.bestRunDust ? '单局星尘' : '', summary.maxCombo > previousBestCombo ? '坍缩倍率' : ''].filter(Boolean)
  releaseInputs()
  save.dust += summary.dust
  save.cores += summary.cores
  save.totalKills += summary.kills
  save.totalTime += summary.duration + betweenRuns
  betweenRuns = 0
  save.bestCombo = Math.max(save.bestCombo, summary.maxCombo)
  save.bestRunDust = Math.max(save.bestRunDust, summary.dust)
  save.runs++
  if (save.endless && !run.endedEarly) {
    save.overdriveRuns++
    finishTier(save,run.overdrive)
  }
  recordObservations(save,run.observations)
  updateArchive()
  writeSave(save)
  phase = 'summary'
  const entry=ARCHIVES.find(item=>item.id===runEntries.at(-1))
  hud.report(summary,save,{tier:run.overdrive, collapses:run.collapseCount, records,excerpt:entry?.body.match(/^[^。！？]+[。！？]?/u)?.[0]})
  sound.setAmbientScene('tree')
}
function pauseRun() {
  if (phase!=='playing' || !sim || sim.paused || sim.phase==='done') return
  sim.pause()
  releaseInputs()
  sound.setAmbientScene('paused')
  hud.pause()
}
function resumeRun() {
  if (phase!=='playing' || !sim?.paused || hud.archive.dialog.open) return
  if(hud.dialog.open) hud.dialog.close()
  sim.resume()
  sound.setAmbientScene('play')
  last=undefined
}
function releaseInputs() {
  pointer = undefined
  spaceDown = false
  sim?.setCharging(false)
  sound.charge(false)
}
function move(e:PointerEvent) {
  const r=canvas.getBoundingClientRect()
  sim?.setPointer(e.clientX-r.left,e.clientY-r.top-(e.pointerType==='touch'?34:0))
}
canvas.addEventListener('pointerdown', e=>{
  if (phase==='summary') {openTree();return}
  if (phase!=='playing'||sim?.paused||e.button!==0||pointer!==undefined) return
  pointer=e.pointerId
  move(e)
  sim?.setCharging(true)
})
canvas.addEventListener('pointermove', e=>{
  if (phase==='playing' && !sim?.paused && (pointer===undefined||pointer===e.pointerId))move(e)
})
window.addEventListener('pointermove',e=>{
  if (phase==='title' && !hud.dialog.open && !hud.archive.dialog.open && e.pointerType!=='touch')
    renderer.setParallax(2*e.clientX/innerWidth-1,2*e.clientY/innerHeight-1)
})
document.addEventListener('pointerleave',()=>renderer.setParallax(0,0))
function releasePointer(e:PointerEvent) {
  if(e.pointerId!==pointer)return
  pointer=undefined
  sim?.setCharging(spaceDown)
}
for(const type of ['pointerup','pointercancel','pointerleave'] as const)canvas.addEventListener(type,releasePointer)
window.addEventListener('pointerup',releasePointer)
window.addEventListener('blur',pauseRun)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseRun()})
document.addEventListener('pointerdown',()=>{void sound.unlock()}, {capture:true})
document.addEventListener('keydown',e=>{
  void sound.unlock()
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||hud.archive.dialog.open)return
  if (phase==='playing' && (e.code==='Escape'||e.code==='KeyP')) {
    e.preventDefault()
    if(sim?.paused)resumeRun();else pauseRun()
    return
  }
  if(hud.dialog.open)return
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
hud.dialog.addEventListener('close',()=>{if(!hud.dialog.open)resumeRun()})
function syncCollectTarget() {
  if (!sim || phase !== 'playing') return
  const icon = document.querySelector('[data-field="dust"]')?.getBoundingClientRect()
  if (!icon) return
  const field = canvas.getBoundingClientRect()
  sim.setCollectTarget(icon.left + icon.width/2 - field.left, icon.top + icon.height/2 - field.top)
}
function resize() {
  renderer.resize()
  sim?.resize(canvas.clientWidth,canvas.clientHeight)
  syncCollectTarget()
}
window.addEventListener('resize',resize)
resize()
applyAudio()
hud.title(save)
hud.unread(save)
let last: number | undefined
let visualTime = 0
function frame(now:number) {
  const dt=last===undefined?0:Math.min(.05,(now-last)/1000)
  last=now
  if (!document.hidden && !hud.dialog.open && !hud.archive.dialog.open) {
    visualTime+=dt
    if(phase==='playing' && sim) {
      sim.update(dt)
      let observationChanged=false
      for (const evt of sim.drainEvents()) {
        switch(evt.type) {
          case 'charge': sound.charge(true);break
          case 'release': sound.charge(false);break
          case 'collapse': sound.collapse(evt.value);hud.collapse(sim.lastCombo);observationChanged=true;break
          case 'shatter': sound.shatter(sim.lastCombo);observationChanged=true;break
          case 'comet': sound.comet();break
          case 'collect': sound.collect(evt.value);break
          case 'focusedCollapse': sound.focusedCollapse();break
          case 'anomalyStart': if(evt.anomaly)hud.notify('anomaly',anomalies[evt.anomaly]);observationChanged=true;break
        }
      }
      if (observationChanged) {
        recordObservations(save,sim.observations)
        save.bestCombo=Math.max(save.bestCombo,sim.maxCombo)
        updateArchive()
      }
      if (sim.charging) sound.updateCharge(sim.effectiveCaptured,sim.chargeTime)
      renderer.play(sim,visualTime)
      hud.tick(sim,save)
      if(sim.phase==='done')finishRun(sim)
    } else if (phase==='ending') {
      endTime+=dt
      renderer.endgame(Math.min(endTime/4,1),visualTime)
      if(endTime>=4){phase='monument';hud.monument(save);sound.setAmbientScene('tree')}
    } else if(phase==='title') renderer.title(visualTime)
    else if(phase==='tree'){betweenRuns+=dt}
    else if(phase==='summary'){betweenRuns+=dt;if(sim)renderer.play(sim,visualTime)}
    else renderer.endgame(1,visualTime)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

