import { expect, test } from 'bun:test'
import { commit, decodeStudio, sample, stencilPresets } from './index.ts'

test('subject, path pattern and spacing survive a saved stencil edit', () => {
  const project = sample()
  const base = project.entries[project.index]!.scene
  for (const preset of Object.values(stencilPresets)) {
    const next = commit(
      project,
      {
        ...base,
        style: 'transfer',
        stencil: { ...preset, pattern: 'Dash', spacing: 0.24 },
      },
      'Pattern'
    )
    expect(decodeStudio(JSON.parse(JSON.stringify(next)))).toEqual(next)
  }
})

test('reject unsupported stencil filters and spacing, keep legacy stencil files', () => {
  const project = sample()
  const legacy = JSON.parse(JSON.stringify(project))
  const scene = legacy.entries[legacy.index].scene
  scene.stencil = { detail: 0.4, weight: 0.3, shade: 0.2 }
  expect(decodeStudio(legacy).entries[legacy.index]?.scene.stencil).toEqual(
    scene.stencil
  )
  for (const extra of [
    { subject: 'Jet' },
    { pattern: 'Fake' },
    { spacing: 1.5 },
    { preserve: -0.1 },
  ]) {
    scene.stencil = { ...stencilPresets.Fine, ...extra }
    expect(() => decodeStudio(legacy)).toThrow()
  }
})
