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
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import { run } from '../../modules/inkform-engine/src'
import { Button, Range, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Text } from '../locale'
import {
  bodies,
  type Body,
  coordinates,
  project,
  shades,
  surface,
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
  if (image) return <Model image={image} />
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
  ['Coverage', 0.05, 1],
  ['Design height', 0.05, 1],
  ['Vertical', 0, 1],
  ['Skin tone', 0, 1],
  ['Opacity', 0.05, 1],
] as const

function Model({ image }: { image: SkImage }) {
  const window = useWindowDimensions()
  const wide = window.width > window.height
  const [view, resize] = useState({ width: 0, height: 0 })
  const [body, choose] = useState<Body>('Arm')
  const size = useMemo(
    () => ({ width: image.width(), height: image.height() }),
    [image]
  )
  const fit = (part: Body) => {
    const ratio =
      size.width /
      size.height /
      (part === 'Torso' ? 1.55 : part === 'Calf' ? 0.7 : 0.54)
    const height = Math.min(0.65, 0.35 / ratio)
    return {
      Rotation: 0,
      Coverage: Math.max(0.05, height * ratio),
      'Design height': Math.max(0.05, height),
      Vertical: 0.5,
      'Skin tone': 0.32,
      Opacity: 0.87,
    }
  }
  const [values, set] = useState(() => fit('Arm'))
  const points = useMemo(() => surface(body), [body])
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
        <View style={s.row}>
          {bodies.map((part) => (
            <Button
              key={part}
              label={part}
              style={s.fill}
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
        </View>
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
              })
            }}
          />
          <Button label='Reset' onPress={() => set(fit(body))} />
        </View>
        {controls.map(([label, min, max]) => {
          const change = (value: number) =>
            set((previous) => ({ ...previous, [label]: value }))
          return (
            <Range
              key={label}
              label={label}
              min={min}
              max={max}
              value={values[label]}
              factor={label === 'Rotation' ? 1 : 100}
              unit={label === 'Rotation' ? '°' : '%'}
              update={change}
              end={change}
            />
          )
        })}
      </ScrollView>
    </View>
  )
}
