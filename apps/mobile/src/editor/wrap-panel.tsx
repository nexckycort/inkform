import { editLayer, wrapProfiles, type Wrap } from '@inkform/core'
import ScanLine from 'lucide-react-native/icons/scan-line'
import { useState, useSyncExternalStore } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { Button, Range, Title, s } from '../components/ui'
import { Targets, type Target } from './targets'
import type { Edits } from './tools'

const shapeControls = [
  ['curve', 'Curvature', 0],
  ['taper', 'Taper', -1],
  ['bend', 'Bend', -1],
  ['dome', 'Roundness', 0],
] as const
const placementControls = [
  ['scale', 'Scale', 0.1, 4],
  ['rotation', 'Rotation', -180, 180],
  ['opacity', 'Opacity', 0, 1],
] as const

type Props = Edits &
  Target & {
    fit: () => void
    tryPhoto: () => void
  }
export function WrapPanel({
  base,
  draft,
  preview,
  apply,
  selected,
  selectLayer,
  root,
  fit,
  tryPhoto,
}: Props) {
  const [placement, showPlacement] = useState(false)
  const current = base.layers[selected]!
  const layer = useSyncExternalStore(draft.subscribe, () => {
    const next = draft.read()?.layers[selected]
    if (!next) return current
    const changed = placement
      ? placementControls.some(([key]) => current[key] !== next[key])
      : current.wrap !== next.wrap
    return changed ? next : current
  })
  const shape = (wrap: Wrap) => editLayer(base, selected, { wrap })
  const canFit =
    selected > 0 &&
    layer.visible &&
    base.layers
      .slice(0, selected)
      .some((item) => item.visible && item.opacity > 0)
  return (
    <View style={[s.panel, { gap: 7 }]}>
      <Title
        text={'Wrap · Layer ' + (selected + 1)}
        reset={() => apply(shape({ ...wrapProfiles.Flat }), 'Reset wrap')}
      />
      <View style={s.row}>
        <View style={s.fill}>
          <Targets
            root={root}
            selected={selected}
            selectLayer={selectLayer}
            scene={base}
          />
        </View>
        {selected === 0 ? (
          <Button label='Try on photo' onPress={tryPhoto} />
        ) : (
          <Button
            label='Auto fit'
            icon={ScanLine}
            onPress={fit}
            disabled={!canFit}
          />
        )}
      </View>
      {layer.visible ? (
        <>
          <View style={s.row}>
            <Button
              style={s.fill}
              label='Shape'
              active={!placement}
              onPress={() => showPlacement(false)}
            />
            <Button
              style={s.fill}
              label='Placement'
              active={placement}
              onPress={() => showPlacement(true)}
            />
          </View>
          {placement ? (
            <>
              <Text style={s.small}>
                Drag the design onto the body. Align its long axis with the
                limb.
              </Text>
              {placementControls.map(([key, label, min, max]) => {
                const change = (value: number) =>
                  editLayer(base, selected, { [key]: value })
                return (
                  <Range
                    key={key}
                    label={label}
                    min={min}
                    max={max}
                    value={layer[key]}
                    factor={key === 'rotation' ? 1 : 100}
                    unit={key === 'rotation' ? '°' : '%'}
                    update={(v) => preview(change(v))}
                    end={(v) => apply(change(v), label)}
                  />
                )
              })}
            </>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[s.row, { gap: 6 }]}
              >
                {Object.entries(wrapProfiles).map(([name, profile]) => (
                  <Button
                    key={name}
                    label={name}
                    style={{ paddingHorizontal: 9 }}
                    active={shapeControls.every(
                      ([key]) => profile[key] === layer.wrap[key]
                    )}
                    onPress={() => apply(shape({ ...profile }), name + ' wrap')}
                  />
                ))}
              </ScrollView>
              {shapeControls.map(([key, label, min]) => {
                const change = (value: number) =>
                  shape({ ...layer.wrap, [key]: value })
                return (
                  <Range
                    key={key}
                    label={label}
                    min={min}
                    value={layer.wrap[key]}
                    update={(v) => preview(change(v))}
                    end={(v) => apply(change(v), 'Wrap · ' + label)}
                  />
                )
              })}
            </>
          )}
        </>
      ) : (
        <Text style={s.small}>
          Show the layer in Layers to adjust its shape.
        </Text>
      )}
    </View>
  )
}
