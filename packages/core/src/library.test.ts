import { expect, test } from 'bun:test'
import {
  clientHistory,
  decodeStudio,
  emptyDetails,
  engineDecoders,
  latestProjects,
  projectDetails,
  projectQuote,
  sample,
  type LibraryItem,
} from './index.ts'

const details = {
  ...emptyDetails,
  name: 'Peony',
  client: 'Dev',
  contact: 'dev@example.org',
}
const record: LibraryItem = {
  id: '100',
  series: '100',
  revision: 1,
  created: 1700000000000,
  approval: null,
  details,
}

test('library results validate IDs and tie approvals to a version', () => {
  const approved = {
    ...record,
    approval: { signer: 'Dev', at: record.created + 1 },
  }
  const response = { action: 'approve', item: approved } as const
  expect(engineDecoders.library(response)).toEqual(response)
  for (const invalid of [
    { ...approved, id: '../studio.json' },
    { ...approved, series: '' },
    { ...approved, approval: { signer: ' ', at: 3 } },
    { ...approved, revision: 0 },
    { ...approved, details: { ...details, name: '  ' } },
  ])
    expect(() =>
      engineDecoders.library({ ...response, item: invalid })
    ).toThrow()
  expect(() => engineDecoders.library({ action: 'list', items: [] })).toThrow()
})

test('opening migrates older library snapshots and keeps mask sources throughout history', () => {
  const project = sample()
  const old = { ...project, version: 4, index: 0 }
  old.entries[1]!.scene.layers[0]!.mask = '282.png'
  const opened = engineDecoders.library({
    action: 'open',
    item: record,
    data: old,
  })
  if (opened.action !== 'open') throw new Error('Missing saved data')
  const migrated = decodeStudio(opened.data)
  expect(migrated.version).toBe(project.version)
  expect(migrated.index).toBe(0)
  expect(migrated.entries[1]!.scene.layers[0]!.mask).toBe('282.png')
  expect(old.version).toBe(4)
  expect(() => decodeStudio({ ...old, version: project.version + 1 })).toThrow(
    'Update'
  )
})

test('dates use local calendar fields and reject rollover, malformed times and invalid amounts', () => {
  const appointment = '2028-02-29 23:05'
  expect(
    projectDetails({
      ...details,
      name: ' Peony ',
      currency: 'usd',
      appointment,
    })
  ).toEqual({ ...details, appointment })
  for (const date of [
    '2027-02-29 13:00',
    '2027-01-01 25:00',
    '3pm',
    '2027-01-01 24:00',
  ])
    expect(() => projectDetails({ ...details, appointment: date })).toThrow(
      'date'
    )
  for (const quote of [
    '-1',
    '1.222',
    '1,234.56',
    '1e3',
    'Infinity',
    '10000000000',
  ])
    expect(() => projectDetails({ ...details, quote })).toThrow('amounts')
  expect(() =>
    projectDetails({ ...details, quote: '0', deposit: '0.01' })
  ).toThrow('exceeds')
  expect(() => projectDetails({ ...details, deposit: '10' })).toThrow('quote')
  expect(() => projectDetails({ ...details, currency: '$' })).toThrow(
    'currency'
  )
})

test('quote balances and budget warnings use integer arithmetic', () => {
  expect(
    projectQuote({
      ...details,
      quote: '180.30',
      budget: '180.1',
      deposit: '0,20',
    })
  ).toEqual({
    total: 'USD 180.30',
    over: 'USD 0.20',
    due: 'USD 180.10',
    deposit: 'USD 0.20',
  })
  expect(projectQuote({ ...details, quote: '0.30', deposit: '0.30' }).due).toBe(
    'USD 0.00'
  )
  expect(projectQuote(details).due).toBe('')
})

test('only latest versions appear in the catalog while client history retains prior versions', () => {
  const newer = {
    ...record,
    id: '101',
    revision: 2,
    details: { ...details, contact: 'DEV@example.org' },
  }
  const unrelated = {
    ...record,
    id: '102',
    series: '102',
    created: record.created + 1,
    details: { ...details, contact: 'other@example.org' },
  }
  const anonymous = {
    ...record,
    id: '103',
    series: '103',
    details: { ...details, contact: '' },
  }
  const all = [newer, record, unrelated, anonymous]
  expect(latestProjects(all)).toEqual([unrelated, newer, anonymous])
  expect(clientHistory(all, details)).toEqual([newer, record])
  expect(clientHistory(all, anonymous.details)).toEqual([anonymous])
  expect(clientHistory(all, emptyDetails)).toEqual([])
})
