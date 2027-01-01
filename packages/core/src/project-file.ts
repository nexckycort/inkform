import * as Schema from 'effect/Schema'
import { defaultLights, gradeSchema, neutralGrade } from './adjustments.ts'
import type { Studio } from './index.ts'
const unit = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
const coordinate = Schema.Number.check(
  Schema.isBetween({ minimum: -1, maximum: 1 })
)
const dimension = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: 3072 })
)
const light = Schema.Struct({
  x: coordinate,
  y: coordinate,
  power: unit,
  color: Schema.Tuple([unit, unit, unit]),
})
const lights = Schema.Tuple([light, light])
const layer = Schema.Struct({
  file: Schema.String.check(Schema.isPattern(/^(aurora|[0-9]+)\.png$/)),
  name: Schema.String,
  visible: Schema.Boolean,
  opacity: unit,
  x: coordinate,
  y: coordinate,
  scale: Schema.Number.check(Schema.isBetween({ minimum: 0.1, maximum: 4 })),
  rotation: Schema.Number,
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
  style: Schema.Literals(['original', 'noir', 'graphite', 'stencil']),
})
export const PROJECT_VERSION = 2
const studio = Schema.Struct({
  version: Schema.Literals([1, PROJECT_VERSION]),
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
    entries: project.entries.map((entry) => ({
      title: entry.title,
      scene: {
        ...entry.scene,
        angle: [...entry.scene.angle],
        layers: entry.scene.layers.map((item) => {
          if (project.version === 1)
            return { ...item, lights: defaultLights(), grade: neutralGrade() }
          if (!item.grade || !item.lights)
            throw new Error('Missing layer adjustments')
          return {
            ...item,
            grade: item.grade,
            lights: item.lights.map((l) => ({ ...l, color: [...l.color] })),
          }
        }),
        lights: entry.scene.lights.map((it) => ({
          ...it,
          color: [...it.color],
        })),
      },
    })),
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
export const engineDecoders = {
  open: Schema.decodeUnknownSync(
    Schema.Struct({ root: Schema.String, data: Schema.Unknown })
  ),
  save: Schema.decodeUnknownSync(Schema.Boolean),
  import: decodeImage,
  variant: decodeImage,
  export: Schema.decodeUnknownSync(Schema.Struct({ path: Schema.String })),
  split: decodeParts,
  cut: decodeParts,
  erase: decodeParts,
}
