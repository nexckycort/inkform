import * as Schema from 'effect/Schema'

const id = Schema.String.check(Schema.isPattern(/^\d{1,32}$/))
const short = Schema.String.check(Schema.isMaxLength(120))
const name = short.check(Schema.isPattern(/\S/))
const timestamp = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 8640000000000000 })
)
const detailsSchema = Schema.Struct({
  name,
  client: short,
  contact: short,
  placement: short,
  notes: Schema.String.check(Schema.isMaxLength(2000)),
  flash: short,
  category: Schema.optionalKey(short),
  tags: Schema.optionalKey(short),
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
  details: detailsSchema,
  approval: Schema.NullOr(Schema.Struct({ signer: name, at: timestamp })),
})
export type LibraryItem = typeof item.Type
export type ProjectDetails = typeof detailsSchema.Type

export const emptyDetails: ProjectDetails = {
  name: '',
  client: '',
  contact: '',
  placement: '',
  notes: '',
  flash: '',
  category: '',
  tags: '',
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

const decodeDetails = Schema.decodeUnknownSync(detailsSchema)
export function projectDetails(value: ProjectDetails) {
  const fields = Object.fromEntries(
    Object.entries(value).map(([key, text]) => [key, text.trim()])
  )
  if (!fields.name) throw new Error('Give this project a name.')
  const currency = fields.currency?.toUpperCase() ?? ''
  if (!/^[A-Z]{3}$/.test(currency))
    throw new Error('Use a three-letter currency code such as USD.')
  const next = decodeDetails({
    ...fields,
    currency,
    tags: flashTags(fields.tags).join(','),
  })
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

export function flashTags(tags = '') {
  const labels = new Map<string, string>()
  for (const part of tags.split(',')) {
    const tag = part.trim()
    const key = tag.toLowerCase()
    if (tag && !labels.has(key)) labels.set(key, tag)
  }
  return [...labels.values()]
}

export function flashOptions(items: readonly LibraryItem[]) {
  const categories = new Map<string, string>()
  const tags = new Map<string, string>()
  for (const { details } of items) {
    if (!details.flash) continue
    if (details.category)
      categories.set(details.category.toLowerCase(), details.category)
    for (const tag of flashTags(details.tags)) tags.set(tag.toLowerCase(), tag)
  }
  return {
    categories: [...categories.values()].sort(),
    tags: [...tags.values()].sort(),
  }
}

export function matchesFlash(
  d: ProjectDetails,
  query: string,
  category: string,
  tag: string
) {
  return (
    !!d.flash &&
    (!category || d.category?.toLowerCase() === category.toLowerCase()) &&
    (!tag ||
      flashTags(d.tags).some(
        (value) => value.toLowerCase() === tag.toLowerCase()
      )) &&
    [d.name, d.flash, d.placement, d.category, d.tags].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase())
    )
  )
}

const encodeCalendar = Schema.encodeSync(Schema.StringFromBase64)

export function appointmentFile(entry: LibraryItem, now: Date) {
  const { appointment } = projectDetails(entry.details)
  if (!appointment) throw new Error('Add an appointment first.')
  const start = appointment.replace(/[-:]/g, '').replace(' ', 'T') + '00'
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Inkform//Appointments//EN',
    'BEGIN:VEVENT',
    'UID:' + Schema.decodeUnknownSync(id)(entry.id) + '@inkform.local',
    'DTSTAMP:' + stamp,
    'DTSTART:' + start,
    'DURATION:PT1H',
    'SUMMARY:Inkform',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  return 'data:text/calendar;base64,' + encodeCalendar(calendar)
}
