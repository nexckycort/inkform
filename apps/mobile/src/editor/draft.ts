import type { Scene } from '@inkform/core'
import { useSyncExternalStore } from 'react'

export function createDraft() {
  let current: Scene | undefined
  const listeners = new Set<() => void>()
  return {
    read: () => current,
    update: (next?: Scene) => {
      if (current === next) return
      current = next
      listeners.forEach((notify) => notify())
    },
    subscribe: (notify: () => void) => {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
  }
}

export type Draft = ReturnType<typeof createDraft>
export function useDraft(draft: Draft) {
  return useSyncExternalStore(draft.subscribe, draft.read)
}
