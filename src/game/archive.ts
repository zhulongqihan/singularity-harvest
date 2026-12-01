import { LORE } from './lore'
import { SKILLS } from './skills'
import type { RunObservations, SaveData } from './types'

export interface CollectionItem {
  id: string
  title: string
  hint: string
  goal: number
  progress: (save:SaveData) => number
}
export interface ArchiveEntry extends CollectionItem { body: string }
const activeNodes = (s:SaveData) => SKILLS.filter(n=>(s.levels[n.id]||0)>0).length
const hasTop = (s:SaveData) => Number(['grav_binary','wpn_supernova','eco_chain_feast'].some(id=>s.levels[id]>0))
const ended = (s:SaveData) => Number(s.endless)
const runCount = (s:SaveData) => s.runs
const highCombo = (s:SaveData) => s.bestCombo

function entry(id:string,hint:string,goal:number,progress:CollectionItem['progress']):ArchiveEntry {
  return {id,...LORE.entries[id],hint,goal,progress}
}
export const ARCHIVES = [
  entry('first','完成第一次收割',1,runCount),
  entry('combo','达成五倍坍缩',5,highCombo),
  entry('gold','击碎一颗金辉巨晶',1,s=>s.observations.killsByType.gold),
  entry('red','击碎一颗裂变红核',1,s=>s.observations.killsByType.volatile),
  entry('comet','截获一颗暗物质彗星',1,s=>s.observations.killsByType.comet),
  entry('six','点亮六个星图节点',6,activeNodes),
  entry('twelve','点亮十二个星图节点',12,activeNodes),
  entry('eighteen','点亮十八个星图节点',18,activeNodes),
  entry('anomaly','观测一次航次异象',1,s=>Number(s.observations.anomaly!==null)),
  entry('top','点亮引力、武装或生态分支的顶层节点',1,hasTop),
  entry('ending','完成宇宙大坍缩',1,ended),
  entry('endless','完成一趟无尽航次',1,s=>s.overdriveRuns),
]
function medal(id:string,title:string,hint:string,goal:number,progress:CollectionItem['progress']):CollectionItem {
  return {id,title,hint,goal,progress}
}
export const MEDALS = [
  medal('contact','第一张试片','完成一次收割',1,runCount),
  medal('aperture','满光圈','一次坍缩捕获至少十二颗星骸',12,s=>s.observations.maxCaptured),
  medal('perforation','穿孔连片','在同一条红核爆炸链上引爆四颗红核',4,s=>s.observations.maxRedChain),
  medal('intercept','追片人','单航次截获两颗彗星',2,s=>s.observations.killsByType.comet),
  medal('exposure','叠曝光','达成十倍坍缩',10,highCombo),
  medal('atlas','全幅印样','点亮全部二十四个星图节点',24,activeNodes),
  medal('shutter','第零次快门','完成宇宙大坍缩',1,ended),
  medal('orbit','绕行许可','完成无尽第二层，解锁第三层',3,s=>s.endless?s.highestTier:0),
]
export function isEarned(item:CollectionItem,save:SaveData):boolean {
  return save.archiveIds.includes(item.id) || save.medalIds.includes(item.id) || item.progress(save)>=item.goal
}
export function syncArchive(save:SaveData) {
  const entries=ARCHIVES.filter(item=>!save.archiveIds.includes(item.id)&&item.progress(save)>=item.goal).map(item=>item.id)
  const medals=MEDALS.filter(item=>!save.medalIds.includes(item.id)&&item.progress(save)>=item.goal).map(item=>item.id)
  save.archiveIds.push(...entries)
  save.medalIds.push(...medals)
  return {entries,medals}
}
export function markRead(save:SaveData,id:string) {
  if(save.archiveIds.includes(id)&&!save.readArchive.includes(id))save.readArchive.push(id)
}
export function emptyObservations():RunObservations {
  return {killsByType:{cyan:0,gold:0,volatile:0,comet:0},maxCaptured:0,maxRedChain:0,anomaly:null}
}
// Store single-run maxima. Replaying a snapshot at an event boundary or at settlement
// cannot inflate lifetime progress, including the two-comets-in-one-run medal.
export function recordObservations(save:SaveData,run:RunObservations) {
  const best=save.observations
  for(const type of ['cyan','gold','volatile','comet'] as const) {
    best.killsByType[type]=Math.max(best.killsByType[type],run.killsByType[type])
  }
  best.maxCaptured=Math.max(best.maxCaptured,run.maxCaptured)
  best.maxRedChain=Math.max(best.maxRedChain,run.maxRedChain)
  if(run.anomaly)best.anomaly=run.anomaly
}
export function selectTier(save:SaveData,tier:number) {
  if(save.endless&&Number.isFinite(tier))save.selectedTier=Math.max(1,Math.min(Math.floor(tier),save.highestTier))
}
export function finishTier(save:SaveData,tier:number) {
  if(save.endless&&tier===save.highestTier&&tier>=1) {
    save.highestTier=Math.min(Number.MAX_SAFE_INTEGER,tier+1)
    save.selectedTier=save.highestTier
  }
}
