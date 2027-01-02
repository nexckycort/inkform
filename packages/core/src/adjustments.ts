import * as Schema from 'effect/Schema'

/** Depth runs from behind the subject at -1 to in front of it at 1. */
export type Light = {
  x: number
  y: number
  z: number
  power: number
  color: number[]
}
/** Canvas fraction from the center to a lamp at 1. Keep in sync with light.rs. */
export const lampReach = 0.75
/** Depth of a lamp saved before version 6, when lamps moved over a sphere. */
export const frontDepth = (x: number, y: number) =>
  Math.sqrt(Math.max(0, 1 - x * x - y * y))
export const colors = [
  '#ffffff',
  '#ffb253',
  '#ff6356',
  '#e994f5',
  '#729eff',
  '#31e6d4',
] as const
export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
export const defaultLights = (): Light[] => [
  {
    x: -0.56,
    y: -0.52,
    z: frontDepth(-0.56, -0.52),
    power: 0,
    color: rgb(colors[0]),
  },
  {
    x: 0.7,
    y: 0.36,
    z: frontDepth(0.7, 0.36),
    power: 0,
    color: rgb(colors[5]),
  },
]

const control = Schema.Number.check(
  Schema.isBetween({ minimum: -1, maximum: 1 })
)
const point = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
const curve = Schema.Tuple([point, point, point])
export const gradeSchema = Schema.Struct({
  temperature: control,
  tint: control,
  saturation: control,
  hue: control,
  exposure: control,
  contrast: control,
  master: curve,
  red: curve,
  green: curve,
  blue: curve,
})
export type Grade = typeof gradeSchema.Type
export type Channel = 'master' | 'red' | 'green' | 'blue'
export const linear = (): Grade['master'] => [0.25, 0.5, 0.75]
export const neutralGrade = (): Grade => ({
  temperature: 0,
  tint: 0,
  saturation: 0,
  hue: 0,
  exposure: 0,
  contrast: 0,
  master: linear(),
  red: linear(),
  green: linear(),
  blue: linear(),
})
