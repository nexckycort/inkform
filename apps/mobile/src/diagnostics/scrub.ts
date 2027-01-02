const bundle = /[^\s"'()\\]*\/((?:main\.jsbundle|index\.android\.bundle))/g
const uri = /\b(?:file|content|ph|assets-library):\/\/[^\s"'()\\]*/g
const path =
  /(?<![\w.])\/(?:data|storage|sdcard|private|var|Users)\/[^"'()\\:,]*/g
const quoted =
  /\b(string|character|variant|field) (?:\\"(?:\\\\(?:\\\\|\\")|(?!\\").)*\\"|`[^`]*`)/g

export const scrub = (text: string) =>
  text
    .replace(bundle, '$1')
    .replace(uri, '<file>')
    .replace(path, '<file>')
    .replace(quoted, '$1 <value>')

export function scrubBody(url: string, body: string) {
  if (!url.endsWith('/v1/feedback')) return scrub(body)
  const sent: { metadata?: unknown } = JSON.parse(body)
  return JSON.stringify({
    ...sent,
    metadata: JSON.parse(scrub(JSON.stringify(sent.metadata ?? {}))),
  })
}
