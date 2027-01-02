import {
  aimLight,
  colors,
  defaultLights,
  editLayer,
  frontDepth,
  Layer,
  Light,
  replace,
  rgb,
  Scene,
} from '@inkform/core'
import { en } from '@inkform/i18n'
import { palette } from '@inkform/theme'
import ArrowDown from 'lucide-react-native/icons/arrow-down'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import Box from 'lucide-react-native/icons/box'
import Brush from 'lucide-react-native/icons/brush'
import Copy from 'lucide-react-native/icons/copy'
import Cylinder from 'lucide-react-native/icons/cylinder'
import Eye from 'lucide-react-native/icons/eye'
import EyeOff from 'lucide-react-native/icons/eye-off'
import FlipHorizontal from 'lucide-react-native/icons/flip-horizontal'
import Layers3 from 'lucide-react-native/icons/layers-3'
import Palette from 'lucide-react-native/icons/palette'
import Plus from 'lucide-react-native/icons/plus'
import Power from 'lucide-react-native/icons/power'
import Scan from 'lucide-react-native/icons/scan'
import Scissors from 'lucide-react-native/icons/scissors'
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal'
import Sun from 'lucide-react-native/icons/sun'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { useState, useSyncExternalStore } from 'react'
import { Image, ScrollView, View, useWindowDimensions } from 'react-native'
import { Button, Orb, Range, Title, mint, s } from '../components/ui'
import { Text, Pressable, LayerName } from '../locale'
import { type Draft, useDraft } from './draft'
import { LayerOptions } from './layer-options'
import { LightPresets } from './light-presets'
import { Targets, type Target } from './targets'

