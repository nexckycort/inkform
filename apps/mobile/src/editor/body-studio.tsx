import type { Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import {
  Canvas,
  ImageShader,
  Skia,
  type SkImage,
  Vertices,
} from '@shopify/react-native-skia'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  NativeModules,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import { exportVideo, run } from '../../modules/inkform-engine/src'
import { turntablePlan } from '../../modules/inkform-engine/src/timelapse'
import { Button, mint, Range, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Alert, Text, useLocale } from '../locale'
import {
  bodies,
  type Body,
  coordinates,
  girth,
  hex,
  profile,
  project,
  shades,
  skin,
  surface,
  tones,
} from './body-mesh'

async function texture(scene: Scene) {
  const { path } = await run('export', { scene, bodyPreview: true })
  try {
    const data = await Skia.Data.fromURI(encodeURI('file://' + path))
    return Skia.Image.MakeImageFromEncoded(data)
  } finally {
    NativeModules.LiveFiles.remove(path)
  }
}

export default function BodyStudio({ scene }: { scene: Scene }) {
  const [attempt, retry] = useState(0)
  return (
    <Session key={attempt} scene={scene} retry={() => retry((n) => n + 1)} />
  )
}

function Session({ scene, retry }: { scene: Scene; retry: () => void }) {
  const [image, loaded] = useState<SkImage | null>()
  useEffect(() => {
    let active = true
    void texture(scene)
      .then((result) => {
        if (active) loaded(result)
      })
      .catch((e) => {
        reportError('body-preview', e)
        if (active) loaded(null)
      })
    return () => {
      active = false
    }
  }, [scene])
  if (image) return <Model image={image} scene={scene} />
  return (
    <View style={[s.fill, s.center, { padding: 24, gap: 12 }]}>
      <Text style={s.text}>
        {image === null
          ? 'Could not prepare the design. Check that it contains visible ink.'
          : 'Preparing design…'}
      </Text>
      {image === null && <Button label='Try again' onPress={retry} />}
    </View>
  )
}

const controls = [
  ['Rotation', -180, 180],
  ['Around the body', -180, 180],
  ['Coverage', 0.05, 1],
  ['Design height', 0.05, 1],
  ['Vertical', 0, 1],
  ['Skin tone', 0, 1],
  ['Opacity', 0.05, 1],
] as const

type Values = Record<(typeof controls)[number][0], number>

const channels = (color: string) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))

async function record(scene: Scene, body: Body, values: Values) {
  const { file } = await run('turntable', { scene })
  const { path } = await exportVideo(
    turntablePlan({
      rings: profile(body),
      image: file,
      rotation: values.Rotation,
      around: values['Around the body'],
      coverage: values.Coverage,
      height: values['Design height'],
      vertical: values.Vertical,
      opacity: values.Opacity,
      skin: skin(values['Skin tone']),
      backdrop: channels(palette.stage),
    })
  )
  const { default: Share } = await import('react-native-share')
  await Share.open({
    url: 'file://' + path,
    type: 'video/mp4',
    failOnCancel: false,
  })
}

