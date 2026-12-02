import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temp = resolve(root,'output/audio-check/temp')
await mkdir(temp,{recursive:true})
for (const key of ['TEMP','TMP','TMPDIR'])process.env[key]=temp
const browserCache = resolve(root, 'output/test-browsers')
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(browserCache)) process.env.PLAYWRIGHT_BROWSERS_PATH = browserCache
const playwright = await import('playwright')
const names = process.argv.slice(2)
if (!names.length) names.push('chromium', 'firefox', 'webkit')
for (const name of names) assert(['chromium', 'firefox', 'webkit'].includes(name), 'Unknown browser ' + name)

const server = await createServer({
  root, configFile: false, cacheDir:resolve(root,'output/audio-check/vite'),logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'audio-test-page',
    configureServer(vite) {
      vite.middlewares.use('/game-audio-test', (_, response) => {
        response.setHeader('Content-Type', 'text/html')
        response.end('<!doctype html><meta charset=utf-8><main id="app"><canvas id="space"></canvas><div id="interface"></div></main>')
      })
      vite.middlewares.use('/audio-test', (_, response) => {
        response.setHeader('Content-Type', 'text/html')
        response.end('<!doctype html><meta charset=utf-8><button>Enable audio</button>')
      })
    }
  }]
})

// Observe the real browser's oscillator schedule; every factory, automation
// call and audio connection below still runs through its native implementation.
async function measure() {
  const { SoundSystem } = await import('/src/audio/sound.ts')
  const Audio = window.AudioContext
  const button = document.querySelector('button')
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const check = (value, label) => { if (!value) throw Error(label) }
  function observe(ctx) {
    const notes = [], cutoffs = [], releases = []
    // Keep the instrumented parameter wrappers alive until the measurement
    // ends. WebKit may otherwise recreate a wrapper without the observers.
    const observedParams = []
    const makeOscillator = ctx.createOscillator.bind(ctx)
    ctx.createOscillator = () => {
      const osc = makeOscillator()
      observedParams.push(osc.frequency)
      const note = { start: 0, stop: null, hz: null, endHz: null, ended: false }
      const start = osc.start.bind(osc), stop = osc.stop.bind(osc)
      osc.start = (...args) => { note.start = args[0] ?? ctx.currentTime; start(...args) }
      osc.stop = t => { note.stop = t; stop(t) }
      osc.addEventListener('ended', () => { note.ended = true }, { once: true })
      const set = osc.frequency.setValueAtTime.bind(osc.frequency)
      const ramp = osc.frequency.exponentialRampToValueAtTime.bind(osc.frequency)
      osc.frequency.setValueAtTime = (hz, t) => { note.hz = hz; return set(hz, t) }
      osc.frequency.exponentialRampToValueAtTime = (hz, t) => { note.endHz = hz; return ramp(hz, t) }
      notes.push(note)
      return osc
    }
    const makeGain = ctx.createGain.bind(ctx)
    ctx.createGain = () => {
      const node = makeGain(), gain = node.gain
      observedParams.push(gain)
      const cancel = gain.cancelScheduledValues.bind(gain)
      const set = gain.setValueAtTime.bind(gain)
      const ramp = gain.exponentialRampToValueAtTime.bind(gain)
      let release
      gain.cancelScheduledValues = time => {
        release = { time, level: null, end: null, floor: null }
        releases.push(release)
        return cancel(time)
      }
      gain.setValueAtTime = (value, time) => {
        if (release) release.level = value
        return set(value, time)
      }
      gain.exponentialRampToValueAtTime = (value, time) => {
        if (release) { release.floor = value; release.end = time }
        return ramp(value, time)
      }
      return node
    }
    const makeFilter = ctx.createBiquadFilter.bind(ctx)
    ctx.createBiquadFilter = () => {
      const f = makeFilter()
      observedParams.push(f.frequency)
      const set = f.frequency.setValueAtTime.bind(f.frequency), target = f.frequency.setTargetAtTime.bind(f.frequency)
      f.frequency.setValueAtTime = (hz, t) => { cutoffs.push(hz); return set(hz, t) }
      f.frequency.setTargetAtTime = (hz, t, tau) => { cutoffs.push(hz); return target(hz, t, tau) }
      return f
    }
    return { notes, cutoffs, releases, observedParams }
  }
  if (typeof Audio !== 'function') {
    const sound = new SoundSystem()
    await new Promise(resolve => {
      button.onclick = () => {
        sound.unlock(); sound.charge(true); sound.updateCharge(16, 3); sound.collect(22)
        sound.setAmbient(true); sound.setAmbientScene('tree'); sound.focusedCollapse()
        sound.setAmbientScene('paused'); sound.setAmbient(false)
        sound.charge(false); sound.purchase(5, true); sound.endgame(); resolve()
      }
      button.dataset.ready = 'true'
    })
    return { status: 'Web Audio unavailable', silentFallback: 'passed',
      audioContext: typeof Audio, offlineAudioContext: typeof window.OfflineAudioContext }
  }
  let live, trace
  window.AudioContext = class extends Audio {
    constructor() { super(); live = this; trace = observe(this) }
  }
  const synth = new SoundSystem()
  try {
    await new Promise(resolve => {
      button.onclick = () => { synth.unlock(); resolve() }
      button.dataset.ready = 'true'
    })
    for (let tries = 0; tries < 160 && !live.currentTime; tries++) await sleep(20)
    check(live.currentTime > 0, 'live audio clock did not start')
    synth.charge(true)
    const hum = trace.notes.slice()
    check(hum.length === 3, 'charge must create three sustained voices')
    const drops = [], locks = []
    function gateObserver(name) {
      let last
      return action => {
        const before = live.currentTime, index = trace.notes.length
        action()
        const after = live.currentTime, emitted = trace.notes.slice(index)
        if (last) {
          if (after - last.before < .055) check(!emitted.length, name + ' accepted an early trigger')
          if (before - last.after >= .055) check(emitted.length, name + ' rejected an eligible trigger')
        }
        if (emitted.length) last = { before, after }
        return emitted
      }
    }
    const observeDrop = gateObserver('collect'), observeLock = gateObserver('lock')
    const testUntil = performance.now() + 340
    let captured = 0
    while (performance.now() < testUntil) {
      const water = observeDrop(() => synth.collect(1))
      if (water.length) {
        check(water.length === 2 && water[0].endHz < water[0].hz, 'missing falling droplet and overtone')
        drops.push(water[0].start)
      }
      const lock = observeLock(() => synth.updateCharge(++captured, 4))
      if (lock.length) {
        check(lock.length === 1 && lock[0].endHz > lock[0].hz, 'missing rising lock chirp')
        locks.push(lock[0].start)
      }
      await sleep(4)
    }
    const intervals = starts => starts.slice(1).map((time, i) => time - starts[i])
    const checkGate = (name, starts) => {
      const gaps = intervals(starts)
      check(gaps.length >= 2, name + ' too few accepted triggers')
      // The oscillator is allocated after the gate check. Allow a single
      // render quantum to elapse between those two native clock reads.
      check(Math.min(...gaps) >= .055 - 128 / live.sampleRate - .0001, name + ' under 55 ms: ' + gaps)
      check(Math.min(...gaps) <= .08, name + ' gate too slow: ' + gaps)
      return { count: starts.length, minGapMs: +(1000 * Math.min(...gaps)).toFixed(2) }
    }
    const collect = checkGate('collect', drops), lock = checkGate('lock', locks)
    synth.updateCharge(150, 50)
    check(trace.cutoffs[0] === 160 && trace.cutoffs.length > 2 && Math.max(...trace.cutoffs) === 1400,
      'lowpass pressure sweep must span 160–1400 Hz: ' + trace.cutoffs)
    synth.charge(false)
    const batches = [hum]
    for (let i = 0; i < 4; i++) {
      const before = trace.notes.length
      synth.charge(true); synth.charge(true)
      batches.push(trace.notes.slice(before))
      synth.charge(false); synth.charge(false)
    }
    await sleep(220)
    check(batches.every(batch => batch.length === 3 && batch.every(n => n.ended && n.stop >= n.start)),
      'a repeated release leaked or duplicated a sustained oscillator')
    check(trace.releases[0]?.level > .05 && trace.releases.length === batches.length && trace.releases.every((r, i) =>
      Math.abs(r.end - r.time - .06) < .001 && r.floor <= .0001 && r.level <= .059 &&
      batches[i].every(n => Math.abs(n.stop - r.time - .065) < .001)),
      'release envelope exceeded attack level or missed its 60 ms fade: ' + JSON.stringify(trace.releases))
    const beforeBreath=trace.notes.length
    synth.setAmbient(true);synth.setAmbient(true);synth.setAmbientScene('tree')
    const ambientVoices=trace.notes.slice(beforeBreath)
    check(ambientVoices.length===3,'duplicate ambient voices on a repeated enable or phase change')
    check(trace.cutoffs.slice(-2).join(',')==='530,79','tree did not close the ambient lowpass')
    synth.charge(true)
    const pausedCharge=trace.notes.slice(beforeBreath+3)
    synth.setAmbientScene('paused');synth.setAmbientScene('paused')
    await sleep(510)
    check(ambientVoices.every(n=>n.ended)&&pausedCharge.length===3&&pausedCharge.every(n=>n.ended),
      'pause left a breathing drone or charge voice running')
    synth.setAmbientScene('play')
    check(trace.notes.length===beforeBreath+9,'resume did not restore exactly one breathing layer')
    synth.setAmbient(false)
    const liveResult = { releaseMs: 60, sampleRate: live.sampleRate, collect, lock, cutoffHz: [160, 1400],
      chargeReleaseCycles: batches.length, pausedAmbientAndChargeVoices:ambientVoices.length+pausedCharge.length }
    await live.close()
    live = undefined

    async function render(seconds, trigger, cutBus=false) {
      const rate = 44100
      const offline = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate)
      const { notes } = observe(offline)
      let compressor
      const createCompressor=offline.createDynamicsCompressor.bind(offline)
      offline.createDynamicsCompressor=()=>{compressor=createCompressor();return compressor}
      // Only the context supplied to the public constructor changes. The
      // complete production graph mixes into the native offline destination.
      window.AudioContext = function () { return offline }
      const sound = new SoundSystem()
      sound.unlock()
      trigger(sound)
      if(cutBus)compressor.disconnect()
      const buffer = await offline.startRendering()
      const pcm = buffer.getChannelData(0)
      const rms = (a, b) => {
        const start = Math.floor(a * rate), end = Math.floor(b * rate)
        let energy = 0
        for (let n = start; n < end; n++) energy += pcm[n] ** 2
        return Math.sqrt(energy / (end - start))
      }
      // Window the native PCM before comparing a partial to the fundamental.
      // This makes the comparison independent of scene gain and master volume.
      const magnitude=hz=>{
        let re=0,im=0
        for(let i=0;i<rate;i++){
          const hann=.5-.5*Math.cos(2*Math.PI*i/rate)
          const phase=2*Math.PI*i*hz/rate
          const sample=pcm[2*rate+i]*hann
          re+=sample*Math.cos(phase);im+=sample*Math.sin(phase)
        }
        return Math.hypot(re,im)
      }
      return { notes, rms, magnitude }
    }
    const purchase = await render(.8, s => s.purchase(2))
    const maxed = await render(.8, s => s.purchase(2, true))
    check(purchase.notes.length === 3 && maxed.notes.length === 4, 'purchase voice counts')
    for (const [i, note] of purchase.notes.entries()) {
      const ratio = 2 ** ([0, 4, 7][i] / 12)
      check(Math.abs(note.start - .075 * i) < .002 && Math.abs(note.hz / purchase.notes[0].hz - ratio) < .002,
        'incorrect purchase triad pitch or onset')
    }
    check(purchase.rms(.18,.23) > .0001 && purchase.rms(.51,.60) < .00001, 'purchase triad envelope')
    check(maxed.rms(.45,.52) > .00001 && maxed.notes[3].hz === maxed.notes[0].hz * 4, 'missing max-level tail')
    const ending = await render(4.15, s => s.endgame())
    const rise = ending.rms(2.98,3.06), silence = ending.rms(3.23,3.275)
    const chord = ending.rms(3.36,3.46), after = ending.rms(4.03,4.12)
    const voices = ending.notes.filter(n => n.start >= 3.2)
    check(rise > .001 && silence < .00001 && chord > .001 && after < .00001,
      'endgame PCM timing failed: ' + JSON.stringify({ rise, silence, chord, after }))
    check(voices.length === 6 && voices[0].start > 3.2 && voices.every(n => Math.abs(n.stop - 4.01) < .002),
      'endgame chord schedule')
    async function room(scene,volume=.42,muted=false) {
      const buffer=await render(4,s=>{s.setVolume(volume);s.setMuted(muted);s.setAmbient(true);s.setAmbientScene(scene)})
      return buffer.rms(2.5,3.5)
    }
    const ambient={title:await room('title'),tree:await room('tree'),muted:await room('title',.42,true),
      quarterVolume:await room('title',.105),paused:await room('paused')}
    check(ambient.title>.001&&ambient.tree<ambient.title*.65&&ambient.tree>.0003&&ambient.muted<1e-7&&ambient.paused<1e-7,
      'ambient scene or mute mix failed: '+JSON.stringify(ambient))
    check(Math.abs(ambient.quarterVolume/ambient.title-.25)<.02,'master volume did not scale ambience')
    const partial={}
    for(const scene of ['play','tree']){
      const signal=await render(3.1,s=>{s.setAmbient(true);s.setAmbientScene(scene)})
      partial[scene]=signal.magnitude(247.47)/signal.magnitude(55)
    }
    check(partial.play>.003&&partial.tree<partial.play*.35,'tree timbre did not soften independently of its gain')
    const focused=await render(.8,s=>s.focusedCollapse())
    check(focused.notes.length===4&&focused.notes[0].endHz<focused.notes[0].hz&&
      focused.notes[1].endHz>focused.notes[1].hz&&focused.rms(.04,.19)>.007&&focused.rms(.72,.79)<1e-5,
      'focused-collapse transient, upward harmonic or release is missing')
    const busCut=await render(1,s=>{s.setAmbient(true);s.focusedCollapse()},true)
    check(busCut.rms(.05,.99)<1e-7,'ambience or focused-collapse bypassed compressor')
    return { live: liveResult, purchaseVoices: [purchase.notes.length, maxed.notes.length],
      ending: { chordVoices: voices.length, chordStart: voices[0].start, rms: { rise, silence, chord, after } },
      ambientRms:ambient,ambientHarmonicRatio:partial,focusedCollapseVoices:focused.notes.length, compressorCutRms:busCut.rms(.05,.99) }
  } finally {
    if (live && live.state !== 'closed') await live.close()
    window.AudioContext = Audio
  }
}

