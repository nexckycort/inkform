import type { Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useEffect, useState } from 'react'
import {
  Linking,
  Modal,
  NativeModules,
  type NativeSyntheticEvent,
  PermissionsAndroid,
  Platform,
  requireNativeComponent,
  ScrollView,
  useWindowDimensions,
  View,
  type ViewProps,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, Range, s, Title } from '../components/ui'
import { Text, Alert } from '../locale'
import { type CameraStatus, preparePreview } from './live-session'

const Camera = requireNativeComponent<
  ViewProps & {
    designPath: string
    inkSize: number
    inkAngle: number
    inkOpacity: number
    follow: boolean
    recenter: number
    capture: number
    onCaptureResult: (event: NativeSyntheticEvent<{ success: boolean }>) => void
    onCameraStatus: (
      event: NativeSyntheticEvent<{ status: CameraStatus }>
    ) => void
  }
>('InkLive')

async function authorize() {
  if (Platform.OS !== 'android') return true
  const permission = PermissionsAndroid.PERMISSIONS.CAMERA
  if (await PermissionsAndroid.check(permission)) return true
  return (
    (await PermissionsAndroid.request(permission)) ===
    PermissionsAndroid.RESULTS.GRANTED
  )
}

const messages = {
  denied: 'Allow camera access in Settings, then try again.',
  unavailable:
    'The rear camera is unavailable. Close other camera apps and try again.',
  invalid: 'Could not prepare the design. Check that it contains visible ink.',
  opening: 'Opening camera…',
  lost: 'Tracking lost. Tap a textured spot in good light to try again.',
  manual: 'Tap or drag to place the design.',
  tracking: 'Following movement. Tap or drag to change the anchor.',
}

const controls = [
  ['Size', 0.1, 2],
  ['Angle', -180, 180],
  ['Opacity', 0.05, 1],
] as const

function Placement({
  path,
  status,
  report,
}: {
  path: string
  status: CameraStatus
  report: (next: CameraStatus) => void
}) {
  const { width, height } = useWindowDimensions()
  const wide = width > height
  const [follow, track] = useState(true)
  const [capture, takePhoto] = useState(0)
  const [sharing, setSharing] = useState(false)
  const [recenter, reset] = useState(0)
  const [values, set] = useState({
    Size: 0.58,
    Angle: 0,
    Opacity: 0.82,
  })
  return (
    <View style={[s.fill, { flexDirection: wide ? 'row' : 'column' }]}>
      <Camera
        style={s.fill}
        designPath={path}
        inkSize={values.Size}
        inkAngle={values.Angle}
        inkOpacity={values.Opacity}
        follow={follow}
        recenter={recenter}
        capture={capture}
        onCaptureResult={({ nativeEvent }) => {
          setSharing(false)
          if (!nativeEvent.success)
            Alert.alert('Could not capture the preview. Try again.')
        }}
        onCameraStatus={({ nativeEvent }) => report(nativeEvent.status)}
      />
      <ScrollView
        style={
          wide
            ? { width: '44%', flexGrow: 0 }
            : { height: 276, maxHeight: '50%', flexGrow: 0 }
        }
        contentContainerStyle={s.panel}
      >
        <Text style={[s.text, { minHeight: 36 }]}>{messages[status]}</Text>
        <View style={s.row}>
          <Button
            label='Track motion'
            active={follow}
            style={s.fill}
            onPress={() => track(!follow)}
          />
          <Button label='Center' onPress={() => reset((n) => n + 1)} />
        </View>
        <Button
          label={sharing ? 'Capturing…' : 'Share photo'}
          disabled={sharing || status === 'opening'}
          onPress={() => {
            setSharing(true)
            takePhoto((n) => n + 1)
          }}
        />
        {controls.map(([label, min, max]) => {
          const change = (value: number) =>
            set((previous) => ({ ...previous, [label]: value }))
          return (
            <Range
              key={label}
              label={label}
              min={min}
              max={max}
              factor={label === 'Angle' ? 1 : 100}
              unit={label === 'Angle' ? '°' : '%'}
              value={values[label]}
              update={change}
              end={change}
            />
          )
        })}
        <Text style={s.small}>
          Share photo opens the share sheet with a still of the preview.
        </Text>
      </ScrollView>
    </View>
  )
}

function Session({ scene, retry }: { scene: Scene; retry: () => void }) {
  const [path, ready] = useState<string>()
  const [status, report] = useState<CameraStatus>('opening')
  useEffect(
    () =>
      preparePreview({
        authorize,
        render: async () =>
          (await run('export', { scene, transparent: true, inkOnly: true }))
            .path,
        remove: (file) => NativeModules.LiveFiles.remove(file),
        ready,
        fail: report,
      }),
    [scene]
  )
  if (status === 'denied' || status === 'unavailable' || status === 'invalid') {
    return (
      <View style={[s.fill, s.center, { gap: 14, padding: 24 }]}>
        <Text style={s.text}>{messages[status]}</Text>
        {status === 'denied' && (
          <Button
            label='Open settings'
            variant='primary'
            onPress={() =>
              void Linking.openSettings().catch(() =>
                Alert.alert('Open Settings to allow camera access.')
              )
            }
          />
        )}
        <Button label='Try again' onPress={retry} />
      </View>
    )
  }
  return path ? (
    <Placement path={path} status={status} report={report} />
  ) : (
    <View style={[s.fill, s.center]}>
      <Text style={s.text}>Preparing design…</Text>
    </View>
  )
}

export function LivePreview({
  scene,
  close,
}: {
  scene: Scene
  close: () => void
}) {
  const [attempt, restart] = useState(0)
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
            <Title text='Live preview'>
              <Button variant='icon' label='Close' icon={X} onPress={close} />
            </Title>
          </View>
          <Session
            key={attempt}
            scene={snapshot}
            retry={() => restart((n) => n + 1)}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}
