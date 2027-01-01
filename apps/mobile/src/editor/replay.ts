import type { Studio } from '@inkform/core'

export function replayFrames(project: Studio) {
  return project.entries.slice(0, project.index + 1).map((entry) => entry.scene)
}
