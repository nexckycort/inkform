import { readFileSync } from 'node:fs'
import { apple } from './apple-client.mjs'
import { setup, distribution } from './apple-setup.mjs'

const root = 'apps/6855169486'
const app = await apple(root)
if (app.attributes.bundleId !== 'cc.evuo.inkform') throw Error('Unexpected app')
const versionString = JSON.parse(readFileSync('apps/mobile/app.json')).expo
  .version
if (versionString !== '0.1.0') throw Error('Initial setup only')
const versions = await apple(root + '/appStoreVersions?filter[platform]=IOS')
const drafts = versions.filter(
  (v) => v.attributes.appStoreState === 'PREPARE_FOR_SUBMISSION'
)
if (drafts.length !== 1) throw Error('Expected one editable iOS version')
const [{ id, type, attributes }] = drafts
const path = type + '/' + id
if (attributes.versionString !== versionString) {
  if (attributes.versionString !== '1.0' || versionString !== '0.1.0')
    throw Error('Unexpected draft')
  await apple(path, { type, id, attributes: { versionString } })
}
console.log('Draft', (await apple(path)).attributes.versionString)
const locales = await apple(path + '/appStoreVersionLocalizations')
for (const local of locales) {
  const { locale, description, keywords, supportUrl, marketingUrl } =
    local.attributes
  console.log('Listing', locale, {
    description: !!description,
    keywords: !!keywords,
    supportUrl,
    marketingUrl,
  })
  if (locale === 'es-MX') {
    const read = (key) =>
      readFileSync(
        'apps/mobile/store/app-store/es-MX/' + key + '.txt',
        'utf8'
      ).trim()
    const values = {
      description: description || read('description'),
      keywords: keywords || read('keywords'),
      supportUrl: supportUrl || 'https://inkform.evuo.cc/',
      marketingUrl: marketingUrl || 'https://inkform.evuo.cc/',
    }
    const updated = await apple(local.type + '/' + local.id, {
      type: local.type,
      id: local.id,
      attributes: values,
    })
    console.log(
      'Listing verified',
      Object.keys(values).every((k) => updated.attributes[k] === values[k])
    )
  }
  const sets = await apple(
    'appStoreVersionLocalizations/' + local.id + '/appScreenshotSets'
  )
  for (const set of sets) {
    const screens = await apple(
      'appScreenshotSets/' + set.id + '/appScreenshots'
    )
    console.log(
      'Screenshots',
      set.attributes.screenshotDisplayType,
      screens.length
    )
  }
}
console.log('Copyright provided', !!attributes.copyright)
async function check(route, report) {
  try {
    report(await apple(route))
  } catch (error) {
    console.log(route, JSON.parse(error.message)[0].code)
  }
}
await check(path + '/appStoreReviewDetail', (detail) => {
  const fields = [
    'contactFirstName',
    'contactLastName',
    'contactPhone',
    'contactEmail',
  ]
  console.log(
    'Missing reviewer fields',
    fields.filter((k) => !detail?.attributes[k])
  )
})
await check(root + '/appPriceSchedule', (price) =>
  console.log('Price schedule', !!price)
)
await check(root + '/appAvailabilityV2', (availability) =>
  console.log('Availability', !!availability)
)
const infos = await apple(root + '/appInfos')
for (const info of infos) {
  const item = 'appInfos/' + info.id
  const category = await apple(item + '/primaryCategory')
  if (!category)
    await apple(item, {
      type: info.type,
      id: info.id,
      relationships: {
        primaryCategory: {
          data: { type: 'appCategories', id: 'GRAPHICS_AND_DESIGN' },
        },
      },
    })
  console.log('Category', (await apple(item + '/primaryCategory')).id)
  await check(item + '/ageRatingDeclaration', (rating) =>
    console.log(
      'Rating fields missing',
      Object.values(rating.attributes).filter((x) => x === null).length
    )
  )
}
await check('builds?filter[app]=6855169486&limit=10', (builds) =>
  console.log(
    'Builds',
    builds.map((b) => [
      b.attributes.version,
      b.attributes.processingState,
      b.attributes.usesNonExemptEncryption,
    ])
  )
)

if (infos.length !== 1 || versionString !== '0.1.0')
  throw Error('Expected initial release')
await Promise.all([setup(drafts[0], infos[0]), distribution()])
