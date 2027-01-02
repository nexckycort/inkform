import { Layer, replace, Scene } from '@inkform/core'
import { en } from '@inkform/i18n'
import { palette } from '@inkform/theme'
import ArrowDown from 'lucide-react-native/icons/arrow-down'
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import Brush from 'lucide-react-native/icons/brush'
import Copy from 'lucide-react-native/icons/copy'
import Cylinder from 'lucide-react-native/icons/cylinder'
import Eye from 'lucide-react-native/icons/eye'
import EyeOff from 'lucide-react-native/icons/eye-off'
import FlipHorizontal from 'lucide-react-native/icons/flip-horizontal'
import Layers3 from 'lucide-react-native/icons/layers-3'
import Palette from 'lucide-react-native/icons/palette'
import Plus from 'lucide-react-native/icons/plus'
import Scan from 'lucide-react-native/icons/scan'
import Scissors from 'lucide-react-native/icons/scissors'
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal'
import Sun from 'lucide-react-native/icons/sun'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { useState, useSyncExternalStore } from 'react'
import { Image, ScrollView, View } from 'react-native'
import { Button, Range, Title, mint, s } from '../components/ui'
import { Text, Pressable, LayerName } from '../locale'
import { type Draft } from './draft'
import { LayerOptions } from './layer-options'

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
