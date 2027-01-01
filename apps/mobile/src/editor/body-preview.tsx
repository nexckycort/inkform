import type { Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { lazy, Suspense, useState } from 'react'
import { Modal, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { Button, s, Title } from '../components/ui'
import { Text } from '../locale'

const BodyStudio = lazy(() => import('./body-studio'))

export function BodyPreview({
  scene,
  close,
}: {
  scene: Scene
  close: () => void
}) {
  const [snapshot] = useState(scene)
  return (
    <Modal
      visible
      hardwareAccelerated
      onRequestClose={close}
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape']}
    >
      <SafeAreaProvider style={{ backgroundColor: palette.bg }}>
        <SafeAreaView style={s.fill}>
          <View style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <Title text='3D body preview'>
              <Button variant='icon' icon={X} label='Close' onPress={close} />
            </Title>
          </View>
          <Suspense fallback={<Text style={s.text}>Preparing design…</Text>}>
            <BodyStudio scene={snapshot} />
          </Suspense>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}
