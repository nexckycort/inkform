import {
  engineDecoders,
  type ImageFile,
  type LetteringSpec,
} from '@inkform/core'
import { palette, spacing } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useEffect, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Image,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Range, s, Title } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Alert, Pressable, Text, TextInput, useLocale } from '../locale'
import { letteringPreview } from './lettering-preview'

const fonts = [
  ['Script', 'SnellRoundhand', 'cursive'],
  ['Hand', 'MarkerFelt-Wide', 'casual'],
  ['Serif', 'Georgia', 'serif'],
  ['Mono', 'Courier', 'monospace'],
  ['Heavy', 'AvenirNext-Heavy', 'sans-serif-black'],
  ['Narrow', 'AvenirNextCondensed-Medium', 'sans-serif-condensed'],
] as const
const family = Platform.OS === 'ios' ? 1 : 2

type LocalFont = { id: string; name: string }
const output: {
  localFonts: () => Promise<LocalFont[]>
  importFont: () => Promise<string | null>
  lettering: (
    text: string,
    font: string,
    tracking: number,
    curve: number,
    warp: number,
    preview: boolean
  ) => Promise<unknown>
} = NativeModules.InkOutput

const controls = [
  ['curve', 'Curve'],
  ['tracking', 'Tracking'],
  ['warp', 'Warp'],
] as const
const flat = { curve: 0, tracking: 0, warp: 0 }

type Props = {
  masked: boolean
  initial?: LetteringSpec
  add: (image: ImageFile, spec: LetteringSpec) => void
  close: () => void
}

