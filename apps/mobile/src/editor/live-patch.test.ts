import { cc } from 'bun:ffi'
import { expect, test } from 'bun:test'

test('iOS tracker follows translation, rotation, zoom and exposure changes and freezes on loss', () => {
  const tracker = cc({
    source: new URL(
      '../../modules/inkform-engine/ios/InkPatch.test.c',
      import.meta.url
    ),
    symbols: {
      checkTracking: { args: [], returns: 'int' },
      checkPose: { args: [], returns: 'int' },
    },
  })
  try {
    expect(tracker.symbols.checkTracking()).toBe(0)
    expect(tracker.symbols.checkPose()).toBe(0)
  } finally {
    tracker.close()
  }
}, 30_000)
