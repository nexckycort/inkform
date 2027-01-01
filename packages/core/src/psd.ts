import * as Schema from 'effect/Schema'

const side = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 4096 }))
const raster = Schema.Struct({
  file: Schema.String.check(Schema.isPattern(/^[0-9]+\.png$/)),
  name: Schema.String.check(Schema.isBetweenLength(1, 255)),
  visible: Schema.Boolean,
  opacity: Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
})

export const psdDecoders = {
  importPsd: Schema.decodeUnknownSync(
    Schema.Struct({
      width: side,
      height: side,
      layers: Schema.Array(raster).check(Schema.isBetweenLength(1, 12)),
    })
  ),
  exportPsd: Schema.decodeUnknownSync(
    Schema.Struct({
      path: Schema.String.check(Schema.isPattern(/\/Inkform-[0-9]+\.psd$/)),
    })
  ),
}
