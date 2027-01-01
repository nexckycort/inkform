import {
  colors,
  editLayer,
  layer,
  removeMask,
  type Scene,
  type Stroke,
} from '@inkform/core'
import { palette } from '@inkform/theme'
import Eraser from 'lucide-react-native/icons/eraser'
import Paintbrush from 'lucide-react-native/icons/paintbrush'
import Scissors from 'lucide-react-native/icons/scissors'
import Undo2 from 'lucide-react-native/icons/undo-2'
import { Pressable, ScrollView, View } from 'react-native'
import { run } from '../../modules/inkform-engine/src'
import { Button, Range, Title, mint, s } from '../components/ui'
import { Text, useLocale } from '../locale'

export type BrushState = {
  strokes: Stroke[]
  brush: number
  restore: boolean
  mode: 'Mask' | 'Draw' | 'Select'
  tip: 'Pen' | 'Pencil' | 'Shade'
  color: string
  tolerance: number
}

export const cleanBrush: BrushState = {
  brush: 0.09,
  restore: false,
  strokes: [],
  mode: 'Mask',
  tip: 'Pen',
  color: palette.black,
  tolerance: 0.32,
}

type Props = {
  sizes: number[]
  bookmark: (i: number) => void
  value: BrushState
  change: (patch: Partial<BrushState>) => void
  process: (op: 'cut' | 'erase') => void
  base: Scene
  index: number
  apply: (scene: Scene, title: string) => void
  task: (label: string, action: () => Promise<void>) => Promise<void>
  select: (index: number) => void
}

const titles = {
  background: 'Remove background',
  keep: 'Keep object',
  mask: 'Apply mask',
  paint: 'New drawing',
}
const swatches = [palette.black, palette.faded, ...colors]

export function BrushTools({
  sizes,
  bookmark,
  value,
  change,
  process,
  base,
  index,
  apply,
  task,
  select,
}: Props) {
  const { t } = useLocale()
  const { restore, brush, strokes, mode, tip, color, tolerance } = value
  const selected = base.layers[index]!
  const mask = mode === 'Mask'
  const draw = mode === 'Draw'
  const ready = strokes.length > 0
  const canDraw = base.layers.length < 12
  function save(action: keyof typeof titles) {
    const title = titles[action]
    void task(title, async () => {
      const { file } = await run('brush', {
        action,
        index,
        strokes,
        color,
        tip,
        tolerance,
        scene: base,
      })
      if (action === 'paint') {
        apply(
          { ...base, layers: [...base.layers, layer(file, 'Drawing')] },
          title
        )
        select(base.layers.length)
      } else {
        apply(editLayer(base, index, { mask: file }), title)
      }
    })
  }
  return (
    <View style={[s.panel, { gap: 6 }]}>
      <Title
        text={
          mask ? 'Mask · Layer ' + (index + 1) : draw ? 'Drawing' : 'Selection'
        }
      >
        <View style={[s.row, { gap: 4 }]}>
          <Button
            variant='icon'
            icon={Paintbrush}
            active={!restore}
            label={mask ? 'Hide' : 'Paint'}
            onPress={() => change({ restore: false })}
          />
          <Button
            variant='icon'
            icon={Eraser}
            active={restore}
            label={mask ? 'Reveal' : 'Erase stroke'}
            onPress={() => change({ restore: true })}
          />
          <Button
            variant='icon'
            icon={Undo2}
            label='Undo stroke'
            disabled={!ready}
            onPress={() => change({ strokes: strokes.slice(0, -1) })}
          />
        </View>
      </Title>
      <View style={[s.row, { gap: 6 }]}>
        {(['Mask', 'Draw', 'Select'] as const).map((name) => (
          <Button
            key={name}
            label={name}
            style={s.fill}
            active={mode === name}
            onPress={() => change({ mode: name, restore: false })}
          />
        ))}
      </View>
      <Range
        label='Diameter'
        value={Math.max(brush, Math.min(0.35, 1 / base.width))}
        min={Math.min(0.35, 1 / base.width)}
        max={0.36}
        factor={base.width}
        unit=' px'
        update={(v) => change({ brush: v })}
        end={(v) => change({ brush: v })}
      />
      <View style={[s.row, { gap: 6 }]}>
        <Text style={[s.small, { maxWidth: 100 }]}>Hold to save</Text>
        {sizes.map((size, i) => (
          <Button
            key={i}
            style={[s.fill, { paddingHorizontal: 3 }]}
            active={Math.abs(brush - size) < 0.0001}
            label={Math.max(1, Math.round(size * base.width)) + ' px'}
            onPress={() => change({ brush: size })}
            onLongPress={() => bookmark(i)}
          />
        ))}
      </View>
      {mask && (
        <>
          <Range
            label='Tolerance'
            value={tolerance}
            update={(v) => change({ tolerance: v })}
            end={(v) => change({ tolerance: v })}
          />
          <Text style={s.small}>
            {!selected.visible
              ? 'Show this layer first.'
              : restore
                ? 'Paint to reveal hidden areas.'
                : 'Paint to hide, or mark an object to keep its connected colors.'}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[s.row, { gap: 6 }]}
          >
            {ready ? (
              <>
                <Button
                  variant='primary'
                  label='Apply mask'
                  disabled={!selected.visible}
                  onPress={() => save('mask')}
                />
                <Button
                  label='Keep object'
                  disabled={!selected.visible}
                  onPress={() => save('keep')}
                />
              </>
            ) : (
              <>
                <Button
                  variant='primary'
                  label='Remove background'
                  disabled={!selected.visible}
                  onPress={() => save('background')}
                />
                <Button
                  label='Clear mask'
                  disabled={!selected.mask}
                  onPress={() => apply(removeMask(base, index), 'Clear mask')}
                />
              </>
            )}
          </ScrollView>
        </>
      )}
      {draw && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.row}
          >
            {swatches.map((hex) => (
              <Pressable
                key={hex}
                accessibilityRole='button'
                accessibilityLabel={t('Ink {color}', { color: hex })}
                accessibilityState={{ selected: color === hex }}
                onPress={() => change({ color: hex })}
                hitSlop={3}
                style={{
                  borderRadius: 16,
                  width: 32,
                  height: 32,
                  backgroundColor: hex,
                  borderWidth: color === hex ? 3 : 1,
                  borderColor: color === hex ? mint : palette.track,
                }}
              />
            ))}
          </ScrollView>
          {!canDraw && (
            <Text style={s.small}>Remove a layer to add a drawing.</Text>
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[s.row, { gap: 6 }]}
          >
            <Button
              variant='primary'
              label='Add drawing'
              disabled={!ready || !canDraw}
              onPress={() => save('paint')}
            />
            {(['Pen', 'Pencil', 'Shade'] as const).map((name) => (
              <Button
                key={name}
                label={name}
                active={name === tip}
                onPress={() => change({ tip: name })}
              />
            ))}
          </ScrollView>
        </>
      )}
      {!draw && !mask && (
        <View style={s.row}>
          <Button
            style={s.fill}
            label='Extract layer'
            icon={Scissors}
            disabled={!ready}
            onPress={() => process('cut')}
          />
          <Button
            variant='primary'
            style={s.fill}
            label='Erase area'
            icon={Eraser}
            disabled={!ready}
            onPress={() => process('erase')}
          />
        </View>
      )}
    </View>
  )
}
