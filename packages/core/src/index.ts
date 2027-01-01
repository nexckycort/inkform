export type Light = { x: number; y: number; power: number; color: number[] }
export type Layer = {
  name: string
  file: string
  visible: boolean
  opacity: number
  x: number
  y: number
  scale: number
  rotation: number
}
export type ImageFile = { file: string; width: number; height: number }
export type Scene = {
  width: number
  height: number
  layers: Layer[]
  lights: Light[]
  angle: number[]
  contrast: number
  style: string
}
export type Stroke = { points: number[][]; size: number; restore: boolean }
export type Entry = { title: string; scene: Scene }
export type Studio = { version: 1; entries: Entry[]; index: number }
export const colors = [
  '#ffffff',
  '#ffca85',
  '#ff796b',
  '#e994f5',
  '#88abff',
  '#57e7dc',
] as const
export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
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
})
export function scene(image: ImageFile): Scene {
  return {
    width: image.width,
    height: image.height,
    layers: [layer(image.file)],
    angle: [0, 0],
    contrast: 0,
    style: 'original',
    lights: [
      { x: -0.56, y: -0.52, power: 0, color: rgb(colors[0]) },
      { x: 0.7, y: 0.36, power: 0, color: rgb(colors[5]) },
    ],
  }
}
export const initial = (image: ImageFile): Studio => ({
  version: 1,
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
  return { version: 1, entries, index: entries.length - 1 }
}
export function replace<T>(arr: T[], i: number, delta: Partial<T>) {
  return arr.map((it, j) => (j === i ? { ...it, ...delta } : it))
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
