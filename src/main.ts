import './style.css'
import { SoundSystem } from './audio/sound'
import { ARCHIVES, MEDALS, finishTier, markRead, recordObservations, syncArchive } from './game/archive'
import { LORE } from './game/lore'
import { SKILLS, computePlayerStats, purchaseSkill } from './game/skills'
import { Simulation, seededRandom } from './game/simulation'
import { battlefieldSize } from './game/battlefield'
import { SAW_SEED } from './game/sawExperiment'
import type { PracticeKind } from './game/practice'
import { beginFocusExposure, createFocusExposure, finishFocusExposure, focusHud, focusResult } from './game/focusExposure'
import { SaveSession } from './game/saveSession'
import { noteCoreMilestone, previouslyEarnedCore } from './game/coreProgress'
import { SaveStatusView } from './ui/saveStatus'
import { Renderer } from './render/renderer'
import { downloadPostcard } from './render/postcard'
import { Hud } from './ui/hud'
import { SkillTreeView } from './ui/skillTreeView'

const canvas = document.querySelector<HTMLCanvasElement>('#space')!
const renderer = new Renderer(canvas)
const sound = new SoundSystem()
const saves = new SaveSession(loaded => {
  if (loaded) returnToTitle()
  saveStatus.update()
})
let save = saves.save
const saveStatus = new SaveStatusView(saves, document.querySelector<HTMLElement>('#app')!)
let phase: 'title' | 'playing' | 'summary' | 'tree' | 'ending' | 'monument' = 'title'
let sim: Simulation | undefined
let practice: PracticeKind | undefined
let shutterHeld = false
let shutterLight = 0
let stopEndingSound: (()=>void) | undefined
const reduceExposure = matchMedia('(prefers-reduced-motion: reduce)')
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
  feedbackProgress: () => save,
  saveSettings: host => saveStatus.settings(host),
  holdExposure,
  expose,
  skipEnding: finishExposure,
  replayEnding() {
    if (phase!=='title' || !save.endless) return
    save.endingExposure={stage:'shutter',elapsed:0}
    saves.persist()
    showExposure()
  },
  launch,
  practice: launchPractice,
  title: returnToTitle,
  tree: openTree,
  mute: toggleMute,
  pause: pauseRun,
  resume: resumeRun,
  endEarly() {
    if (phase!=='playing' || !sim?.paused) return
    sim.endEarly()
    hud.dialog.close()
    finishRun(sim)
    if (!practice) openTree()
  },
  archive() {
    if (phase==='playing' && !sim?.paused) pauseRun()
    hud.archive.show(save)
  },
  read(id) {markRead(save,id);hud.unread(save);saves.persist()},
  ambient(enabled) {save.ambience=enabled;applyAudio();saves.persist()},
  async postcard() {
    if (phase!=='summary' && phase!=='monument') return
    const run=phase==='summary'?sim?.summary():undefined
    await downloadPostcard({kind:run?'run':'monument',run:save.runs,dust:run?.dust??save.bestRunDust,kills:run?.kills??save.totalKills,
      combo:run?.maxCombo??save.bestCombo,cores:run?.cores??save.cores,duration:run?.duration??save.totalTime,
      nodes:SKILLS.filter(n=>save.levels[n.id]>0).length,archives:save.archiveIds.length,quote:LORE.poster})
  },
  volume(value) { save.volume = value; applyAudio(); saves.persist() },
  reset() {
    if (saves.reset()) returnToTitle()
  }
})
const tree = new SkillTreeView(hud.treeHost, {
  onLaunch: launch,
  onViewCoreCost() {
    if (noteCoreMilestone(save,'costSeen',save.runs)) saves.persist()
  },
  onTierChange() { saves.persist() },
  onPurchase(id) {
    if (phase !== 'tree' || !purchaseSkill(save,id)) return false
    const level = save.levels[id]
    sound.purchase(level,level === SKILLS.find(node=>node.id===id)?.maxLevel)
    if (id==='eco_comet' && level===1) noteCoreMilestone(save,'cometUnlocked',save.runs)
    const finale = id === 'capstone_big_crunch'
    if (finale) {
      save.totalTime += betweenRuns
      betweenRuns = 0
    }
    updateArchive()
    saves.persist()
    if (finale) showExposure()
    return true
  }
})

