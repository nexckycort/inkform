import type { Studio } from '@inkform/core'

export function replayFrames(project: Studio) {
  const frames = project.entries
    .slice(0, project.index + 1)
    .map((entry) => entry.scene)
  const references = new Set(
    project.entries.flatMap(({ scene }) =>
      scene.layers.filter((layer) => layer.reference).map((layer) => layer.file)
    )
  )
  if (!references.size) return frames
  return frames.map((scene) => ({
    ...scene,
    layers: scene.layers.filter((layer) => !references.has(layer.file)),
  }))
}
