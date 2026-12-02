import type { Levels, PlayerStats, SaveData, SkillBranch, SkillNodeDef } from './types'
import { LORE } from './lore'

export const volatileChance = (level: number) => level > 0 ? .07 + .025 * level : 0
export const goldChance = (level: number) => level > 0 ? .07 + .026 * level : 0
export const cometTiers = [Infinity, 17, 12, 8].map((period, level) => {
  // The core roll is 1 + floor(uniform[0, 2.05) + bias), capped at three.
  const bias = Math.max(0, level - 1) * .45
  const oneCore = (1 - bias) / 2.05
  const upToTwo = (2 - bias) / 2.05
  return { period, oneCore, upToTwo }
})
const chanceText = (chance: number) => (chance * 100).toFixed(1) + '%'
function cometEffect(level: number) {
  const { period, oneCore, upToTwo } = cometTiers[level]
  const rates = [oneCore, upToTwo - oneCore, 1 - upToTwo].map(chanceText)
  return '每 ' + period + ' 秒出现彗星，提前 0.65 秒预警。击碎获 38 星尘，掉落 1 / 2 / 3 枚暗核的概率分别约为 ' + rates.join(' / ') + '。'
}

const saw = [0, 8, 14, 22, 32, 46]
const blades = [0, 4, 7, 10, 14]
const jumps = [0, 2, 4, 6, 9]
const echo = [0, .6, .85, 1.15]
const overload = [0, .25, .45, .7]
const drones = [0, 1, 2, 3, 5, 7]
const autoNova = [0, 14, 11, 8]
const well = [0, 2, 2.8, 3.6]
const feast = [0, .35, .6, .9]
const fever = [1, 1.5, 1.8, 2.2]
const dark = [0, .15, .28, .45]

