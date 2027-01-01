import type { ImageFile, Stroke } from '@inkform/core'

export const modes = {
  edit: ['Edit design', 'Describe a change to the visible canvas.'],
  reference: [
    'From references',
    'Create a new design from 1–4 photos. Your canvas stays on this device.',
  ],
  blend: [
    'Blend',
    'Combine the visible canvas with 1–4 references. Describe which elements to keep.',
  ],
  region: [
    'Edit selection',
    'In Brush, choose Select. Paint the area to change and return here without extracting it.',
  ],
  repair: [
    'Fill gaps',
    'Choose Select in Brush, paint the gap and return here to reconstruct it.',
  ],
  expand: [
    'Expand',
    'Continue the design into a new border on all four sides. The center may be scaled down to fit.',
  ],
  redesign: ['Redesign', 'Keep the subject and explore a new composition.'],
  cover: [
    'Cover-up',
    'Start with a photo of the existing tattoo on the canvas. Review the proposed coverage with an artist.',
  ],
  style: ['Change style', 'Choose a tattoo style or describe your own.'],
  lettering: [
    'Lettering',
    'Type the exact words in quotes and describe the lettering. Check the spelling before using a result.',
  ],
  enhance: [
    'Enhance',
    'Restore fine detail with the model, then resize locally up to 2×, with a 4096 px limit.',
  ],
} as const
export type Mode = keyof typeof modes
export type Input = { image: string; mask?: string }
export type Variant = ImageFile & { model: string }

export function editPlan(
  mode: Mode,
  strokes: Stroke[],
  references: string[],
  t: (copy: string) => string = (copy) => copy
) {
  const usesRefs = mode === 'reference' || mode === 'blend'
  const refs = usesRefs ? references : []
  const brush = mode === 'region' || mode === 'repair'
  const mask = brush || mode === 'expand'
  const canvas = mode !== 'reference'
  const inputs = [
    ...(canvas ? [t('the entire visible canvas')] : []),
    ...(mask ? [t('a mask')] : []),
    ...(refs.length
      ? [refs.length + ' ' + t(refs.length === 1 ? 'reference' : 'references')]
      : []),
    t('your prompt'),
  ]
  return {
    mode,
    refs,
    canvas,
    mask,
    strokes: brush ? strokes : [],
    inputs: inputs.join(', '),
    ready:
      (!brush ||
        strokes.some(
          (stroke) => !stroke.restore && stroke.points.length > 0
        )) &&
      (!usesRefs || (refs.length > 0 && refs.length <= 4)),
    usesRefs,
  }
}

export function uploads(plan: ReturnType<typeof editPlan>, source?: Input) {
  const files: { field: string; file: string }[] = []
  if (!plan.ready) throw new Error('Check the selected images or brush area.')
  if (plan.canvas) {
    if (!source?.image) throw new Error('Missing design.')
    files.push({ field: 'image', file: source.image })
    if (plan.mask) {
      if (!source.mask) throw new Error('Missing edit mask.')
      files.push({ field: 'mask', file: source.mask })
    }
  }
  return [...files, ...plan.refs.map((file) => ({ field: 'reference', file }))]
}

export function parseModels(data: unknown) {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length > 4 ||
    new Set(data).size !== data.length ||
    !data.every(
      (model): model is string =>
        typeof model === 'string' && !!model.trim() && model.length <= 100
    )
  )
    throw new Error('Invalid server model list.')
  return data
}

export function parseResult(data: unknown) {
  if (
    !data ||
    typeof data !== 'object' ||
    !('image' in data) ||
    typeof data.image !== 'string' ||
    !data.image.length ||
    data.image.length > 24 * 1024 * 1024
  )
    throw new Error('Invalid model response.')
  return data.image
}

export function upscaleSize({
  width,
  height,
}: {
  width: number
  height: number
}) {
  const factor = Math.min(2, 4096 / Math.max(width, height))
  return Math.round(width * factor) + ' × ' + Math.round(height * factor)
}

export async function generateVariants(
  plan: ReturnType<typeof editPlan>,
  models: string[],
  signal: AbortSignal,
  actions: {
    formatError?: (message: string) => string
    prepare: () => Promise<Input>
    discard: (input: Input) => Promise<void>
    generate: (
      model: string,
      files: ReturnType<typeof uploads>,
      source?: Input
    ) => Promise<ImageFile>
  }
) {
  const variants: Variant[] = []
  const failures: string[] = []
  if (signal.aborted || !plan.ready || !models.length)
    return { variants, failures }
  const source = plan.canvas ? await actions.prepare() : undefined
  try {
    const files = uploads(plan, source)
    for (const model of models) {
      if (signal.aborted) break
      try {
        // oxlint-disable-next-line no-await-in-loop -- Only one billable request and image decode may be active at a time.
        const result = await actions.generate(model, files, source)
        if (!signal.aborted) variants.push({ ...result, model })
      } catch (error) {
        if (!signal.aborted) {
          const message =
            error instanceof Error ? error.message : 'Generation failed.'
          failures.push(
            model + ' · ' + (actions.formatError?.(message) ?? message)
          )
        }
      }
    }
    return { variants, failures }
  } finally {
    if (source) await actions.discard(source)
  }
}
