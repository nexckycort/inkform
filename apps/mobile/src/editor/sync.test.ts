import { expect, test } from 'bun:test'
import { sample } from '@inkform/core'
import { receiveRevision, revisions } from './sync'
const name = 'Inkform-1798790400123456789.inkform'
test('only recognized revisions are listed, newest first, in milliseconds', () => {
  const newer = 'Inkform-1798790400123456790.inkform'
  const files = revisions([
    name,
    42,
    null,
    '../' + name,
    'other.png',
    name,
    newer,
  ])
  expect(files.map((f) => f.name)).toEqual([newer, name])
  expect(files[1].date.getTime()).toBe(1798790400123)
})
test('failed validation and recovery leave the working design in place', async () => {
  const calls: string[] = []
  const actions = {
    pull: async () => {
      calls.push('pull')
    },
    restore: async () => {
      calls.push('read')
      return sample()
    },
    preserve: async () => {
      calls.push('save')
      throw new Error('disk')
    },
    load: () => {
      calls.push('load')
    },
  }
  await expect(receiveRevision('../bad', actions)).rejects.toThrow()
  expect(calls).toEqual([])
  await expect(receiveRevision(name, actions)).rejects.toThrow('disk')
  expect(calls).toEqual(['pull', 'read', 'save'])
  await receiveRevision(name, {
    ...actions,
    preserve: async () => {
      calls.push('saved')
    },
  })
  expect(calls.slice(-4)).toEqual(['pull', 'read', 'saved', 'load'])
})
