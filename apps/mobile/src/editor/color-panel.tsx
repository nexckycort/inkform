import {
  clamp,
  editLayer,
  linear,
  neutralGrade,
  type Channel,
  type Grade,
} from '@inkform/core'
import { palette } from '@inkform/theme'
import Eye from 'lucide-react-native/icons/eye'
import RotateCcw from 'lucide-react-native/icons/rotate-ccw'
import { useRef, useState } from 'react'
import { type GestureResponderEvent, View } from 'react-native'
import Svg, { Circle, Path, Polyline } from 'react-native-svg'
import { Button, Range, Title, mint, s } from '../components/ui'
import { Text, Pressable, useLocale } from '../locale'
import { useDraft } from './draft'
import { type Target, Targets } from './targets'
import type { Edits } from './tools'

const controls = {
  Balance: [
    ['temperature', 'Temperature', 100, '%'],
    ['tint', 'Tint', 100, '%'],
    ['saturation', 'Saturation', 100, '%'],
  ],
  Tone: [
    ['exposure', 'Exposure', 2, ' EV'],
    ['contrast', 'Contrast', 100, '%'],
    ['hue', 'Hue', 180, '°'],
  ],
} as const
const channels = ['master', 'red', 'green', 'blue'] as const
const names = { master: 'RGB', red: 'Red', green: 'Green', blue: 'Blue' }
type CurveProps = {
  grade: Grade
  preview: (grade: Grade) => void
  finish: () => void
  reset: (grade: Grade) => void
}
const curveY = (v: number) => 108 - v * 100
function Curves({ grade, preview, finish, reset }: CurveProps) {
  const { t } = useLocale()
  const [channel, select] = useState<Channel>('master')
  const [width, resize] = useState(0)
  const index = useRef(1)
  const values = grade[channel]
  const color = channel === 'master' ? mint : palette[channel]
  function drag(e: GestureResponderEvent, start = false) {
    if (width < 1) return
    const { locationX, locationY } = e.nativeEvent
    if (start)
      index.current = clamp(
        Math.round(((locationX - 8) / (width - 16)) * 4) - 1,
        0,
        2
      )
    const next = [...values]
    const y = clamp(1 - (locationY - 8) / 100, 0, 1)
    next[index.current] = Math.round(y * 100) / 100
    preview({ ...grade, [channel]: next })
  }
  const x = (i: number) => 8 + (i * (width - 16)) / 4
  return (
    <View style={[s.row, { gap: 12 }]}>
      <View
        style={[
          s.fill,
          { height: 116, backgroundColor: palette.stage, borderRadius: 10 },
        ]}
        accessibilityLabel={t(names[channel] + ' curve')}
        onLayout={(e) => resize(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => drag(e, true)}
        onResponderMove={(e) => drag(e)}
        onResponderRelease={finish}
        onResponderTerminate={finish}
      >
        {width > 16 && (
          <Svg width={width} height={116} pointerEvents='none'>
            {[1, 2, 3].map((i) => (
              <Path
                key={i}
                d={`M ${x(i)} 8 V 108 M 8 ${curveY(i / 4)} H ${x(4)}`}
                stroke={palette.line}
              />
            ))}
            <Path
              d={`M 8 108 L ${x(4)} 8`}
              stroke={palette.track}
              strokeDasharray='4 4'
            />
            <Polyline
              points={[0, ...values, 1]
                .map((v, i) => x(i) + ',' + curveY(v))
                .join(' ')}
              fill='none'
              stroke={color}
              strokeWidth={2}
            />
            {values.map((v, i) => (
              <Circle
                key={i}
                cx={x(i + 1)}
                cy={curveY(v)}
                r={5.5}
                strokeWidth={2}
                stroke={color}
                fill={palette.sheet}
              />
            ))}
          </Svg>
        )}
      </View>
      <View style={{ width: 112, gap: 6 }}>
        <View style={[s.row, { gap: 5, flexWrap: 'wrap' }]}>
          {channels.map((c) => (
            <Pressable
              key={c}
              accessibilityRole='button'
              accessibilityLabel={names[c] + ' channel'}
              accessibilityState={{ selected: c === channel }}
              onPress={() => select(c)}
              style={[
                s.center,
                {
                  width: 53,
                  height: 33,
                  borderRadius: 9,
                  backgroundColor:
                    c === channel ? palette.active : palette.button,
                },
              ]}
            >
              <Text
                style={[
                  s.text,
                  { fontSize: 12, color: c === 'master' ? mint : palette[c] },
                ]}
              >
                {names[c]}
              </Text>
            </Pressable>
          ))}
        </View>
        <Button
          label='Linear'
          onPress={() => reset({ ...grade, [channel]: linear() })}
        />
      </View>
    </View>
  )
}
const tabs = ['Balance', 'Tone', 'Curves'] as const
export function ColorPanel({
  base,
  draft,
  preview,
  finish,
  apply,
  ...target
}: Edits & Target) {
  const [tab, choose] = useState<(typeof tabs)[number]>('Balance')
  const scene = useDraft(draft) ?? base
  const layer = scene.layers[target.selected]!
  const grade = layer.grade
  const update = (next: Grade) =>
    editLayer(base, target.selected, { grade: next })
  const set = (next: Grade, title: string) =>
    apply(update(next), title + ' · Layer ' + (target.selected + 1))
  return (
    <View style={[s.panel, { gap: 6 }]}>
      <Title text={'Color · Layer ' + (target.selected + 1)}>
        <View style={s.row}>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel='Hold to bypass layer color'
            style={[s.center, { width: 38, height: 36 }]}
            onPressIn={() => preview(update(neutralGrade()))}
            onPressOut={() => preview()}
          >
            <Eye size={20} color={mint} />
          </Pressable>
          <Button
            label='Reset color'
            icon={RotateCcw}
            variant='icon'
            onPress={() => set(neutralGrade(), 'Reset color')}
          />
        </View>
      </Title>
      <Targets {...target} scene={base} />
      {!layer.visible ? (
        <Text style={s.small}>
          Show the layer in Layers to adjust its color.
        </Text>
      ) : (
        <>
          <View style={[s.row, { gap: 6, marginTop: 3 }]}>
            {tabs.map((name) => (
              <Button
                key={name}
                style={[s.fill, { paddingHorizontal: 4, minHeight: 32 }]}
                active={name === tab}
                label={name}
                onPress={() => choose(name)}
              />
            ))}
          </View>
          {tab === 'Curves' ? (
            <Curves
              grade={grade}
              preview={(next) => preview(update(next))}
              finish={finish}
              reset={(next) => set(next, 'Linear curve')}
            />
          ) : (
            <View>
              {controls[tab].map(([key, label, factor, unit]) => {
                const change = (v: number) => ({
                  ...grade,
                  [key]: Math.round(v * 100) / 100,
                })
                return (
                  <Range
                    key={key}
                    label={label}
                    min={-1}
                    max={1}
                    value={grade[key]}
                    factor={factor}
                    unit={unit}
                    update={(v) => preview(update(change(v)))}
                    end={(v) => set(change(v), label)}
                  />
                )
              })}
            </View>
          )}
        </>
      )}
    </View>
  )
}
