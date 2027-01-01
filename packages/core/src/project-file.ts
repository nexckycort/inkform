import * as Schema from 'effect/Schema'
import { defaultLights, gradeSchema, neutralGrade } from './adjustments.ts'
import type { Studio } from './index.ts'
import { libraryDecoder } from './library.ts'
import { stencilPresets } from './stencil.ts'
import { wrapProfiles, wrapSchema as wrap } from './wrap.ts'
const unit = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
const coordinate = Schema.Number.check(
  Schema.isBetween({ minimum: -1, maximum: 1 })
)
const dimension = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: 4096 })
)
const light = Schema.Struct({
  x: coordinate,
  y: coordinate,
  power: unit,
  color: Schema.Tuple([unit, unit, unit]),
})
const lights = Schema.Tuple([light, light])
const asset = Schema.String.check(Schema.isPattern(/^(aurora|[0-9]+)\.png$/))
const layer = Schema.Struct({
  lettering: Schema.optionalKey(
    Schema.Struct({
      text: Schema.String.check(
        Schema.isBetweenLength(1, 80),
        Schema.isPattern(/^(?:[^\r\n]*\n){0,3}[^\r\n]*$/)
      ),
      font: Schema.Literals([
        'Script',
        'Hand',
        'Serif',
        'Mono',
        'Heavy',
        'Narrow',
      ]),
    })
  ),
  mask: Schema.optionalKey(asset),
  wrap: Schema.optionalKey(wrap),
  file: asset,
  name: Schema.String,
  visible: Schema.Boolean,
  opacity: unit,
  x: coordinate,
  y: coordinate,
  scale: Schema.Number.check(Schema.isBetween({ minimum: 0.1, maximum: 4 })),
  rotation: Schema.Number,
  ink: Schema.optionalKey(Schema.Boolean),
  flip: Schema.optionalKey(Schema.Boolean),
  lights: Schema.optionalKey(lights),
  grade: Schema.optionalKey(gradeSchema),
})
const scene = Schema.Struct({
  width: dimension,
  height: dimension,
  layers: Schema.Array(layer).check(Schema.isBetweenLength(1, 12)),
  lights,
  angle: Schema.Tuple([coordinate, coordinate]),
  contrast: coordinate,
  style: Schema.Literals([
    'original',
    'noir',
    'graphite',
    'stencil',
    'transfer',
  ]),
  stencil: Schema.optionalKey(
    Schema.Struct({
      detail: unit,
      weight: unit,
      shade: unit,
      subject: Schema.optionalKey(
        Schema.Literals([
          'General',
          'Portrait',
          'Animal',
          'Flower',
          'Sculpture',
          'Drawing',
        ])
      ),
      pattern: Schema.optionalKey(Schema.Literals(['Solid', 'Dash', 'Dot'])),
      spacing: Schema.optionalKey(unit),
    })
  ),
})
export const PROJECT_VERSION = 5
const studio = Schema.Struct({
  version: Schema.Literals([1, 2, 3, 4, PROJECT_VERSION]),
  index: Schema.Int,
  entries: Schema.Array(Schema.Struct({ title: Schema.String, scene })).check(
    Schema.isBetweenLength(1, 60)
  ),
})
const decode = Schema.decodeUnknownSync(studio)
export function decodeStudio(value: unknown): Studio {
  if (
    value &&
    typeof value === 'object' &&
    'version' in value &&
    typeof value.version === 'number' &&
    value.version > PROJECT_VERSION
  )
    throw new Error('Update Inkform to open this project.')
  const project = decode(value)
  if (!project.entries[project.index]) throw new Error('Invalid history index')
  return {
    ...project,
    version: PROJECT_VERSION,
    entries: project.entries.map((entry) => {
      if (project.version >= 3 && !entry.scene.stencil)
        throw new Error('Missing stencil settings')
      return {
        title: entry.title,
        scene: {
          ...entry.scene,
          angle: [...entry.scene.angle],
          stencil: { ...(entry.scene.stencil ?? stencilPresets.Fine) },
          layers: entry.scene.layers.map((item) => {
            if (
              project.version >= 3 &&
              (item.ink === undefined || item.flip === undefined)
            )
              throw new Error('Missing layer placement')
            if (project.version >= 4 && !item.wrap)
              throw new Error('Missing anatomical wrap')
            const placement = {
              wrap:
                project.version < 4
                  ? { ...wrapProfiles.Flat }
                  : { ...item.wrap! },
              ink: item.ink ?? false,
              flip: item.flip ?? false,
            }
            if (project.version === 1)
              return {
                ...item,
                ...placement,
                lights: defaultLights(),
                grade: neutralGrade(),
              }
            if (!item.grade || !item.lights)
              throw new Error('Missing layer adjustments')
            return {
              ...item,
              ...placement,
              grade: item.grade,
              lights: item.lights.map((l) => ({ ...l, color: [...l.color] })),
            }
          }),
          lights: entry.scene.lights.map((it) => ({
            ...it,
            color: [...it.color],
          })),
        },
      }
    }),
  }
}

