import {
  engineDecoders,
  type ImageFile,
  type LetteringSpec,
} from '@inkform/core'
import { palette, spacing } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  Platform,
  ScrollView,
  StyleSheet,
  Text as LetteringPreview,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, s, Title } from '../components/ui'
import { Alert, Pressable, Text, TextInput, useLocale } from '../locale'

const fonts = [
  ['Script', 'SnellRoundhand', 'cursive'],
  ['Hand', 'MarkerFelt-Wide', 'casual'],
  ['Serif', 'Georgia', 'serif'],
  ['Mono', 'Courier', 'monospace'],
  ['Heavy', 'AvenirNext-Heavy', 'sans-serif-black'],
  ['Narrow', 'AvenirNextCondensed-Medium', 'sans-serif-condensed'],
] as const
const family = Platform.OS === 'ios' ? 1 : 2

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
  const [busy, setBusy] = useState(false)
  const value = text.trim().replace(/\r\n?|[\u2028\u2029]/g, '\n')
  const lines = value.split('\n').length
  const valid = !!value && value.length <= 80 && lines <= 4
  async function submit() {
    if (busy || !valid) return
    setBusy(true)
    try {
      const image: unknown = await NativeModules.InkOutput.lettering(
        value,
        font[family]
      )
      add(engineDecoders.import(image), { text: value, font: font[0] })
      close()
    } catch (error) {
      setBusy(false)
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
              <LetteringPreview
                style={[styles.ink, { fontFamily: font[family] }]}
                adjustsFontSizeToFit
                numberOfLines={Math.min(lines, 4)}
              >
                {value || t('Love')}
              </LetteringPreview>
            </View>
            <View style={styles.grid}>
              {fonts.map((choice) => {
                const selected = choice === font
                return (
                  <Pressable
                    key={choice[0]}
                    accessibilityRole='button'
                    accessibilityState={{ selected, disabled: busy }}
                    disabled={busy}
                    onPress={() => setFont(choice)}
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
            <Text style={[s.small, lines > 4 && styles.warning]}>
              {lines > 4
                ? 'Use up to four lines.'
                : masked
                  ? 'Changing text clears its mask. Undo restores both.'
                  : 'Edit this text later from Layers.'}
            </Text>
            <Button
              label={
                busy
                  ? 'Creating lettering…'
                  : initial
                    ? 'Update lettering'
                    : 'Add lettering'
              }
              variant='primary'
              disabled={
                busy ||
                !valid ||
                (initial?.text === value && initial.font === font[0])
              }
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
  ink: { fontSize: 56, textAlign: 'center', color: palette.black },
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
