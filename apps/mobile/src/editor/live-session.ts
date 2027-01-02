import { reportError } from '../diagnostics/report-error'

export type CameraStatus =
  | 'opening'
  | 'tracking'
  | 'lost'
  | 'manual'
  | 'denied'
  | 'unavailable'
  | 'invalid'

type Session = {
  authorize: () => Promise<boolean>
  render: () => Promise<string>
  ready: (path: string) => void
  fail: (status: CameraStatus) => void
  remove: (path: string) => void
}

export function preparePreview({
  authorize,
  render,
  ready,
  fail,
  remove,
}: Session) {
  let active = true
  let file: string | undefined
  async function start() {
    let failure: CameraStatus = 'unavailable'
    try {
      const allowed = await authorize()
      if (!active) return
      if (!allowed) return fail('denied')
      failure = 'invalid'
      const path = await render()
      if (!active) return remove(path)
      file = path
      ready(path)
    } catch (e) {
      reportError('live', e)
      if (active) fail(failure)
    }
  }
  void start()
  return () => {
    active = false
    if (file) remove(file)
    file = undefined
  }
}
