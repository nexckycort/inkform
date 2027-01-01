import type { PrintOptions } from '@inkform/core'

export type Printer = { name: string; measured: number }

export function printer(name: string, reading: string): Printer | undefined {
  const measured = Number(reading.replace(',', '.'))
  name = name.trim()
  if (
    !name ||
    name.length > 48 ||
    !/^\d{2}([.,]\d{1,2})?$/.test(reading) ||
    measured < 40 ||
    measured > 60
  )
    return undefined
  return { name, measured }
}

export function readPrinters(raw: unknown): Printer[] {
  if (typeof raw !== 'string') throw new Error()
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data)) throw new Error()
  const names = new Set<string>()
  return data.map((value) => {
    const item =
      typeof value?.name === 'string' &&
      typeof value.measured === 'number' &&
      printer(value.name, String(value.measured))
    if (!item || names.has(item.name)) throw new Error()
    names.add(item.name)
    return item
  })
}

export function calibrate(options: PrintOptions, profile?: Printer) {
  if (!profile || options.format !== 'pdf') return options
  const scale = 50 / profile.measured
  return {
    ...options,
    millimeters: options.millimeters * scale,
    ...(options.strokeMm ? { strokeMm: options.strokeMm * scale } : {}),
  }
}
