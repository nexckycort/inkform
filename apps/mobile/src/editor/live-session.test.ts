import { expect, test } from 'bun:test'
import { type CameraStatus, preparePreview } from './live-session.ts'

function open(allowed: boolean) {
  const events: string[] = []
  const png = Promise.withResolvers<string>()
  const close = preparePreview({
    authorize: async () => allowed,
    render: () => {
      events.push('export')
      return png.promise
    },
    ready: (path) => events.push('show ' + path),
    remove: (path) => events.push('remove ' + path),
    fail: (status: CameraStatus) => events.push(status),
  })
  return { close, events, png }
}

test('permission denial skips export and mounting', async () => {
  const { events } = open(false)
  await Promise.resolve()
  expect(events).toEqual(['denied'])
})

test('closing during authorization prevents camera startup', async () => {
  const { events, close } = open(true)
  close()
  await Promise.resolve()
  expect(events).toEqual([])
})

test('an abandoned export is removed without opening the camera', async () => {
  const { events, close, png } = open(true)
  await Promise.resolve()
  close()
  png.resolve('late')
  await Promise.resolve()
  expect(events).toEqual(['export', 'remove late'])
})

test('a successful export is kept until dismissal and deleted once', async () => {
  const { events, close, png } = open(true)
  await Promise.resolve()
  png.resolve('design')
  await Promise.resolve()
  expect(events).toEqual(['export', 'show design'])
  close()
  close()
  expect(events.at(-1)).toBe('remove design')
  expect(events).toHaveLength(3)
})

test('export failure never starts the camera', async () => {
  const { events, png } = open(true)
  await Promise.resolve()
  png.reject(new Error('No ink'))
  await Promise.resolve()
  expect(events).toEqual(['export', 'invalid'])
})
