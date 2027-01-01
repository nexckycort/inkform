import { expect, test } from 'bun:test'
import { createEditor } from './edits.ts'
test('server keeps upstream credential private and accepts only configured models', async () => {
  const handler = createEditor(
    {
      endpoint: 'https://example.invalid/edits',
      providerKey: 'provider',
      access: 'session',
      models: ['a', 'b'],
    },
    async (_, init) => {
      expect(new Headers(init.headers).get('Authorization')).toBe(
        'Bearer provider'
      )
      return Response.json({ data: [{ b64_json: 'mock' }] })
    }
  )
  const url = 'http://localhost/edit'
  expect((await handler(new Request(url))).status).toBe(401)
  const form = new FormData()
  form.append(
    'image',
    new File(['fixture'], 'original.png', { type: 'image/png' })
  )
  form.append('prompt', 'test')
  const request = () =>
    handler(
      new Request(url, {
        method: 'POST',
        body: form,
        headers: { Authorization: 'Bearer session' },
      })
    )
  form.set('model', 'c')
  expect((await request()).status).toBe(400)
  form.set('model', 'a')
  expect(await (await request()).json()).toEqual({ image: 'mock' })
})
