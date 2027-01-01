import { expect, test } from 'bun:test'
import { sample } from '@inkform/core'
import { createDraft } from './draft.ts'

test('only active subscribers receive changes and ending a gesture clears the draft', () => {
  const draft = createDraft()
  const scene = sample().entries[0].scene
  const updates: unknown[] = []
  const unsubscribe = draft.subscribe(() => updates.push(draft.read()))
  draft.update(scene)
  draft.update(scene)
  draft.update()
  unsubscribe()
  draft.update(scene)
  expect(updates).toEqual([scene, undefined])
})
