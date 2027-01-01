import { test, expect } from 'bun:test'
import {
  sample,
  commit,
  decodeStudio,
  batch,
  moveGroup,
  joinGroup,
  separate,
} from './index.ts'
test('group movement preserves spacing at the edge, respects pins and persists blending', () => {
  const project = sample(),
    base = project.entries[project.index]!.scene
  const parts = separate(base, 0, {
    foreground: '101.png',
    background: '102.png',
  })
  const group = joinGroup(
    batch(parts, [0], { x: 0.5, reference: true }),
    [0, 1]
  )
  const moved = moveGroup(group, 1, 0.75, 0)
  expect(moved.layers[0]!.x).toBe(1)
  expect(moved.layers[1]!.x).toBe(0.5)
  const pinned = batch(moved, [0], { locked: true, blend: 'Overlay' })
  expect(moveGroup(pinned, 1, -0.5, 0)).toBe(pinned)
  const after = commit(project, pinned, 'Layer options')
  expect(decodeStudio(JSON.parse(JSON.stringify(after)))).toEqual(after)
})