function node(
  branch: SkillBranch, id: string, name: string, english: string, parents: string[],
  x: number, y: number, maxLevel: number, baseDust: number, factor: number,
  effect: SkillNodeDef['effect'], baseCores = 0,
): SkillNodeDef {
  return { branch, id, name, english, flavor: LORE.flavors[id], parents, x, y, maxLevel, baseDust, factor, effect, baseCores }
}
const pct = (n: number) => Math.round(n * 100) + '%'
export const SKILLS: SkillNodeDef[] = [
  node('core', 'core_wake', '奇点唤醒', 'Core awakening', [], 0, 0, 5, 15, 1.6,
    () => '坍缩基础伤害 +6，捕获半径 +12 px。'),

  node('gravity', 'grav_horizon', '视界扩张', 'Event horizon', ['core_wake'], 0, -144, 5, 20, 1.65,
    () => '捕获半径 +18 px，引力牵引强度 +22%。'),
  node('gravity', 'grav_vortex', '涡旋加速', 'Vortex drive', ['grav_horizon'], -106, -278, 4, 35, 1.7,
    () => '轨道切向转速 +25%，连击公式的捕获系数 +0.03。'),
  node('gravity', 'grav_well_mult', '坍缩增幅', 'Amplifier', ['grav_horizon'], 106, -278, 5, 45, 1.75,
    () => '坍缩连击总倍率加成 +18%。'),
  node('gravity', 'grav_auto_nova', '临界自爆', 'Critical mass', ['grav_vortex'], -106, -406, 3, 140, 2.1,
    n => '吸积到 ' + autoNova[n] + ' 颗星骸时自动坍缩，随后继续蓄力。'),
  node('gravity', 'grav_aftershock', '余震残洞', 'Aftershock', ['grav_well_mult'], 106, -406, 3, 220, 2,
    n => '坍缩位置生成持续 ' + well[n].toFixed(1) + ' 秒的残洞，牵引并绞杀附近星骸。', 1),
  node('gravity', 'grav_binary', '双星伴生奇点', 'Binary system', ['grav_auto_nova', 'grav_aftershock'], 0, -542, 2, 900, 2.5,
    n => '部署 ' + n + ' 颗伴生奇点，绕主奇点吸积并同步释放坍缩。', 3),

  node('weapon', 'wpn_saw', '等离子切割环', 'Plasma cutter', ['core_wake'], 192, 0, 5, 25, 1.65,
    n => '蓄力时持续切割吸积盘内星骸，每秒造成 ' + saw[n] + ' 伤害。'),
  node('weapon', 'wpn_shrapnel', '高能碎裂弹幕', 'Shard volley', ['wpn_saw'], 346, -84, 4, 55, 1.75,
    n => '每次坍缩向外围射出 ' + blades[n] + ' 道穿透光刃。'),
  node('weapon', 'wpn_lightning', '引力闪电链', 'Arc lattice', ['wpn_saw'], 346, 84, 4, 95, 1.85,
    n => '星骸受击或坍缩时电弧最多跳跃 ' + jumps[n] + ' 次。'),
  node('weapon', 'wpn_double_ring', '双生冲击波', 'Resonance', ['wpn_shrapnel'], 508, -84, 3, 260, 2.1,
    n => '坍缩 0.22 秒后释放扩大冲击波，造成主冲击 ' + pct(echo[n]) + ' 的伤害。', 1),
  node('weapon', 'wpn_arc_overload', '电弧过载', 'Arc overload', ['wpn_lightning'], 508, 84, 3, 320, 2.1,
    n => '电弧以 ' + pct(overload[n]) + ' 概率施加脆弱，产出 ×1.6，并额外跳跃 2 次。', 1),
  node('weapon', 'wpn_supernova', '超新星射线', 'Nova lance', ['wpn_double_ring', 'wpn_arc_overload'], 670, 0, 2, 1100, 2.5,
    n => '捕获至少 8 颗星骸时发射 ' + (4 * n) + ' 束贯穿全场的超新星射线。', 4),

  node('ecology', 'eco_time', '时间膨胀', 'Time dilation', ['core_wake'], 0, 144, 5, 20, 1.6,
    n => '单局时长升至 ' + (20 + n * 4) + ' 秒，星骸刷新速率加成升至 ' + pct(.12 * n) + '。'),
  node('ecology', 'eco_density', '星群富集', 'Star nursery', ['eco_time'], -106, 278, 5, 40, 1.7,
    () => '星骸数量上限与密度 +22%，全局星尘收益 +15%。'),
  node('ecology', 'eco_volatile', '裂变红核解码', 'Fission seed', ['eco_time'], 106, 278, 4, 50, 1.8,
    n => '红核出现率 ' + chanceText(volatileChance(n)) + '。击碎后延迟 75 ms 链爆，半径 ' + (165 * (1 + .25 * (n - 1))).toFixed(1) + ' px，伤害 ' + (45 * (1 + .25 * (n - 1))).toFixed(2) + '。'),
  node('ecology', 'eco_gold', '金辉矿脉', 'Gold vein', ['eco_density'], -106, 407, 4, 80, 1.8,
    n => '金辉巨晶出现率 ' + chanceText(goldChance(n)) + '。掉落 22 基础星尘，分为 ' + (n + 3) + ' 枚金芒拾取球。'),
  node('ecology', 'eco_comet', '暗物质彗星', 'Dark comet', ['eco_volatile', 'eco_gold'], 0, 543, 3, 180, 2,
    cometEffect),
  node('ecology', 'eco_chain_feast', '链爆盛宴', 'Chain feast', ['eco_comet'], 0, 673, 3, 650, 2.2,
    n => '裂变红核爆炸后有 ' + pct(feast[n]) + ' 概率产生不稳定红核残渣，再次引发链爆。', 2),

  node('automation', 'auto_magnet', '量子磁吸', 'Quantum flux', ['core_wake'], -192, 0, 4, 15, 1.65,
    n => '能量球吸附延迟降至 ' + Math.round(340 - 45 * n) + ' ms，飞行速度系数升至 ' + (3.3 + 1.2 * n).toFixed(1) + '。星尘收益加成升至 ' + pct(.12 * n) + '。'),
  node('automation', 'auto_drone', '收割卫星蜂群', 'Orbital swarm', ['auto_magnet'], -340, 0, 5, 70, 1.85,
    n => '部署 ' + drones[n] + ' 架收割卫星，自动追踪并攻击高价值星骸。'),
  node('automation', 'auto_fever', '连击狂热', 'Fever state', ['auto_drone'], -494, 0, 3, 240, 2,
    n => '每击碎 40 颗星骸触发 4 秒狂热，引力、攻速、星尘产出 ×' + fever[n] + '。', 1),
  node('automation', 'auto_dark_amp', '暗能催化', 'Dark catalyst', ['auto_fever'], -650, 0, 3, 750, 2.2,
    n => '每持有 1 枚暗核，全局星尘收益额外 +' + pct(dark[n]) + '。', 2),
  { ...node('automation', 'capstone_big_crunch', '宇宙大坍缩', 'The big crunch', ['grav_binary', 'wpn_supernova', 'eco_chain_feast'], -826, 0, 1, 6000, 1,
    () => '引发宇宙大坍缩，记录本周目纪念碑，解锁无尽超载。', 12), requiredParents: 2 },
]

