import type { DiagnosticFiles } from './key-files'

const file = 'error-reports.txt'

export const savedChoice = (files: DiagnosticFiles) =>
  (files.read(file) ?? 'on') === 'on'

export const saveChoice = (files: DiagnosticFiles, enabled: boolean) =>
  files.write(file, enabled ? 'on' : 'off')
