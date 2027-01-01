import * as Schema from 'effect/Schema'
import type { Layer, Scene } from './index.ts'

type Touch = { x: number; y: number }

const limit = (v: number) => Math.min(1, Math.max(-1, v))

export function pinchTransform(
  layer: Layer,
  width: number,
  height: number,
  start: Touch,
  end: Touch,
  magnification: number,
  radians: number
) {
  if (layer.locked)
    return {
      x: layer.x,
      y: layer.y,
      scale: layer.scale,
      rotation: layer.rotation,
    }
  const scale = Math.min(4, Math.max(0.1, layer.scale * magnification))
  const ratio = scale / layer.scale
  const dx = layer.x * width - start.x
  const dy = layer.y * height - start.y
  const sn = Math.sin(radians) * ratio
  const cs = Math.cos(radians) * ratio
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

type Contact = {
  identifier: number | string
  pageX: number
  pageY: number
  locationX: number
  locationY: number
}

export function pinchSample(first: Contact, second: Contact) {
  const [a, b] =
    Number(first.identifier) < Number(second.identifier)
      ? [first, second]
      : [second, first]
  const dx = b.pageX - a.pageX
  const dy = b.pageY - a.pageY
  return {
    distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
    x: a.locationX + dx / 2,
    y: a.locationY + dy / 2,
    pair: a.identifier + '.' + b.identifier,
  }
}

export type PenSample = {
  identifier: number
  time: number
  pressure: number
}

export function penPressure(
  samples: readonly PenSample[],
  id: number,
  time: number
) {
  let match: PenSample | undefined
  for (const sample of samples) {
    if (
      sample.identifier !== id ||
      time < sample.time ||
      time - sample.time > 20
    )
      continue
    if (!match || match.time < sample.time) match = sample
  }
  return match?.pressure
}

export function addDrawing(base: Scene, drawing: Layer) {
  const correction = base.style === 'transfer' || base.style === 'stencil'
  const overlay = correction
    ? { ...drawing, name: 'Stencil correction', correction: true }
    : drawing
  return { ...base, layers: [...base.layers, overlay] }
}

const unit = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
const preset = Schema.Struct({
  brush: Schema.Number.check(
    Schema.isGreaterThan(0),
    Schema.isLessThanOrEqualTo(0.36)
  ),
  tip: Schema.Literals(['Pen', 'Pencil', 'Shade']),
  color: Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/)),
  smoothing: unit,
  pressure: unit,
  opacity: Schema.Number.check(Schema.isBetween({ minimum: 0.01, maximum: 1 })),
})
export type BrushPreset = typeof preset.Type
const decode = Schema.decodeUnknownSync(preset)
const prefix = 'Inkform/brush/1/'

export function brushCode({
  brush,
  tip,
  color,
  smoothing,
  pressure,
  opacity,
}: BrushPreset) {
  return (
    prefix +
    JSON.stringify(decode({ brush, tip, color, smoothing, pressure, opacity }))
  )
}

export function readBrush(code: string) {
  if (code.length > 512 || !code.startsWith(prefix)) return undefined
  try {
    return decode(JSON.parse(code.slice(prefix.length)))
  } catch {
    return undefined
  }
}

export function stabilizedPoint(
  previous: number[] | undefined,
  next: number[],
  strength: number,
  width: number,
  height: number
) {
  if (!previous || !strength) return next
  const [x = 0, y = 0] = previous
  const dx = next[0]! - x,
    dy = next[1]! - y
  const distance = Math.hypot(dx * width, dy * height)
  const gain = 1 - (0.92 * strength) / (1 + distance / 24)
  return [x + gain * dx, y + gain * dy]
}
