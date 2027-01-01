import { flatten, type Scene, type Stroke } from '@inkform/core'
import { palette } from '@inkform/theme'
import Sparkles from 'lucide-react-native/icons/sparkles'
import X from 'lucide-react-native/icons/x'
import { useEffect, useRef, useState } from 'react'
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  Text as RawText,
} from 'react-native'
import { launchImageLibrary } from 'react-native-image-picker'
import { run } from '../../modules/inkform-engine/src'
import { Button, s } from '../components/ui'
import { Text, TextInput, Alert, useLocale } from '../locale'
import {
  editPlan,
  generateVariants,
  type Input,
  type Mode,
  modes,
  parseModels,
  parseResult,
  upscaleSize,
  type Variant,
} from './ai'

type Props = {
  scene: Scene
  root: string
  strokes: Stroke[]
  apply: (scene: Scene, title: string) => void
}
const presets: Partial<Record<Mode, string>> = {
  repair: 'Continue the surrounding shapes.',
  expand: 'Follow the existing style.',
  enhance: 'Preserve the original design.',
}
const styles = StyleSheet.create({
  modal: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: palette.scrim,
  },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 36,
  },
  group: { gap: 14 },
  wrap: { flexWrap: 'wrap', gap: 8 },
  prompt: { minHeight: 86, textAlignVertical: 'top' },
  thumb: { width: 72, height: 72, borderRadius: 8 },
  preview: { width: '100%', height: 220 },
})

async function discard(source: Input) {
  await run('aiDiscard', { source }).catch(() => undefined)
}
function forget(files: Set<string>, image: string) {
  files.delete(image)
  void discard({ image })
}

const modeKeys = Object.keys(modes).filter((key): key is Mode => key in modes)
function ModePicker({
  mode,
  choose,
}: {
  mode: Mode
  choose: (mode: Mode) => void
}) {
  return (
    <>
      <View style={[s.row, styles.wrap]}>
        {modeKeys.map((key) => (
          <Button
            key={key}
            label={modes[key][0]}
            active={key === mode}
            onPress={() => choose(key)}
          />
        ))}
      </View>
      <Text style={s.small}>{modes[mode][1]}</Text>
    </>
  )
}

