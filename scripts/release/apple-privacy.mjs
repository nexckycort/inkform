import { sign } from 'node:crypto'

const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_API_KEY_P8: key } = process.env
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const iat = Math.floor(Date.now() / 1000)
const payload = [
  encode({ alg: 'ES256', kid, typ: 'JWT' }),
  encode({ iss, iat, exp: iat + 600, aud: 'appstoreconnect-v1' }),
].join('.')
const signature = sign('sha256', Buffer.from(payload), {
  key,
  dsaEncoding: 'ieee-p1363',
}).toString('base64url')

async function apple(path, data) {
  const response = await fetch('https://api.appstoreconnect.apple.com/v1/' + path, {
    method: data ? 'PATCH' : 'GET',
    headers: {
      authorization: 'Bearer ' + payload + '.' + signature,
      'content-type': 'application/json',
    },
    body: data && JSON.stringify({ data }),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(JSON.stringify(result.errors))
  if (result.links?.next) throw new Error('Unexpected pagination')
  return result.data
}

const bundle = 'cc.evuo.inkform'
const apps = await apple('apps?filter[bundleId]=' + bundle)
if (apps.length !== 1 || apps[0].attributes.bundleId !== bundle)
  throw new Error('No unique Inkform app record visible to this API key')
const app = apps[0]
console.log('App Store Connect app', app.id)
const versions = await apple('apps/' + app.id + '/appStoreVersions?filter[platform]=IOS')
for (const { attributes } of versions)
  console.log('iOS', attributes.versionString, attributes.appStoreState)
const infos = await apple('apps/' + app.id + '/appInfos')
let verified = 0
for (const info of infos) {
  console.log('App information', info.attributes.appStoreState)
  const locales = await apple('appInfos/' + info.id + '/appInfoLocalizations?limit=50')
  for (const { attributes, id, type } of locales) {
    const locale = attributes.locale
    const privacyPolicyUrl = locale.startsWith('es')
      ? 'https://inkform.evuo.cc/privacidad/'
      : 'https://inkform.evuo.cc/privacy/'
    const path = 'appInfoLocalizations/' + id
    if (attributes.privacyPolicyUrl !== privacyPolicyUrl)
      await apple(path, { type, id, attributes: { privacyPolicyUrl } })
    const current = await apple(path)
    if (current.attributes.privacyPolicyUrl !== privacyPolicyUrl)
      throw new Error('Could not verify ' + locale)
    console.log('Verified', locale, privacyPolicyUrl)
    verified++
  }
}
if (!verified) throw new Error('No App Store localizations available')
