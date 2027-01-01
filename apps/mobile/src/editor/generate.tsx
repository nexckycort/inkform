import { flatten, ImageFile, Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import Sparkles from 'lucide-react-native/icons/sparkles'
import X from 'lucide-react-native/icons/x'
import { useRef, useState } from 'react'
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { exportPNG, run } from '../../modules/inkform-engine/src'
import { Button, s } from '../components/ui'

type Variant = ImageFile & { model: string }
type Props = {
  scene: Scene
  root: string
  apply: (scene: Scene, title: string) => void
}
export function Generate({ scene, root, apply }: Props) {
  const [open, toggle] = useState(false)
  const [endpoint, setEndpoint] = useState('')
  const [token, setToken] = useState('')
  const [prompt, setPrompt] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [results, setResults] = useState<Variant[]>([])
  const [status, setStatus] = useState('')
  const controller = useRef<AbortController | null>(null)
  const url = endpoint.trim().replace(/\/+$/, '')
  const headers = { Authorization: 'Bearer ' + token }
  function close() {
    controller.current?.abort()
    controller.current = null
    setStatus('')
    toggle(false)
  }
  async function request(generate: boolean) {
    const ctrl = new AbortController()
    controller.current = ctrl
    const signal = ctrl.signal
    setStatus(generate ? 'Generating variations…' : 'Connecting…')
    try {
      if (!generate) {
        const response = await fetch(url + '/models', { headers, signal })
        if (!response.ok)
          throw new Error('Check the server address and access code.')
        const list: unknown = await response.json()
        if (
          !Array.isArray(list) ||
          !list.length ||
          list.length > 4 ||
          !list.every((m) => typeof m === 'string')
        )
          throw new Error('Invalid model list.')
        if (!signal.aborted) setModels(list)
        return
      }
      setResults([])
      const uri = await exportPNG(scene)
      const variants = await Promise.allSettled(
        models.map(async (model) => {
          const body = new FormData()
          body.append('model', model)
          body.append('prompt', prompt.trim())
          body.append('image', { uri, type: 'image/png', name: 'design.png' })
          const response = await fetch(url + '/edit', {
            method: 'POST',
            headers,
            body,
            signal,
          })
          if (!response.ok) throw new Error(model)
          const data = await response.json()
          if (
            typeof data?.image !== 'string' ||
            data.image.length > 24 * 1024 * 1024
          )
            throw new Error(model)
          const image = await run('variant', { image: data.image })
          return { ...image, model }
        })
      )
      if (signal.aborted) return
      const successful = variants.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : []
      )
      setResults(successful)
      if (successful.length !== models.length)
        Alert.alert(
          'Results',
          successful.length +
            ' of ' +
            models.length +
            ' models returned a valid image.'
        )
    } catch (error) {
      if (!signal.aborted)
        Alert.alert(
          'AI editing',
          error instanceof Error ? error.message : 'Could not connect'
        )
    } finally {
      if (controller.current === ctrl) setStatus('')
    }
  }
  return (
    <View style={s.panel}>
      <Text style={s.h}>AI editing</Text>
      <Text style={s.small}>
        Try another angle, adjust lighting or add elements using up to four
        models on your server.
      </Text>
      <Button
        variant='primary'
        icon={Sparkles}
        label='Create variations'
        onPress={() => {
          setResults([])
          toggle(true)
        }}
      />
      <Modal
        visible={open}
        animationType='slide'
        transparent
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            backgroundColor: palette.scrim,
          }}
        >
          <View
            style={[
              s.panel,
              {
                maxHeight: '90%',
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                paddingBottom: 36,
              },
            ]}
          >
            <View style={s.spread}>
              <Text style={s.h}>AI variations</Text>
              <Button variant='icon' icon={X} label='Close' onPress={close} />
            </View>
            <ScrollView
              keyboardShouldPersistTaps='handled'
              contentContainerStyle={{ gap: 14 }}
            >
              {!models.length ? (
                <>
                  <Text style={s.small}>
                    Connect with your Inkform server access code. Keep the
                    provider key on the server.
                  </Text>
                  <TextInput
                    style={s.field}
                    value={endpoint}
                    onChangeText={setEndpoint}
                    placeholder='https://…'
                    placeholderTextColor={palette.faded}
                    autoCapitalize='none'
                    keyboardType='url'
                  />
                  <TextInput
                    secureTextEntry
                    style={s.field}
                    value={token}
                    onChangeText={setToken}
                    placeholder='Access code'
                    placeholderTextColor={palette.faded}
                    autoCapitalize='none'
                  />
                  <Button
                    label={status || 'Connect'}
                    disabled={!!status || !url.startsWith('https://') || !token}
                    variant='primary'
                    onPress={() => void request(false)}
                  />
                </>
              ) : (
                <>
                  <Text style={s.text}>{models.join('  ·  ')}</Text>
                  <TextInput
                    style={[
                      s.field,
                      { minHeight: 86, textAlignVertical: 'top' },
                    ]}
                    value={prompt}
                    onChangeText={setPrompt}
                    maxLength={1500}
                    multiline
                    placeholder='Describe the change you want…'
                    placeholderTextColor={palette.faded}
                  />
                  <Text style={s.small}>
                    Generating sends your design and prompt to {url} and the
                    listed models. Your provider may charge for each image.
                  </Text>
                  <Button
                    variant='primary'
                    label={status || 'Generate (' + models.length + ')'}
                    disabled={!!status || !prompt.trim()}
                    onPress={() => void request(true)}
                  />
                  <View style={[s.row, { flexWrap: 'wrap' }]}>
                    {results.map((result) => (
                      <Pressable
                        key={result.file}
                        style={{ width: '47%', gap: 6 }}
                        onPress={() => {
                          apply(
                            flatten(scene, [
                              { name: result.model, file: result.file },
                            ]),
                            'AI · ' + result.model
                          )
                          close()
                        }}
                      >
                        <Image
                          source={{ uri: 'file://' + root + '/' + result.file }}
                          resizeMode='contain'
                          style={{ width: '100%', height: 195 }}
                        />
                        <Text style={s.text}>Use {result.model}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Button
                    disabled={!!status}
                    label='Change server'
                    onPress={() => {
                      setModels([])
                      setToken('')
                      setResults([])
                    }}
                  />
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}
