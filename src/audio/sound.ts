const PENTATONIC = [0, 2, 4, 7, 9]

export class SoundSystem {
  private context?: AudioContext
  private master?: GainNode
  private bus?: DynamicsCompressorNode
  private hum?: { oscillators: OscillatorNode[]; envelope: GainNode; filter: BiquadFilterNode }
  private muted = false
  private volume = .42
  private lastShatter = -1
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
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
  }
  setVolume(v: number) { this.volume = Math.min(1,Math.max(0,v)); this.updateGain() }
  setMuted(m: boolean) { this.muted = m; this.updateGain() }
  private updateGain() {
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.context.currentTime, .014)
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
      filter.frequency.exponentialRampToValueAtTime(850,now + 3)
      filter.Q.value = 1.8
      envelope.gain.setValueAtTime(.0001, now)
      envelope.gain.exponentialRampToValueAtTime(.058, now + .19)
      const oscillators = [50,75.18,100.6].map((hz,i) => {
        const osc = ctx.createOscillator()
        osc.type = i === 1 ? 'sawtooth' : 'sine'
        osc.frequency.setValueAtTime(hz, now)
        osc.frequency.exponentialRampToValueAtTime(hz * 1.45, now + 5)
        osc.connect(filter)
        osc.start()
        return osc
      })
      filter.connect(envelope).connect(this.bus)
      this.hum = { oscillators, envelope, filter }
    } else if (!active && this.hum) {
      const { envelope, oscillators, filter } = this.hum
      envelope.gain.cancelAndHoldAtTime(now)
      envelope.gain.exponentialRampToValueAtTime(.0001, now + .06)
      oscillators.forEach((osc,i) => {
        osc.onended = () => { osc.disconnect(); if (i === 2) { filter.disconnect(); envelope.disconnect() } }
        osc.stop(now + .065)
      })
      this.hum = undefined
    }
  }
  private tone(hz: number, endHz: number, duration: number, level: number, delay = 0, type: OscillatorType = 'sine') {
    const ctx = this.context
    if (!ctx || !this.bus || this.muted) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator(), env = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(hz,t)
    osc.frequency.exponentialRampToValueAtTime(endHz, t + duration)
    env.gain.setValueAtTime(.0001,t)
    env.gain.exponentialRampToValueAtTime(level,t + .008)
    env.gain.exponentialRampToValueAtTime(.0001,t + duration)
    osc.connect(env).connect(this.bus)
    osc.start(t)
    osc.stop(t + duration + .01)
    osc.onended = () => { osc.disconnect(); env.disconnect() }
  }
  collapse(captured: number) {
    this.tone(85,26,.52,.66)
    this.tone(190,46,.16,.105,0,'triangle')
    const weight = .028 + Math.min(captured,25) * .002
    ;[0,7,14].forEach((n,i) => this.tone(196 * 2**(n/12),195 * 2**(n/12), .48 + i*.12, weight, i*.028))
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
