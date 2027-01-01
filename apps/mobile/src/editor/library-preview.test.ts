import { expect, test } from 'bun:test'
import { canApprovePreview, previewFocus } from './library-preview'

test('preview zoom anchors a detail relative to the viewport and bounds overshoot', () => {
  const size = { width: 320, height: 480 }
  expect(previewFocus({ x: 80, y: 360 }, size)).toEqual({ x: 0.25, y: -0.25 })
  expect(previewFocus({ x: -5, y: 500 }, size)).toEqual({ x: 0.5, y: -0.5 })
  expect(previewFocus({ x: 0, y: 0 }, { width: 0, height: 0 })).toEqual({
    x: 0,
    y: 0,
  })
})

test('only a loaded, fitted and unmirrored preview with a signer can be approved', () => {
  expect(canApprovePreview(true, 'Sam', false, null)).toBe(true)
  expect(canApprovePreview(false, 'Sam', false, null)).toBe(false)
  expect(canApprovePreview(true, ' ', false, null)).toBe(false)
  expect(canApprovePreview(true, 'Sam', true, null)).toBe(false)
  expect(canApprovePreview(true, 'Sam', false, { x: 0, y: 0 })).toBe(false)
})
