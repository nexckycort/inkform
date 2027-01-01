import { expect, test } from 'bun:test'
import { letteringPreview } from './lettering-preview'

test('a drag keeps one render active and replaces queued settings', async () => {
  const frames: (string | null)[] = []
  const preview = letteringPreview((frame) => frames.push(frame))
  const first = Promise.withResolvers<string>()
  const done = preview.request(() => first.promise)
  let redundant = false
  void preview.request(async () => {
    redundant = true
    return 'second'
  })
  void preview.request(async () => 'last')
  expect(frames).toEqual([])
  first.resolve('first')
  await done
  expect(redundant).toBe(false)
  expect(frames).toEqual(['first', 'last'])
})

test('closing drops pending previews and a new request can recover from errors', async () => {
  const frames: (string | null)[] = []
  const preview = letteringPreview((frame) => frames.push(frame))
  const done = preview.request(async () => 'stale')
  void preview.request(async () => 'cancelled')
  preview.cancel()
  await done
  await preview.request(async () => {
    throw new Error('Missing font')
  })
  await preview.request(async () => 'recovered')
  expect(frames).toEqual([null, 'recovered'])
})
