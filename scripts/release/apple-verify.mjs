import { apple } from './apple-client.mjs'

const root = 'apps/6855169486'
const app = await apple(root)
if (app.attributes.bundleId !== 'cc.evuo.inkform')
  throw Error('Unexpected bundle')
if (
  process.env.RECORD_RIGHTS === 'true' &&
  !app.attributes.contentRightsDeclaration
) {
  await apple(root, {
    type: 'apps',
    id: app.id,
    attributes: {
      contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT',
    },
  })
}
console.log('Rights', (await apple(root)).attributes.contentRightsDeclaration)
const availability = await apple(root + '/appAvailabilityV2')
const listTerritories = () =>
  apple(
    'appAvailabilities/' +
      availability.id +
      '/territoryAvailabilities?include=territory&limit=200',
    undefined,
    'GET',
    undefined,
    'v2'
  )
let territories = await listTerritories()
if (process.env.EXCLUDE_MAINLAND_CHINA === 'true') {
  const china = territories.find(
    (t) => t.relationships.territory.data.id === 'CHN'
  )
  if (china?.attributes.available) {
    await apple('territoryAvailabilities/' + china.id, {
      type: china.type,
      id: china.id,
      attributes: { available: false },
    })
    territories = await listTerritories()
  }
}
const markets = territories
  .filter((t) => t.attributes.available)
  .map((t) => t.relationships.territory.data.id)
console.log(
  'Available territories',
  markets.length,
  'Mainland China',
  markets.includes('CHN'),
  'France',
  markets.includes('FRA')
)
if (markets.includes('CHN') || markets.includes('FRA') || markets.length < 150)
  throw Error('Check availability')
const declarations = await apple(
  'appEncryptionDeclarations?filter[app]=6855169486'
)
console.log(
  'Encryption declarations',
  declarations.map((d) => d.attributes.appEncryptionDeclarationState)
)
const versions = await apple(root + '/appStoreVersions?filter[platform]=IOS')
for (const v of versions)
  console.log(
    'Version',
    v.attributes.versionString,
    v.attributes.appStoreState,
    v.attributes.copyright
  )
const builds = await apple('builds?filter[app]=6855169486&limit=20')
console.log(
  'Uploads',
  builds.map((b) => [
    b.attributes.version,
    b.attributes.processingState,
    b.attributes.usesNonExemptEncryption,
  ])
)
