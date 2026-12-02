/** The world keeps its area and follows the canvas aspect ratio. Scale is CSS pixels per world unit. */
export function battlefieldSize(cssWidth: number, cssHeight: number) {
  const scale = Math.sqrt(cssWidth * cssHeight / (1280 * 720))
  return { width: cssWidth / scale, height: cssHeight / scale, scale }
}
