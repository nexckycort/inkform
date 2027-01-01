import { clamp, type Wrap } from '@inkform/core'
import { palette } from '@inkform/theme'
import { useRef, useState } from 'react'
import { View, type GestureResponderEvent } from 'react-native'
import Svg, { Circle, Polyline } from 'react-native-svg'
import { Button, Range, mint, s } from '../components/ui'
import { useLocale } from '../locale'

type Pin = NonNullable<Wrap['mesh']>[number]
type Props = {
  wrap: Wrap
  preview: (wrap: Wrap) => void
  apply: (wrap: Wrap) => void
}
const initial: Pin[] = Array.from({ length: 9 }, () => [0, 0])
const grid = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
]
const pitch = 44
const shift = pitch * 0.22
const size = 132

function move(wrap: Wrap, i: number, point: Pin): Wrap {
  const pins = wrap.mesh ?? initial
  if (pins[i]![0] === point[0] && pins[i]![1] === point[1]) return wrap
  const mesh = pins.map((item, j) => (i === j ? point : item))
  if (mesh.some(([x, y]) => x || y)) return { ...wrap, mesh }
  const { mesh: _, ...shape } = wrap
  return shape
}

export function WrapPins({ wrap, preview, apply }: Props) {
  const { t } = useLocale()
  const [pin, select] = useState(4)
  const drag = useRef<{ i: number; x: number; y: number; origin: Wrap } | null>(
    null
  )
  const pins = wrap.mesh ?? initial
  const dots = pins.map(
    ([x, y], i) =>
      [
        pitch * (0.5 + (i % 3)) + x * shift,
        pitch * (0.5 + Math.floor(i / 3)) + y * shift,
      ] as const
  )
  function begin({ nativeEvent: e }: GestureResponderEvent) {
    const distances = dots.map(([x, y]) =>
      Math.hypot(x - e.locationX, y - e.locationY)
    )
    const i = distances.indexOf(Math.min(...distances))
    select(i)
    drag.current = { i, x: e.pageX, y: e.pageY, origin: wrap }
  }
  function update({ nativeEvent: e }: GestureResponderEvent, done = false) {
    const start = drag.current
    if (!start) return
    const [x, y] = (start.origin.mesh ?? initial)[start.i]!
    const moved = move(start.origin, start.i, [
      clamp(x + (e.pageX - start.x) / pitch, -1, 1),
      clamp(y + (e.pageY - start.y) / pitch, -1, 1),
    ])
    if (done) {
      drag.current = null
      apply(moved)
    } else preview(moved)
  }
  return (
    <View style={s.row}>
      <View
        accessibilityLabel={t('Mesh point')}
        accessibilityRole='adjustable'
        accessibilityValue={{ min: 1, max: 9, now: pin + 1 }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) =>
          select(
            clamp(pin + (nativeEvent.actionName === 'increment' ? 1 : -1), 0, 8)
          )
        }
        accessible
        style={{
          height: size,
          width: size,
          backgroundColor: palette.input,
          borderRadius: 12,
        }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={begin}
        onResponderMove={update}
        onResponderTerminationRequest={() => false}
        onResponderRelease={(e) => update(e, true)}
        onResponderTerminate={() => {
          if (drag.current) apply(drag.current.origin)
          drag.current = null
        }}
      >
        <Svg width={size} height={size} pointerEvents='none'>
          {grid.map((row, i) => (
            <Polyline
              key={i}
              points={row.map((j) => dots[j]!.join(',')).join(' ')}
              stroke={palette.faded}
              strokeWidth={1.2}
              fill='none'
            />
          ))}
          {dots.map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={pin === i ? 7 : 4}
              fill={pin === i ? mint : palette.icon}
            />
          ))}
        </Svg>
      </View>
      <View style={[s.fill, { gap: 5 }]}>
        {([0, 1] as const).map((axis) => {
          const [x, y] = pins[pin]!
          const change = (v: number) => move(wrap, pin, axis ? [x, v] : [v, y])
          return (
            <Range
              key={axis}
              label={axis ? 'Y' : 'X'}
              min={-1}
              value={pins[pin]![axis]}
              update={(v) => preview(change(v))}
              end={(v) => apply(change(v))}
            />
          )
        })}
        <Button
          label={t('Reset point {number}', { number: pin + 1 })}
          disabled={!pins[pin]!.some(Boolean)}
          onPress={() => apply(move(wrap, pin, [0, 0]))}
        />
      </View>
    </View>
  )
}
