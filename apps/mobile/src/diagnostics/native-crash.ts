import type { DiagnosticFiles } from './key-files'

const file = 'native-crash.txt'
const ours = /libinkform|\bInkform\+|cc\.evuo\.inkform\.|\binkform\./

export function takeNativeCrash(files: DiagnosticFiles) {
  const text = files.read(file)
  if (text === null || !files.remove(file) || !text.trim()) return undefined
  const [kind = '', message = '', build = '', time = '', ...rest] = text
    .split('\n')
    .map((line) => line.trim())
  const frames = rest.filter(Boolean)
  const place = frames.find((frame) => ours.test(frame)) ?? frames[0]
  const cause = kind === 'RustPanic' ? message : (place ?? message)
  const seconds = Number(time)
  return {
    error: {
      name: kind,
      message: message || ['Native crash', place].filter(Boolean).join(' '),
      stack: [kind, ...frames].join('\n'),
    },
    details: {
      fatal: true,
      fingerprint: ['native', kind, cause].join(':'),
      tags: { area: 'native', build },
      extra: seconds
        ? { crashedAt: new Date(seconds * 1000).toISOString() }
        : {},
    },
  }
}
