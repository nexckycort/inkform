import { createNexo } from '@nexckycort/nexo'
import { reportNativeCrash } from '@nexckycort/nexo/react-native'
import { NativeModules, Platform } from 'react-native'
import { createKeyFiles, type DiagnosticFiles } from './key-files'
import { saveChoice, savedChoice } from './report-choice'
import { sendErrorsTo } from './report-error'
import { scrubBody } from './scrub'

declare const process: { env: { NEXO_KEY?: string } }

const native: DiagnosticFiles & { build: () => string } =
  NativeModules.InkDiagnostics
const build: { version: string; buildNumber: string } = JSON.parse(
  native.build()
)
const publicKey = process.env.NEXO_KEY

export const nexo = createNexo({
  endpoint: 'https://nexo.evuo.cc',
  publicKey,
  app: { ...build, platform: Platform.OS },
  device: {
    osVersion: String(Platform.Version),
    ...(Platform.OS === 'android' && {
      manufacturer: Platform.constants.Manufacturer,
      model: Platform.constants.Model,
    }),
  },
  storage: createKeyFiles(native),
  reportErrors: publicKey ? savedChoice(native) : false,
  refreshIntervalMs: 0,
  fetch: (input, init) =>
    fetch(
      input,
      typeof input === 'string' && typeof init?.body === 'string'
        ? { ...init, body: scrubBody(input, init.body) }
        : init
    ),
})

sendErrorsTo((error, area) => nexo.captureException(error, { tags: { area } }))

reportNativeCrash(nexo)

export function setErrorReports(enabled: boolean) {
  if (!enabled) nexo.setErrorReporting(false)
  const saved = saveChoice(native, enabled)
  if (enabled && saved) nexo.setErrorReporting(true)
  return saved
}
