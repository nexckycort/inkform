import { createEditor } from './edits.ts'
const { ACCESS_TOKEN, PROVIDER_KEY, EDIT_ENDPOINT, MODELS } = Bun.env
Bun.serve({
  hostname: '127.0.0.1',
  port: Number(Bun.env.PORT || 3030),
  maxRequestBodySize: 25 * 1024 * 1024,
  idleTimeout: 210,
  fetch: createEditor({
    access: ACCESS_TOKEN ?? '',
    providerKey: PROVIDER_KEY ?? '',
    endpoint: EDIT_ENDPOINT ?? '',
    models: (MODELS ?? '')
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean),
  }),
})
