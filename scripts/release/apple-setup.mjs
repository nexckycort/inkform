import { apple } from './apple-client.mjs'

const app = { type: 'apps', id: '6855169486' }
const root = 'apps/' + app.id
const link = (data) => ({ data })
const ref = ({ id, type }) => ({ id, type })

export async function setup(version, info) {
  const path = 'appStoreVersions/' + version.id
  await apple(path, {
    ...ref(version),
    attributes: { copyright: '2027 evuo', releaseType: 'AFTER_APPROVAL' },
  })
  const contact = process.env.REVIEW_CONTACT
  if (contact) {
    const current = await apple(path + '/appStoreReviewDetail')
    const attributes = {
      ...JSON.parse(contact),
      demoAccountRequired: false,
      notes:
        'No login is required. The editor opens with sample art. Use Studio to import images, preview on a 3D model or manage projects. Editing works offline.',
    }
    try {
      const saved = current
        ? await apple('appStoreReviewDetails/' + current.id, {
            ...ref(current),
            attributes,
          })
        : await apple(
            'appStoreReviewDetails',
            {
              type: 'appStoreReviewDetails',
              attributes,
              relationships: { appStoreVersion: link(ref(version)) },
            },
            'POST'
          )
      console.log(
        'Contact verified',
        Object.keys(attributes).every(
          (key) => attributes[key] === saved.attributes[key]
        )
      )
    } catch {
      throw Error('Could not save the private review contact')
    }
  }
  const rating = await apple('appInfos/' + info.id + '/ageRatingDeclaration')
  const attrs = { ageRatingOverrideV2: 'SIXTEEN_PLUS' }
  for (const field of [
    'advertising',
    'datingAndRelationships',
    'gambling',
    'healthOrWellnessTopics',
    'lootBox',
    'messagingAndChat',
    'parentalControls',
    'ageAssurance',
    'sharedLocation',
    'socialMedia',
    'unrestrictedWebAccess',
    'userGeneratedContent',
  ])
    attrs[field] = false
  for (const field of [
    'alcoholTobaccoOrDrugUseOrReferences',
    'contests',
    'gamblingSimulated',
    'gunsOrOtherWeapons',
    'medicalOrTreatmentInformation',
    'profanityOrCrudeHumor',
    'sexualContentGraphicAndNudity',
    'sexualContentOrNudity',
    'horrorOrFearThemes',
    'matureOrSuggestiveThemes',
    'violenceCartoonOrFantasy',
    'violenceRealisticProlongedGraphicOrSadistic',
    'violenceRealistic',
  ])
    attrs[field] = 'NONE'
  const saved = await apple('ageRatingDeclarations/' + rating.id, {
    ...ref(rating),
    attributes: attrs,
  })
  console.log('Rating', saved.attributes.ageRatingOverrideV2)
}

export async function distribution() {
  const pricePoints = await apple(
    root + '/appPricePoints?filter[territory]=USA&limit=200'
  )
  const free = pricePoints.find(
    (p) => parseFloat(p.attributes.customerPrice) === 0
  )
  if (!free) throw Error('No free price point')
  const price = { type: 'appPrices', id: '${price}' }
  const data = {
    type: 'appPriceSchedules',
    relationships: {
      app: link(app),
      baseTerritory: link({ type: 'territories', id: 'USA' }),
      manualPrices: link([price]),
    },
  }
  await apple('appPriceSchedules', data, 'POST', [
    {
      ...price,
      attributes: { startDate: null },
      relationships: { appPricePoint: link(ref(free)) },
    },
  ])
  console.log('Free price saved')
  let availability
  try {
    availability = await apple(root + '/appAvailabilityV2')
  } catch (e) {
    if (!e.message.includes('NOT_FOUND')) throw e
  }
  if (!availability) {
    const territories = await apple('territories?limit=200')
    if (!territories.some((t) => t.id === 'FRA') || territories.length < 150)
      throw Error('Incomplete territories')
    const items = territories.map((t) => ({
      type: 'territoryAvailabilities',
      id: '${' + t.id + '}',
      attributes: { available: !['FRA', 'CHN'].includes(t.id) },
      relationships: { territory: link(ref(t)) },
    }))
    availability = await apple(
      'appAvailabilities',
      {
        type: 'appAvailabilities',
        attributes: { availableInNewTerritories: true },
        relationships: {
          app: link(app),
          territoryAvailabilities: link(items.map(ref)),
        },
      },
      'POST',
      items,
      'v2'
    )
  }
  console.log('Availability', availability.id)
}
