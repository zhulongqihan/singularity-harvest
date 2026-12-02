const PENTATONIC = [0, 2, 4, 7, 9]
type AmbientScene = 'title' | 'play' | 'tree' | 'paused'
const roomLevel:Record<AmbientScene,number> = {title:.031,play:.021,tree:.012,paused:0}
const roomCutoff:Record<AmbientScene,number> = {title:530,play:390,tree:79,paused:79}

export class SoundSystem {
  private context?: AudioContext
  private master?: GainNode
  private bus?: DynamicsCompressorNode
  private hum?: {
    oscillators: OscillatorNode[]; envelope: GainNode; overtone: GainNode; filter: BiquadFilterNode
    captured: number; cutoff: number; started: number
  }
  private muted = false
  private volume = .42
  private ambienceEnabled = false
  private ambienceScene: AmbientScene = 'title'
  private ambience?: { gain:GainNode; filter:BiquadFilterNode; level:number; oscillators:OscillatorNode[] }
  private lastShatter = -1
  private lastCollect = -1
  private lastLock = -1
  private chimeIndex = 0

  unlock() {
    if (!this.context) {
      if (typeof AudioContext === 'undefined') return
      const ctx = this.context = new AudioContext()
      this.master = ctx.createGain()
      this.bus = ctx.createDynamicsCompressor()
      this.bus.threshold.value = -17
      this.bus.knee.value = 14
      this.bus.ratio.value = 7
      this.bus.attack.value = .004
      this.bus.release.value = .19
      this.bus.connect(this.master).connect(ctx.destination)
      this.master.gain.value = this.muted ? 0 : this.volume
      this.updateAmbience()
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
  }
  setVolume(v: number) { this.volume = Math.min(1,Math.max(0,v)); this.updateGain() }
  setMuted(m: boolean) { this.muted = m; this.updateGain() }
  private updateGain() {
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, .014)
  }
  setAmbient(enabled:boolean) {
    this.ambienceEnabled=enabled
    this.updateAmbience()
  }
  setAmbientScene(scene:AmbientScene) {
    this.ambienceScene=scene
    if(scene==='paused')this.charge(false)
    this.updateAmbience()
  }
  private updateAmbience() {
    const ctx=this.context, bus=this.bus
    if(!ctx || !bus)return
    const level=this.ambienceEnabled?roomLevel[this.ambienceScene]:0, t=ctx.currentTime
    const previous=this.ambience
    if(previous?.level===level)return
    if(level===0){
      if(!previous)return
      previous.gain.gain.setTargetAtTime(0,t,.06)
      previous.oscillators.forEach(o=>o.stop(t+.4))
      this.ambience=undefined
      return
    }
    if(previous){
      previous.gain.gain.setTargetAtTime(level,t,.4)
      previous.filter.frequency.setTargetAtTime(roomCutoff[this.ambienceScene],t,.46)
      previous.level=level
      return
    }
    const base=ctx.createOscillator(),upper=ctx.createOscillator(),breath=ctx.createOscillator()
    const gain=ctx.createGain(),balance=ctx.createGain(),amplitude=ctx.createGain(),depth=ctx.createGain()
    const filter=ctx.createBiquadFilter()
    filter.type='lowpass';filter.Q.value=.55
    filter.frequency.setValueAtTime(roomCutoff[this.ambienceScene],t)
    // A quiet open fifth with an eight-second breathing cycle. The LFO only
    // modulates gain. It never feeds a subsonic signal to the output bus.
    base.frequency.value=55;upper.type='triangle';upper.frequency.value=82.49;breath.frequency.value=.125
    balance.gain.value=.31;amplitude.gain.value=.68;depth.gain.value=.29
    base.connect(amplitude);upper.connect(balance).connect(amplitude)
    breath.connect(depth).connect(amplitude.gain)
    amplitude.connect(filter).connect(gain).connect(bus)
    gain.gain.setValueAtTime(0,t);gain.gain.setTargetAtTime(level,t,.54)
    const oscillators=[base,upper,breath]
    base.onended=()=>{for(const n of [...oscillators,balance,amplitude,depth,filter,gain])n.disconnect()}
    oscillators.forEach(o=>o.start(t))
    this.ambience={gain,filter,level,oscillators}
  }
  charge(active: boolean) {
    const ctx = this.context
    if (!ctx || !this.bus) return
    const now = ctx.currentTime
    if (active && !this.hum) {
      const envelope = ctx.createGain()
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(160,now)
      filter.Q.value = 1.8
      envelope.gain.setValueAtTime(.0001, now)
      envelope.gain.exponentialRampToValueAtTime(.058, now + .19)
      const overtone = ctx.createGain()
      overtone.gain.value = .12
      overtone.connect(filter)
      const oscillators = [50,75.18,201.2].map((hz,i) => {
        const osc = ctx.createOscillator()
        osc.type = i === 2 ? 'triangle' : i === 1 ? 'sawtooth' : 'sine'
        osc.frequency.setValueAtTime(hz, now)
        osc.frequency.exponentialRampToValueAtTime(hz * 1.45, now + 5)
        osc.connect(i === 2 ? overtone : filter)
        osc.start()
        return osc
      })
      filter.connect(envelope).connect(this.bus)
      this.hum = { oscillators, envelope, overtone, filter, captured: 0, cutoff: 160, started: now }
    } else if (!active && this.hum) {
      const { envelope, oscillators, overtone, filter, started } = this.hum
      // In the first audio quantum Chromium can still report GainNode's default
      // of 1. Evaluate our scheduled attack before cancelling it on a fast tap.
      const attackProgress = Math.min(1,Math.max(0,(now-started)/.19))
      const releaseLevel = .0001 * (.058/.0001) ** attackProgress
      envelope.gain.cancelScheduledValues(now)
      envelope.gain.setValueAtTime(releaseLevel,now)
      envelope.gain.exponentialRampToValueAtTime(.0001, now + .06)
      oscillators.forEach((osc,i) => {
        osc.onended = () => { osc.disconnect(); if (i === 2) { overtone.disconnect(); filter.disconnect(); envelope.disconnect() } }
        osc.stop(now + .065)
      })
      this.hum = undefined
    }
  }
  updateCharge(capturedCount: number, chargeTime: number) {
    const hum = this.hum, ctx = this.context
    if (!hum || !ctx) return
    const now = ctx.currentTime
    const pressure = Math.min(1, capturedCount / 16 + Math.min(chargeTime / 4,1) * .14)
    const cutoff = 160 + 1240 * pressure
    if (Math.abs(cutoff - hum.cutoff) >= 2) {
      hum.filter.frequency.setTargetAtTime(cutoff,now,.085)
      hum.overtone.gain.setTargetAtTime(.12 + .7 * pressure,now,.075)
      hum.cutoff = cutoff
    }
    if (capturedCount > hum.captured && now - this.lastLock >= .055) {
      this.lastLock = now
      const hz = 1046.5 * 2 ** (PENTATONIC[Math.min(capturedCount,24) % 5] / 12)
      this.tone(hz,hz*1.09,.072,.025)
    }
    hum.captured = capturedCount
  }
  private tone(hz: number, endHz: number, duration: number, level: number, delay = 0, type: OscillatorType = 'sine', attack = .008) {
    const ctx = this.context
    if (!ctx || !this.bus || this.muted) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator(), env = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(hz,t)
    osc.frequency.exponentialRampToValueAtTime(endHz, t + duration)
    env.gain.setValueAtTime(.0001,t)
    env.gain.exponentialRampToValueAtTime(level,t + attack)
    env.gain.exponentialRampToValueAtTime(.0001,t + duration)
    osc.connect(env).connect(this.bus)
    osc.start(t)
    osc.stop(t + duration + .01)
    osc.onended = () => { osc.disconnect(); env.disconnect() }
    return osc
  }
  collect(dust: number) {
    if (!this.context || dust <= 0) return
    const now = this.context.currentTime
    if (now - this.lastCollect < .055) return
    this.lastCollect = now
    const hz = 1174.66 * (1 + Math.random() * .035)
    this.tone(hz * 1.24,hz,.11,.023)
    this.tone(hz * 2,hz * 1.98,.046,.006)
  }
  purchase(level: number, maxed = false) {
    const root = 329.63 * 2 ** (Math.min(4,level-1) / 12)
    for (const [i,step] of [0,4,7].entries()) {
      const hz = root * 2 ** (step / 12)
      this.tone(hz,hz,.24,.062,i*.075,'triangle')
    }
    if (maxed) this.tone(root*4,root*4,.42,.035,.23)
  }
  endgame() {
    // All voices share the audio clock. Leave a silent beat between the rise
    // and the chord, even if animation frames arrive late.
    const voices = [
      this.tone(37,174,3.2,.18,0,'sine',3.05),
      this.tone(55,349,3.2,.068,0,'triangle',3.02),
      this.tone(110,698,2.4,.035,.8,'sine',2.23),
    ]
    for (const [i,hz] of [130.81,261.63,329.63,392,523.25,784].entries()) {
      const delay = 3.29 + .016*i
      voices.push(this.tone(hz,hz*1.001,4-delay,.13/(1+i*.38),delay,i<2?'triangle':'sine',.022))
    }
    return () => voices.forEach(voice => voice?.stop())
  }
  collapse(captured: number) {
    this.tone(85,26,.52,.66)
    this.tone(190,46,.16,.105,0,'triangle')
    const weight = .028 + Math.min(captured,25) * .002
    ;[0,7,14].forEach((n,i) => this.tone(196 * 2**(n/12),195 * 2**(n/12), .48 + i*.12, weight, i*.028))
  }
  focusedCollapse() {
    this.tone(114,39,.32,.29,0,'sine',.009)
    this.tone(440,660,.25,.075,.023,'triangle')
    this.tone(659.25,880,.39,.060,.057)
    this.tone(1318.5,1320,.56,.023,.09)
  }
  shatter(combo: number) {
    if (!this.context) return
    const t = this.context.currentTime
    if (t - this.lastShatter < .035) return
    this.chimeIndex = t - this.lastShatter > .44 ? 0 : this.chimeIndex + 1
    this.lastShatter = t
    const hz = 392 * 2 ** ((PENTATONIC[this.chimeIndex % 5] + (combo > 6 ? 12 : 0)) / 12)
    this.tone(hz,hz*1.003,.24,.083)
    this.tone(hz*2.68,hz*2.64,.07,.015)
  }
  comet() {
    ;[196,293.7,392,493.9].forEach((hz,i) => this.tone(hz,hz*1.002, .63,.09,i*.055,'triangle'))
  }
}
