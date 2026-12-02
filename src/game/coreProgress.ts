import { SKILLS, computePlayerStats, getNodeCost, getVisibleNodes, isUnlocked } from './skills'
import type { CoreMilestone, Levels, SaveData, SkillNodeDef } from './types'

export function noteCoreMilestone(save: SaveData, event: CoreMilestone, run: number) {
  if (save.coreMilestones[event] !== undefined || run < 1) return false
  save.coreMilestones[event] = run
  return true
}

// Only point to a node the chart has already revealed and the player can actually research.
export function nextCometNode(levels: Levels) {
  if (levels.eco_comet) return undefined
  const visible = getVisibleNodes(levels)
  for (const id of ['eco_time','eco_density','eco_volatile','eco_gold','eco_comet']) {
    const node = visible.find(n => n.id === id)
    if (node && !levels[id] && isUnlocked(node, levels)) return node
  }
}

export function catalystPreview(save: SaveData, node: SkillNodeDef) {
  const level = save.levels[node.id] || 0
  const {cores} = getNodeCost(node, level)
  if (level >= node.maxLevel || !cores || (!save.levels.auto_dark_amp && node.id !== 'auto_dark_amp')) return ''
  const before = Math.round(save.cores * computePlayerStats(save.levels).darkAmp * 100)
  if (save.cores < cores) return '当前持核星尘加成 +' + before + '%'
  const next = {...save.levels, [node.id]:level+1}
  const balance = save.cores - cores
  const after = Math.round(balance * computePlayerStats(next).darkAmp * 100)
  return '持核 '+save.cores+' → '+balance+' 枚，星尘加成 +'+before+'% → +'+after+'%'
}

export function previouslyEarnedCore(save: SaveData) {
  return save.cores > 0 || SKILLS.some(n => n.baseCores > 0 && save.levels[n.id] > 0)
}

export const flightAdvice: Record<string, string> = {
  core_wake:'把奇点移到高耐久星骸旁，利用扩大的冲击范围一起收割。',
  grav_horizon:'沿星群边缘扫过，让更远的碎片进入同一次坍缩。',
  grav_vortex:'带着吸积盘穿过下一团星骸，再松手兑现倍率。',
  grav_well_mult:'等环中再多一颗星骸，用高倍率收割金晶。',
  grav_auto_nova:'保持按住，穿过密集星群，观察自动坍缩的临界环。',
  grav_aftershock:'在星群入口释放，让余震继续牵引后续碎片。',
  grav_binary:'让伴星掠过主吸积盘外侧的目标，再同时坍缩。',
  wpn_saw:'按住拖过一团青晶。已经切碎的青晶仍计入这次松手。',
  wpn_shrapnel:'在星群中央松手，让光刃向外围继续穿透。',
  wpn_lightning:'从密集处起手，让电弧跳到下一颗星骸。',
  wpn_double_ring:'贴近外圈目标松手，等第二道冲击追上它。',
  wpn_arc_overload:'先用电弧标记高耐久目标，再贴近收割。',
  wpn_supernova:'攒到八颗再松手，让射线贯穿远处星群。',
  eco_time:'多留一次蓄力的时间，等新一批星骸补入。',
  eco_density:'星群会更密，沿两团之间扫过，合成一次大坍缩。',
  eco_volatile:'把红核拖到另一颗红核旁，再触发链爆。',
  eco_gold:'优先卷进金晶，再吸入青晶提高这次收益。',
  eco_comet:'看到边缘紫色预警，迎向彗星来路，贴近连续坍缩。',
  eco_chain_feast:'在密集红核之间引爆，让残渣接续下一次爆炸。',
  auto_magnet:'松手后移向下一团，星尘会自行飞向余额栏。',
  auto_drone:'卫星会追逐高价值星骸，主奇点可以同时收另一团。',
  auto_fever:'观察连续击碎后的狂热窗口，把下一次大坍缩留给星群。',
  auto_dark_amp:'保留一部分暗核带入下一航次，比较相同倍率下的星尘。',
  capstone_big_crunch:'备齐资源后，亲手松开本周目的最后一次快门。'
}
