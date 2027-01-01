import { expect, test } from 'bun:test'
import { printer, readPrinters, calibrate } from './calibration'

test('save independent named profiles and reject invalid data', () => {
  const a = printer('  Studio  ', '48,25')
  const b = printer('Mobile', '51.5')
  expect(a).toEqual({ name: 'Studio', measured: 48.25 })
  expect(readPrinters(JSON.stringify([a, b]))).toEqual([a, b])
  for (const invalid of ['', '39.99', '60.01', '50e0', 'NaN', '45.123'])
    expect(printer('Studio', invalid)).toBeUndefined()
  expect(printer('  ', '50')).toBeUndefined()
  for (const bad of [
    null,
    '{}',
    '[null]',
    JSON.stringify([a, a]),
    '[{"name":"test","measured":"50"}]',
  ])
    expect(() => readPrinters(bad)).toThrow()
})

test('compensate only PDF artwork and line width while preserving the requested dimensions', () => {
  const options = {
    format: 'pdf',
    millimeters: 120,
    strokeMm: 0.5,
    axis: 'height',
    mirror: true,
    paper: 'Letter',
    thermal: 300,
  } as const
  for (const measured of [40, 48.25, 50, 55, 60]) {
    const profile = { name: 'Studio', measured }
    const output = calibrate(options, profile)
    expect((output.millimeters * measured) / 50).toBeCloseTo(120)
    expect(((output.strokeMm ?? 0) * measured) / 50).toBeCloseTo(0.5)
    expect(output.mirror).toBe(true)
    const svg = { ...options, format: 'svg' } as const
    expect(calibrate(svg, profile)).toBe(svg)
  }
  expect(calibrate(options)).toBe(options)
  expect(options.millimeters).toBe(120)
})
