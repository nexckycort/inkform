import * as Schema from 'effect/Schema'

const amount = Schema.optionalKey(
  Schema.Number.check(Schema.isBetween({ minimum: -1, maximum: 1 }))
)
const settings = {
  text: Schema.String.check(
    Schema.isBetweenLength(1, 80),
    Schema.isPattern(/^(?:[^\r\n\u2028\u2029]*\n){0,3}[^\r\n\u2028\u2029]*$/)
  ),
  curve: amount,
  tracking: amount,
  warp: amount,
}
export const letteringSchema = Schema.Union([
  Schema.Struct({
    ...settings,
    font: Schema.Literals([
      'Script',
      'Hand',
      'Serif',
      'Mono',
      'Heavy',
      'Narrow',
    ]),
  }),
  Schema.Struct({
    ...settings,
    font: Schema.Literal('Local'),
    fontId: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  }),
])
export type LetteringSpec = typeof letteringSchema.Type
