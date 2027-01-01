import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
const read = (path: string) =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('public policies identify support, offline processing and sensitive exports', () => {
  for (const policy of [
    read('../../docs/privacy.html'),
    read('src/pages/privacidad.astro'),
  ]) {
    for (const marker of [
      'hello@evuo.cc',
      'Coding Labs Dev',
      'Inkform',
      'Bluetooth',
      'PSD',
      '16',
    ])
      expect(policy).toContain(marker)
  }
})
test('the site deploys only static assets to Pages', () => {
  const config = read('wrangler.jsonc')
  expect(config).toContain('"pages_build_output_dir": "./dist"')
  expect(config).not.toContain('"main"')
  expect(read('astro.config.mjs')).not.toContain('adapter:')
})
