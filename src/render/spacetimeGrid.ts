import type { Point, Shockwave } from '../game/entities'

// Kept per render target because tests and previews can own independent grids.
const meshes = new WeakMap<CanvasRenderingContext2D, Float32Array>()

export function spacetimeGrid(ctx: CanvasRenderingContext2D, width: number, height: number,
  core: Point, depth: number, companions: readonly Point[], waves: readonly Shockwave[]) {
  const spacing = 24
  const cols = Math.ceil(width / spacing) + 3
  const rows = Math.ceil(height / spacing) + 3
  const length = cols * rows * 2
  let points = meshes.get(ctx)
  if (!points || points.length !== length) {
    points = new Float32Array(length)
    meshes.set(ctx, points)
  }
  const sources = [core, ...companions]
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = (col - 1) * spacing, y = (row - 1) * spacing
      let sx = x, sy = y
      for (let k = 0; k < sources.length; k++) {
        const dx = sources[k].x - x, dy = sources[k].y - y
        const r2 = dx * dx + dy * dy
        const pull = (k ? .52 : depth) * 3900 / (3900 + r2)
        sx += dx * pull
        sy += dy * pull
      }
      // Only recent wavefronts have enough contrast to displace the lattice.
      for (let k = Math.max(0, waves.length - 5); k < waves.length; k++) {
        const wave = waves[k], dx = x - wave.x, dy = y - wave.y
        const outer = wave.radius + 54
        if (Math.abs(dx) > outer || Math.abs(dy) > outer) continue
        const r = Math.sqrt(dx * dx + dy * dy), edge = (r - wave.radius) / 18
        if (Math.abs(edge) < 3 && r > 1) {
          const shift = 14 * Math.exp(-edge * edge) * wave.life / wave.maxLife / r
          sx += dx * shift
          sy += dy * shift
        }
      }
      const index = (row * cols + col) * 2
      points[index] = sx
      points[index + 1] = sy
    }
  }
  ctx.beginPath()
  for (let row = 1; row < rows; row += 2) {
    let i = row * cols * 2
    ctx.moveTo(points[i], points[i + 1])
    for (let col = 1; col < cols; col++) {
      i += 2
      ctx.lineTo(points[i], points[i + 1])
    }
  }
  for (let col = 1; col < cols; col += 2) {
    let i = col * 2
    ctx.moveTo(points[i], points[i + 1])
    for (let row = 1; row < rows; row++) {
      i += cols * 2
      ctx.lineTo(points[i], points[i + 1])
    }
  }
  ctx.strokeStyle = 'rgba(62,112,144,.25)'
  ctx.lineWidth = .78
  ctx.stroke()
}
