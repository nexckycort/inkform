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

export function validPassphrase(value: string) {
  return Array.from(value.trim()).length >= 12 && value.length <= 256
}

export function createAutoSync(
  upload: (project: Studio, passphrase: string) => Promise<void>,
  changed: (state: 'off' | 'waiting' | 'saving' | 'saved' | 'failed') => void,
  delay = 30_000
) {
  let session: { first: Studio['entries'][number]; key: string } | undefined
  let pending: Studio | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let writing = false

  function stop() {
    clearTimeout(timer)
    session = undefined
    pending = undefined
    if (!writing) changed('off')
  }

  function schedule(project: Studio) {
    if (!session) return
    if (project.entries[0] !== session.first) return stop()
    pending = project
    if (writing) return
    clearTimeout(timer)
    changed('waiting')
    timer = setTimeout(flush, delay)
  }

  async function flush() {
    if (!session || !pending || writing) return
    const active = session
    const snapshot = pending
    pending = undefined
    writing = true
    changed('saving')
    try {
      await upload(snapshot, active.key)
      writing = false
      if (!session) changed('off')
      else if (pending) schedule(pending)
      else changed('saved')
    } catch {
      writing = false
      const stopped = !session
      stop()
      if (!stopped) changed('failed')
    }
  }

  return {
    schedule,
    stop,
    start: (project: Studio, key: string) => {
      if (writing || !validPassphrase(key)) return
      session = { first: project.entries[0]!, key }
      schedule(project)
    },
  }
}
