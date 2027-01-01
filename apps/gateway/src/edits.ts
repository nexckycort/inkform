type StudioConfig = {
  access: string
  providerKey: string
  endpoint: string
  models: string[]
}
type Send = (url: string, init: RequestInit) => Promise<Response>

const directions: Readonly<Record<string, string>> = {
  edit: '',
  reference:
    'Create an original tattoo design inspired by the references. Present a single isolated design on white.',
  blend:
    'Blend the first composition with the other illustrations. Preserve the identity and distinctive details of each subject. Unify the lighting, perspective and linework.',
  region:
    'Modify only the transparent area of the mask. Match the surrounding linework and composition.',
  repair:
    'Reconstruct missing parts in the transparent area of the mask. Continue the surrounding contours, texture and shading seamlessly.',
  expand:
    'Extend the central design into the transparent border. Continue truncated shapes naturally. Keep the original composition centered and unchanged.',
  redesign:
    'Redesign this tattoo with a new composition while retaining its recognizable subject and visual motifs.',
  cover:
    'Design a realistic tattoo cover-up concept over the existing tattoo. Incorporate the darkest existing marks into larger dark shapes. Preserve the skin and body outside the tattoo.',
  style:
    'Render the same tattoo in the requested style. Retain its subject, proportions and layout.',
  enhance:
    'Restore fine detail, sharpen edges and remove compression artifacts. Preserve the original composition, colors, line placement and lettering.',
  lettering:
    'Create custom tattoo lettering using the exact requested text. Follow the reference layout and harmonize the letterforms with the design.',
}
const limit = 24 * 1024 * 1024
const noStore = { 'Cache-Control': 'no-store' }

async function pngSize(file: File, alpha: boolean) {
  const bytes = new Uint8Array(await file.slice(0, 33).arrayBuffer())
  const header = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]
  if (
    file.type !== 'image/png' ||
    file.size <= 33 ||
    !header.every((byte, i) => bytes[i] === byte) ||
    (alpha && bytes[25] !== 6)
  )
    return undefined
  const view = new DataView(bytes.buffer)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (Math.min(width, height) < 1 || Math.max(width, height) > 4096)
    return undefined
  return width + 'x' + height
}

async function providerRequest(form: FormData, models: string[]) {
  const fields = new Set([
    'model',
    'mode',
    'prompt',
    'image',
    'mask',
    'reference',
  ])
  for (const name of form.keys()) {
    if (
      !fields.has(name) ||
      (name !== 'reference' && form.getAll(name).length !== 1)
    )
      return undefined
  }
  const mode = form.get('mode') ?? 'edit'
  const model = form.get('model')
  const prompt = form.get('prompt')
  const image = form.get('image')
  const mask = form.get('mask')
  const refs = form.getAll('reference')
  if (
    typeof mode !== 'string' ||
    !Object.hasOwn(directions, mode) ||
    typeof model !== 'string' ||
    !models.includes(model) ||
    typeof prompt !== 'string' ||
    prompt.length > 1500 ||
    !prompt.trim() ||
    (mode === 'reference' ? image !== null : !(image instanceof File)) ||
    (mode === 'reference' || mode === 'blend'
      ? refs.length < 1 || refs.length > 4
      : refs.length !== 0) ||
    (['region', 'repair', 'expand'].includes(mode)
      ? !(mask instanceof File)
      : mask !== null)
  )
    return undefined
  const inputs = image instanceof File ? [image, ...refs] : refs
  if (!inputs.every((input) => input instanceof File)) return undefined
  const total = inputs.reduce(
    (size, input) => size + input.size,
    mask instanceof File ? mask.size : 0
  )
  if (total > limit) return undefined
  const sizes = await Promise.all(inputs.map((input) => pngSize(input, false)))
  if (sizes.some((size) => !size)) return undefined
  const body = new FormData()
  for (const [index, input] of inputs.entries()) {
    body.append(
      inputs.length > 1 ? 'image[]' : 'image',
      input,
      'input-' + (index + 1) + '.png'
    )
  }
  if (mask instanceof File) {
    if ((await pngSize(mask, true)) !== sizes[0]) return undefined
    body.append('mask', mask, 'mask.png')
  }
  const instruction = directions[mode]
  body.append('prompt', [instruction, prompt.trim()].filter(Boolean).join('\n'))
  body.append('model', model)
  return body
}

export function createEditor(config: StudioConfig, send: Send = fetch) {
  const endpoint = new URL(config.endpoint)
  if (
    !config.access.trim() ||
    !config.providerKey.trim() ||
    config.access === config.providerKey ||
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    !config.models.length ||
    config.models.length > 4 ||
    new Set(config.models).size !== config.models.length ||
    config.models.some((model) => !model.trim() || model.length > 100)
  )
    throw new Error('Check the server configuration')
  return async (request: Request) => {
    if (request.headers.get('Authorization') !== 'Bearer ' + config.access)
      return new Response(null, { status: 401 })
    const path = new URL(request.url).pathname
    if (path === '/models' && request.method === 'GET')
      return Response.json(config.models, {
        headers: { ...noStore, 'X-Inkform-Edits': '2' },
      })
    if (path !== '/edit' || request.method !== 'POST')
      return new Response(null, { status: 404 })
    const form = await request.formData().catch(() => null)
    const body = form && (await providerRequest(form, config.models))
    if (!body) return new Response(null, { status: 400 })
    try {
      const response = await send(config.endpoint, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + config.providerKey },
        body,
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(180000)]),
      })
      if (response.ok) {
        const data = await response.json()
        const result = data?.data?.[0]?.b64_json
        if (
          typeof result === 'string' &&
          result.length > 0 &&
          result.length <= limit
        )
          return Response.json({ image: result }, { headers: noStore })
      }
    } catch {}
    return new Response(null, { status: 502 })
  }
}
