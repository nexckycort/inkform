import { View } from 'react-native'
import { Button, s } from '../components/ui'
import { Text } from '../locale'

export function CrashScreen({ retry }: { retry: () => void }) {
  return (
    <View style={[s.fill, s.center, { padding: 30, gap: 16 }]}>
      <Text style={s.h}>Something went wrong</Text>
      <Text style={[s.small, { textAlign: 'center' }]}>
        Your last saved step is still on this device. Try again. If it keeps
        happening, close Inkform and open it again.
      </Text>
      <Button label='Try again' variant='primary' onPress={retry} />
    </View>
  )
}
