import { decodeStudio, sample, Studio } from '@inkform/core'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StatusBar, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { run } from './modules/inkform-engine/src'
import { bg, Button, mint, s } from './src/components/ui'
import Editor from './src/editor/editor'
import { restoreLocale, Text } from './src/locale'

export default function App() {
  const [project, setProject] = useState<{ root: string; studio: Studio }>()
  const [error, setError] = useState('')
  const load = () => {
    void run('open')
      .then(({ root, data, language }) => {
        restoreLocale(language)
        setProject({
          root,
          studio: data === null ? sample() : decodeStudio(data),
        })
      })
      .catch((e: Error) => setError(e.message))
  }
  useEffect(load, [])
  return (
    <SafeAreaProvider>
      <StatusBar barStyle='light-content' />
      <SafeAreaView style={[s.fill, { backgroundColor: bg }]}>
        {project ? (
          <Editor {...project} />
        ) : (
          <View style={[s.fill, s.center, { padding: 20, gap: 16 }]}>
            {error ? (
              <>
                <Text style={s.h}>Could not open this project</Text>
                <Text style={s.small} numberOfLines={5}>
                  {error}
                </Text>
                <Button
                  label='Try again'
                  onPress={() => {
                    setError('')
                    load()
                  }}
                />
              </>
            ) : (
              <ActivityIndicator color={mint} />
            )}
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