async function mainWiring(browser, base) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  async function enter(advanced) {
    await page.goto(base + '/game-audio-test')
    await page.evaluate(async advanced => {
      const { SoundSystem } = await import('/src/audio/sound.ts')
      const { defaultSave, SAVE_KEY } = await import('/src/game/storage.ts')
      const save = defaultSave()
      if (advanced) {
        const { SKILLS } = await import('/src/game/skills.ts')
        save.levels = Object.fromEntries(SKILLS.filter(n => n.id !== 'capstone_big_crunch').map(n => [n.id, n.maxLevel]))
        save.levels.core_wake = 4
        Object.assign(save, { runs: 12, dust: 10000, cores: 20 })
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(save))
      window.gameAudioCalls = []
      for (const name of ['collect', 'purchase', 'endgame','setAmbient','setAmbientScene','focusedCollapse']) {
        const original = SoundSystem.prototype[name]
        SoundSystem.prototype[name] = function (...args) {
          window.gameAudioCalls.push({ name, args })
          return original.apply(this, args)
        }
      }
      await import('/src/main.ts')
    }, advanced)
  }
  try {
    await enter(false)
    await page.locator('[data-act=launch]:visible').click()
    await page.mouse.move(640, 360); await page.mouse.down(); await page.waitForTimeout(240); await page.mouse.up()
    await page.waitForFunction(() => window.gameAudioCalls.some(c => c.name === 'collect' && c.args[0] > 0))
    const dustCalls = await page.evaluate(() => window.gameAudioCalls.filter(c => c.name === 'collect').length)
    await page.keyboard.press('Escape')
    await page.locator('[data-act=resume]').waitFor()
    const ambient=page.locator('[data-ambience]')
    const prior=await ambient.isChecked()
    await ambient.setChecked(!prior)
    await page.locator('[data-act=resume]').click()
    const pauseWiring=await page.evaluate(()=>window.gameAudioCalls.filter(c=>c.name==='setAmbientScene').map(c=>c.args[0]))
    assert(pauseWiring.includes('paused') && pauseWiring.at(-1)==='play','pause/resume ambience wiring')
    const toggled=await page.evaluate(()=>window.gameAudioCalls.filter(c=>c.name==='setAmbient').at(-1)?.args[0])
    assert.equal(toggled,!prior)
    await enter(true)
    await page.locator('[data-act=tree]:visible').click()
    await page.locator('[data-node=core_wake]').click()
    await page.locator('[data-map=buy]').click()
    await page.locator('[data-map=capstone]').click()
    await page.locator('[data-map=buy]').click()
    await page.locator('#interface[data-phase=ending]').waitFor()
    await page.locator('[data-act=expose]').click()
    const buys = await page.evaluate(() => window.gameAudioCalls.filter(c => c.name === 'purchase').map(c => c.args))
    const endings = await page.evaluate(() => window.gameAudioCalls.filter(c => c.name === 'endgame').length)
    assert.deepEqual(buys, [[5, true], [1, true]])
    assert.equal(endings, 1)
    assert.deepEqual(errors, [])
    return { dustCalls, purchase: buys, endgames: endings,pauseScenes:pauseWiring,ambientPreference:toggled }
  } finally { await page.close() }
}

const results = {}
try {
  await server.listen()
  const { port } = server.httpServer.address()
  for (const name of names) {
    const type = playwright[name]
    const localChrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    const executablePath = name === 'chromium' && existsSync(localChrome) ? localChrome : type.executablePath()
    let browser
    try {
      browser = await type.launch({ executablePath, headless: true })
      const base = 'http://127.0.0.1:' + port
      const wiring = name === 'chromium' ? await mainWiring(browser, base) : undefined
      results[name] = { version: browser.version(), wiring }
      const page = await browser.newPage()
      await page.goto(base + '/audio-test')
      const [result] = await Promise.all([page.evaluate(measure), page.locator('button[data-ready]').click({ timeout: 10000 })])
      Object.assign(results[name], result)
      console.log(name, JSON.stringify(results[name]))
    } catch (error) {
      results[name] = { ...results[name], error: String(error) }
      process.exitCode = 1
      console.error(name, results[name].error)
    } finally { await browser?.close() }
  }
} finally { await server.close() }
const folder = resolve(root, 'output/audio-check')
await mkdir(folder, { recursive: true })
await writeFile(resolve(folder, 'results.json'), JSON.stringify(results, null, 2) + '\n')
