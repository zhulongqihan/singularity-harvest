// Backwards null-geodesic lookup in Schwarzschild coordinates. The disk and
// its secondary image sample the same turbulent surface on successive crossings.
const STEPS = 324
const ROWS = 1250
const STEP = 0.029
const BMAX = 19
let orbits: Float32Array | undefined

function geodesics() {
  if (orbits) return orbits
  orbits = new Float32Array(STEPS * ROWS)
  for (let row = 0; row < ROWS; row++) {
    let u = 0
    let v = 1 / ((row + 0.5) * BMAX / ROWS)
    for (let j = 0; j < STEPS; j++) {
      orbits[row * STEPS + j] = u
      // Velocity Verlet integration of u'' = 1.5u² - u, with u = Rs/r.
      const a = u * (1.5 * u - 1)
      u += STEP * (v + STEP * a * 0.5)
      v += STEP * 0.5 * (a + u * (1.5 * u - 1))
      if (u > 1) {
        // A captured ray stays behind the horizon. A zero sentinel here would
        // interpolate into the valid disk and paint pinpricks inside the shadow.
        orbits.fill(1, row * STEPS + j + 1, (row + 1) * STEPS)
        break
      }
      if (u < 0) break
    }
  }
  return orbits
}

function clamp01(n: number) { return Math.min(1, Math.max(0, n)) }
function thermal(v: number, rate: number) {
  return 255 * (1 - Math.exp(-v * rate))
}
export function makeAccretionPlate(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 980
  canvas.height = 650
  const ctx = canvas.getContext('2d')!
  const frame = ctx.createImageData(canvas.width, canvas.height)
  const table = geodesics()
  const tilt = -0.25
  const ct = Math.cos(tilt), st = Math.sin(tilt)
  const inc = 0.14
  const scale = 30
  for (let py = 0; py < canvas.height; py++) {
    for (let px = 0; px < canvas.width; px++) {
      const dx = (px + 0.5 - canvas.width / 2) / scale
      const dy = (py + 0.5 - canvas.height / 2) / scale
      const x = dx * ct + dy * st, y = -dx * st + dy * ct
      const b = Math.sqrt(x*x + y*y)
      const row = b * ROWS / BMAX - 0.5
      if (row < 0 || row >= ROWS - 1) continue
      const ir = Math.floor(row)
      const a = Math.atan2(Math.sin(inc), Math.cos(inc) * y / b)
      const rowOffset = ir * STEPS
      let emission = 0, transmission = 1
      for (let cross = 0; cross < 3; cross++) {
        const phase = a + Math.PI * cross
        const sample = phase / STEP
        const index = Math.floor(sample)
        if (index + 1 >= STEPS) break
        const i = rowOffset + index
        const radialMix = row - ir
        const u0 = table[i] + radialMix * (table[i + STEPS] - table[i])
        const u1 = table[i + 1] + radialMix * (table[i + STEPS + 1] - table[i + 1])
        const radius = 1 / (u0 + (sample - index) * (u1 - u0))
        if (radius < 2.95 || radius > 16) continue
        const sx = x / b * Math.sin(phase)
        const theta = Math.atan2(Math.cos(phase), sx)
        const twist = theta - radius * 0.88
        const warp = Math.sin(3 * twist + radius * .65) + .38 * Math.sin(7 * theta - radius * 3.4)
        const filament = .5 + .5 * Math.sin(radius * 23 + warp * 2.4 + Math.sin(radius * 8 + theta * 3))
        const eddy = .5 + .5 * Math.sin(radius * 8.6 + warp * 2)
        const particulate = .5 + .5 * Math.sin(px * 71.18 + py * 113.13 + Math.sin(px * 3 + py) * 28)
        const turb = .18 + filament**2 * .6 + .5 * eddy**2 + particulate * .18
        const inner = 1 - Math.exp(-Math.max(0, radius - 2.95) * 3.3)
        const heat = inner * Math.exp(-(radius - 3.1) * .34) * clamp01((16 - radius) / 4)
        const doppler = 1.16 - .55 * sx
        const intensity = heat * turb * doppler**2 * (cross ? 2.1 : 2.7)
        emission += transmission * intensity
        transmission *= 1 - .93 * clamp01(heat * 3.5)
      }
      const ring = Math.exp(-Math.abs(b - 2.598) * 20)
      emission += transmission * ring * (.33 - .13 * x/b)
      // Optically thin scattering around the hot equator softens the far edge.
      emission += .12 * Math.exp(-Math.abs(y) * 1.6 - Math.abs(x) * .18)
        * clamp01((b - 2.52) * 3) * clamp01((16 - b) / 3)
      const index = (py * canvas.width + px) * 4
      const red = thermal(emission, 1.85)
      const green = thermal(emission**1.17, 1.00)
      const blue = thermal(emission**1.55, .36)
      const shadow = b < 2.61 ? clamp01((2.61 - b) * 18) : 0
      const opacity = Math.max(shadow, red / 255)
      if (opacity < .002) continue
      frame.data[index] = red / opacity
      frame.data[index + 1] = green / opacity
      frame.data[index + 2] = blue / opacity
      frame.data[index + 3] = 255 * opacity
    }
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}
