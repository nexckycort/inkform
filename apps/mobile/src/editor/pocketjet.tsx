import type { PrintOptions, Scene } from '@inkform/core'
import { useState } from 'react'
import { NativeModules, PermissionsAndroid, Platform, View } from 'react-native'
import { run } from '../../modules/inkform-engine/src'
import { Button, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Alert, Text, useLocale } from '../locale'

type Device = { name: string; address: string }

export function PocketJet({
  scene,
  print,
}: {
  scene: Scene
  print?: PrintOptions
}) {
  const { t } = useLocale()
  const [devices, setDevices] = useState<Device[]>([])
  const [busy, setBusy] = useState(false)
  async function list() {
    setBusy(true)
    setDevices([])
    try {
      if (
        Number(Platform.Version) >= 31 &&
        (await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT
        )) !== PermissionsAndroid.RESULTS.GRANTED
      ) {
        Alert.alert(
          'Bluetooth',
          'Allow nearby devices to list paired printers.'
        )
        return
      }
      const paired: Device[] = await NativeModules.InkPocketJet.list()
      if (!paired.length)
        Alert.alert(
          'Bluetooth',
          'Turn on Bluetooth and pair a PJ-863 or PJ-883 in Android settings.'
        )
      setDevices(paired)
    } catch {
      Alert.alert('Bluetooth', 'Could not list paired printers.')
    } finally {
      setBusy(false)
    }
  }
  async function send(device: Device, options: PrintOptions) {
    setBusy(true)
    try {
      const { path } = await run('export', { scene, print: options })
      await NativeModules.InkPocketJet.send(path, device.address)
      Alert.alert('Bluetooth', 'Data sent. Check the printed sheet.')
    } catch (e) {
      reportError('pocketjet', e)
      Alert.alert(
        'Bluetooth',
        'Could not complete the transfer. Check the printer before retrying.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.small}>
        Bluetooth beta · Brother PJ-863 or PJ-883. Choose Letter, 300 dpi and
        one portrait sheet.
      </Text>
      <Button
        label={busy ? 'Please wait…' : 'Paired Bluetooth printers'}
        disabled={!print || busy}
        onPress={() => void list()}
      />
      {print &&
        devices.map((device) => {
          const label = device.name + ' · ' + device.address.slice(-5)
          return (
            <Button
              key={device.address}
              label={label}
              disabled={busy}
              onPress={() =>
                Alert.alert(
                  label,
                  t(
                    'Send one Letter sheet to this printer? Confirm the model and load thermal cut-sheet paper.'
                  ),
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Send', onPress: () => void send(device, print) },
                  ]
                )
              }
            />
          )
        })}
    </View>
  )
}