const decodeImage = Schema.decodeUnknownSync(
  Schema.Struct({
    file: layer.fields.file,
    width: dimension,
    height: dimension,
  })
)
const decodeParts = Schema.decodeUnknownSync(
  Schema.Array(
    Schema.Struct({ file: layer.fields.file, name: Schema.String })
  ).check(Schema.isBetweenLength(1, 3))
)
const crop = Schema.Struct({
  x: Schema.Int,
  y: Schema.Int,
  width: dimension,
  height: dimension,
})
export const engineDecoders = {
  pack: Schema.decodeUnknownSync(Schema.Struct({ name: Schema.String })),
  inspect: Schema.decodeUnknownSync(Schema.Unknown),
  unpack: decodeStudio,
  discard: Schema.decodeUnknownSync(Schema.Boolean),
  language: Schema.decodeUnknownSync(Schema.Boolean),
  library: libraryDecoder,
  brush: Schema.decodeUnknownSync(Schema.Struct({ file: asset })),
  aiPrepare: Schema.decodeUnknownSync(
    Schema.Struct({
      image: Schema.String,
      mask: Schema.optionalKey(Schema.String),
    })
  ),
  aiResult: decodeImage,
  aiDiscard: Schema.decodeUnknownSync(Schema.Boolean),
  aiUpscale: decodeImage,
  fitWrap: Schema.decodeUnknownSync(
    Schema.Struct({
      x: coordinate,
      y: coordinate,
      rotation: Schema.Number.check(
        Schema.isBetween({ minimum: -180, maximum: 180 })
      ),
      scale: layer.fields.scale,
      wrap,
    })
  ),
  bounds: Schema.decodeUnknownSync(crop),
  open: Schema.decodeUnknownSync(
    Schema.Struct({
      root: Schema.String,
      data: Schema.Unknown,
      language: Schema.optionalKey(
        Schema.NullOr(Schema.Literals(['en', 'es']))
      ),
    })
  ),
  save: Schema.decodeUnknownSync(Schema.Boolean),
  import: decodeImage,
  variant: decodeImage,
  snapshot: decodeImage,
  layout: Schema.decodeUnknownSync(
    Schema.Struct({
      width: Schema.Number,
      height: Schema.Number,
      cols: Schema.Int,
      rows: Schema.Int,
      ppi: Schema.Int,
      crop,
      stepX: Schema.Number,
      stepY: Schema.Number,
      paperWidth: Schema.Number,
      paperHeight: Schema.Number,
      mirror: Schema.Boolean,
    })
  ),
  export: Schema.decodeUnknownSync(Schema.Struct({ path: Schema.String })),
  split: decodeParts,
  cut: decodeParts,
  erase: decodeParts,
}