export function Generate({ scene, root, strokes, apply }: Props) {
  const { t } = useLocale()
  const [open, toggle] = useState(false)
  const [endpoint, setEndpoint] = useState('')
  const [token, setToken] = useState('')
  const [mode, setMode] = useState<Mode>('edit')
  const [prompt, setPrompt] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [results, setResults] = useState<Variant[]>([])
  const [references, setReferences] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const controller = useRef<AbortController | null>(null)
  const files = useRef(new Set<string>())
  const url = endpoint.trim().replace(/\/+$/, '')
  const headers = { Authorization: 'Bearer ' + token.trim() }
  const uri = (name: string) => 'file://' + root + '/' + name
  const plan = editPlan(mode, strokes, references, t)
  const canEnlarge = Math.max(scene.width, scene.height) < 4096

  useEffect(() => {
    const pending = files.current
    return () => {
      controller.current?.abort()
      pending.forEach((image) => forget(pending, image))
    }
  }, [])

  function clearReferences() {
    files.current.forEach((image) => forget(files.current, image))
    setReferences([])
  }
  function close() {
    controller.current?.abort()
    controller.current = null
    clearReferences()
    setStatus('')
    setResults([])
    toggle(false)
  }
  async function task(
    label: string,
    action: (signal: AbortSignal) => Promise<void>
  ) {
    if (controller.current) return
    const ctrl = new AbortController()
    controller.current = ctrl
    setStatus(label)
    try {
      await action(ctrl.signal)
    } catch (error) {
      if (!ctrl.signal.aborted)
        Alert.alert(
          'AI editing',
          error instanceof Error
            ? error.message
            : 'Could not complete the edit.'
        )
    } finally {
      if (controller.current === ctrl) {
        controller.current = null
        setStatus('')
      }
    }
  }

  async function connect(signal: AbortSignal) {
    const response = await fetch(url + '/models', { headers, signal })
    if (!response.ok)
      throw new Error('Check the server address and access code.')
    if (response.headers.get('X-Inkform-Edits') !== '2')
      throw new Error('Update the Inkform gateway to use these editing tools.')
    const list = parseModels(await response.json())
    if (signal.aborted) return
    setModels(list)
    setSelected([list[0]!])
  }

  async function addReference(signal: AbortSignal) {
    const picked = await launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: 1,
      maxWidth: 1280,
      maxHeight: 1280,
      assetRepresentationMode: 'compatible',
    })
    if (picked.didCancel || signal.aborted) return
    const path = picked.assets?.[0]?.uri
    if (!path)
      throw new Error(picked.errorMessage || 'Could not open reference.')
    const source = await run('aiPrepare', {
      mode: 'reference',
      path: decodeURIComponent(path.replace(/^file:\/\//, '')),
    })
    if (signal.aborted) return discard(source)
    files.current.add(source.image)
    setReferences([...files.current])
  }

  async function generate(signal: AbortSignal) {
    const { variants, failures } = await generateVariants(
      plan,
      selected,
      signal,
      {
        prepare: () => run('aiPrepare', { scene, mode, strokes: plan.strokes }),
        discard,
        formatError: t,
        generate: async (model, parts, source) => {
          setStatus(t('Generating with {model}…', { model }))
          const body = new FormData()
          body.append('mode', mode)
          body.append('model', model)
          body.append('prompt', prompt.trim())
          for (const { field, file } of parts)
            body.append(field, {
              uri: uri(file),
              type: 'image/png',
              name: field + '.png',
            })
          const response = await fetch(url + '/edit', {
            method: 'POST',
            headers,
            body,
            signal,
          })
          if (!response.ok) {
            if (response.status === 401)
              throw new Error('Reconnect with a valid access code.')
            if (response.status === 400 || response.status === 413)
              throw new Error(
                'Check the inputs. Use smaller photos or fewer references (24 MB total).'
              )
            throw new Error('The model could not complete this edit.')
          }
          const image = parseResult(await response.json())
          if (signal.aborted) throw new Error('Canceled.')
          return run('aiResult', { image, mode, source })
        },
      }
    )
    if (signal.aborted) return
    setResults(variants)
    if (failures.length) Alert.alert('Generation issues', failures.join('\n'))
  }

  function useResult(result: Variant) {
    const title = modes[mode][0] + ' · ' + result.model
    apply(
      flatten({ ...scene, width: result.width, height: result.height }, [
        { name: title, file: result.file },
      ]),
      title
    )
    close()
  }
  function upscale() {
    void task('Enlarging locally…', async (signal) => {
      const image = await run('aiUpscale', { scene })
      if (!signal.aborted)
        apply(
          flatten({ ...scene, width: image.width, height: image.height }, [
            { name: 'Upscaled', file: image.file },
          ]),
          'Local upscale'
        )
    })
  }

  return (
    <View style={s.panel}>
      <Text style={s.h}>AI editing</Text>
      <Text style={s.small}>
        Use references, fill a selection or change styles. Only Generate sends
        images.
      </Text>
      <Button
        variant='primary'
        icon={Sparkles}
        label='Open AI tools'
        disabled={!!status}
        onPress={() => toggle(true)}
      />
      <Button
        disabled={!canEnlarge || !!status}
        label={
          canEnlarge
            ? t('Upscale offline · {size}', { size: upscaleSize(scene) })
            : 'At maximum resolution'
        }
        onPress={() =>
          Alert.alert(
            'Upscale offline',
            'Resize and sharpen visible layers into one image. Undo restores the layers.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Upscale', onPress: upscale },
            ]
          )
        }
      />
      <Modal
        visible={open || !!status}
        animationType='slide'
        transparent
        onRequestClose={close}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modal}
        >
          <View style={[s.panel, styles.sheet]}>
            <View style={s.spread}>
              <Text style={s.h}>
                {results.length ? 'Choose a result' : 'AI editing'}
              </Text>
              <Button variant='icon' icon={X} label='Close' onPress={close} />
            </View>
            <ScrollView
              key={
                results.length
                  ? 'results'
                  : models.length
                    ? 'tools'
                    : 'connection'
              }
              keyboardShouldPersistTaps='handled'
              contentContainerStyle={styles.group}
            >
              {status ? (
                <>
                  <Text style={s.text} accessibilityLiveRegion='polite'>
                    {status}
                  </Text>
                  <Button label='Cancel and close' onPress={close} />
                </>
              ) : !models.length ? (
                <>
                  <Text style={s.small}>
                    Connect to a private Inkform gateway. Enter the server
                    access code here. Keep the provider key on the server.
                  </Text>
                  <TextInput
                    accessibilityLabel='Server address'
                    style={s.field}
                    value={endpoint}
                    onChangeText={setEndpoint}
                    placeholder='https://…'
                    placeholderTextColor={palette.faded}
                    autoCapitalize='none'
                    autoCorrect={false}
                    keyboardType='url'
                  />
                  <TextInput
                    accessibilityLabel='Access code'
                    secureTextEntry
                    style={s.field}
                    value={token}
                    onChangeText={setToken}
                    placeholder='Access code'
                    placeholderTextColor={palette.faded}
                    autoCapitalize='none'
                    autoCorrect={false}
                  />
                  <Button
                    label='Connect'
                    disabled={
                      !/^https:\/\/[^\s/?#@]+(?:\/[^\s?#]*)?$/.test(url) ||
                      !token.trim()
                    }
                    variant='primary'
                    onPress={() => void task('Connecting…', connect)}
                  />
                </>
              ) : results.length ? (
                <>
                  <Text style={s.small}>
                    Using a result replaces the canvas with one layer. Undo
                    restores the previous design.
                  </Text>
                  {results.map((result) => (
                    <View key={result.file} style={styles.group}>
                      <Image
                        source={{
                          uri: uri(
                            Math.max(result.width, result.height) > 1080
                              ? result.file.replace(/\.png$/, '.preview.png')
                              : result.file
                          ),
                        }}
                        resizeMode='contain'
                        style={styles.preview}
                      />
                      <RawText style={s.text}>
                        {result.model} · {result.width} × {result.height}
                      </RawText>
                      <Button
                        variant='primary'
                        label='Use this result'
                        onPress={() => useResult(result)}
                      />
                    </View>
                  ))}
                  <Button
                    label='Back to settings'
                    onPress={() => setResults([])}
                  />
                </>
              ) : (
                <>
                  <ModePicker
                    mode={mode}
                    choose={(next) => {
                      if (next === mode) return
                      setMode(next)
                      setPrompt(t(presets[next] ?? ''))
                    }}
                  />
                  {plan.usesRefs && (
                    <>
                      <View style={[s.row, styles.wrap]}>
                        {references.map((image, i) => (
                          <View key={image}>
                            <Image
                              source={{ uri: uri(image) }}
                              resizeMode='contain'
                              style={styles.thumb}
                            />
                            <Button
                              label={t('Remove {number}', { number: i + 1 })}
                              onPress={() => {
                                forget(files.current, image)
                                setReferences([...files.current])
                              }}
                            />
                          </View>
                        ))}
                      </View>
                      <Button
                        label={t('Add reference · {count}/4', {
                          count: references.length,
                        })}
                        disabled={references.length >= 4}
                        onPress={() =>
                          void task('Opening reference…', addReference)
                        }
                      />
                    </>
                  )}
                  {mode === 'style' && (
                    <View style={[s.row, styles.wrap]}>
                      {[
                        'Fine line',
                        'Blackwork',
                        'Traditional',
                        'Watercolor',
                      ].map((style) => (
                        <Button
                          key={style}
                          label={style}
                          active={prompt === t(style)}
                          onPress={() => setPrompt(t(style))}
                        />
                      ))}
                    </View>
                  )}
                  <TextInput
                    style={[s.field, styles.prompt]}
                    accessibilityLabel='Prompt'
                    value={prompt}
                    onChangeText={setPrompt}
                    maxLength={1500}
                    multiline
                    placeholder='Describe your design…'
                    placeholderTextColor={palette.faded}
                  />
                  <Text style={s.text}>Models</Text>
                  <View style={[s.row, styles.wrap]}>
                    {models.map((model) => (
                      <Button
                        key={model}
                        literal
                        label={model}
                        active={selected.includes(model)}
                        onPress={() =>
                          setSelected(
                            selected.includes(model)
                              ? selected.filter((m) => m !== model)
                              : [...selected, model]
                          )
                        }
                      />
                    ))}
                  </View>
                  <RawText style={s.small}>
                    {t(
                      'Generate sends {inputs} to {url} and each selected model. Each request may cost money, even if canceled.',
                      { inputs: plan.inputs, url }
                    )}
                  </RawText>
                  <Button
                    variant='primary'
                    label={t('Generate ({count})', { count: selected.length })}
                    disabled={!selected.length || !prompt.trim() || !plan.ready}
                    onPress={() => void task('Preparing images…', generate)}
                  />
                  <Button
                    label='Change server'
                    onPress={() => {
                      clearReferences()
                      setModels([])
                      setSelected([])
                      setToken('')
                      setPrompt('')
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
