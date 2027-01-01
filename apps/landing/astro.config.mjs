import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://inkform.evuo.cc',
  output: 'static',
  integrations: [sitemap({ filter: (url) => !url.endsWith('/404') })],
  build: { inlineStylesheets: 'always' },
})
