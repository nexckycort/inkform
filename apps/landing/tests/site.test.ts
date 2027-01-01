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
      '<p>evuo ',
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

test('search engines use the custom domain for the site and sitemap', () => {
  const origin = 'https://inkform.evuo.cc'
  expect(read('astro.config.mjs')).toContain("site: '" + origin + "'")
  expect(read('public/robots.txt')).toContain(
    'Sitemap: ' + origin + '/sitemap-index.xml'
  )
})

test('the footer credits evuo', () => {
  expect(read('src/layouts/Site.astro')).toContain(
    '<a href="https://evuo.cc">evuo</a>'
  )
})
