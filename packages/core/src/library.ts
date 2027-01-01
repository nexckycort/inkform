import * as Schema from 'effect/Schema'

const id = Schema.String.check(Schema.isPattern(/^\d{1,32}$/))
const short = Schema.String.check(Schema.isMaxLength(120))
const name = short.check(Schema.isPattern(/\S/))
const timestamp = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 8640000000000000 })
)
const details = Schema.Struct({
  name,
  client: short,
  contact: short,
  placement: short,
  notes: Schema.String.check(Schema.isMaxLength(2000)),
  flash: short,
  appointment: short,
  currency: Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/)),
  budget: short,
  quote: short,
  deposit: short,
})
const item = Schema.Struct({
  id,
  series: id,
  revision: Schema.Int.check(Schema.isGreaterThan(0)),
  created: timestamp,
  details,
  approval: Schema.NullOr(Schema.Struct({ signer: name, at: timestamp })),
})
export type LibraryItem = typeof item.Type
export type ProjectDetails = typeof details.Type

export const emptyDetails: ProjectDetails = {
  name: '',
  client: '',
  contact: '',
  placement: '',
  notes: '',
  flash: '',
  appointment: '',
  currency: 'USD',
  budget: '',
  quote: '',
  deposit: '',
}

export const libraryDecoder = Schema.decodeUnknownSync(
  Schema.Union([
    Schema.Struct({
      action: Schema.Literal('list'),
      items: Schema.Array(item),
      skipped: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    }),
    Schema.Struct({
      action: Schema.Literal('open'),
      item,
      data: Schema.Unknown,
    }),
    Schema.Struct({ action: Schema.Literals(['save', 'approve']), item }),
    Schema.Struct({ action: Schema.Literal('delete') }),
  ])
)

function amount(input: string) {
  if (!input) return 0
  if (!/^\d{1,10}([.,]\d{1,2})?$/.test(input))
    throw new Error(
      'Enter amounts with up to 10 digits and two decimal places.'
    )
  const [whole, fraction = ''] = input.split(/[.,]/)
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export function projectQuote(value: ProjectDetails) {
  const quote = amount(value.quote)
  const deposit = amount(value.deposit)
  const budget = amount(value.budget)
  if (value.deposit && !value.quote)
    throw new Error('Add a quote before recording a deposit.')
  if (deposit > quote) throw new Error('The deposit exceeds the quote.')
  const money = (minor: number) =>
    value.currency +
    ' ' +
    Math.floor(minor / 100) +
    '.' +
    String(minor % 100).padStart(2, '0')
  return {
    total: value.quote ? money(quote) : '',
    deposit: value.deposit ? money(deposit) : '',
    due: value.quote ? money(quote - deposit) : '',
    over: value.budget && quote > budget ? money(quote - budget) : '',
  }
}

const decodeDetails = Schema.decodeUnknownSync(details)
export function projectDetails(value: ProjectDetails) {
  const fields = Object.fromEntries(
    Object.entries(value).map(([key, text]) => [key, text.trim()])
  )
  if (!fields.name) throw new Error('Give this project a name.')
  const currency = fields.currency?.toUpperCase() ?? ''
  if (!/^[A-Z]{3}$/.test(currency))
    throw new Error('Use a three-letter currency code such as USD.')
  const next = decodeDetails({ ...fields, currency })
  if (next.appointment) {
    const iso = next.appointment.replace(' ', 'T') + ':00.000Z'
    const date = new Date(iso)
    if (
      !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(next.appointment) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString() !== iso
    )
      throw new Error(
        'Use a valid local date and 24-hour time, YYYY-MM-DD HH:mm.'
      )
  }
  projectQuote(next)
  return next
}

const clientKey = (s: string) => s.trim().toLowerCase()

export function clientHistory(
  items: readonly LibraryItem[],
  value: ProjectDetails
) {
  return items.filter(({ details: d }) =>
    value.contact
      ? clientKey(d.contact) === clientKey(value.contact)
      : !!value.client &&
        !d.contact &&
        clientKey(d.client) === clientKey(value.client)
  )
}

export function latestProjects(items: readonly LibraryItem[]) {
  const projects = new Map<string, LibraryItem>()
  for (const entry of items) {
    const latest = projects.get(entry.series)
    if (!latest || latest.revision < entry.revision)
      projects.set(entry.series, entry)
  }
  return Array.from(projects.values()).sort((a, b) => b.created - a.created)
}
