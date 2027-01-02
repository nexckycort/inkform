import { decodeStudio, sample, Studio } from '@inkform/core'
import { NexoErrorBoundary, NexoProvider } from '@nexckycort/nexo/react'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StatusBar, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { run } from './modules/inkform-engine/src'
import { bg, Button, mint, s } from './src/components/ui'
import { CrashScreen } from './src/diagnostics/crash-screen'
import { nexo } from './src/diagnostics/nexo'
import { reportError } from './src/diagnostics/report-error'
import Editor from './src/editor/editor'
import { restoreLocale, Text } from './src/locale'

const renderCrash = (retry: () => void) => <CrashScreen retry={retry} />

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
      .catch((e: Error) => {
        reportError('open', e)
        setError(e.message)
      })
  }
  const recover = () => {
    setProject(undefined)
    load()
  }
  useEffect(load, [])
  return (
    <SafeAreaProvider>
      <StatusBar barStyle='light-content' />
      <SafeAreaView style={[s.fill, { backgroundColor: bg }]}>
        <NexoProvider client={nexo}>
          <NexoErrorBoundary
            fallback={({ reset }) =>
              renderCrash(() => {
                recover()
                reset()
              })
            }
          >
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
          </NexoErrorBoundary>
        </NexoProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