function Model({ image, scene }: { image: SkImage; scene: Scene }) {
  const { t } = useLocale()
  const window = useWindowDimensions()
  const wide = window.width > window.height
  const [view, resize] = useState({ width: 0, height: 0 })
  const [body, choose] = useState<Body>('Arm')
  const size = useMemo(
    () => ({ width: image.width(), height: image.height() }),
    [image]
  )
  const fit = (part: Body) => {
    const ratio = size.width / size.height / girth(part)
    const height = Math.min(0.65, 0.35 / ratio)
    return {
      Rotation: 0,
      'Around the body': 0,
      Coverage: Math.max(0.05, height * ratio),
      'Design height': Math.max(0.05, height),
      Vertical: 0.5,
      'Skin tone': tones[2]!,
      Opacity: 0.87,
    }
  }
  const [values, set] = useState(() => fit('Arm'))
  const [recording, setRecording] = useState(false)
  const around = values['Around the body']
  const points = useMemo(() => surface(body, around), [body, around])
  const tone = values['Skin tone']
  const designHeight = values['Design height']
  const ramp = useMemo(() => shades(tone), [tone])
  const mesh = useMemo(
    () => project(points, view, values.Rotation, ramp),
    [points, view, values.Rotation, ramp]
  )
  const textures = useMemo(
    () =>
      coordinates(points, size, values.Coverage, designHeight, values.Vertical),
    [points, size, values.Coverage, designHeight, values.Vertical]
  )
  async function share() {
    setRecording(true)
    try {
      await record(scene, body, values)
    } catch (error) {
      reportError('turntable', error)
      Alert.alert(
        'Could not create the video',
        error instanceof Error ? error.message : 'Try again'
      )
    } finally {
      setRecording(false)
    }
  }
  const start = useRef({ x: 0, angle: 0 })
  return (
    <View style={[s.fill, { flexDirection: wide ? 'row' : 'column' }]}>
      <View style={[s.fill, { backgroundColor: palette.stage }]}>
        <View
          style={s.fill}
          onLayout={({ nativeEvent: { layout } }) =>
            resize({ width: layout.width, height: layout.height })
          }
          onStartShouldSetResponder={() => true}
          onResponderGrant={({ nativeEvent }) => {
            start.current = { x: nativeEvent.pageX, angle: values.Rotation }
          }}
          onResponderMove={({ nativeEvent }) => {
            const degrees =
              start.current.angle +
              ((nativeEvent.pageX - start.current.x) * 360) /
                Math.max(1, view.width)
            set((previous) => ({
              ...previous,
              Rotation: ((((degrees + 180) % 360) + 360) % 360) - 180,
            }))
          }}
        >
          {view.width > 0 && view.height > 0 && (
            <Canvas style={s.fill} pointerEvents='none'>
              <Vertices {...mesh} />
              <Vertices
                vertices={mesh.vertices}
                indices={mesh.indices}
                textures={textures}
                opacity={values.Opacity}
              >
                <ImageShader
                  image={image}
                  tx={values.Coverage === 1 ? 'repeat' : 'decal'}
                  ty='decal'
                />
              </Vertices>
            </Canvas>
          )}
        </View>
        <Text style={[s.small, { textAlign: 'center', paddingBottom: 10 }]}>
          Drag to rotate
        </Text>
      </View>
      <ScrollView
        style={
          wide
            ? { width: '44%', flexGrow: 0 }
            : { height: 300, maxHeight: '48%', flexGrow: 0 }
        }
        contentContainerStyle={s.panel}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.row}
        >
          {bodies.map((part) => (
            <Button
              key={part}
              label={part}
              active={part === body}
              onPress={() => {
                if (part !== body) {
                  choose(part)
                  set({
                    ...fit(part),
                    'Skin tone': values['Skin tone'],
                    Opacity: values.Opacity,
                  })
                }
              }}
            />
          ))}
        </ScrollView>
        <View style={s.row}>
          <Button
            label='360° sleeve'
            style={s.fill}
            active={body === 'Arm' && values.Coverage === 1}
            onPress={() => {
              choose('Arm')
              set({
                ...values,
                Coverage: 1,
                'Design height': 0.9,
                Vertical: 0.52,
                Rotation: 0,
                'Around the body': 0,
              })
            }}
          />
          <Button label='Reset' onPress={() => set(fit(body))} />
        </View>
        <Button
          variant='primary'
          label={recording ? 'Creating video…' : 'Share 360° video'}
          disabled={recording}
          onPress={() => void share()}
        />
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          {tones.map((value, index) => (
            <Pressable
              key={value}
              accessibilityRole='button'
              accessibilityLabel={t('Skin tone {number}', {
                number: index + 1,
              })}
              accessibilityState={{ selected: tone === value }}
              onPress={() => set({ ...values, 'Skin tone': value })}
              hitSlop={6}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: hex(skin(value)),
                borderWidth: tone === value ? 3 : 1,
                borderColor: tone === value ? mint : palette.track,
              }}
            />
          ))}
        </View>
        {controls.map(([label, min, max]) => {
          const degrees = label === 'Rotation' || label === 'Around the body'
          const change = (value: number) =>
            set((previous) => ({
              ...previous,
              [label]: value,
              ...(label === 'Around the body' ? { Rotation: -value } : {}),
            }))
          return (
            <Range
              key={label}
              label={label}
              min={min}
              max={max}
              value={values[label]}
              factor={degrees ? 1 : 100}
              unit={degrees ? '°' : '%'}
              update={change}
              end={change}
            />
          )
        })}
      </ScrollView>
    </View>
  )
}
