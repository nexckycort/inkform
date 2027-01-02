import { engineDecoders, type Scene } from '@inkform/core'
import { NativeModules, requireNativeComponent, ViewProps } from 'react-native'
import { launchImageLibrary } from 'react-native-image-picker'
import type { turntablePlan, videoPlan } from './timelapse'
export const InkCanvas = requireNativeComponent<
  ViewProps & { frameData: string }
>('InkCanvas')
export function run<K extends keyof typeof engineDecoders>(
  op: K,
  args?: object
): Promise<ReturnType<(typeof engineDecoders)[K]>>
export async function run(op: keyof typeof engineDecoders, args: object = {}) {
  const decode = engineDecoders[op]

  const result = JSON.parse(
    await NativeModules.InkEngine.run(JSON.stringify({ op, ...args }))
  )
  if (result?.error) throw new Error(result.error)
  return decode(result)
}
export async function pick() {
  const picked = await launchImageLibrary({
    mediaType: 'photo',
    selectionLimit: 1,
    maxWidth: 4096,
    maxHeight: 4096,
    assetRepresentationMode: 'compatible',
  })
  if (picked.didCancel) return undefined
  const uri = picked.assets?.[0]?.uri
  if (!uri) throw new Error(picked.errorMessage || 'Could not open the image')
  return run('import', {
    path: decodeURIComponent(uri.replace(/^file:\/\//, '')),
  })
}
export async function exportPNG(scene: Scene) {
  const { path } = await run('export', { scene })
  return 'file://' + path
}

export async function exportVideo(
  plan: ReturnType<typeof videoPlan> | ReturnType<typeof turntablePlan>
) {
  const path: unknown = await NativeModules.InkEngine.exportVideo(
    JSON.stringify(plan)
  )
  return engineDecoders.timelapse({ path })
}
