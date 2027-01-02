import { wrapProfiles, type Wrap } from './wrap.ts'
export { wrapProfiles, type Wrap } from './wrap.ts'
import { stencilPresets, type Stencil } from './stencil.ts'
export { stencilPresets, type Stencil } from './stencil.ts'
import {
  defaultLights,
  neutralGrade,
  type Grade,
  type Light,
} from './adjustments.ts'
export {
  colors,
  defaultLights,
  lampReach,
  neutralGrade,
  rgb,
  linear,
  type Grade,
  type Channel,
  type Light,
} from './adjustments.ts'
import type { LetteringSpec } from './lettering.ts'
import { modes } from './modes.ts'
export { modes, type LetteringSpec }
export type Layer = {
  reference?: boolean
  correction?: boolean
  locked?: boolean
  group?: number
  blend?: (typeof modes)[number]
  lettering?: LetteringSpec
  mask?: string
  skinMask?: string
  name: string
  file: string
  visible: boolean
  opacity: number
  x: number
  y: number
  scale: number
  rotation: number
  ink: boolean
  flip: boolean
  wrap: Wrap
  grade: Grade
  lights: Light[]
}
export type ImageFile = { file: string; width: number; height: number }
export type Scene = {
  width: number
  height: number
  layers: Layer[]
  lights: Light[]
  backdrop: boolean
  angle: number[]
  contrast: number
  style: string
  stencil: Stencil
}
export type Stroke = {
  pressures?: number[]
  points: number[][]
  size: number
  restore: boolean
}
export type Entry = { title: string; scene: Scene }
export type Studio = { version: 6; entries: Entry[]; index: number }
export const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(v, b))
export const layer = (file: string, name = 'Original'): Layer => ({
  file,
  name,
  visible: true,
  opacity: 1,
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  ink: false,
  flip: false,
  wrap: { ...wrapProfiles.Flat },
  grade: neutralGrade(),
  lights: defaultLights(),
})
export function scene(image: ImageFile): Scene {
  return {
    width: image.width,
    height: image.height,
    layers: [layer(image.file)],
    angle: [0, 0],
    contrast: 0,
    style: 'original',
    stencil: { ...stencilPresets.Fine },
    lights: defaultLights(),
    backdrop: true,
  }
}
export const initial = (image: ImageFile): Studio => ({
  version: 6,
  index: 0,
  entries: [{ title: 'Original', scene: scene(image) }],
})
export function sample() {
  const start = initial({ width: 1024, height: 1536, file: 'aurora.png' })
  const base = start.entries[0]!.scene
  return commit(
    start,
    { ...base, lights: [{ ...base.lights[0]!, power: 0.35 }, base.lights[1]!] },
    'Studio lighting'
  )
}
export function commit(state: Studio, next: Scene, title: string): Studio {
  if (
    JSON.stringify(state.entries[state.index]!.scene) === JSON.stringify(next)
  )
    return state
  const entries = [
    ...state.entries.slice(0, state.index + 1),
    { title, scene: next },
  ]
  if (entries.length > 60) entries.splice(1, 1)
  return { version: 6, entries, index: entries.length - 1 }
}
export function replace<T>(arr: T[], i: number, delta: Partial<T>) {
  return arr.map((it, j) => (j === i ? { ...it, ...delta } : it))
}
export function editLayer(
  base: Scene,
  index: number,
  patch: Partial<Layer>
): Scene {
  return { ...base, layers: replace(base.layers, index, patch) }
}

export function upscaleSize({
  width,
  height,
}: Pick<Scene, 'width' | 'height'>) {
  const edge = Math.max(width, height)
  if (edge >= 4096) return undefined
  const scale = Math.min(2, 4096 / edge)
  return Math.round(width * scale) + ' × ' + Math.round(height * scale)
}

export function flatten(
  s: Scene,
  files: readonly Pick<Layer, 'name' | 'file'>[]
): Scene {
  return {
    ...scene({ width: s.width, height: s.height, file: files[0]!.file }),
    layers: files.map((f) => layer(f.file, f.name)),
  }
}

export {
  engineDecoders,
  decodeStudio,
  PROJECT_VERSION,
} from './project-file.ts'

export function moveLight(
  base: Scene,
  target: number,
  index: number,
  position: Partial<Pick<Light, 'x' | 'y' | 'z'>>
): Scene {
  const selected = base.layers[target]
  const lamps = selected?.lights ?? base.lights
  const lamp = lamps[index]
  if (!lamp || (target !== -1 && !selected?.visible)) return base
  const lights = replace(lamps, index, {
    x: clamp(position.x ?? lamp.x, -1, 1),
    y: clamp(position.y ?? lamp.y, -1, 1),
    z: clamp(position.z ?? lamp.z, -1, 1),
    power: lamp.power || 0.8,
  })
  return selected ? editLayer(base, target, { lights }) : { ...base, lights }
}

export function tryOn(photo: ImageFile, design: ImageFile): Scene {
  return {
    ...scene(photo),
    layers: [
      layer(photo.file, 'Photo'),
      {
        ...layer(design.file, 'Design'),
        ink: true,
        opacity: 0.82,
        scale: 0.55,
      },
    ],
  }
}
export type { PrintOptions } from './stencil.ts'
export * from './brush.ts'
export * from './library.ts'
export * from './layer-actions.ts'
