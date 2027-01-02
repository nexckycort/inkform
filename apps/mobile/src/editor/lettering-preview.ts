import { reportError } from '../diagnostics/report-error'

type Render = () => Promise<unknown>

export function letteringPreview(show: (uri: string | null) => void) {
  let pending: Render | undefined
  let running = false
  let generation = 0

  async function drain(): Promise<void> {
    if (running || !pending) return
    running = true
    const render = pending
    const current = generation
    pending = undefined
    try {
      const uri = await render().catch((e) => {
        reportError('lettering-preview', e)
        return null
      })
      if (current === generation) show(typeof uri === 'string' ? uri : null)
    } finally {
      running = false
    }
    if (pending) await drain()
  }

  return {
    request(render: Render) {
      pending = render
      return drain()
    },
    cancel() {
      generation++
      pending = undefined
    },
  }
}
