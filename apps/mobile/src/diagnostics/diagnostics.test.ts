import { afterEach, expect, test } from 'bun:test'
import { createNexo } from '@nexckycort/nexo'
import { emailLooksValid, feedbackPayload } from './feedback-form'
import { createKeyFiles, type DiagnosticFiles } from './key-files'
import { takeNativeCrash } from './native-crash'
import { saveChoice, savedChoice } from './report-choice'
import { reportError, sendErrorsTo } from './report-error'
import { scrub, scrubBody } from './scrub'

function memoryFiles() {
  const saved = new Map<string, string>()
  const files: DiagnosticFiles = {
    read: (name) => saved.get(name) ?? null,
    write: (name, text) => {
      saved.set(name, text)
      return true
    },
    remove: (name) => saved.delete(name),
  }
  return { files, saved }
}

afterEach(() => sendErrorsTo(undefined))

test('unexpected failures are reported with their area and advice is not', () => {
  const sent: string[] = []
  reportError('save', new Error('before the client starts'))
  sendErrorsTo((error, area) => sent.push(area + ':' + error.message))
  reportError('save', new Error('No space left on device'))
  reportError('Erase area', new Error('Paint the area to edit'))
  reportError('open', 'Engine error')
  expect(sent).toEqual(['save:No space left on device', 'open:Engine error'])
})

test('a failure repeated on every change is sent a few times only', () => {
  let sent = 0
  sendErrorsTo(() => sent++)
  for (let change = 0; change < 50; change++)
    reportError('print-layout', new Error('Engine error'))
  expect(sent).toBe(3)
  reportError('print-layout', new Error('Invalid asset'))
  expect(sent).toBe(4)
})

test('file locations are removed and the useful part of the stack stays', () => {
  expect(
    scrub('Cannot open file:///data/user/0/cc.evuo.inkform/Ana%20arm.png now')
  ).toBe('Cannot open <file> now')
  expect(scrub('open failed: /storage/emulated/0/DCIM/Ana arm.jpg')).toBe(
    'open failed: <file>'
  )
  expect(
    scrub(
      'at save (address at /private/var/containers/Bundle/Application/AB-12/Inkform.app/main.jsbundle:1:2345)'
    )
  ).toBe('at save (address at main.jsbundle:1:2345)')
})

test('reports leave without client details or file names, and messages as written', async () => {
  const requests: { url: string; body: string }[] = []
  const { files } = memoryFiles()
  const respond = (url: string, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? scrubBody(url, init.body) : ''
    requests.push({ url, body })
    return Promise.resolve(Response.json({ id: '1', flags: {} }))
  }
  const client = createNexo({
    endpoint: 'https://nexo.test',
    publicKey: 'pk_test',
    refreshIntervalMs: 0,
    captureUnhandled: false,
    storage: createKeyFiles(files),
    fetch: respond as typeof fetch,
  })
  await client.ready
  client.captureException(
    new Error(
      'invalid type: string "Ana \\"La Negra\\" Ruiz", expected a map at line 1'
    ),
    { tags: { area: 'library' } }
  )
  client.captureException(new Error('Cannot decode file:///data/user/0/x/Ana'))
  await client.flush()
  await client.reportBug({ message: 'I opened /storage/emulated/0/a.jpg' })
  client.close()
  const sentTo = (path: string) =>
    requests.find(({ url }) => url.endsWith(path))!.body
  const messages = JSON.parse(sentTo('/v1/errors')).events.map(
    ({ message }: { message: string }) => message
  )
  expect(messages).toEqual([
    'invalid type: string <value>, expected a map at line 1',
    'Cannot decode <file>',
  ])
  expect(JSON.parse(sentTo('/v1/feedback')).message).toBe(
    'I opened /storage/emulated/0/a.jpg'
  )
  expect(requests.map(({ body }) => body).join()).not.toMatch(/Ana|Ruiz/)
})

test('a pending report survives a restart without a connection', async () => {
  const { files } = memoryFiles()
  const start = (send: typeof fetch) =>
    createNexo({
      endpoint: 'https://nexo.test',
      publicKey: 'pk_test',
      refreshIntervalMs: 0,
      captureUnhandled: false,
      storage: createKeyFiles(files),
      fetch: send,
    })
  const offline = start(() => Promise.reject(new Error('offline')))
  await offline.ready
  offline.captureException(new Error('render failed'), { fatal: true })
  offline.close()
  const bodies: string[] = []
  const online = start(((_: string, init?: RequestInit) => {
    if (typeof init?.body === 'string') bodies.push(init.body)
    return Promise.resolve(Response.json({ flags: {} }))
  }) as typeof fetch)
  await online.flush()
  online.close()
  expect(bodies.join()).toContain('render failed')
})

test('reports stay on until turned off, and off when the choice is unreadable', () => {
  const { files } = memoryFiles()
  expect(savedChoice(files)).toBe(true)
  saveChoice(files, false)
  expect(savedChoice(files)).toBe(false)
  saveChoice(files, true)
  expect(savedChoice(files)).toBe(true)
  expect(savedChoice({ ...files, read: () => '' })).toBe(false)
})

test('feedback needs a message, and an email only when it is well written', () => {
  expect(feedbackPayload({ message: '  ', email: '' })).toBeUndefined()
  expect(feedbackPayload({ message: ' More fonts ', email: ' ' })).toEqual({
    message: 'More fonts',
  })
  expect(feedbackPayload({ message: 'Hi', email: 'ana@' })).toBeUndefined()
  expect(emailLooksValid('')).toBe(true)
})

test('a native crash is taken once and grouped by the frame of the app', () => {
  const { files, saved } = memoryFiles()
  expect(takeNativeCrash(files)).toBeUndefined()
  const frames = [
    'at libc.so+0x1f0 (memcpy+0x8)',
    'at libinkform.so+0x24f0',
    'at libart.so+0x11',
  ]
  saved.set(
    'native-crash.txt',
    ['SIGSEGV', ' ', '0.1.0 (7)', '1798874567', ...frames, ''].join('\n')
  )
  const crash = takeNativeCrash(files)
  expect(crash?.error).toEqual({
    name: 'SIGSEGV',
    message: 'Native crash at libinkform.so+0x24f0',
    stack: ['SIGSEGV', ...frames].join('\n'),
  })
  expect(crash?.details).toEqual({
    fatal: true,
    fingerprint: 'native:SIGSEGV:at libinkform.so+0x24f0',
    tags: { area: 'native', build: '0.1.0 (7)' },
    extra: { crashedAt: '2027-01-02T07:22:47.000Z' },
  })
  expect(takeNativeCrash(files)).toBeUndefined()
})

test('a panic keeps its place, and a report cut short is still sent', () => {
  const { files, saved } = memoryFiles()
  saved.set(
    'native-crash.txt',
    'RustPanic\nPanic (src/wrap.rs:12)\n0.1.0 (7)\n\nat libinkform.so+0x1'
  )
  const crash = takeNativeCrash(files)
  expect(crash?.error.message).toBe('Panic (src/wrap.rs:12)')
  expect(crash?.details.fingerprint).toBe(
    'native:RustPanic:Panic (src/wrap.rs:12)'
  )
  expect(crash?.details.extra).toEqual({})
  saved.set('native-crash.txt', '')
  expect(takeNativeCrash(files)).toBeUndefined()
  saved.set('native-crash.txt', 'SIGABRT')
  expect(takeNativeCrash({ ...files, remove: () => false })).toBeUndefined()
})
