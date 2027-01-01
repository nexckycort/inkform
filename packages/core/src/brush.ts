import type { Layer, Scene } from './index.ts'

type Touch = { x: number; y: number }

export function pinchTransform(
  layer: Layer,
  width: number,
  height: number,
  start: Touch,
  end: Touch,
  magnification: number,
  radians: number
) {
  const scale = Math.min(4, Math.max(0.1, layer.scale * magnification))
  const ratio = scale / layer.scale
  const dx = layer.x * width - start.x
  const dy = layer.y * height - start.y
  const sn = Math.sin(radians) * ratio
  const cs = Math.cos(radians) * ratio
  const limit = (v: number) => Math.min(1, Math.max(-1, v))
  const degrees = layer.rotation + (radians * 180) / Math.PI
  return {
    scale,
    rotation:
      degrees > 180 || degrees < -180
        ? ((((degrees + 180) % 360) + 360) % 360) - 180
        : degrees,
    x: limit((end.x + dx * cs - dy * sn) / width),
    y: limit((end.y + dx * sn + dy * cs) / height),
  }
}

export function removeMask(base: Scene, index: number): Scene {
  if (!base.layers[index]?.mask) return base
  return {
    ...base,
    layers: base.layers.map((item, i) => {
      if (i !== index) return item
      const next = { ...item }
      delete next.mask
      return next
    }),
  }
}

export function pressureWidth(force: number | undefined) {
  return force && Number.isFinite(force) && force > 0
    ? 0.2 + 0.8 * Math.min(1, force)
    : 1
}
