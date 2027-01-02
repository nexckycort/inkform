import { brushLabels } from './brush.ts'
import { diagnostics } from './diagnostics.ts'
import { editor } from './editor.ts'
import { errors } from './errors.ts'
import { output } from './export.ts'
import { lettering } from './lettering.ts'
import { library } from './library.ts'
import { localAI } from './local-ai.ts'
import { timelapse } from './timelapse.ts'
import { tools } from './tools.ts'
export const spanish = {
  ...brushLabels,
  ...diagnostics,
  ...lettering,
  ...timelapse,
  ...editor,
  ...tools,
  ...output,
  ...errors,
  ...library,
  ...localAI,
  Element: 'Elemento',
}

export const languageNames = { en: 'English', es: 'Español' }
export type Locale = keyof typeof languageNames
export function resolveLocale(saved: unknown, device?: string): Locale {
  if (saved === 'en' || saved === 'es') return saved
  return /^es(?:[-_]|$)/i.test(device ?? '') ? 'es' : 'en'
}

type Values = Readonly<Record<string, string | number>>

const messages: Readonly<Record<string, string>> = spanish

function known(key: string) {
  if (Object.prototype.hasOwnProperty.call(spanish, key)) return messages[key]
  return undefined
}

function numbered(key: string) {
  const match = /^(Layer|Light) (\d+)$/.exec(key)
  return match ? known(match[1]!) + ' ' + match[2] : undefined
}

const generatedNames = new Set([
  'Subject',
  'Background',
  'Stencil correction',
  'Original',
  'Photo',
  'Design',
  'Base',
  'Cutout',
  'Shadows',
  'Ink',
  'Color',
  'Drawing',
  'Lettering',
  'Upscaled',
])
export function layerName(locale: Locale, name: string) {
  if (locale === 'en') return name
  if (generatedNames.has(name)) return known(name) ?? name
  const match = /^(Image|Copy|Element) (\d+)$/.exec(name)
  if (match) return known(match[1]!) + ' ' + match[2]
  return name
}

function history(key: string) {
  const generated = layerName('es', key)
  if (generated !== key) return generated
  if (
    !/^(?:[^·]+ · (?:All|Layer \d+)(?: · (?:Left|Right|Top|Bottom))?|Wrap · [^·]+)$/.test(
      key
    )
  )
    return key
  const parts = key.split(' · ')
  const translated = parts.map((part) => known(part) ?? numbered(part))
  return translated.includes(undefined) ? key : translated.join(' · ')
}

function label(key: string) {
  const exact = known(key)
  if (exact !== undefined) return exact
  const item = numbered(key)
  if (item) return item
  const layer = /^Layer (\d+), ([\s\S]*)$/.exec(key)
  if (layer)
    return translate('es', 'Layer {number}, {name}', {
      number: layer[1]!,
      name: layerName('es', layer[2]!),
    })
  return key.includes(' · ') ? history(key) : key
}

export function translate(locale: Locale, key: string, values?: Values) {
  const copy: string = locale === 'es' ? label(key) : key
  if (!values) return copy
  return copy.replace(/\{(\w+)\}/g, (token, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name)
      ? String(values[name])
      : token
  )
}

export const en = {
  light: 'Light',
  color: 'Color',
  layers: 'Layers',
  wrap: 'Wrap',
  angle: 'Angle',
  brush: 'Brush',
  style: 'Style',
  lighting: 'Lighting',
  intensity: 'Intensity',
  import: 'Import',
  export: 'Export',
  undo: 'Undo',
  redo: 'Redo',
  history: 'History',
  compare: 'Hold to compare',
  reset: 'Reset',
  apply: 'Apply',
}
export const es = {
  light: editor.Light,
  color: editor.Color,
  layers: editor.Layers,
  wrap: editor.Wrap,
  angle: editor.Angle,
  brush: editor.Brush,
  style: editor.Style,
  lighting: editor.Lighting,
  intensity: editor.Intensity,
  import: editor.Import,
  export: editor.Export,
  undo: editor.Undo,
  redo: editor.Redo,
  history: editor.History,
  compare: editor['Hold to compare'],
  reset: editor.Reset,
  apply: editor.Apply,
} satisfies typeof en
export const languages = { en, es }

export function createLocaleStore(
  device: string | undefined,
  persist: (language: Locale) => Promise<boolean>,
  failed: () => void
) {
  const listeners = new Set<() => void>()
  const snapshot = (locale: Locale) => ({
    locale,
    t: translate.bind(null, locale),
    setLocale,
  })
  let current = snapshot(resolveLocale(undefined, device))
  let saving = Promise.resolve()
  function restore(saved: unknown) {
    const locale = resolveLocale(saved, device)
    if (current.locale === locale) return
    current = snapshot(locale)
    listeners.forEach((listener) => listener())
  }
  function setLocale(language: Locale) {
    restore(language)
    saving = saving.then(async () => {
      const saved = await persist(language).catch(() => false)
      if (!saved && current.locale === language) failed()
    })
    return saving
  }
  return {
    restore,
    setLocale,
    read: () => current,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
