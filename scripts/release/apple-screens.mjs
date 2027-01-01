import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { apple } from './apple-client.mjs'

const versions = await apple(
  'apps/6855169486/appStoreVersions?filter[platform]=IOS'
)
const draft = versions.find(
  (v) =>
    v.attributes.versionString === '0.1.0' &&
    v.attributes.appStoreState === 'PREPARE_FOR_SUBMISSION'
)
if (!draft) throw Error('Expected the first iOS draft')
const entries = await apple(
  'appStoreVersions/' + draft.id + '/appStoreVersionLocalizations'
)
const listing = entries.find((l) => l.attributes.locale === 'es-MX')
const sets = await apple(listing.type + '/' + listing.id + '/appScreenshotSets')
const link = ({ type, id }) => ({ data: { type, id } })
for (const screenshotDisplayType of [
  'APP_IPHONE_67',
  'APP_IPAD_PRO_3GEN_129',
]) {
  const fileName = screenshotDisplayType + '.png'
  const bytes = readFileSync('screens/' + fileName)
  const sourceFileChecksum = createHash('md5').update(bytes).digest('hex')
  const set =
    sets.find(
      (s) => s.attributes.screenshotDisplayType === screenshotDisplayType
    ) ??
    (await apple(
      'appScreenshotSets',
      {
        type: 'appScreenshotSets',
        attributes: { screenshotDisplayType },
        relationships: { appStoreVersionLocalization: link(listing) },
      },
      'POST'
    ))
  const existing = await apple(
    'appScreenshotSets/' + set.id + '/appScreenshots'
  )
  let item = existing.find(
    (s) => s.attributes.sourceFileChecksum === sourceFileChecksum
  )
  if (!item) {
    if (existing.length)
      throw Error('Check existing screenshots before adding more')
    item = await apple(
      'appScreenshots',
      {
        type: 'appScreenshots',
        attributes: { fileName, fileSize: bytes.length },
        relationships: { appScreenshotSet: link(set) },
      },
      'POST'
    )
    for (const op of item.attributes.uploadOperations) {
      const headers = Object.fromEntries(
        op.requestHeaders.map((h) => [h.name, h.value])
      )
      const result = await fetch(op.url, {
        headers,
        method: op.method,
        body: bytes.subarray(op.offset, op.offset + op.length),
      })
      if (!result.ok) throw Error('Image upload failed: ' + result.status)
    }
    await apple('appScreenshots/' + item.id, {
      type: item.type,
      id: item.id,
      attributes: { uploaded: true, sourceFileChecksum },
    })
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const saved = await apple('appScreenshots/' + item.id)
    const state = saved.attributes.assetDeliveryState
    if (state.state === 'COMPLETE') {
      console.log('Verified', fileName)
      break
    }
    if (state.state === 'FAILED' || attempt === 29)
      throw Error(JSON.stringify(state))
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
}