const byId = new Map(SKILLS.map(def => [def.id, def]))
const levelOf = (levels: Levels, id: string) => {
  const raw = levels[id]
  return Number.isFinite(raw) ? Math.max(0, Math.min(byId.get(id)!.maxLevel, Math.floor(raw))) : 0
}

export function computePlayerStats(levels: Levels): PlayerStats {
  const lv = (id: string) => levelOf(levels, id)
  const core = Math.max(1, lv('core_wake'))
  return {
    captureRadius: 113 + core * 12 + lv('grav_horizon') * 18, collapseDamage: 4 + core * 6,
    gravity: 1 + lv('grav_horizon') * .22, swirl: 1 + lv('grav_vortex') * .25,
    comboCoefficient: .18 + lv('grav_vortex') * .03, comboMultiplier: 1 + lv('grav_well_mult') * .18,
    autoNovaThreshold: autoNova[lv('grav_auto_nova')], aftershockDuration: well[lv('grav_aftershock')],
    binaryCount: lv('grav_binary'), sawDps: saw[lv('wpn_saw')], shrapnelCount: blades[lv('wpn_shrapnel')],
    lightningJumps: jumps[lv('wpn_lightning')], doubleRingRatio: echo[lv('wpn_double_ring')],
    arcOverloadChance: overload[lv('wpn_arc_overload')], supernovaRays: lv('wpn_supernova') * 4,
    duration: 20 + lv('eco_time') * 4, spawnRate: 1 + lv('eco_time') * .12,
    density: 1 + lv('eco_density') * .22, dustMultiplier: (1 + lv('eco_density') * .15) * (1 + lv('auto_magnet') * .12),
    volatileLevel: lv('eco_volatile'), goldLevel: lv('eco_gold'), cometLevel: lv('eco_comet'),
    chainFeastChance: feast[lv('eco_chain_feast')], magnetLevel: lv('auto_magnet'), droneCount: drones[lv('auto_drone')],
    feverMultiplier: fever[lv('auto_fever')], darkAmp: dark[lv('auto_dark_amp')], endless: lv('capstone_big_crunch') > 0,
  }
}

export function getNodeCost(node: SkillNodeDef, currentLevel: number) {
  const scale = node.factor ** Math.max(0, Math.floor(currentLevel))
  return { dust: Math.ceil(node.baseDust * scale), cores: Math.ceil(node.baseCores * scale) }
}
export function isUnlocked(node: SkillNodeDef, levels: Levels): boolean {
  const lit = node.parents.filter(id => levelOf(levels, id) > 0).length
  return lit >= (node.requiredParents ?? node.parents.length)
}
export function getVisibleNodes(levels: Levels) {
  return SKILLS.filter(node => levelOf(levels, node.id) > 0 || !node.parents.length || node.parents.some(id => levelOf(levels, id) > 0))
}
export function purchaseSkill(save: SaveData, id: string): boolean {
  const node = byId.get(id)
  if (!node || !canPurchaseSkill(node, save)) return false
  const level = levelOf(save.levels, id)
  const cost = getNodeCost(node, level)
  save.levels[id] = level + 1
  save.dust -= cost.dust
  save.cores -= cost.cores
  if (id === 'capstone_big_crunch') {
    save.endless = true
    save.endingExposure = {stage:'shutter', elapsed:0}
  }
  return true
}

export function canPurchaseSkill(node: SkillNodeDef, save: SaveData): boolean {
  const level = levelOf(save.levels, node.id)
  const cost = getNodeCost(node, level)
  return level < node.maxLevel && isUnlocked(node, save.levels)
    && save.dust >= cost.dust && save.cores >= cost.cores
}
