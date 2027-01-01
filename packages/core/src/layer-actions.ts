import type { Layer, Scene } from './index.ts'

export function batch(
  scene: Scene,
  indices: readonly number[],
  patch: Partial<Layer>
): Scene {
  return {
    ...scene,
    layers: scene.layers.map((l, i) =>
      indices.includes(i) ? { ...l, ...patch } : l
    ),
  }
}
export function joinGroup(scene: Scene, indices: readonly number[]) {
  const used = new Set(
    scene.layers.filter((_, i) => !indices.includes(i)).map((l) => l.group)
  )
  let group = 1
  while (used.has(group)) group++
  return batch(scene, indices, { group })
}
export function moveGroup(
  scene: Scene,
  index: number,
  x: number,
  y: number
): Scene {
  const active = scene.layers[index]
  if (!active || active.locked) return scene
  const matches = (l: Layer) =>
    l === active || (!!active.group && l.group === active.group)
  const group = scene.layers.filter(matches)
  if (group.some((l) => l.locked)) return scene
  const limit = (axis: 'x' | 'y', delta: number) => {
    const values = group.map((l) => l[axis])
    return Math.max(
      -1 - Math.min(...values),
      Math.min(delta, 1 - Math.max(...values))
    )
  }
  const dx = limit('x', x),
    dy = limit('y', y)
  return {
    ...scene,
    layers: scene.layers.map((l) =>
      matches(l) ? { ...l, x: l.x + dx, y: l.y + dy } : l
    ),
  }
}
export function separate(
  scene: Scene,
  index: number,
  masks: { foreground: string; background: string }
) {
  const layer = scene.layers[index]
  if (!layer || scene.layers.length >= 12 || layer.locked) return scene
  const layers = scene.layers.slice()
  layers.splice(
    index,
    1,
    { ...layer, name: 'Background', mask: masks.background },
    { ...layer, name: 'Subject', mask: masks.foreground }
  )
  return { ...scene, layers }
}
