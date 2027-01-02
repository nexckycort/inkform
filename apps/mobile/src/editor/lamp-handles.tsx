import { clamp, lampReach, moveLight, type Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import { useRef } from 'react'
import { Text, View, type GestureResponderEvent } from 'react-native'
import { mint, s } from '../components/ui'
import { useLocale } from '../locale'
import { type Draft, useDraft } from './draft'

export type Frame = {
  x: number
  y: number
  width: number
  height: number
  area: { width: number; height: number }
}
type Props = {
  base: Scene
  draft: Draft
  frame: Frame
  target: number
  active: number
  select: (index: number) => void
  finish: () => void
}
const hit = 48
const inset = 22
const steps = [
  { name: 'left', label: 'Left', x: -0.1, y: 0 },
  { name: 'right', label: 'Right', x: 0.1, y: 0 },
  { name: 'up', label: 'Top', x: 0, y: -0.1 },
  { name: 'down', label: 'Bottom', x: 0, y: 0.1 },
] as const

const hex = (color: number[]) =>
  '#' +
  color
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')

export function LampHandles({
  base,
  draft,
  frame,
  target,
  active,
  select,
  finish,
}: Props) {
  const { t } = useLocale()
  const scene = useDraft(draft) ?? base
  const layer = scene.layers[target]
  const drag = useRef<
    { id: number; i: number; x: number; y: number } | undefined
  >(undefined)
  if (target !== -1 && !layer?.visible) return null
  const spanX = frame.width * lampReach
  const spanY = frame.height * lampReach
  const lamps = (layer?.lights ?? scene.lights)
    .map((light, i) => ({
      light,
      i,
      left: clamp(frame.x + light.x * spanX, inset, frame.area.width - inset),
      top: clamp(frame.y + light.y * spanY, inset, frame.area.height - inset),
    }))
    .filter(({ light, i }) => i === active || light.power > 0)
    .sort((a, b) => Number(a.i === active) - Number(b.i === active))

  function move({ nativeEvent: e }: GestureResponderEvent) {
    const start = drag.current
    if (!start || e.identifier !== start.id) return
    draft.update(
      moveLight(base, target, start.i, {
        x: (e.pageX + start.x - frame.x) / spanX,
        y: (e.pageY + start.y - frame.y) / spanY,
      })
    )
  }
  return lamps.map(({ light, i, left, top }) => {
    const selected = i === active
    const behind = light.z < 0
    const size = selected ? 32 : 26
    const color = hex(light.color)
    return (
      <View
        key={i}
        testID={'lamp-' + (i + 1)}
        accessible
        accessibilityRole='adjustable'
        accessibilityState={{ selected }}
        accessibilityLabel={t('Light position {number}', { number: i + 1 })}
        accessibilityActions={steps.map(({ name, label }) => ({
          name,
          label: t(label),
        }))}
        onAccessibilityAction={({ nativeEvent }) => {
          const step = steps.find(({ name }) => name === nativeEvent.actionName)
          if (!step) return
          select(i)
          draft.update(
            moveLight(base, target, i, {
              x: light.x + step.x,
              y: light.y + step.y,
            })
          )
          finish()
        }}
        style={[
          s.center,
          {
            position: 'absolute',
            left: -hit / 2,
            top: -hit / 2,
            width: hit,
            height: hit,
            transform: [{ translateX: left }, { translateY: top }],
          },
        ]}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent: e }) => {
          select(i)
          drag.current = {
            id: e.identifier,
            i,
            x: left - e.pageX,
            y: top - e.pageY,
          }
        }}
        onResponderMove={move}
        onResponderTerminationRequest={() => false}
        onResponderRelease={() => {
          drag.current = undefined
          finish()
        }}
        onResponderTerminate={() => {
          drag.current = undefined
          draft.update()
        }}
      >
        <View
          pointerEvents='none'
          style={[
            s.center,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: selected ? 3 : 1,
              borderColor: selected ? mint : palette.icon,
              backgroundColor: palette.handle,
              opacity: light.power > 0 ? 1 : 0.6,
            },
          ]}
        >
          <View
            style={[
              s.center,
              {
                width: 22,
                height: 22,
                borderRadius: 11,
                backgroundColor: behind ? palette.handle : color,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: '800',
                color: behind ? color : palette.handle,
              }}
            >
              {i + 1}
            </Text>
          </View>
        </View>
      </View>
    )
  })
}
