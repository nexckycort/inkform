import type { Studio } from '@inkform/core'

export function revisions(input: unknown) {
  if (!Array.isArray(input)) throw new Error('Invalid folder listing.')
  const names = input.filter(
    (v: unknown): v is string =>
      typeof v === 'string' && /^Inkform-[0-9]{19}\.inkform$/.test(v)
  )
  return Array.from(new Set(names))
    .sort()
    .reverse()
    .map((name) => ({
      name,
      date: new Date(Number(name.slice(8, 21))),
    }))
}

export async function receiveRevision(
  name: string,
  actions: {
    pull: (name: string) => Promise<void>
    restore: () => Promise<Studio>
    preserve: () => Promise<void>
    load: (next: Studio) => void
  }
) {
  if (!revisions([name]).length) throw new Error('Invalid revision.')
  await actions.pull(name)
  const next = await actions.restore()
  await actions.preserve()
  actions.load(next)
}
