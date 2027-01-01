import type { engineDecoders, PrintOptions, Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { InkCanvas, run } from '../../modules/inkform-engine/src'
import { Button, mint, s, Title } from '../components/ui'

type Plan = ReturnType<typeof engineDecoders.layout>
function Proof({ scene, plan }: { scene: Scene; plan?: Plan }) {
  const crop = plan?.crop ?? {
    x: 0,
    y: 0,
    width: scene.width,
    height: scene.height,
  }
  const ratio = Math.min(
    250 / crop.width,
    144 / crop.height,
    1800 / Math.max(scene.width, scene.height)
  )
  const frame = useMemo(() => {
    const f = Math.min(1, 540 / Math.max(scene.width, scene.height))
    return JSON.stringify({
      scene,
      w: Math.max(1, Math.round(scene.width * f)),
      h: Math.max(1, Math.round(scene.height * f)),
      draft: false,
    })
  }, [scene])
  const width = crop.width * ratio
  const height = crop.height * ratio
  return (
    <View
      style={[
        s.center,
        { backgroundColor: palette.stage, borderRadius: 12, padding: 10 },
      ]}
    >
      <View style={{ width, height }}>
        <View
          style={{
            width,
            height,
            overflow: 'hidden',
            transform: [{ scaleX: plan?.mirror ? -1 : 1 }],
          }}
        >
          <InkCanvas
            frameData={frame}
            style={{
              position: 'absolute',
              left: -crop.x * ratio,
              top: -crop.y * ratio,
              width: scene.width * ratio,
              height: scene.height * ratio,
            }}
          />
        </View>
        {plan &&
          Array.from({ length: plan.cols - 1 }, (_, i) => (
            <View
              key={'x' + i}
              style={{
                position: 'absolute',
                height,
                width: 1,
                backgroundColor: mint,
                left:
                  width *
                  (0.5 + ((i + 1 - plan.cols / 2) * plan.stepX) / plan.width),
              }}
            />
          ))}
        {plan &&
          Array.from({ length: plan.rows - 1 }, (_, i) => (
            <View
              key={'y' + i}
              style={{
                position: 'absolute',
                width,
                height: 1,
                backgroundColor: mint,
                top:
                  height *
                  (0.5 + ((i + 1 - plan.rows / 2) * plan.stepY) / plan.height),
              }}
            />
          ))}
      </View>
    </View>
  )
}

type Props = {
  scene: Scene
  close: () => void
  share: (print?: PrintOptions) => void
}
export function ExportSheet({ scene, close, share }: Props) {
  const [pdf, setPdf] = useState(false)
  const [paper, setPaper] = useState<PrintOptions['paper']>('A4')
  const [axis, setAxis] = useState<PrintOptions['axis']>('width')
  const [mirror, setMirror] = useState(false)
  const [unit, setUnit] = useState<'cm' | 'in'>('cm')
  const [size, setSize] = useState('12')
  const [crop, setCrop] = useState<Plan['crop']>()
  const [measuring, setMeasuring] = useState(false)
  async function measure() {
    if (crop) {
      setCrop(undefined)
      return
    }
    setMeasuring(true)
    try {
      setCrop(await run('bounds', { scene }))
    } catch (e) {
      Alert.alert(
        'Trim white margins',
        e instanceof Error ? e.message : 'Could not measure the artwork.'
      )
    } finally {
      setMeasuring(false)
    }
  }
  const [mm, setMm] = useState(120)
  const [result, setResult] = useState<{
    options: PrintOptions
    plan?: Plan
    error?: string
  }>()
  const options = useMemo(
    () => ({ paper, axis, mirror, millimeters: mm, ...(crop ? { crop } : {}) }),
    [paper, axis, mirror, mm, crop]
  )
  const valid = Number.isFinite(mm) && mm >= 10 && mm <= 1500
  const insets = useSafeAreaInsets()
  const [visible, setVisible] = useState(true)
  const afterDismiss = useRef<() => void>(close)
  const send = () => share(pdf ? options : undefined)
  function submit() {
    if (Platform.OS !== 'ios') {
      send()
      return
    }
    afterDismiss.current = send
    setVisible(false)
  }
  useEffect(() => {
    if (!pdf || !valid) return undefined
    let active = true
    void run('layout', { scene, print: options })
      .then((plan) => {
        if (active) setResult({ options, plan })
      })
      .catch((e: unknown) => {
        if (active)
          setResult({
            options,
            error: e instanceof Error ? e.message : 'Could not size the print.',
          })
      })
    return () => {
      active = false
    }
  }, [options, scene, pdf, valid])
  const ready = result?.options === options ? result : undefined
  const plan = pdf ? ready?.plan : undefined
  const factor = unit === 'cm' ? 10 : 25.4
  const display = (value: number) => Number((value / factor).toFixed(2))
  return (
    <Modal
      visible={visible}
      transparent
      onRequestClose={close}
      onDismiss={() => afterDismiss.current()}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          StyleSheet.absoluteFill,
          { justifyContent: 'flex-end', backgroundColor: palette.scrim },
        ]}
        accessibilityViewIsModal
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View
          style={[
            s.panel,
            {
              maxHeight: '96%',
              paddingBottom: Math.max(insets.bottom, 14),
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
            },
          ]}
        >
          <Title text='Export design'>
            <Button variant='icon' icon={X} label='Close' onPress={close} />
          </Title>
          <ScrollView
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={{ gap: 12 }}
          >
            <View style={s.row}>
              <Button
                style={s.fill}
                label='PNG image'
                active={!pdf}
                onPress={() => setPdf(false)}
              />
              <Button
                style={s.fill}
                label='Print PDF'
                active={pdf}
                onPress={() => setPdf(true)}
              />
            </View>
            <Proof scene={scene} plan={plan} />
            {pdf ? (
              <>
                <View style={s.row}>
                  {(['A4', 'Letter'] as const).map((p) => (
                    <Button
                      style={s.fill}
                      label={p}
                      key={p}
                      active={p === paper}
                      onPress={() => setPaper(p)}
                    />
                  ))}
                </View>
                <View style={s.row}>
                  <Button
                    style={s.fill}
                    label={measuring ? 'Measuring…' : 'Trim margins'}
                    active={!!crop}
                    disabled={measuring}
                    onPress={() => void measure()}
                  />
                  <Button
                    style={s.fill}
                    label='Mirror transfer'
                    active={mirror}
                    onPress={() => setMirror(!mirror)}
                  />
                </View>
                <View style={s.row}>
                  {(['width', 'height'] as const).map((side) => (
                    <Button
                      key={side}
                      label={side === 'width' ? 'Width' : 'Height'}
                      style={s.fill}
                      active={axis === side}
                      onPress={() => setAxis(side)}
                    />
                  ))}
                  {(['cm', 'in'] as const).map((u) => (
                    <Button
                      key={u}
                      label={u}
                      active={unit === u}
                      onPress={() => {
                        if (valid)
                          setSize(
                            String(
                              Number((mm / (u === 'cm' ? 10 : 25.4)).toFixed(3))
                            )
                          )
                        else {
                          setSize('')
                          setMm(0)
                        }
                        setUnit(u)
                      }}
                    />
                  ))}
                </View>
                <View style={s.row}>
                  <TextInput
                    style={[s.field, { width: 102 }]}
                    accessibilityLabel={'Print ' + axis + ' in ' + unit}
                    value={size}
                    selectTextOnFocus
                    keyboardType='decimal-pad'
                    maxLength={8}
                    onChangeText={(value) => {
                      setSize(value)
                      setMm(
                        /^\d*([.,]\d*)?$/.test(value)
                          ? Number(value.replace(',', '.')) * factor
                          : 0
                      )
                    }}
                  />
                  {plan ? (
                    <View style={[s.fill, { gap: 4 }]}>
                      <Text style={s.text}>
                        {display(plan.width)} × {display(plan.height)} {unit} ·{' '}
                        {plan.ppi} ppi
                      </Text>
                      <Text style={s.small}>
                        {plan.cols * plan.rows}{' '}
                        {plan.cols * plan.rows === 1 ? 'sheet' : 'sheets'} ·{' '}
                        {plan.cols} × {plan.rows} ·{' '}
                        {plan.paperWidth > plan.paperHeight
                          ? 'Landscape'
                          : 'Portrait'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[s.small, s.fill]}>
                      {!valid
                        ? 'Choose a size from 1 to 150 cm.'
                        : (ready?.error ?? 'Calculating…')}
                    </Text>
                  )}
                </View>
                {plan && plan.ppi < 150 && (
                  <Text style={[s.small, { color: palette.red }]}>
                    Low resolution at this size. Check fine lines before
                    transfer.
                  </Text>
                )}
                <Text style={s.small}>
                  Print at 100% and measure the 50 mm guide.
                  {plan && plan.rows * plan.cols > 1
                    ? ' Align the marks with 8 mm of overlap.'
                    : ''}
                </Text>
              </>
            ) : (
              <Text style={s.text}>
                {scene.width} × {scene.height} px · Full project resolution
              </Text>
            )}
            <Button
              variant='primary'
              style={{ minHeight: 46 }}
              label={pdf ? 'Share PDF' : 'Share PNG'}
              disabled={pdf && (!plan || measuring)}
              onPress={submit}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
