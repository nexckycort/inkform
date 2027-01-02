import type { engineDecoders, PrintOptions, Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, s, Title } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Text, TextInput, Alert, useLocale } from '../locale'
import { calibrate, type Printer } from './calibration'
import { PocketJet } from './pocketjet'
import { PrinterProfiles } from './printer-profiles'
import { Proof } from './proof'

type Plan = ReturnType<typeof engineDecoders.layout>
type Props = {
  scene: Scene
  close: () => void
  share: (
    print?: PrintOptions,
    transparent?: boolean,
    direct?: boolean,
    inkOnly?: boolean
  ) => void
}
export function ExportSheet({ scene, close, share }: Props) {
  const { t, locale } = useLocale()
  const decimal = (value: number) =>
    String(value).replace('.', locale === 'es' ? ',' : '.')
  const [format, setFormat] = useState<'png' | 'pdf' | 'svg'>('png')
  const [background, setBackground] = useState<
    'Paper' | 'Transparent' | 'Ink only'
  >('Paper')
  const [dpi, setDpi] = useState<PrintOptions['thermal']>()
  const [multi, setMulti] = useState<'Artwork' | 'Separate' | 'Proofs'>(
    'Artwork'
  )
  const [stroke, setStroke] = useState<number>()
  const pdf = format === 'pdf'
  const sized = format !== 'png'
  const separate = pdf && multi === 'Separate'
  const proofs = pdf && multi === 'Proofs'
  const stencil = scene.style === 'transfer'
  const thermal = pdf && !proofs ? dpi : undefined
  const strokeMm = stencil && !proofs ? stroke : undefined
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
      reportError('measure', e)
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
  const [profile, selectProfile] = useState<Printer>()
  const correction = pdf && profile ? 50 / profile.measured : 1
  const options = useMemo<PrintOptions>(
    () =>
      calibrate(
        {
          paper,
          axis,
          mirror,
          millimeters: mm,
          format: format === 'svg' ? 'svg' : 'pdf',
          proofs,
          separate,
          ...(strokeMm ? { strokeMm } : {}),
          ...(thermal ? { thermal } : {}),
          ...(crop ? { crop } : {}),
        },
        profile
      ),
    [
      profile,
      paper,
      axis,
      mirror,
      mm,
      format,
      proofs,
      separate,
      strokeMm,
      thermal,
      crop,
    ]
  )
  const valid = Number.isFinite(mm) && mm >= 10 && mm <= 1500
  const tooThick = (options.strokeMm ?? 0) > 1
  const insets = useSafeAreaInsets()
  const [visible, setVisible] = useState(true)
  const afterDismiss = useRef<() => void>(close)
  function submit(direct = false) {
    const send = () =>
      share(
        sized ? options : undefined,
        !sized && background !== 'Paper',
        direct,
        !sized && background === 'Ink only'
      )
    if (Platform.OS !== 'ios') {
      send()
      return
    }
    afterDismiss.current = send
    setVisible(false)
  }
  useEffect(() => {
    if (!sized || !valid || tooThick) return undefined
    let active = true
    void run('layout', { scene, print: options })
      .then((plan) => {
        if (active) setResult({ options, plan })
      })
      .catch((e: unknown) => {
        reportError('print-layout', e)
        if (active)
          setResult({
            options,
            error: e instanceof Error ? e.message : 'Could not size the print.',
          })
      })
    return () => {
      active = false
    }
  }, [options, scene, sized, valid, tooThick])
  const ready = result?.options === options ? result : undefined
  const plan = sized ? ready?.plan : undefined
  const factor = unit === 'cm' ? 10 : 25.4
  const display = (value: number) =>
    decimal(Number((value / correction / factor).toFixed(2)))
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
                active={!sized}
                onPress={() => setFormat('png')}
              />
              <Button
                style={s.fill}
                label='Print PDF'
                active={pdf}
                onPress={() => setFormat('pdf')}
              />
              <Button
                style={s.fill}
                label='SVG'
                active={format === 'svg'}
                onPress={() => setFormat('svg')}
              />
            </View>
            <Proof
              key={crop ? 'trimmed' : 'full'}
              scene={scene}
              plan={plan}
              unit={unit}
              correction={correction}
            />
            {sized ? (
              <>
                {pdf ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={s.row}
                  >
                    {(['A4', 'Letter', 'A3', 'Legal', 'Tabloid'] as const).map(
                      (p) => (
                        <Button
                          style={s.fill}
                          label={p}
                          key={p}
                          active={p === paper}
                          onPress={() => setPaper(p)}
                        />
                      )
                    )}
                  </ScrollView>
                ) : (
                  <Text style={s.small}>
                    Trace dark shapes as closed paths. White areas stay
                    transparent.
                  </Text>
                )}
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
                            decimal(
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
                        {Math.round(plan.ppi * correction)} {t('ppi')}
                      </Text>
                      {pdf && (
                        <Text style={s.small}>
                          {plan.cols * plan.rows * (separate ? 3 : 1)}{' '}
                          {!separate && plan.cols * plan.rows === 1
                            ? 'sheet'
                            : 'sheets'}{' '}
                          · {plan.cols} × {plan.rows} ·{' '}
                          {plan.paperWidth > plan.paperHeight
                            ? 'Landscape'
                            : 'Portrait orientation'}
                        </Text>
                      )}
                    </View>
                  ) : (
                    <Text style={[s.small, s.fill]}>
                      {!valid
                        ? 'Choose a size from 1 to 150 cm.'
                        : tooThick
                          ? 'Choose a thinner line. The corrected PDF exceeds 1 mm.'
                          : (ready?.error ?? 'Calculating…')}
                    </Text>
                  )}
                </View>
                {pdf && (
                  <View style={s.row}>
                    {(['Artwork', 'Separate', 'Proofs'] as const).map(
                      (mode) => (
                        <Button
                          style={s.fill}
                          key={mode}
                          label={mode}
                          active={multi === mode}
                          disabled={
                            mode === 'Separate' &&
                            (!stencil || !scene.stencil.shade)
                          }
                          onPress={() => setMulti(mode)}
                        />
                      )
                    )}
                  </View>
                )}
                {proofs && (
                  <Text style={s.small}>
                    Three sizes on one sheet at 100%, 85% and 70%. Uses the
                    artwork's line weight.
                  </Text>
                )}
                {pdf && !proofs && (
                  <>
                    <Text style={s.small}>
                      {separate
                        ? t(
                            'Print aligned outlines, fine details and shadow dots on separate sheets.'
                          )
                        : t(
                            'Use Stencil with shadow dots to separate outlines, details and shading.'
                          )}
                    </Text>
                    <View style={s.row}>
                      {([undefined, 203, 300] as const).map((value) => (
                        <Button
                          key={value ?? 0}
                          style={s.fill}
                          label={value ? value + ' ' + t('dpi') : 'Standard'}
                          active={value === thermal}
                          onPress={() => setDpi(value)}
                        />
                      ))}
                    </View>
                    <Text style={s.small}>
                      Thermal profiles use one-bit black and white. Choose your
                      printer resolution.
                    </Text>
                  </>
                )}
                {stencil && !proofs && (
                  <>
                    <Text style={s.small}>
                      Target line width · rounded to source pixels
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={s.row}
                    >
                      {([undefined, 0.2, 0.35, 0.5, 0.75, 1] as const).map(
                        (value) => (
                          <Button
                            key={value ?? 0}
                            label={value ? decimal(value) + ' mm' : 'Original'}
                            active={stroke === value}
                            onPress={() => setStroke(value)}
                          />
                        )
                      )}
                    </ScrollView>
                  </>
                )}
                {plan && plan.ppi * correction < 150 && (
                  <Text style={[s.small, { color: palette.red }]}>
                    Low resolution at this size. Check fine lines before
                    transfer.
                  </Text>
                )}
                {pdf && (
                  <PrinterProfiles current={profile} select={selectProfile} />
                )}
                {pdf && (
                  <Text style={s.small}>
                    Print at 100% and measure the 50 mm guide.
                    {plan && plan.rows * plan.cols > 1
                      ? ' Align the marks with 8 mm of overlap.'
                      : ''}
                  </Text>
                )}
              </>
            ) : (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={s.row}
                >
                  {(['Paper', 'Transparent', 'Ink only'] as const).map(
                    (value) => (
                      <Button
                        key={value}
                        label={value}
                        active={background === value}
                        onPress={() => setBackground(value)}
                      />
                    )
                  )}
                </ScrollView>
                <Text style={s.text}>
                  {scene.width} × {scene.height} px ·{' '}
                  {t('Full project resolution')}
                </Text>
                {background === 'Ink only' && (
                  <Text style={s.small}>
                    Remove white from the entire design, including highlights.
                  </Text>
                )}
              </>
            )}
            {pdf && Platform.OS === 'android' && (
              <PocketJet
                scene={scene}
                print={
                  !measuring &&
                  paper === 'Letter' &&
                  thermal === 300 &&
                  !separate &&
                  plan &&
                  plan.cols * plan.rows === 1 &&
                  plan.paperWidth < plan.paperHeight
                    ? options
                    : undefined
                }
              />
            )}
            {pdf && (
              <Button
                label='Print now'
                disabled={!plan || measuring}
                onPress={() => submit(true)}
              />
            )}
            <Button
              variant='primary'
              style={{ minHeight: 46 }}
              label={'Share ' + format.toUpperCase()}
              disabled={sized && (!plan || measuring)}
              onPress={() => submit()}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
