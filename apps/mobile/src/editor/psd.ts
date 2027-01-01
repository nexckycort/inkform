import { initial, layer, type Scene } from '@inkform/core'
import { NativeModules } from 'react-native'
import { run } from '../../modules/inkform-engine/src'

export async function importPsd() {
  if (!(await NativeModules.InkDocuments.open())) return undefined
  try {
    const { width, height, layers } = await run('importPsd')
    const project = initial({ width, height, file: layers[0]!.file })
    const entry = project.entries[0]!
    const rasters = layers.map(({ file, name, visible, opacity }) => ({
      ...layer(file, name),
      visible,
      opacity,
    }))
    return {
      ...project,
      entries: [{ ...entry, scene: { ...entry.scene, layers: rasters } }],
    }
  } finally {
    await run('discard')
  }
}

export async function exportPsd(scene: Scene) {
  const { path } = await run('exportPsd', { scene })
  const { default: Share } = await import('react-native-share')
  await Share.open({
    url: 'file://' + path,
    type: 'image/vnd.adobe.photoshop',
    failOnCancel: false,
  })
}