export function Lettering({ add, close, initial, masked }: Props) {
  const { t } = useLocale()
  const insets = useSafeAreaInsets()
  const [text, setText] = useState(initial?.text ?? '')
  const [font, setFont] = useState<(typeof fonts)[number]>(
    fonts.find((f) => f[0] === initial?.font) ?? fonts[0]
  )
  const originalId = initial?.font === 'Local' ? initial.fontId : undefined
  const [fontId, selectLocal] = useState(originalId)
  const [local, setLocal] = useState<LocalFont[]>()
  const [settings, adjust] = useState({
    curve: initial?.curve ?? 0,
    tracking: initial?.tracking ?? 0,
    warp: initial?.warp ?? 0,
  })
  const { curve, tracking, warp } = settings
  const [uri, show] = useState<string | null>()
  const [preview] = useState(() => letteringPreview(show))
  const [picking, pick] = useState(false)
  const [saving, save] = useState(false)
  const busy = picking || saving
  const missing = !!fontId && !!local && !local.some((f) => f.id === fontId)
  const face = fontId ? 'local:' + fontId : font[family]
  const value = text.trim().replace(/\r\n?|[\u2028\u2029]/g, '\n')
  const lines = value.split('\n').length
  const valid = !!value && value.length <= 80 && lines <= 4 && !missing
  const unchanged =
    initial?.text === value &&
    (fontId ? originalId === fontId : initial.font === font[0]) &&
    controls.every(([key]) => (initial[key] ?? 0) === settings[key])
  const sample = lines > 4 || missing ? '' : value || t('Love')
  useEffect(() => {
    let active = true
    void output.localFonts().then(
      (available) => {
        if (active) setLocal(available)
      },
      () => {
        if (active) setLocal([])
      }
    )
    return () => {
      active = false
    }
  }, [])
  useEffect(() => () => preview.cancel(), [preview])
  useEffect(() => {
    if (!sample || busy) {
      preview.cancel()
      return
    }
    void preview.request(() =>
      output.lettering(sample, face, tracking, curve, warp, true)
    )
  }, [sample, face, tracking, curve, warp, busy, preview])

  async function importFont() {
    pick(true)
    try {
      const id = await output.importFont()
      if (!id) return
      setLocal(await output.localFonts())
      selectLocal(id)
    } catch {
      Alert.alert('Import font', 'Choose a valid TTF or OTF file up to 16 MiB.')
    } finally {
      pick(false)
    }
  }

  async function submit() {
    if (busy || !valid || unchanged) return
    save(true)
    try {
      const image = await output.lettering(
        value,
        face,
        tracking,
        curve,
        warp,
        false
      )
      const spec: LetteringSpec = fontId
        ? { text: value, font: 'Local', fontId, ...settings }
        : { text: value, font: font[0], ...settings }
      add(engineDecoders.lettering(image), spec)
      close()
    } catch (error) {
      save(false)
      reportError('lettering', error)
      Alert.alert(
        'Lettering',
        error instanceof Error ? error.message : 'Could not create lettering.'
      )
    }
  }
  return (
    <Modal
      transparent
      animationType='slide'
      onRequestClose={() => {
        if (!busy) close()
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
        accessibilityViewIsModal
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={busy}
          onPress={close}
        />
        <View
          style={[
            s.panel,
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          <Title text='Lettering'>
            <Button
              label='Close'
              icon={X}
              variant='icon'
              disabled={busy}
              onPress={close}
            />
          </Title>
          <ScrollView
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={styles.content}
          >
            <TextInput
              accessibilityLabel='Lettering text'
              placeholder='Enter a name or phrase'
              placeholderTextColor={palette.faded}
              style={s.field}
              value={text}
              onChangeText={setText}
              editable={!busy}
              maxLength={80}
              multiline
              autoCorrect={false}
            />
            <View style={[s.center, styles.preview]}>
              {missing || lines > 4 || uri === null ? (
                <Text style={styles.warning}>
                  {missing
                    ? 'Import the original font or select another.'
                    : lines > 4
                      ? 'Use up to four lines.'
                      : 'Could not preview lettering.'}
                </Text>
              ) : uri ? (
                <Image
                  source={{ uri }}
                  resizeMode='contain'
                  style={styles.ink}
                  accessibilityLabel={sample}
                />
              ) : null}
            </View>
            <View pointerEvents={busy ? 'none' : 'auto'}>
              {controls.map(([key, label]) => {
                const update = (v: number) =>
                  adjust((current) => ({
                    ...current,
                    [key]: Math.round(v * 100) / 100,
                  }))
                return (
                  <Range
                    key={key}
                    label={label}
                    min={-1}
                    value={settings[key]}
                    update={update}
                    end={update}
                  />
                )
              })}
            </View>
            <View style={styles.grid}>
              {fonts.map((choice) => {
                const selected = !fontId && choice === font
                return (
                  <Pressable
                    key={choice[0]}
                    accessibilityRole='button'
                    accessibilityState={{ selected, disabled: busy }}
                    disabled={busy}
                    onPress={() => {
                      selectLocal(undefined)
                      setFont(choice)
                    }}
                    style={[s.button, styles.choice, selected && styles.active]}
                  >
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[
                        styles.label,
                        { fontFamily: choice[family] },
                        selected && styles.selected,
                      ]}
                    >
                      {choice[0]}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
            {local?.length ? (
              <ScrollView
                horizontal
                keyboardShouldPersistTaps='handled'
                contentContainerStyle={styles.local}
              >
                {local.map((item) => (
                  <Button
                    key={item.id}
                    literal
                    label={item.name}
                    active={fontId === item.id}
                    disabled={busy}
                    onPress={() => selectLocal(item.id)}
                  />
                ))}
              </ScrollView>
            ) : null}
            <View style={s.row}>
              <Button
                label='Import font'
                disabled={busy || !local}
                onPress={() => void importFont()}
              />
              <Button
                label='Reset lettering'
                disabled={busy || (!curve && !tracking && !warp)}
                onPress={() => adjust(flat)}
              />
            </View>
            <Text style={s.small}>Fonts stay on this device.</Text>
            <Text style={s.small}>
              {masked
                ? 'Changing text clears its mask. Undo restores both.'
                : 'Edit this text later from Layers.'}
            </Text>
            <Button
              label={
                saving
                  ? 'Creating lettering…'
                  : initial
                    ? 'Update lettering'
                    : 'Add lettering'
              }
              variant='primary'
              disabled={busy || !valid || unchanged}
              onPress={() => void submit()}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: palette.scrim,
  },
  sheet: {
    maxHeight: '94%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  content: { gap: spacing.md },
  preview: {
    height: 128,
    padding: spacing.sm,
    backgroundColor: palette.white,
    borderRadius: 12,
  },
  ink: { width: '100%', height: '100%' },
  local: { gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    minHeight: 46,
    flexBasis: '30%',
    flexGrow: 1,
    paddingHorizontal: spacing.sm,
  },
  active: {
    backgroundColor: palette.active,
    borderColor: palette.mint,
    borderWidth: 1,
  },
  label: { fontSize: 19, color: palette.text },
  selected: { color: palette.mint },
  warning: { color: palette.red },
})
