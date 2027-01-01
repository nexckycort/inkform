import { sign } from 'node:crypto'

const { ASC_KEY_ID: kid, ASC_ISSUER_ID: iss, ASC_API_KEY_P8: key } = process.env
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')
const iat = Math.floor(Date.now() / 1000)
const payload = [
  encode({ alg: 'ES256', kid, typ: 'JWT' }),
  encode({ iss, iat, exp: iat + 600, aud: 'appstoreconnect-v1' }),
].join('.')
const signature = sign('sha256', Buffer.from(payload), {
  key,
  dsaEncoding: 'ieee-p1363',
}).toString('base64url')

export async function apple(
  path,
  data,
  method = data ? 'PATCH' : 'GET',
  included,
  version = 'v1'
) {
  const response = await fetch(
    'https://api.appstoreconnect.apple.com/' + version + '/' + path,
    {
      method,
      headers: {
        authorization: 'Bearer ' + payload + '.' + signature,
        'content-type': 'application/json',
      },
      body: data && JSON.stringify({ data, included }),
    }
  )
  if (response.status === 204) return
  const result = await response.json()
  if (!response.ok) throw new Error(JSON.stringify(result.errors))
  if (result.links?.next && !path.includes('appPricePoints'))
    throw new Error('Unexpected pagination')
  return result.data
}