function holdExposure(held:boolean) {
  if (phase!=='ending' || save.endingExposure?.stage!=='shutter' || held===shutterHeld) return
  shutterHeld=held
  hud.shutterHeld(held)
  sound.charge(held)
}

function showExposure() {
  if (!save.endingExposure) return
  phase='ending'
  shutterHeld=false
  shutterLight=0
  tree.hide()
  hud.ending(save.endingExposure.stage)
  sound.setAmbientScene('paused')
}

function expose() {
  if (phase!=='ending' || save.endingExposure?.stage!=='shutter') return
  holdExposure(false)
  save.endingExposure={stage:'developing',elapsed:0}
  saves.persist()
  hud.ending('developing')
  stopEndingSound=sound.endgame()
}

function finishExposure() {
  if (phase!=='ending' || !save.endingExposure) return
  holdExposure(false)
  stopEndingSound?.()
  stopEndingSound=undefined
  delete save.endingExposure
  saves.persist()
  phase='monument'
  hud.monument(save)
  sound.setAmbientScene('tree')
}

function returnToTitle() {
  if (hud.dialog.open) hud.dialog.close()
  if (hud.archive.dialog.open) hud.archive.dialog.close()
  releaseInputs()
  save = saves.save
  sim = undefined
  practice=undefined
  canvas.classList.remove('focus-exposure-field')
  renderer.resize()
  betweenRuns = 0
  phase = 'title'
  tree.hide()
  hud.title(save)
  hud.unread(save)
  sound.setAmbientScene('title')
  applyAudio()
  if (save.endingExposure) showExposure()
}

