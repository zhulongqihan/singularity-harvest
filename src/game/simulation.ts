import { CRYSTALS } from './crystals'
import { cometTiers, goldChance, volatileChance } from './skills'
import { SawHarvest, type SawMode } from './sawExperiment'
import type {
  Crystal, CrystalType, Particle, Shockwave, Projectile, LightningArc, Satellite, LootOrb,
  FloatingText, Well, CometWarning, Point, SimEvent, WaveKind, Anomaly, AnomalyKind, RunObservations, PlayerStats, RunSummary
} from './types'

const TAU = Math.PI * 2
const DT = 1 / 60
export const ANOMALY_DURATION = 5.5
export function createAnomaly(kind: AnomalyKind, x: number, y: number): Anomaly {
  return {kind, x, y, radius:130, duration:ANOMALY_DURATION, remaining:ANOMALY_DURATION}
}
const IMPLOSION_TIME = .14


type Detonation = Point & { delay: number; radius: number; damage: number; combo: number; volatile: boolean; chain?: { count: number } }
type Nova = Point & { count: number; focused: boolean; manual: boolean }

export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
export const comboFor = (n: number, stats: PlayerStats) =>
  (1 + stats.comboCoefficient * Math.pow(n, 1.35)) * stats.comboMultiplier

export function overdriveBonuses(tier: number) {
  return { hpMultiplier: 1 + Math.min(100, tier) * .14, dustMultiplier: 1 + tier * .12 }
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const textRank = (kind: FloatingText['kind'], strong: boolean) =>
  kind === 'combo' ? 3 : kind === 'core' ? 2 : Number(strong)
const removeExpired = <T extends { life: number }>(items: T[]) => {
  let count = 0
  for (const item of items) if (item.life > 0) items[count++] = item
  items.length = count
}

/** A run uses logical world units, seconds, and a fixed 60 Hz simulation clock. */
export class Simulation {
  readonly saw: SawHarvest
  x: number
  y: number
  target: Point
  readonly eventHorizonR = 18
  elapsed = 0
  remaining: number
  phase: 'active' | 'settling' | 'done' = 'active'
  charging = false
  chargeTime = 0
  capturedCount = 0
  paused = false
  endedEarly = false
  anomaly: Anomaly | null = null
  readonly observations: RunObservations = {
    killsByType: { cyan: 0, gold: 0, volatile: 0, comet: 0 }, maxRedChain: 0, maxCaptured: 0, anomaly: null
  }
  private anomalyAt = Infinity
  private focusAngle = 0
  chargeSawKills = 0
  collapseCount = 0
  bestFocusedManualCapture = 0
  private collectTarget: Point = { x: 85, y: 46 }
  private roamingGoldTime = Infinity
  lastCombo = 1
  maxCombo = 1
  dust = 0
  cores = 0
  kills = 0
  shake = 0
  hitstop = 0
  implosion = 0
  feverTime = 0
  crystals: Crystal[] = []
  particles: Particle[] = []
  shockwaves: Shockwave[] = []
  projectiles: Projectile[] = []
  arcs: LightningArc[] = []
  satellites: Satellite[] = []
  orbs: LootOrb[] = []
  texts: FloatingText[] = []
  wells: Well[] = []
  binaries: Point[] = []
  warnings: CometWarning[] = []
  private events: SimEvent[] = []
  private detonations: Detonation[] = []
  private nova: Nova | null = null
  private accumulator = 0
  private spawnCredit = 0
  private nextComet = 0
  private settling = 0
  private nextArc = 0
  private serial = 0
  private frame = 0
  private autoCooldown = 0
  private readonly crystalLimit: number
  private readonly tierBonus: ReturnType<typeof overdriveBonuses>

  constructor(readonly stats: PlayerStats, public width: number, public height: number,
    private readonly rng: () => number = Math.random, readonly bankedCores = 0, readonly overdrive = 0, readonly runNumber = 1,
    sawMode:SawMode = 'immediate') {
    this.saw = new SawHarvest(sawMode)
    this.tierBonus = overdriveBonuses(overdrive)
    this.width = width = Math.max(1, width)
    this.height = height = Math.max(1, height)
    this.x = width / 2
    this.y = height / 2
    this.target = { x: this.x, y: this.y }
    this.remaining = stats.duration
    if (runNumber >= 3) this.anomalyAt = stats.duration * (.35 + this.rng() * .1)
    this.crystalLimit = Math.min(180, Math.round((30 + 4 * Math.min(overdrive, 38)) * stats.density))
    this.nextComet = this.cometPeriod() - 0.65
    if (runNumber >= 2 && !stats.goldLevel) this.roamingGoldTime = 8 + this.rng() * 6
    for (let i = 0; i < this.crystalLimit; i++) {
      // Seed a small, immediately readable first orbit around the entry point.
      if (i < 5) {
        const a = TAU * (i + this.rng() * 0.4) / 5
        const r = 55 + this.rng() * 45
        this.spawnCrystal(this.pickType(), this.x + Math.cos(a) * r, this.y + Math.sin(a) * r)
      } else this.spawnCrystal()
    }
    for (let i = 0; i < stats.droneCount; i++) this.satellites.push({
      x: this.x, y: this.y, angle: i * TAU / stats.droneCount, cooldown: i * 0.12
    })
    this.updateBinaries()
    this.capturedCount = this.countCaptured()
  }

  resize(width: number, height: number) {
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return
    if (width === this.width && height === this.height) return
    const sx = width / this.width, sy = height / this.height
    const points: Point[] = [this, this.target, this.collectTarget, ...this.crystals, ...this.orbs, ...this.satellites, ...this.wells,
      ...this.projectiles, ...this.detonations, ...this.warnings, ...this.shockwaves, ...this.particles, ...this.texts]
    if (this.nova) points.push(this.nova)
    if (this.anomaly) points.push(this.anomaly)
    for (const arc of this.arcs) points.push(arc.from, arc.to)
    for (const p of points) { p.x *= sx; p.y *= sy }
    for (const c of this.crystals) {
      for (const p of c.trail) { p.x *= sx; p.y *= sy }
      // Comets cross a fraction of the field per second, including after rotation.
      if (c.type === 'comet') { c.vx *= sx; c.vy *= sy }
    }
    for (const warning of this.warnings) { warning.vx *= sx; warning.vy *= sy }
    this.width = width; this.height = height
    this.updateBinaries()
    this.capturedCount = this.countCaptured()
  }
  get effectiveCaptured() { return this.nova?.count ?? this.capturedCount + this.chargeSawKills }
  get inFocus() {
    return this.anomaly?.kind === 'focus' && distance(this.anomaly, this) <= this.anomaly.radius
  }
  get projectedCombo() {
    return comboFor(this.effectiveCaptured, this.stats) * ((this.nova?.focused ?? this.inFocus) ? 1.5 : 1)
  }
  get implosionProgress() { return this.nova ? 1 - this.implosion / IMPLOSION_TIME : 0 }
  get implosionOrigin(): Readonly<Point> | null { return this.nova }
  setCollectTarget(x: number, y: number) {
    if (Number.isFinite(x) && Number.isFinite(y)) this.collectTarget = { x, y }
  }
  setPointer(x: number, y: number) {
    if (this.paused || this.phase !== 'active') return
    this.target = { x: clamp(x, 0, this.width), y: clamp(y, 0, this.height) }
  }
  setCharging(on: boolean) {
    if (this.paused || this.phase !== 'active' || this.charging === on) return
    this.charging = on
    this.signal(on ? 'charge' : 'release', this.chargeTime)
    if (on) this.chargeTime = 0
    else { this.collapse(); this.chargeTime = 0 }
  }
  cancelCharge() {
    if (!this.charging) return
    this.charging = false
    this.chargeTime = 0
    this.chargeSawKills = 0
    this.signal('release')
  }
  collapse(manual = true) {
    if (this.paused || this.nova || this.phase !== 'active') return
    const n = this.countCaptured() + this.chargeSawKills
    this.nova = { x: this.x, y: this.y, count: n, focused: this.inFocus, manual }
    this.implosion = IMPLOSION_TIME
    this.signal('anticipation', this.projectedCombo)
  }
  pause() {
    if (this.paused || this.phase === 'done') return
    this.paused = true
    this.accumulator = 0
    this.target = { x: this.x, y: this.y }
    this.charging = false
    this.chargeTime = 0
    this.chargeSawKills = 0
    this.nova = null
    this.implosion = 0
    this.signal('release')
  }
  resume() { this.paused = false }
  endEarly() {
    if (this.phase === 'done') return
    this.pause()
    this.endedEarly = true
    this.paused = false
    for (const orb of this.orbs) this.credit(orb)
    this.orbs.length = 0
    this.phase = 'done'
    this.signal('end')
  }
  drainEvents() { return this.events.splice(0) }
  summary(): RunSummary {
    return { dust: this.dust, cores: this.cores, kills: this.kills, maxCombo: this.maxCombo, duration: this.elapsed }
  }
  private signal(type: SimEvent['type'], value = 1) { this.events.push({ type, value }) }
  private pickType(): CrystalType {
    const roll = this.rng()
    const weight = this.anomaly?.kind === 'leak' ? 2 : 1
    const red = volatileChance(this.stats.volatileLevel) * weight
    if (roll < red) return 'volatile'
    const gold = this.stats.goldLevel ? goldChance(this.stats.goldLevel) : (this.runNumber >= 2 ? .035 : 0)
    if (roll < red + gold * weight) return 'gold'
    return 'cyan'
  }
  spawnCrystal(type: CrystalType = this.pickType(), x = this.rng() * this.width, y = this.rng() * this.height): Crystal | undefined {
    if (this.crystals.length >= 180) return
    const rule = CRYSTALS[type], speed = 4 + this.rng() * 12, angle = this.rng() * TAU
    const hp = rule.hp * this.tierBonus.hpMultiplier
    const crystal = { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, type, hp, maxHp: hp,
      id: ++this.serial, radius: rule.radius * (0.88 + this.rng() * 0.36), angle, spin: this.rng() - 0.5,
      flash: 0, vulnerable: false, trail: [] }
    this.crystals.push(crystal)
    return crystal
  }
  update(dt: number) {
    if (this.paused || this.phase === 'done' || !Number.isFinite(dt)) return
    this.accumulator += Math.min(0.05, Math.max(0, dt))
    while (this.accumulator >= DT - 1e-10) {
      this.accumulator -= DT
      this.step()
    }
  }
  private step() {
    if (this.phase === 'done') return
    if (this.phase === 'settling') {
      this.settling -= DT
      const slowDt = DT * 0.22
      for (const crystal of this.crystals) {
        crystal.x += crystal.vx * slowDt
        crystal.y += crystal.vy * slowDt
        crystal.angle += crystal.spin * slowDt
      }
      this.animate(slowDt)
      this.collect(DT, true)
      if (this.settling <= 1e-8) {
        for (const orb of this.orbs) this.credit(orb)
        this.orbs.length = 0
        this.phase = 'done'; this.signal('end')
      }
      return
    }
    this.frame++
    this.elapsed = Math.min(this.stats.duration, this.elapsed + DT)
    this.remaining = Math.max(0, this.stats.duration - this.elapsed)
    this.tickAnomaly()
    this.animate(DT)
    this.collect(DT, false)
    if (this.hitstop > 0) this.hitstop -= DT
    else this.advance()
    if (this.remaining <= 1e-7) {
      if (this.nova) {
        this.burst(this.nova)
        this.crystals = this.crystals.filter(c => c.hp > 0)
      }
      this.phase = 'settling'; this.settling = 0.45; this.charging = false
      this.signal('release')
    }
  }
  private tickAnomaly() {
    if (!this.anomaly) {
      if (this.elapsed + 1e-8 < this.anomalyAt) return
      this.anomalyAt = Infinity
      const possible: AnomalyKind[] = ['rewind', 'focus']
      if (this.stats.goldLevel || this.stats.volatileLevel) possible.push('leak')
      const kind = possible[Math.floor(this.rng() * possible.length)]
      this.anomaly = createAnomaly(kind, this.width / 2, this.height / 2)
      if (kind === 'focus') this.focusAngle = this.rng() * TAU
      this.observations.anomaly = kind
      this.events.push({ type: 'anomalyStart', anomaly: kind, value: ANOMALY_DURATION })
    } else {
      this.anomaly.remaining -= DT
      if (this.anomaly.remaining <= 1e-8) {
        this.events.push({ type: 'anomalyEnd', anomaly: this.anomaly.kind, value: 0 })
        this.anomaly = null
        return
      }
    }
    if (this.anomaly.kind === 'focus') {
      const phase = this.focusAngle + (this.anomaly.duration - this.anomaly.remaining) * .37
      this.anomaly.x = this.width * (.5 + .16 * Math.cos(phase))
      this.anomaly.y = this.height * (.5 + .17 * Math.sin(phase))
    }
  }
  private advance() {
    this.x += (this.target.x - this.x) * 0.26
    this.y += (this.target.y - this.y) * 0.26
    this.feverTime = Math.max(0, this.feverTime - DT)
    this.autoCooldown = Math.max(0, this.autoCooldown - DT)
    this.nextArc -= DT
    this.updateBinaries()
    if (this.charging) this.chargeTime += DT
    this.applySecondary()
    this.moveCrystals()
    if (this.nova) {
      this.implosion -= DT
      if (this.implosion <= 1e-8) this.burst(this.nova)
    } else if (this.charging && this.stats.autoNovaThreshold && this.effectiveCaptured >= this.stats.autoNovaThreshold && this.autoCooldown <= 0) {
      this.collapse(false)
    }
    this.moveProjectiles()
    this.flySatellites()
    this.crystals = this.crystals.filter(c => c.hp > 0)
    this.replenish()
    this.capturedCount = this.countCaptured()
  }
  private updateBinaries() {
    this.binaries.length = 0
    for (let i = 0; i < this.stats.binaryCount; i++) {
      const a = this.elapsed * 1.75 + i * Math.PI, r = this.stats.captureRadius * 0.66
      this.binaries.push({ x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r })
    }
  }
  private countCaptured() {
    const radius2 = this.stats.captureRadius ** 2
    let count = 0
    for (const c of this.crystals) {
      const dx = this.x - c.x, dy = this.y - c.y
      if (c.hp > 0 && dx * dx + dy * dy <= radius2) count++
    }
    return count
  }
  private pull(c: Crystal, center: Point, radius: number, strength: number, orbit: number) {
    const dx = c.x - center.x, dy = c.y - center.y
    const dist = Math.max(0.01, Math.hypot(dx, dy))
    if (dist > radius) return
    const nx = dx / dist, ny = dy / dist
    const radial = c.vx * nx + c.vy * ny
    const tangential = -c.vx * ny + c.vy * nx
    const speed = Math.min(dist / orbit, 1) * 124 * this.stats.swirl
    // Soften the centripetal term inside the horizon. A near miss between moving
    // wells must not convert their relative tangential velocity into an impulse
    // that grows quadratically on every integration step.
    const centripetal = Math.min(6000, tangential * tangential / Math.max(orbit * 0.3, dist))
    const inward = ((dist - orbit) * 24 + radial * 8) * strength + centripetal
    const swirl = (speed - tangential) * 5 * strength
    c.vx += (-nx * inward - ny * swirl) * DT
    c.vy += (-ny * inward + nx * swirl) * DT
  }
  private moveCrystals() {
    const radius = this.stats.captureRadius
    this.capturedCount = this.countCaptured()
    for (const c of this.crystals) {
      if (c.hp <= 0) continue
      const d = distance(this, c)
      const captured = d <= radius
      if (this.charging || this.nova) {
        const horizon = this.nova ? 7 : this.eventHorizonR + 16 + (c.id % 5) * 6
        const range = this.feverTime ? this.width + this.height : radius
        this.pull(c, this.nova ?? this, range, this.stats.gravity * this.fever() * (this.nova ? 3.8 : 1), horizon)
        for (const b of this.binaries) this.pull(c, b, radius * 0.46, this.stats.gravity * 0.65, 22)
        if (this.charging && !this.nova && captured && this.stats.sawDps) {
          const combo = comboFor(this.effectiveCaptured, this.stats)
          this.hit(c, this.stats.sawDps * DT * this.fever(), combo, undefined, 'saw')
          if (c.hp <= 0) this.chargeSawKills++
          if (this.stats.lightningJumps && this.nextArc <= 0) this.lightning(c, 1)
        }
      }
      for (const w of this.wells) {
        if (distance(w, c) < radius * 0.60) {
          this.pull(c, w, radius * 0.60, 1.4, 13)
          this.hit(c, this.stats.collapseDamage * DT, 1)
        }
      }
      if (this.anomaly?.kind === 'rewind' && c.type !== 'comet') {
        const dx = this.width / 2 - c.x, dy = this.height / 2 - c.y
        const dist = Math.hypot(dx, dy)
        if (dist > Math.min(this.width, this.height) * .3) {
          c.vx += 62 * DT * dx / dist
          c.vy += 62 * DT * dy / dist
        }
      }
      const trace = c.type === 'comet' || ((this.charging || this.implosion > 0) && captured)
      if (this.frame % 2 === 0) {
        if (trace) c.trail.push({ x: c.x, y: c.y })
        if (!trace || c.trail.length > 9) c.trail.shift()
      }
      if (c.type !== 'comet') {
        c.vx *= trace ? 0.997 : 0.988
        c.vy *= trace ? 0.997 : 0.988
        if (!trace) { c.vx += Math.cos(c.angle) * 0.055; c.vy += Math.sin(c.angle) * 0.055 }
      }
      const speed = Math.hypot(c.vx, c.vy)
      if (speed > 2400) {
        c.vx *= 2400 / speed
        c.vy *= 2400 / speed
      }
      c.x += c.vx * DT; c.y += c.vy * DT
      c.angle += c.spin * DT + (trace ? 2 * DT : 0)
      c.flash = Math.max(0, c.flash - DT)
      if (c.type === 'comet') {
        if (c.x < -45 || c.x > this.width + 45 || c.y < -45 || c.y > this.height + 45) c.hp = 0
      } else {
        if ((c.x < c.radius && c.vx < 0) || (c.x > this.width - c.radius && c.vx > 0)) c.vx *= -0.8
        if ((c.y < c.radius && c.vy < 0) || (c.y > this.height - c.radius && c.vy > 0)) c.vy *= -0.8
        c.x = clamp(c.x, c.radius, this.width - c.radius); c.y = clamp(c.y, c.radius, this.height - c.radius)
      }
    }
  }
  private burst(n: Nova) {
    const bonus=this.saw.land(n.count)
    if (bonus>0) {
      this.dust+=bonus
      this.signal('collect',bonus)
      this.floatText(n,'dust',bonus,.72,-8)
    }
    this.nova = null; this.implosion = 0; this.autoCooldown = 0.24
    this.chargeSawKills = 0; this.collapseCount++
    const radius = this.stats.captureRadius * (1.22 + Math.min(n.count, 30) * 0.032)
    const damage = this.stats.collapseDamage * (1 + n.count * 0.12)
    const combo = comboFor(n.count, this.stats) * (n.focused ? 1.5 : 1)
    this.lastCombo = combo; this.maxCombo = Math.max(this.maxCombo, combo)
    this.observations.maxCaptured = Math.max(this.observations.maxCaptured, n.count)
    this.events.push({type:'collapse', value:n.count, manual:n.manual})
    this.floatText(n, 'combo', combo, .65, -44)
    this.shake = Math.min(12, 2.2 + n.count * 0.55)
    if (n.count >= 5) this.hitstop = Math.min(0.042, 0.025 + (n.count - 5) * 0.002)
    if (n.focused) {
      if (n.manual) this.bestFocusedManualCapture = Math.max(this.bestFocusedManualCapture, n.count)
      this.signal('focusedCollapse', combo)
    }
    this.wave(n, radius, '#FFBE4F', n.focused ? 'focused' : 'collapse')
    if (this.stats.lightningJumps) this.lightning(n, combo)
    if (this.stats.supernovaRays && n.count >= 8) this.rays(n, combo)
    this.area(n, radius, damage, combo)
    for (const b of this.binaries) { this.wave(b, radius * 0.5, '#38E8FF', 'binary'); this.area(b, radius * 0.5, damage * 0.65, combo) }
    if (this.stats.doubleRingRatio) this.detonations.push({ ...n, radius: radius * 1.25, damage: damage * this.stats.doubleRingRatio, combo, delay: 0.22, volatile: false })
    if (this.stats.aftershockDuration) {
      if (this.wells.length >= 20) this.wells.shift()
      this.wells.push({ ...n, life: this.stats.aftershockDuration, maxLife: this.stats.aftershockDuration })
    }
    for (let i = 0; i < this.stats.shrapnelCount && this.projectiles.length < 120; i++) {
      const a = this.elapsed + i * TAU / this.stats.shrapnelCount
      this.projectiles.push({ x: n.x, y: n.y, vx: Math.cos(a) * 590, vy: Math.sin(a) * 590, life: 0.95, hit: new Set() })
    }
  }
  private rays(origin: Point, combo: number) {
    for (let i = 0; i < this.stats.supernovaRays; i++) {
      const angle = this.elapsed * 1.35 + i * TAU / this.stats.supernovaRays
      const ux = Math.cos(angle), uy = Math.sin(angle), len = this.width + this.height
      const beam = this.arc(origin, { x: origin.x + ux * len, y: origin.y + uy * len }, combo)
      this.sweepBeam(beam, 0)
    }
  }
  private sweepBeam(beam: LightningArc, dt: number) {
    const { from, to } = beam
    const start = Math.atan2(to.y - from.y, to.x - from.x)
    const end = start + 1.25 * Math.min(dt, beam.life)
    const ux = Math.cos(start), uy = Math.sin(start)
    const vx = Math.cos(end), vy = Math.sin(end)
    const length = this.width + this.height
    to.x = from.x + vx * length
    to.y = from.y + vy * length
    if (this.phase !== 'active') return
    for (const c of this.crystals) {
      if (c.hp <= 0) continue
      const dx = c.x - from.x, dy = c.y - from.y, thickness = 13 + c.radius
      // Signed distances to both rays include their swept sector and beam width.
      if (dx * ux + dy * uy >= 0 && ux * dy - uy * dx >= -thickness && vx * dy - vy * dx <= thickness) {
        this.hit(c, c.maxHp, beam.beamCombo)
      }
    }
  }
  private area(p: Point, radius: number, damage: number, combo: number, chain?: Detonation['chain']) {
    for (const c of this.crystals) if (distance(c, p) <= radius) this.hit(c, damage, combo, chain)
  }
  private fever() { return this.feverTime > 0 ? this.stats.feverMultiplier : 1 }
  private hit(c: Crystal, amount: number, combo: number, chain?: Detonation['chain'], source?: 'saw') {
    if (c.hp <= 0) return
    c.hp -= amount; c.flash = 0.07
    if (c.hp > 0) return
    this.kills++
    this.observations.killsByType[c.type]++
    if (distance(this, c) <= this.stats.captureRadius) this.capturedCount = Math.max(0, this.capturedCount - 1)
    const rule = CRYSTALS[c.type]
    const multiplier = this.stats.dustMultiplier * this.fever() * (1 + (this.bankedCores + this.cores) * this.stats.darkAmp)
    const fullDust = Math.max(1, Math.round(rule.dust * combo * multiplier * (c.vulnerable ? 1.6 : 1) * this.tierBonus.dustMultiplier))
    const dust = source==='saw' ? this.saw.cut(fullDust,
      Math.max(1,Math.round(rule.dust * multiplier * (c.vulnerable ? 1.6 : 1) * this.tierBonus.dustMultiplier))) : fullDust
    let cores = 0
    if (c.type === 'comet') {
      const { oneCore, upToTwo } = cometTiers[this.stats.cometLevel]
      const roll = this.rng()
      cores = 1 + Number(roll >= oneCore) + Number(roll >= upToTwo)
    }
    this.scatter(c, dust, cores)
    const strong = c.type !== 'cyan' || combo >= 1.8
    this.floatText(c, 'dust', dust, .72, -8, strong)
    this.signal('shatter', this.kills)
    if (c.type === 'comet') {
      this.signal('comet', cores)
      this.shake = Math.max(this.shake, 10)
      this.floatText(c, 'core', cores, .95, -28)
    }
    if (c.type === 'volatile') {
      chain ??= { count: 0 }
      chain.count++
      this.observations.maxRedChain = Math.max(this.observations.maxRedChain, chain.count)
      const power = 1 + (this.stats.volatileLevel - 1) * 0.25
      this.detonations.push({ x: c.x, y: c.y, radius: 165 * power, damage: 45 * power, combo, delay: 0.075, volatile: true, chain })
    }
    if (this.kills % 40 === 0 && this.stats.feverMultiplier > 1) this.feverTime = 4
  }
  private floatText(origin: Point, kind: FloatingText['kind'], value: number, life: number, offset: number, strong = true) {
    let label = kind === 'dust' ? this.texts.find(t => t.kind === kind && t.frame === this.frame &&
      Math.hypot(t.x - origin.x, t.y - origin.y - offset) <= 54) : undefined
    if (label) {
      label.value += value; label.strong ||= strong
    } else {
      if (!strong && this.texts.length >= 10) return
      if (this.texts.length >= 16) {
        let lowest = 0
        for (let i = 1; i < this.texts.length; i++) {
          if (textRank(this.texts[i].kind, this.texts[i].strong) < textRank(this.texts[lowest].kind, this.texts[lowest].strong)) lowest = i
        }
        if (textRank(kind, strong) < textRank(this.texts[lowest].kind, this.texts[lowest].strong)) return
        this.texts.splice(lowest, 1)
      }
      label = { x: origin.x, y: origin.y + offset, kind, value, life, maxLife: life,
        frame: this.frame, color: '', text: '', strong }
      this.texts.push(label)
    }
    if (kind === 'combo') {
      label.text = '×' + value.toFixed(1); label.color = '#FFBE4F'
    } else if (kind === 'core') {
      label.text = '+' + value + ' 暗核'; label.color = '#DFA5FF'
    } else {
      label.text = '+' + label.value
      label.color = label.strong ? (label.value >= 100 ? '#FFF1C0' : '#FFD15C') : '#95DCE7'
    }
  }
  private scatter(c: Crystal, dust: number, cores: number) {
    const color = CRYSTALS[c.type].color
    const count = c.type === 'gold' ? 3 + this.stats.goldLevel : c.type === 'comet' ? 3 : 1
    for (let i = 0; i < count; i++) {
      const a = this.rng() * TAU, speed = 45 + this.rng() * 90
      const share = Math.floor(dust / count) + Number(i < dust % count)
      if (this.orbs.length >= 140) {
        const last = this.orbs[this.orbs.length - 1]
        last.dust += share; last.cores += i === 0 ? cores : 0
      } else this.orbs.push({ x: c.x, y: c.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        dust: share, cores: i === 0 ? cores : 0, age: 0, color })
    }
    for (let i = 0; i < 9 && this.particles.length < 450; i++) {
      const a = this.rng() * TAU, v = 20 + this.rng() * 160, life = 0.3 + this.rng() * 0.6
      this.particles.push({ x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, angle: a,
        size: 1.3 + this.rng() * 3.5, life, maxLife: life, color })
    }
  }
  private credit(orb: LootOrb) { this.dust += orb.dust; this.cores += orb.cores; this.signal('collect', orb.dust) }
  private collect(dt: number, force: boolean) {
    let kept = 0
    for (const o of this.orbs) {
      o.age += dt
      const dx = this.collectTarget.x - o.x, dy = this.collectTarget.y - o.y, dist = Math.hypot(dx, dy)
      if (force || o.age > Math.max(0.11, 0.34 - this.stats.magnetLevel * 0.045)) {
        const speed = (force ? 13 : 3.3 + this.stats.magnetLevel * 1.2) * (1 + Math.min(1.1, o.age * 0.6))
        const m = Math.min(0.8, speed * dt), bend = force ? 0 : Math.exp(-o.age * 2) * 0.32
        o.x += (dx - dy * bend) * m; o.y += (dy + dx * bend) * m
      } else {
        o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= 0.93; o.vy *= 0.93
      }
      if (dist < 9 || o.age > 3) this.credit(o)
      else this.orbs[kept++] = o
    }
    this.orbs.length = kept
  }
  private wave(p: Point, maxRadius: number, color: string, kind: WaveKind) {
    if (this.shockwaves.length >= 35) this.shockwaves.shift()
    const life = kind === 'volatile' ? 0.62 : 0.55
    this.shockwaves.push({ x: p.x, y: p.y, life, maxLife: life, radius: 2, maxRadius, color, kind })
  }
  private arc(a: Point, b: Point, beamCombo = 0, color = '#38E8FF') {
    if (this.arcs.length >= 40) this.arcs.shift()
    const beam = beamCombo > 0
    const life = beam ? 0.24 : 0.14
    const arc = { from: { x: a.x, y: a.y }, to: { x: b.x, y: b.y }, life, maxLife: life, color, beam, beamCombo }
    this.arcs.push(arc)
    return arc
  }
  private lightning(origin: Point, combo: number) {
    let from = origin, jumps = this.stats.lightningJumps
    const visited = new Set<Crystal>()
    if ('hp' in origin) visited.add(origin as Crystal)
    let overloaded = false
    for (let i = 0; i < jumps; i++) {
      let nearest: Crystal | undefined, range = this.stats.captureRadius * 1.32
      for (const c of this.crystals) {
        if (c.hp <= 0 || visited.has(c)) continue
        const d = distance(c, from)
        if (d <= range) { nearest = c; range = d }
      }
      if (!nearest) break
      visited.add(nearest); this.arc(from, nearest)
      if (this.stats.arcOverloadChance && this.rng() < this.stats.arcOverloadChance) {
        nearest.vulnerable = true
        if (!overloaded) { jumps += 2; overloaded = true }
      }
      this.hit(nearest, this.stats.collapseDamage * 0.62, combo)
      from = nearest
    }
    this.nextArc = 0.54 / this.fever()
  }
  private applySecondary() {
    const ready: Detonation[] = []
    this.detonations = this.detonations.filter(b => {
      b.delay -= DT
      if (b.delay > 1e-8) return true
      ready.push(b); return false
    })
    for (const b of ready) {
      this.wave(b, b.radius, b.volatile ? '#FF4668' : '#FFD15C', b.volatile ? 'volatile' : 'echo')
      this.area(b, b.radius, b.damage, b.combo, b.chain)
      if (b.volatile && this.stats.chainFeastChance && this.rng() < this.stats.chainFeastChance) {
        const a = this.rng() * TAU
        const x = clamp(b.x + Math.cos(a) * 55, 12, this.width - 12)
        const y = clamp(b.y + Math.sin(a) * 55, 12, this.height - 12)
        const shard = this.spawnCrystal('volatile', x, y)
        if (shard) shard.hp *= 0.35
      }
    }
  }
  private moveProjectiles() {
    for (const p of this.projectiles) {
      p.life -= DT; p.x += p.vx * DT; p.y += p.vy * DT
      for (const c of this.crystals) if (c.hp > 0 && !p.hit.has(c.id) && distance(p, c) < c.radius + 9) {
        p.hit.add(c.id); this.hit(c, this.stats.collapseDamage, 1)
      }
    }
    removeExpired(this.projectiles)
  }
  private flySatellites() {
    for (const s of this.satellites) {
      s.angle += DT * 1.4; s.cooldown -= DT
      let best: Crystal | undefined, score = -Infinity
      for (const c of this.crystals) if (c.hp > 0) {
        const v = (c.type === 'comet' ? 1500 : CRYSTALS[c.type].dust * 18) - distance(c, s)
        if (v > score) { score = v; best = c }
      }
      const target = best ?? this
      const dx = target.x + Math.cos(s.angle) * 20 - s.x, dy = target.y + Math.sin(s.angle) * 20 - s.y
      const factor = Math.min(1, 245 * DT / Math.max(1, Math.hypot(dx, dy)))
      s.x += dx * factor; s.y += dy * factor
      if (best && distance(s, best) < 110 && s.cooldown <= 0) {
        this.arc(s, best, 0, '#FFBE4F')
        this.hit(best, this.stats.collapseDamage * 0.72 * (distance(s, best) < 30 ? 1.5 : 1), 1)
        s.cooldown = 0.72 / this.fever()
      }
    }
  }
  private cometPeriod() { return cometTiers[this.stats.cometLevel].period }
  private replenish() {
    this.spawnCredit += DT * 1.10 * (this.anomaly?.kind === 'rewind' ? 2 : 1) * this.stats.spawnRate * this.stats.density * (1 + Math.min(4, this.overdrive * 0.10))
    if (this.crystals.length >= this.crystalLimit) this.spawnCredit = Math.min(1, this.spawnCredit)
    while (this.spawnCredit >= 1 && this.crystals.length < this.crystalLimit) { this.spawnCredit--; this.spawnCrystal() }
    if (this.elapsed >= this.roamingGoldTime) {
      this.roamingGoldTime = Infinity
      if (this.crystals.length >= 180) {
        const common = this.crystals.findIndex(c => c.type === 'cyan')
        this.crystals.splice(common >= 0 ? common : 0, 1)
      }
      this.spawnCrystal('gold')
    }
    if (this.elapsed >= this.nextComet) {
      const fromLeft = this.rng() < 0.5, fromTop = this.rng() < 0.5
      const y = this.height * (fromTop ? 0.20 : 0.80)
      this.warnings.push({ x: fromLeft ? 18 : this.width - 18, y, vx: (fromLeft ? 1 : -1) * this.width * 0.16,
        vy: (fromTop ? 1 : -1) * this.height * 0.088, life: 0.65 })
      this.nextComet += this.cometPeriod()
    }
    for (const w of this.warnings) {
      w.life -= DT
      if (w.life <= 0) {
        if (this.crystals.length >= 180) this.crystals.splice(this.crystals.findIndex(c => c.type === 'cyan'), 1)
        const c = this.spawnCrystal('comet', w.x, w.y)
        if (c) { c.vx = w.vx; c.vy = w.vy }
      }
    }
    removeExpired(this.warnings)
  }
  private animate(dt: number) {
    this.shake *= Math.exp(-dt * 13)
    for (const p of this.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.angle += dt * 3; p.vx *= 0.97; p.vy *= 0.97 }
    for (const w of this.shockwaves) { w.life -= dt; w.radius = w.maxRadius * (1 - Math.pow(Math.max(0, w.life / w.maxLife), 2.5)) }
    for (const arc of this.arcs) {
      if (arc.beam) this.sweepBeam(arc, dt)
      arc.life -= dt
    }
    for (const w of this.wells) w.life -= dt
    for (const t of this.texts) { t.life -= dt; t.y -= dt * 18 }
    removeExpired(this.particles); removeExpired(this.shockwaves); removeExpired(this.arcs)
    removeExpired(this.wells); removeExpired(this.texts)
  }
}