export type Edits = {
  base: Scene
  draft: Draft
  preview: (next?: Scene) => void
  apply: (next: Scene, title: string) => void
  finish: () => void
}
export const tools = [
  { id: 'light', icon: Sun },
  { id: 'color', icon: Palette },
  { id: 'layers', icon: Layers3 },
  { id: 'wrap', icon: Cylinder },
  { id: 'angle', icon: Box },
  { id: 'brush', icon: Brush },
  { id: 'style', icon: SlidersHorizontal },
] as const
export type Tool = (typeof tools)[number]['id']
export function Toolbar({
  vertical,
  tool,
  choose,
}: {
  vertical: boolean
  tool: Tool
  choose: (next: Tool) => void
}) {
  return (
    <View
      style={[
        vertical
          ? { width: 84, justifyContent: 'center', gap: 6, borderLeftWidth: 1 }
          : s.spread,
        {
          paddingHorizontal: 6,
          paddingVertical: 7,
          borderTopWidth: vertical ? 0 : 1,
          borderColor: palette.line,
        },
      ]}
    >
      {tools.map(({ id, icon: Icon }) => {
        const active = tool === id,
          color = active ? mint : palette.faded
        return (
          <Pressable
            key={id}
            accessibilityRole='button'
            accessibilityLabel={en[id]}
            accessibilityState={{ selected: active }}
            testID={'tool-' + id}
            onPress={() => choose(id)}
            style={[
              s.center,
              vertical
                ? { height: 68, flexShrink: 1, minHeight: 44 }
                : [s.fill, { height: 55 }],
              { gap: 5, borderRadius: 14 },
              active && { backgroundColor: palette.active },
            ]}
          >
            <Icon size={22} color={color} strokeWidth={1.9} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color, fontSize: 11, fontWeight: '600' }}
            >
              {en[id]}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
type LightControls = Edits &
  Target & {
    all: () => void
    index: number
    select: (index: number) => void
  }
export function Lighting({
  index,
  select,
  base,
  draft,
  preview,
  apply,
  finish,
  all,
  ...target
}: LightControls) {
  const scene = useDraft(draft) ?? base
  const layer = scene.layers[target.selected]
  const lights = layer?.lights ?? scene.lights
  const light = lights[index]!
  const { width, height } = useWindowDimensions()
  const stacked = width >= 600 && height >= width
  const size = stacked ? 160 : Math.min(116, width * 0.28)
  const change = (next: Light[]) =>
    layer
      ? editLayer(scene, target.selected, { lights: next })
      : { ...scene, lights: next }
  const update = (delta: Partial<Light>) =>
    change(replace(lights, index, delta))
  const set = (delta: Partial<Light>) =>
    apply(
      update(delta),
      'Light ' +
        (index + 1) +
        (layer ? ' · Layer ' + (target.selected + 1) : ' · All')
    )
  return (
    <View style={s.panel}>
      <Title
        text={
          en.lighting + (layer ? ' · Layer ' + (target.selected + 1) : ' · All')
        }
        reset={() => apply(change(defaultLights()), 'Reset lighting')}
      />
      <Targets {...target} scene={base} all={all} />
      {(!layer || layer.visible) && (
        <LightPresets
          set={(pair, name) =>
            apply(
              change(pair),
              name +
                ' lighting' +
                (layer ? ' · Layer ' + (target.selected + 1) : ' · All')
            )
          }
        />
      )}
      {layer && !layer.visible ? (
        <Text style={s.small}>
          Show the layer in Layers to edit its lighting.
        </Text>
      ) : (
        <View style={[!stacked && s.row, { gap: 13 }]}>
          <View style={stacked ? s.center : undefined}>
            <Orb
              size={size}
              light={light}
              move={(x, y) =>
                preview(
                  update({
                    x,
                    y,
                    z: frontDepth(x, y),
                    power: light.power || 0.5,
                  })
                )
              }
              end={finish}
            />
          </View>
          <View style={[!stacked && s.fill, { gap: 9 }]}>
            <View style={s.row}>
              {lights.map((l, i) => (
                <Pressable
                  key={i === 0 ? 'key' : 'fill'}
                  accessibilityRole='button'
                  accessibilityState={{ selected: i === index }}
                  accessibilityLabel={'Light ' + (i + 1)}
                  onPress={() => select(i)}
                  style={[
                    s.fill,
                    s.button,
                    {
                      gap: 5,
                      paddingHorizontal: 4,
                      borderWidth: 1,
                      borderColor: i === index ? mint : palette.track,
                      backgroundColor:
                        i === index ? palette.active : palette.button,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 4,
                      backgroundColor: l.power ? mint : palette.faded,
                    }}
                  />
                  <Text
                    style={[
                      s.text,
                      {
                        fontSize: 12,
                        color: i === index ? mint : palette.label,
                      },
                    ]}
                  >
                    Light {i + 1}
                  </Text>
                </Pressable>
              ))}
              <Button
                variant='icon'
                label={light.power ? 'Turn off light' : 'Turn on light'}
                icon={Power}
                active={!!light.power}
                onPress={() => set({ power: light.power ? 0 : 0.5 })}
              />
            </View>
            <View style={s.spread}>
              {colors.map((c, i) => {
                const active = rgb(c).every((n, j) => n === light.color[j])
                return (
                  <Pressable
                    key={c}
                    hitSlop={3}
                    accessibilityLabel={
                      ['White', 'Amber', 'Coral', 'Lilac', 'Blue', 'Turquoise'][
                        i
                      ]
                    }
                    onPress={() =>
                      set({ color: rgb(c), power: light.power || 0.55 })
                    }
                    style={[
                      s.center,
                      {
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderColor: active ? mint : 'transparent',
                      },
                    ]}
                  >
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        backgroundColor: c,
                      }}
                    />
                  </Pressable>
                )
              })}
            </View>
            <Range
              label={en.intensity}
              value={light.power}
              update={(power) => preview(update({ power }))}
              end={(power) => set({ power })}
            />
          </View>
        </View>
      )}
    </View>
  )
}
const directions = [
  ['Top', 0, -1],
  ['Bottom', 0, 1],
  ['Left', -1, 0],
  ['Right', 1, 0],
] as const

export function Angle({
  base,
  draft,
  preview,
  apply,
  finish,
  all,
  index,
  select,
  ...target
}: LightControls) {
  const scene = useDraft(draft) ?? base
  const layer = scene.layers[target.selected]
  const lights = layer?.lights ?? scene.lights
  const aim = (x: number, y: number) =>
    aimLight(base, target.selected, index, x, y)
  const title =
    'Light angle · ' + (layer ? 'Layer ' + (target.selected + 1) : 'All')
  return (
    <View style={s.panel}>
      <Title text={title} reset={() => apply(aim(0, 0), 'Front light')} />
      <Targets {...target} scene={base} all={all} />
      {layer && !layer.visible ? (
        <Text style={s.small}>
          Show the layer in Layers to edit its lighting.
        </Text>
      ) : (
        <>
          <View style={s.row}>
            {lights.map((_, i) => (
              <Button
                key={i}
                label={'Light ' + (i + 1)}
                active={index === i}
                style={s.fill}
                onPress={() => select(i)}
              />
            ))}
          </View>
          <View style={[s.row, { gap: 20 }]}>
            <Orb
              angle
              size={120}
              light={lights[index]!}
              move={(x, y) => preview(aim(x, y))}
              end={finish}
            />
            <View style={[s.fill, { gap: 7 }]}>
              {directions.map(([label, x, y]) => (
                <Button
                  key={label}
                  style={{ minHeight: 27 }}
                  label={label}
                  onPress={() => apply(aim(x, y), title + ' · ' + label)}
                />
              ))}
            </View>
          </View>
        </>
      )}
    </View>
  )
}
type LayerProps = Edits & {
  root: string
  index: number
  select: (i: number) => void
  editText: () => void
  add: () => void
  tryPhoto: () => void
  isolate: (fill: boolean) => void
  elements: () => void
  split: () => void
}
export function Layers({
  base,
  draft,
  preview,
  apply,
  root,
  index,
  select,
  add,
  editText,
  tryPhoto,
  split,
  isolate,
  elements,
}: LayerProps) {
  const [options, show] = useState(false)
  const [param, setParam] = useState<
    'scale' | 'rotation' | 'opacity' | 'x' | 'y'
  >('scale')
  const layers = base.layers
  const current = layers[index]!
  const value = useSyncExternalStore(
    draft.subscribe,
    () => draft.read()?.layers[index]?.[param] ?? current[param]
  )
  const change = (patch: Partial<Layer>) =>
    current.locked && ('x' in patch || 'y' in patch)
      ? base
      : {
          ...base,
          layers: replace(layers, index, patch),
        }
  const reorder = (next: number) => {
    const list = layers.slice()
    list.splice(index, 1)
    list.splice(next, 0, current)
    apply({ ...base, layers: list }, 'Layer order')
    select(next)
  }
  return (
    <View style={s.panel}>
      {options && (
        <LayerOptions
          scene={base}
          index={index}
          apply={apply}
          split={isolate}
          elements={elements}
          close={() => show(false)}
        />
      )}
      <Title text='Layers'>
        <View style={[s.row, { gap: 3 }]}>
          <Button
            variant='icon'
            label='Raise'
            icon={ArrowUp}
            disabled={index === layers.length - 1}
            onPress={() => reorder(index + 1)}
          />
          <Button
            variant='icon'
            label='Lower'
            icon={ArrowDown}
            disabled={!index}
            onPress={() => reorder(index - 1)}
          />
          <Button
            variant='icon'
            label='Delete layer'
            icon={Trash2}
            disabled={layers.length === 1}
            onPress={() => {
              select(0)
              apply(
                { ...base, layers: layers.filter((_, i) => i !== index) },
                'Delete layer'
              )
            }}
          />
          <Button
            label='Split'
            variant='icon'
            icon={Scissors}
            onPress={split}
          />
          <Button
            label='Add'
            icon={Plus}
            disabled={layers.length >= 12}
            onPress={add}
          />
        </View>
      </Title>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.row}
      >
        <Button
          label='Layer options'
          icon={SlidersHorizontal}
          onPress={() => show(true)}
        />
        {layers.map((l, i) => (
          <Pressable
            key={l.file + '-' + i}
            style={[
              s.button,
              { paddingHorizontal: 6 },
              i === index && { backgroundColor: palette.active },
            ]}
            onPress={() => select(i)}
          >
            <Image
              source={{ uri: 'file://' + root + '/' + l.file }}
              style={{
                height: 31,
                width: 24,
                borderRadius: 3,
                backgroundColor: palette.white,
              }}
            />
            <LayerName style={[s.text, i === index && { color: mint }]}>
              {l.name}
            </LayerName>
            <Button
              variant='icon'
              label={l.visible ? 'Hide' : 'Show'}
              icon={l.visible ? Eye : EyeOff}
              onPress={() =>
                apply(
                  {
                    ...base,
                    layers: replace(layers, i, { visible: !l.visible }),
                  },
                  'Visibility'
                )
              }
            />
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.spread}>
        <Button
          label={current.lettering ? 'Edit lettering' : 'Try on photo'}
          style={{ paddingHorizontal: 8 }}
          onPress={current.lettering ? editText : tryPhoto}
        />
        <Button
          label='Ink on skin'
          style={{ paddingHorizontal: 8 }}
          disabled={!index && !current.ink}
          active={current.ink}
          onPress={() =>
            apply(change({ ink: !current.ink, blend: 'Normal' }), 'Ink on skin')
          }
        />
        <Button
          variant='icon'
          icon={FlipHorizontal}
          label='Mirror layer'
          active={current.flip}
          onPress={() => apply(change({ flip: !current.flip }), 'Mirror layer')}
        />
        <Button
          variant='icon'
          icon={Scan}
          label='Center layer'
          onPress={() => apply(change({ x: 0, y: 0 }), 'Center layer')}
        />
      </View>
      <View style={s.spread}>
        {(['scale', 'rotation', 'opacity', 'x', 'y'] as const).map((p, i) => (
          <Button
            key={p}
            style={{ paddingHorizontal: 7 }}
            label={['Scale', 'Rotate', 'Opacity', 'X', 'Y'][i]!}
            active={param === p}
            onPress={() => setParam(p)}
          />
        ))}
        <Button
          variant='icon'
          label='Duplicate layer'
          icon={Copy}
          disabled={layers.length >= 12}
          onPress={() => {
            const list = layers.slice()
            list.splice(index + 1, 0, {
              ...current,
              name: 'Copy ' + (layers.length + 1),
            })
            apply({ ...base, layers: list }, 'Duplicate layer')
            select(index + 1)
          }}
        />
      </View>
      <Range
        key={param}
        label={
          param === 'x'
            ? 'Horizontal'
            : param === 'y'
              ? 'Vertical'
              : 'Drag layer'
        }
        value={value}
        min={
          param === 'scale'
            ? 0.1
            : param === 'rotation'
              ? -180
              : param === 'opacity'
                ? 0
                : -1
        }
        max={param === 'scale' ? 4 : param === 'rotation' ? 180 : 1}
        factor={param === 'rotation' ? 1 : 100}
        unit={param === 'rotation' ? '°' : '%'}
        update={(v) => preview(change({ [param]: v }))}
        end={(v) => apply(change({ [param]: v }), 'Transform')}
      />
    </View>
  )
}
export { BrushTools } from './brush-tools'
