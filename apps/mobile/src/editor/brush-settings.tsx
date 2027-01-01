import { brushCode, readBrush } from '@inkform/core'
import { palette } from '@inkform/theme'
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  Share,
  View,
} from 'react-native'
import { run } from '../../modules/inkform-engine/src'
import { Button, Range, Title, s } from '../components/ui'
import { Alert, Text, TextInput, useLocale } from '../locale'
import type { BrushState } from './brush-tools'

type Props = {
  value: BrushState
  change: (patch: Partial<BrushState>) => void
}
export function BrushSettings({ value, change }: Props) {
  const [open, show] = useState(false)
  return (
    <>
      <Button
        variant='icon'
        icon={SlidersHorizontal}
        label='Brush settings'
        active={value.penOnly}
        onPress={() => show(true)}
      />
      {open && (
        <Settings value={value} change={change} close={() => show(false)} />
      )}
    </>
  )
}

function Settings({ value, change, close }: Props & { close: () => void }) {
  const { t } = useLocale()
  const [input, setInput] = useState('')
  const [codes, setCodes] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(true)
  const code = brushCode(value)
  async function sync(next?: readonly string[]) {
    setBusy(true)
    try {
      setCodes(await run('brushPresets', next ? { codes: next } : {}))
    } catch {
      Alert.alert('Brush settings', 'Could not access saved brushes.')
    } finally {
      setBusy(false)
    }
  }
  function load(source: string) {
    const brush = readBrush(source.trim())
    if (!brush) return Alert.alert('Brush settings', 'Invalid brush code.')
    change(brush)
    setInput('')
  }
  return (
    <Modal
      visible
      transparent
      animationType='slide'
      onShow={() => void sync()}
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        behavior='padding'
        style={[s.fill, s.center, { backgroundColor: palette.scrim }]}
      >
        <View
          style={[
            s.panel,
            {
              width: '100%',
              maxWidth: 500,
              maxHeight: '85%',
              borderRadius: 16,
            },
          ]}
        >
          <Title text='Brush settings'>
            <Button label='Done' onPress={close} />
          </Title>
          <ScrollView
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={{ gap: 10 }}
          >
            <Range
              label='Stabilization'
              value={value.smoothing}
              update={(smoothing) => change({ smoothing })}
              end={(smoothing) => change({ smoothing })}
            />
            <Range
              label='Pressure response'
              value={value.pressure}
              update={(pressure) => change({ pressure })}
              end={(pressure) => change({ pressure })}
            />
            <Range
              label='Drawing opacity'
              min={0.01}
              value={value.opacity}
              update={(opacity) => change({ opacity: Math.max(0.01, opacity) })}
              end={(opacity) => change({ opacity: Math.max(0.01, opacity) })}
            />
            <Button
              label='Stylus only'
              active={value.penOnly}
              onPress={() => change({ penOnly: !value.penOnly })}
            />
            <Text style={s.small}>
              With Stylus only, drag with a finger to pan and pinch to zoom.
            </Text>
            <View style={s.row}>
              <Button
                style={s.fill}
                variant='primary'
                label='Save brush'
                disabled={busy || codes.includes(code) || codes.length >= 24}
                onPress={() => void sync([...codes, code])}
              />
              <Button
                style={s.fill}
                label='Share brush'
                onPress={() =>
                  void Share.share({ message: code }).catch(() =>
                    Alert.alert('Brush settings', 'Could not share brush.')
                  )
                }
              />
            </View>
            <View style={s.row}>
              <TextInput
                autoCorrect={false}
                autoCapitalize='none'
                style={[s.field, s.fill]}
                maxLength={513}
                placeholder='Paste brush code'
                accessibilityLabel='Paste brush code'
                value={input}
                onChangeText={setInput}
              />
              <Button
                label='Load'
                disabled={!input.trim()}
                onPress={() => load(input)}
              />
            </View>
            {codes.map((entry, i) => {
              const brush = readBrush(entry)
              return (
                <View key={entry} style={s.row}>
                  <Button
                    literal
                    active={entry === code}
                    disabled={!brush}
                    style={s.fill}
                    label={
                      brush
                        ? t(brush.tip) +
                          ' · ' +
                          +(brush.brush * 100).toFixed(2) +
                          '% · ' +
                          brush.color
                        : t('Invalid brush code.')
                    }
                    onPress={() => load(entry)}
                  />
                  <Button
                    label='Delete'
                    disabled={busy}
                    onPress={() =>
                      void sync(codes.filter((_, index) => i !== index))
                    }
                  />
                </View>
              )
            })}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
