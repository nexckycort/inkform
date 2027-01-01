import { apple } from './apple-client.mjs'
const app = { id: '6855169486', type: 'apps' }
const root = 'apps/' + app.id
const link = ({ type, id }) => ({ data: { type, id } })
const version = '0.1.0'
const buildNumber = process.env.BUILD_NUMBER
if (!/^\d+$/.test(buildNumber))
  throw Error('Select the uploaded iOS build number')
const versions = await apple(root + '/appStoreVersions?filter[platform]=IOS')
const draft = versions.find(
  (v) =>
    v.attributes.versionString === version &&
    v.attributes.appStoreState === 'PREPARE_FOR_SUBMISSION'
)
if (!draft || (await apple(root)).attributes.bundleId !== 'cc.evuo.inkform')
  throw Error('Unexpected app or draft')
const builds = await apple(
  'builds?filter[app]=' +
    app.id +
    '&filter[version]=' +
    buildNumber +
    '&filter[preReleaseVersion.version]=' +
    version
)
if (
  builds.length !== 1 ||
  builds[0].attributes.processingState !== 'VALID' ||
  builds[0].attributes.expired
)
  throw Error('Expected one processed build')
const [build] = builds
const path = 'appStoreVersions/' + draft.id
await apple(path + '/relationships/build', link(build).data)
console.log('Attached', version, buildNumber)
if (build.attributes.usesNonExemptEncryption == null) {
  const declarations = await apple(
    'appEncryptionDeclarations?filter[app]=' + app.id
  )
  let declaration = declarations.find(
    (d) =>
      d.attributes.containsThirdPartyCryptography &&
      !d.attributes.availableOnFrenchStore &&
      !d.attributes.containsProprietaryCryptography
  )
  if (!declaration)
    declaration = await apple(
      'appEncryptionDeclarations',
      {
        type: 'appEncryptionDeclarations',
        attributes: {
          appDescription:
            'Offline tattoo artwork editor. Users can optionally protect exported project backups with a passphrase using the age library.',
          containsProprietaryCryptography: false,
          containsThirdPartyCryptography: true,
          availableOnFrenchStore: false,
        },
        relationships: { app: link(app) },
      },
      'POST'
    )
  console.log(
    'Encryption declaration',
    declaration.attributes.appEncryptionDeclarationState
  )
  await apple(
    'builds/' + build.id + '/relationships/appEncryptionDeclaration',
    link(declaration).data
  )
}
if (process.env.SUBMIT === 'true') {
  const submissions = await apple(
    'reviewSubmissions?filter[app]=' + app.id + '&filter[platform]=IOS'
  )
  const submission =
    submissions.find((s) => s.attributes.state === 'READY_FOR_REVIEW') ??
    (await apple(
      'reviewSubmissions',
      {
        type: 'reviewSubmissions',
        attributes: { platform: 'IOS' },
        relationships: { app: link(app) },
      },
      'POST'
    ))
  const review = 'reviewSubmissions/' + submission.id
  const items = await apple(review + '/items?include=appStoreVersion')
  if (items.some((i) => i.relationships.appStoreVersion?.data?.id !== draft.id))
    throw Error('Unrelated review items')
  if (!items.length)
    await apple(
      'reviewSubmissionItems',
      {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: link(submission),
          appStoreVersion: link(draft),
        },
      },
      'POST'
    )
  const saved = await apple(review, {
    ...link(submission).data,
    attributes: { submitted: true },
  })
  console.log('Review status', saved.attributes.state)
}
