import * as Schema from 'effect/Schema'

const unit = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
const signed = Schema.Number.check(
  Schema.isBetween({ minimum: -1, maximum: 1 })
)
const pin = Schema.Tuple([signed, signed])

export const wrapSchema = Schema.Struct({
  skin: Schema.optionalKey(unit),
  cover: Schema.optionalKey(unit),
  curve: unit,
  taper: signed,
  bend: signed,
  dome: unit,
  joint: Schema.optionalKey(signed),
  pivot: Schema.optionalKey(signed),
  texture: Schema.optionalKey(unit),
  age: Schema.optionalKey(unit),
  occlusion: Schema.optionalKey(unit),
  mesh: Schema.optionalKey(
    Schema.Array(pin).check(Schema.isBetweenLength(9, 9))
  ),
})
export type Wrap = typeof wrapSchema.Type

export const wrapProfiles = {
  Flat: { curve: 0, taper: 0, bend: 0, dome: 0 },
  Arm: { curve: 0.82, taper: 0.36, bend: 0, dome: 0 },
  Leg: { curve: 0.68, taper: 0.51, bend: 0, dome: 0.16 },
  Shoulder: { curve: 0.77, taper: -0.16, bend: 0, dome: 0.94 },
  Back: { curve: 0.43, taper: 0.24, bend: 0, dome: 0.22 },
  Sleeve: { curve: 0.91, taper: 0.57, bend: -0.12, dome: 0.08, joint: 0.28 },
  Elbow: { curve: 0.7, taper: 0.15, bend: 0, dome: 0.32, joint: -0.55 },
  Knee: { curve: 0.57, taper: 0.26, bend: 0, dome: 0.65, joint: 0.2 },
} satisfies Record<string, Wrap>
