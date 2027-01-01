import { apple } from './apple-client.mjs'
import { readFileSync } from 'node:fs'

const root = 'apps/6855169486'
const app = await apple(root)
if (app.attributes.bundleId !== 'cc.evuo.inkform') throw Error('Unexpected app')
const versionString = JSON.parse(readFileSync('apps/mobile/app.json')).expo.version
const versions = await apple(root + '/appStoreVersions?filter[platform]=IOS')
const drafts = versions.filter(v => v.attributes.appStoreState === 'PREPARE_FOR_SUBMISSION')
if (drafts.length !== 1) throw Error('Expected one editable iOS version')
const [{ id, type, attributes }] = drafts
const path = type + '/' + id
if (attributes.versionString !== versionString) {
  if (attributes.versionString !== '1.0' || versionString !== '0.1.0') throw Error('Unexpected draft')
  await apple(path, { type, id, attributes: { versionString } })
}
console.log('Draft', (await apple(path)).attributes.versionString)
const locales = await apple(path + '/appStoreVersionLocalizations')
for (const local of locales) {
  const { locale, description, keywords, supportUrl, marketingUrl } = local.attributes
  console.log('Listing', locale, { description: !!description, keywords: !!keywords, supportUrl, marketingUrl })
  const sets = await apple('appStoreVersionLocalizations/' + local.id + '/appScreenshotSets')
  for (const set of sets) {
    const screens = await apple('appScreenshotSets/' + set.id + '/appScreenshots')
    console.log('Screenshots', set.attributes.screenshotDisplayType, screens.length)
  }
}
console.log('Copyright provided', !!attributes.copyright)
async function check(route, report) {
  try { report(await apple(route)) }
  catch (error) { console.log(route, JSON.parse(error.message)[0].code) }
}
await check(path + '/appStoreReviewDetail', detail => {
  const fields = ['contactFirstName','contactLastName','contactPhone','contactEmail']
  console.log('Missing reviewer fields',fields.filter(k=>!detail?.attributes[k]))
})
await check(root + '/appPriceSchedule', price => console.log('Price schedule', !!price))
await check(root + '/appAvailabilityV2', availability => console.log('Availability', !!availability))
for (const info of await apple(root + '/appInfos')) {
  const item = 'appInfos/' + info.id
  await check(item + '/primaryCategory', category => console.log('Category',category?.id))
  await check(item + '/ageRatingDeclaration', rating => console.log('Rating fields missing',Object.values(rating.attributes).filter(x=>x===null).length))
}
await check('builds?filter[app]=6855169486&limit=10', builds => console.log('Builds', builds.map(b=>[b.attributes.version,b.attributes.processingState,b.attributes.usesNonExemptEncryption])))