function applyAudio() {
  sound.setAmbient(save.ambience)
  sound.setMuted(save.muted)
  sound.setVolume(save.volume)
  hud.audio(save)
}
function toggleMute() {
  save.muted = !save.muted
  applyAudio()
  saves.persist()
}
function openTree() {
  if (phase !== 'summary' && phase !== 'title') return
  if (practice) { returnToTitle();return }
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
  saves.persist()
}
function launch() {
  if (!['title','tree','monument'].includes(phase) || !canvas.clientWidth || !canvas.clientHeight) return
  const stats = computePlayerStats(save.levels)
  const runNumber = save.runs + 1
  const tier = save.endless ? save.selectedTier : 0
  previousBestCombo=save.bestCombo
  runEntries=[]
  const world = battlefieldSize(canvas.clientWidth,canvas.clientHeight)
  startFlight(new Simulation(stats,world.width,world.height,Math.random,save.cores,tier,runNumber))
}
function launchPractice(kind:PracticeKind) {
  if (!(phase==='title'||phase==='tree'||phase==='monument'||(phase==='summary' && practice))) return
  if (!canvas.clientWidth || !canvas.clientHeight || (kind==='focus-exposure' && !save.endless)) return
  if (hud.dialog.open) hud.dialog.close()
  canvas.classList.toggle('focus-exposure-field',kind==='focus-exposure')
  renderer.resize()
  if (kind==='focus-exposure') {
    beginFocusExposure(save)
    saves.persist()
    startFlight(createFocusExposure(),kind)
  } else {
    const world=battlefieldSize(canvas.clientWidth,canvas.clientHeight)
    const stats=computePlayerStats({core_wake:1,wpn_saw:1})
    startFlight(new Simulation(stats,world.width,world.height,seededRandom(SAW_SEED),0,0,4,
      kind==='saw-immediate'?'immediate':'release'),kind)
  }
}
function startFlight(run:Simulation, kind?:PracticeKind) {
  tree.hide()
  phase='playing'
  practice=kind
  sim=run
  hud.play(run.runNumber,run.overdrive,kind)
  hud.tick(run,save,kind==='focus-exposure'?focusHud(run):'')
  sound.setAmbientScene('play')
  syncCollectTarget()
  applyAudio()
}
function finishRun(run: Simulation) {
  const summary = run.summary()
  if (phase!=='playing') return
  if (practice) {
    releaseInputs()
    if (practice==='focus-exposure' && !run.endedEarly && finishFocusExposure(run,save)) saves.persist()
    phase='summary'
    hud.practiceReport(run,practice,practice==='focus-exposure'?focusResult(run):'')
    sound.setAmbientScene('tree')
    return
  }
  const records = [summary.dust > save.bestRunDust ? '单局星尘' : '', summary.maxCombo > previousBestCombo ? '坍缩倍率' : ''].filter(Boolean)
  releaseInputs()
  if (summary.cores>0 && !previouslyEarnedCore(save)) noteCoreMilestone(save,'coreEarned',save.runs+1)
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
  saves.persist()
  phase = 'summary'
  const entry=ARCHIVES.find(item=>item.id===runEntries.at(-1))
  hud.report(summary,save,{tier:run.overdrive, collapses:run.collapseCount, records,
    sawDust:run.stats.sawDps?run.saw.earned:undefined,excerpt:entry?.body.match(/^[^。！？]+[。！？]?/u)?.[0]})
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
  if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer)
  pointer = undefined
  spaceDown = false
  sim?.cancelCharge()
  sound.charge(false)
}
function worldPoint(clientX:number, clientY:number) {
  const r=canvas.getBoundingClientRect()
  if (!sim || !r.width || !r.height) return
  return { x:(clientX-r.left)*sim.width/r.width, y:(clientY-r.top)*sim.height/r.height }
}
function move(e:PointerEvent) {
  const aim=worldPoint(e.clientX,e.clientY-(e.pointerType==='touch'?34:0))
  if (aim) sim?.setPointer(aim.x,aim.y)
}
canvas.addEventListener('pointerdown', e=>{
  if (phase!=='playing'||sim?.paused||e.button!==0||pointer!==undefined||!e.isPrimary) return
  pointer=e.pointerId
  canvas.setPointerCapture(pointer)
  move(e)
  sim?.setCharging(true)
})
canvas.addEventListener('pointermove', e=>{
  if (phase==='playing' && !sim?.paused && (pointer===e.pointerId || (pointer===undefined && e.pointerType!=='touch'))) move(e)
})
window.addEventListener('pointermove',e=>{
  if (phase==='title' && !hud.dialog.open && !hud.archive.dialog.open && e.pointerType!=='touch')
    renderer.setParallax(2*e.clientX/innerWidth-1,2*e.clientY/innerHeight-1)
})
document.addEventListener('pointerleave',()=>renderer.setParallax(0,0))
function endPointer(e:PointerEvent) {
  if(e.pointerId!==pointer)return
  pointer=undefined
  if (spaceDown) return
  if (e.type==='pointerup') sim?.setCharging(false)
  else sim?.cancelCharge()
}
for(const type of ['pointerup','pointercancel','lostpointercapture'] as const) canvas.addEventListener(type,endPointer)
window.addEventListener('blur',()=>{holdExposure(false);pauseRun()})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseRun()})
document.addEventListener('pointerdown',e=>{
  if(e.isPrimary) hud.guideInput(e.pointerType==='touch'?'touch':'mouse')
  void sound.unlock()
}, {capture:true})
document.addEventListener('keydown',e=>{
  if (saves.state === 'waiting' || saves.state === 'recovery') return
  void sound.unlock()
  if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||hud.archive.dialog.open)return
  if (phase==='playing' && (e.code==='Escape'||e.code==='KeyP')) {
    e.preventDefault()
    if(sim?.paused)resumeRun();else pauseRun()
    return
  }
  if(hud.dialog.open)return
  if (phase==='ending' && (e.code==='Space'||e.key==='Enter') && !(e.target as HTMLElement).closest('button,input')) {
    e.preventDefault();holdExposure(true);return
  }
  if(e.code==='KeyM'){toggleMute();return}
  if(e.code==='KeyR' && phase==='tree'){tree.center();return}
  if(e.code!=='Space')return
  hud.guideInput('keyboard')
  // Preserve native keyboard activation when a visible control has focus.
  const target=e.target as HTMLElement
  if(target.closest('button,input') && target.getClientRects().length)return
  e.preventDefault()
  if(phase==='title'||phase==='tree'||phase==='monument')launch()
  else if(phase==='summary')openTree()
  else if(phase==='playing'){spaceDown=true;sim?.setCharging(true)}
})
window.addEventListener('keyup', e=>{
  if (phase==='ending' && shutterHeld && (e.code==='Space'||e.key==='Enter')) {
    e.preventDefault();expose();return
  }
  if(e.code==='Space' && spaceDown){e.preventDefault();spaceDown=false;sim?.setCharging(pointer!==undefined)}
})
hud.dialog.addEventListener('close',()=>{if(!hud.dialog.open)resumeRun()})
function syncCollectTarget() {
  if (!sim || phase !== 'playing') return
  const icon = document.querySelector('[data-field="dust"]')?.getBoundingClientRect()
  if (!icon) return
  const target = worldPoint(icon.left + icon.width/2, icon.top + icon.height/2)
  if (target) sim.setCollectTarget(target.x,target.y)
}
function resize() {
  renderer.resize()
  if (sim && practice!=='focus-exposure' && canvas.clientWidth && canvas.clientHeight) {
    const world = battlefieldSize(canvas.clientWidth,canvas.clientHeight)
    sim.resize(world.width,world.height)
  }
  syncCollectTarget()
}
window.addEventListener('resize',resize)
resize()
applyAudio()
hud.title(save)
hud.unread(save)
function accessSave() {
  let locks: LockManager | undefined
  try { locks = navigator.locks } catch { /* Storage can be unavailable in a restricted document. */ }
  saves.start(locks, () => window.localStorage)
}
window.addEventListener('pagehide', () => {
  if (save.endingExposure?.stage==='developing') saves.persist()
  saves.stop()
})
window.addEventListener('pageshow', event => { if (event.persisted) accessSave() })
accessSave()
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
          case 'collapse': sound.collapse(evt.value);hud.collapse(sim.lastCombo,evt.manual===true && evt.value>0);observationChanged=true;break
          case 'shatter': sound.shatter(sim.lastCombo);observationChanged=true;break
          case 'comet':
            if (!practice && !save.observations.killsByType.comet && noteCoreMilestone(save,'cometCaught',save.runs+1)) saves.persist()
            sound.comet();break
          case 'collect':
            if (!practice && sim.cores>0 && !save.coreMilestones.coreEarned && !previouslyEarnedCore(save) && noteCoreMilestone(save,'coreEarned',save.runs+1)) saves.persist()
            sound.collect(evt.value);break
          case 'focusedCollapse': sound.focusedCollapse();break
          case 'anomalyStart': if(evt.anomaly)hud.notify('anomaly',anomalies[evt.anomaly]);observationChanged=true;break
        }
      }
      if (observationChanged && !practice) {
        recordObservations(save,sim.observations)
        save.bestCombo=Math.max(save.bestCombo,sim.maxCombo)
        updateArchive()
      }
      if (sim.charging) sound.updateCharge(sim.effectiveCaptured,sim.chargeTime)
      renderer.play(sim,visualTime)
      hud.tick(sim,save,practice==='focus-exposure'?focusHud(sim):'')
      if(sim.phase==='done')finishRun(sim)
    } else if (phase==='ending') {
      const exposure=save.endingExposure!
      if (exposure.stage==='shutter') {
        shutterLight=Math.min(1,Math.max(0,shutterLight + dt*(shutterHeld?1:-4)))
        if (shutterHeld) sound.updateCharge(0,shutterLight*4)
        renderer.endgame(0,reduceExposure.matches?0:visualTime,shutterLight)
      }
      else {
        const previous=exposure.elapsed
        exposure.elapsed=Math.min(4,previous+dt)
        renderer.endgame(reduceExposure.matches?1:exposure.elapsed/4,reduceExposure.matches?0:visualTime,shutterLight*Math.max(0,1-exposure.elapsed*3))
        if (exposure.elapsed>=4) finishExposure()
        else if (Math.floor(exposure.elapsed)>Math.floor(previous)) saves.persist()
      }
    } else if(phase==='title') renderer.title(visualTime)
    else if(phase==='tree'){betweenRuns+=dt}
    else if(phase==='summary'){if(!practice)betweenRuns+=dt;if(sim)renderer.play(sim,visualTime)}
    else renderer.endgame(1,visualTime)
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

