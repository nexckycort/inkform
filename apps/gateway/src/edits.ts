type StudioConfig = {
  access: string
  providerKey: string
  endpoint: string
  models: string[]
}
type Send = (url: string, init: RequestInit) => Promise<Response>
export function createEditor(config: StudioConfig, send: Send = fetch) {
  if (
    !config.access ||
    !config.providerKey ||
    !config.endpoint.startsWith('https://') ||
    !config.models.length ||
    config.models.length > 4
  )
    throw new Error('Check the server configuration')
  return async (request: Request) => {
    if (request.headers.get('Authorization') !== 'Bearer ' + config.access)
      return new Response(null, { status: 401 })
    const path = new URL(request.url).pathname
    if (path === '/models' && request.method === 'GET')
      return Response.json(config.models)
    if (path !== '/edit' || request.method !== 'POST')
      return new Response(null, { status: 404 })
    const form = await request.formData().catch(() => null)
    const image = form?.get('image'),
      prompt = form?.get('prompt'),
      model = form?.get('model')
    if (
      !(image instanceof File) ||
      image.type !== 'image/png' ||
      image.size > 24 * 1024 * 1024 ||
      typeof prompt !== 'string' ||
      !prompt.trim() ||
      prompt.length > 1500 ||
      typeof model !== 'string' ||
      !config.models.includes(model)
    )
      return new Response(null, { status: 400 })
    const body = new FormData()
    body.append('image', image, 'design.png')
    body.append('prompt', prompt)
    body.append('model', model)
    try {
      const response = await send(config.endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + config.providerKey },
        body,
        signal: AbortSignal.timeout(180000),
      })
      if (response.ok) {
        const data = await response.json()
        const result = data?.data?.[0]?.b64_json
        if (
          typeof result === 'string' &&
          result.length > 0 &&
          result.length <= 24 * 1024 * 1024
        )
          return Response.json(
            { image: result },
            { headers: { 'Cache-Control': 'no-store' } }
          )
      }
    } catch {}
    return new Response(null, { status: 502 })
  }
}
