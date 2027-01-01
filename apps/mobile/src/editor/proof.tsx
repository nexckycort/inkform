import type { engineDecoders, Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Circle, Line } from 'react-native-svg'
import { InkCanvas } from '../../modules/inkform-engine/src'
import { mint, s } from '../components/ui'
import { Text, useLocale } from '../locale'
import { type Measurement, distance, mark } from './ruler'

type Plan = ReturnType<typeof engineDecoders.layout>
export function Proof({
  scene,
  plan,
  unit,
  correction,
}: {
  scene: Scene
  plan?: Plan
  correction: number
  unit: 'cm' | 'in'
}) {
  const { t, locale } = useLocale()
  const [points, setPoints] = useState<Measurement>([])
  const mm = plan && distance(points, plan)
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
      scene: {
        ...scene,
        layers: scene.layers.filter((layer) => !layer.reference),
      },
      w: Math.max(1, Math.round(scene.width * f)),
      h: Math.max(1, Math.round(scene.height * f)),
      draft: false,
    })
  }, [scene])
  const width = crop.width * ratio
  const height = crop.height * ratio
  const marks = points.map((p) => ({
    x: (plan?.mirror ? 1 - p.x : p.x) * width,
    y: p.y * height,
  }))
  const [a, b] = marks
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
        {plan && (
          <Pressable
            accessibilityLabel={t('Tap two points to measure')}
            style={StyleSheet.absoluteFill}
            onPress={({ nativeEvent: e }) =>
              setPoints((previous) =>
                mark(
                  previous,
                  { x: e.locationX, y: e.locationY },
                  { width, height },
                  plan.mirror
                )
              )
            }
          >
            <Svg width={width} height={height} pointerEvents='none'>
              {a && b && (
                <Line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={palette.stage}
                  strokeWidth={3}
                />
              )}
              {a && b && (
                <Line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={mint}
                  strokeWidth={1.5}
                />
              )}
              {marks.map((p, i) => (
                <Circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={4}
                  fill={mint}
                  stroke={palette.stage}
                  strokeWidth={1.5}
                />
              ))}
            </Svg>
          </Pressable>
        )}
      </View>
      {plan && (
        <Text
          accessibilityLiveRegion='polite'
          style={[
            s.small,
            { marginTop: 8, color: mm === undefined ? palette.faded : mint },
          ]}
        >
          {mm === undefined
            ? points.length === 1
              ? 'Tap the second point'
              : 'Tap two points to measure'
            : t('Distance') +
              ' ≈ ' +
              (mm / correction / (unit === 'cm' ? 10 : 25.4)).toLocaleString(
                locale,
                {
                  maximumFractionDigits: 2,
                }
              ) +
              ' ' +
              t(unit) +
              ' · ' +
              t('Tap to start again')}
        </Text>
      )}
    </View>
  )
}
