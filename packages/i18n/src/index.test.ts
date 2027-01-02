import { expect, test } from 'bun:test'
import {
  createLocaleStore,
  en,
  es,
  layerName,
  resolveLocale,
  spanish,
  translate,
} from './index.ts'

test('a supported saved choice overrides the device, including regional Spanish', () => {
  expect(resolveLocale('en', 'es-CO')).toBe('en')
  expect(resolveLocale('es', 'en-US')).toBe('es')
  for (const tag of ['es', 'es-419', 'es_MX', 'ES-es']) {
    expect(resolveLocale(null, tag)).toBe('es')
    expect(resolveLocale('unknown', tag)).toBe('es')
  }
  for (const tag of [undefined, 'et-EE', 'esoteric', 'fr', '']) {
    expect(resolveLocale(null, tag)).toBe('en')
  }
})

const tokens = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort()

test('all catalog entries keep their placeholders and English source text', () => {
  for (const [key, value] of Object.entries(spanish)) {
    expect(value.trim().length).toBeGreaterThan(0)
    expect(tokens(value)).toEqual(tokens(key))
    expect(translate('es', key)).toBe(value)
    expect(translate('en', key)).toBe(key)
  }
  expect(
    Object.fromEntries(
      Object.entries(en).map(([id, label]) => [id, translate('es', label)])
    )
  ).toEqual(es)
})

test('only known templates and generated history labels are localized', () => {
  const t = translate.bind(null, 'es')
  const signer = 'History · Light {name} $&'
  expect(t('Approved by {name}', { name: signer })).toBe(
    spanish['Approved by {name}'].replace('{name}', () => signer)
  )
  expect(t('Light angle · Layer 3 · Left')).toBe(
    [spanish['Light angle'], spanish.Layer + ' 3', spanish.Left].join(' · ')
  )
  expect(t('Light 2 · All')).toBe(es.light + ' 2 · ' + spanish.All)
  expect(t('Wrap · Mesh')).toBe(es.wrap + ' · ' + spanish.Mesh)
  for (const value of [
    'Studio · Light',
    'Layer Settings',
    'Light · my model',
    '__proto__',
    'constructor',
    'toString',
  ])
    expect(t(value)).toBe(value)
})

test('layer display and accessibility preserve custom names and legacy labels', () => {
  const model = 'Color · Layer 2'
  expect(layerName('es', 'Edit design · ' + model)).toBe(
    'Edit design · ' + model
  )
  expect(translate('es', 'AI · ' + model)).toBe('AI · ' + model)
  expect(layerName('es', 'Lettering')).toBe('Texto')
  expect(translate('es', 'Upscale · {size} px', { size: '128 × 144' })).toBe(
    'Ampliar · 128 × 144 px'
  )
  expect(layerName('es', 'History')).toBe('History')
  expect(layerName('es', 'Copy 3')).toBe(spanish.Copy + ' 3')
  expect(layerName('es', 'Element 2')).toBe('Elemento 2')
  expect(layerName('en', 'Image 3')).toBe('Image 3')
  expect(translate('es', 'Layer 2, ' + model)).toBe(
    spanish.Layer + ' 2, ' + model
  )
})

test('selection updates immediately, persists in order and leaves stable snapshots alone', async () => {
  const calls: string[] = []
  const events: string[] = []
  const gate = Promise.withResolvers<boolean>()
  const store = createLocaleStore(
    'es-CO',
    async (value) => {
      calls.push(value)
      return value === 'en' ? gate.promise : true
    },
    () => events.push('error')
  )
  const unsubscribe = store.subscribe(() =>
    events.push(store.read().t('Light'))
  )
  const first = store.read()
  store.restore(null)
  expect(store.read()).toBe(first)
  expect(calls).toEqual([])
  void store.setLocale('en')
  const saved = store.setLocale('es')
  expect(events).toEqual([en.light, es.light])
  await Promise.resolve()
  expect(calls).toEqual(['en'])
  gate.reject(new Error('disk full'))
  await saved
  expect(calls).toEqual(['en', 'es'])
  unsubscribe()
  store.restore('en')
  expect(events).toEqual([en.light, es.light])
  expect(store.read().locale).toBe('en')
})

test('failed preference writes keep the chosen language and allow retry', async () => {
  let attempts = 0
  const alerts: string[] = []
  const store = createLocaleStore(
    'en',
    async () => ++attempts > 1,
    () => alerts.push(store.read().locale)
  )
  await store.setLocale('es')
  expect(store.read().locale).toBe('es')
  await store.setLocale('es')
  expect(attempts).toBe(2)
  expect(alerts).toEqual(['es'])
})
