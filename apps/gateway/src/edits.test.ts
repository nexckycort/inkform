import { expect, test } from 'bun:test'
import { createEditor } from './edits.ts'

const config = {
  endpoint: 'https://example.invalid/edits',
  providerKey: 'provider',
  access: 'session',
  models: ['a', 'b'],
}
const headers = { Authorization: 'Bearer session' }
const url = 'https://test.invalid'
function png(width = 1, color = 6) {
  const data = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==',
    'base64'
  )
  data.writeUInt32BE(width, 16)
  data[25] = color
  return new File([data], 'private-name.png', { type: 'image/png' })
}
function edit(mode?: string) {
  const form = new FormData()
  form.set('model', 'a')
  form.set('prompt', 'the artist request')
  if (mode) form.set('mode', mode)
  if (mode !== 'reference') form.set('image', png())
  return form
}
function asForm(request: RequestInit) {
  if (!(request.body instanceof FormData))
    throw new Error('Expected multipart input')
  return request.body
}
function mock() {
  const calls: RequestInit[] = []
  const handle = createEditor(config, async (_, init) => {
    calls.push(init)
    return Response.json({ data: [{ b64_json: 'mock' }] })
  })
  return {
    calls,
    handle,
    post: (body: FormData) =>
      handle(new Request(url + '/edit', { method: 'POST', headers, body })),
  }
}

test('authentication and model discovery never make an upstream request', async () => {
  const { handle, calls } = mock()
  expect((await handle(new Request(url + '/models'))).status).toBe(401)
  expect(
    (await handle(new Request(url + '/edit', { method: 'POST', body: edit() })))
      .status
  ).toBe(401)
  const response = await handle(new Request(url + '/models', { headers }))
  expect(response.headers.get('X-Inkform-Edits')).toBe('2')
  expect(await response.json()).toEqual(['a', 'b'])
  expect(calls).toHaveLength(0)
  expect(() =>
    createEditor({ ...config, endpoint: 'http://example.invalid' })
  ).toThrow()
  expect(() =>
    createEditor({ ...config, providerKey: config.access })
  ).toThrow()
})

test('the legacy single PNG contract still works and credentials stay separate', async () => {
  const { calls, post } = mock()
  const response = await post(edit())
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ image: 'mock' })
  expect(new Headers(calls[0]!.headers).get('Authorization')).toBe(
    'Bearer provider'
  )
  expect(calls[0]!.redirect).toBe('error')
  const body = asForm(calls[0]!)
  const upload = body.get('image')
  if (!(upload instanceof File)) throw new Error('Expected PNG')
  expect(upload.name).toBe('input-1.png')
  expect(body.get('prompt')).toBe('the artist request')
  expect(body.get('model')).toBe('a')
})

test('reference creation omits canvas, blend sends it first, files lose original names', async () => {
  await Promise.all(
    ['reference', 'blend'].map(async (mode) => {
      const { calls, post } = mock()
      const form = edit(mode)
      form.append('reference', png(2))
      form.append('reference', png(3))
      expect((await post(form)).status).toBe(200)
      const body = asForm(calls[0]!)
      const images = body.getAll('image[]')
      if (!images.every((file) => file instanceof File))
        throw new Error('Expected PNGs')
      const widths = await Promise.all(
        images.map(async (image) =>
          new DataView(await image.arrayBuffer()).getUint32(16)
        )
      )
      expect(widths).toEqual(mode === 'blend' ? [1, 2, 3] : [2, 3])
      expect(images.every((image) => !image.name.includes('private'))).toBe(
        true
      )
      expect(body.has('image')).toBe(false)
      expect(body.has('mask')).toBe(false)
    })
  )
})

test('all tools customize the instruction and only masked operations forward a mask', async () => {
  const prompts = new Set<string>()
  await Promise.all(
    [
      'region',
      'repair',
      'expand',
      'redesign',
      'cover',
      'style',
      'lettering',
      'enhance',
    ].map(async (mode) => {
      const { calls, post } = mock()
      const form = edit(mode)
      const masked = ['region', 'repair', 'expand'].includes(mode)
      if (masked) form.set('mask', png())
      expect((await post(form)).status).toBe(200)
      const body = asForm(calls[0]!)
      expect(body.has('mask')).toBe(masked)
      const prompt = body.get('prompt')
      if (typeof prompt !== 'string') throw new Error('Expected text prompt')
      expect(prompt.endsWith('\nthe artist request')).toBe(true)
      prompts.add(prompt)
    })
  )
  expect(prompts.size).toBe(8)
})

test('malformed, ambiguous and unexpected inputs are rejected before billing', async () => {
  const { calls, post } = mock()
  const invalid: FormData[] = []
  for (const [name, value] of [
    ['model', 'unknown'],
    ['prompt', ' '],
    ['prompt', 'a'.repeat(1501)],
    ['mode', 'constructor'],
    ['mode', 'reference'],
    ['mode', 'region'],
    ['mode', 'blend'],
    ['reference', png()],
    ['mask', png()],
    ['image', png(4097)],
    ['image', new File(['junk'], 'fake.png', { type: 'image/png' })],
  ] as const) {
    const form = edit()
    form.set(name, value)
    invalid.push(form)
  }
  for (const bad of [png(2), png(1, 2), 'junk']) {
    const form = edit('region')
    form.append('mask', bad)
    invalid.push(form)
  }
  const form = edit('reference')
  for (let i = 0; i < 5; i++) form.append('reference', png())
  invalid.push(form)
  const duplicate = edit()
  duplicate.append('model', 'b')
  invalid.push(duplicate)
  const responses = await Promise.all(invalid.map(post))
  for (const response of responses) expect(response.status).toBe(400)
  expect(calls).toHaveLength(0)
})

test('provider failures do not leak exception text or trigger retries', async () => {
  let count = 0
  const handle = createEditor(config, async () => {
    count++
    throw new Error('private')
  })
  const response = await handle(
    new Request(url + '/edit', { method: 'POST', headers, body: edit() })
  )
  expect(response.status).toBe(502)
  expect(await response.text()).toBe('')
  expect(count).toBe(1)
})
