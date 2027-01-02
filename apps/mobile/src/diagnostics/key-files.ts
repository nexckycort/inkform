export type DiagnosticFiles = {
  read: (name: string) => string | null
  write: (name: string, text: string) => boolean
  remove: (name: string) => boolean
}

const nameOf = (key: string) => encodeURIComponent(key) + '.json'

export const createKeyFiles = (files: DiagnosticFiles) => ({
  getItem: (key: string) => files.read(nameOf(key)),
  setItem: (key: string, value: string) => {
    if (!files.write(nameOf(key), value))
      throw new Error('Could not save diagnostics')
  },
  removeItem: (key: string) => {
    files.remove(nameOf(key))
  },
})
