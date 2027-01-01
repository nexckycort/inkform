import { expect, test } from 'bun:test'
import { sample, type Studio } from '@inkform/core'
import {
  receiveRevision,
  revisions,
  createAutoSync,
  validPassphrase,
} from './sync'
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

test('auto sync coalesces edits and never follows another canvas', async () => {
  const uploads: Studio[] = []
  const first = sample()
  const sync = createAutoSync(
    async (data) => {
      uploads.push(data)
    },
    () => {},
    1
  )
  sync.start(first, 'too short')
  await Bun.sleep(10)
  expect(uploads).toHaveLength(0)
  expect(validPassphrase('             ')).toBe(false)
  sync.start(first, 'one long passphrase')
  const next = { ...first }
  sync.schedule(next)
  await Bun.sleep(10)
  expect(uploads).toHaveLength(1)
  expect(uploads[0]).toBe(next)
  sync.schedule(first)
  sync.schedule(sample())
  await Bun.sleep(10)
  expect(uploads).toHaveLength(1)
})

test('automatic writes are serialized and stop on failure or disconnect', async () => {
  const gate = Promise.withResolvers<void>()
  const states: string[] = []
  let writes = 0
  const data = sample()
  const sync = createAutoSync(
    async () => {
      writes++
      if (writes === 1) return gate.promise
      throw new Error('offline')
    },
    (state) => states.push(state),
    1
  )
  sync.start(data, 'one long passphrase')
  await Bun.sleep(10)
  sync.schedule(data)
  sync.schedule(data)
  await Bun.sleep(10)
  expect(writes).toBe(1)
  gate.resolve()
  await Bun.sleep(10)
  expect(states.at(-1)).toBe('failed')
  sync.schedule(data)
  await Bun.sleep(10)
  expect(writes).toBe(2)
  sync.start(data, 'one long passphrase')
  sync.stop()
  await Bun.sleep(10)
  expect(writes).toBe(2)
})
