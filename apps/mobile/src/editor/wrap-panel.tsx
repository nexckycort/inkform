import { editLayer, setSkinMask, wrapProfiles, type Wrap } from '@inkform/core'
import Camera from 'lucide-react-native/icons/camera'
import ScanLine from 'lucide-react-native/icons/scan-line'
import { useState, useSyncExternalStore } from 'react'
import { ScrollView, View } from 'react-native'
import { Button, Range, Title, s } from '../components/ui'
import { Text } from '../locale'
import { Targets, type Target } from './targets'
import type { Edits } from './tools'
import { WrapPins } from './wrap-pins'

const controls = {
  Shape: [
    ['curve', 'Curvature', 0],
    ['taper', 'Taper', -1],
    ['bend', 'Bend', -1],
    ['dome', 'Roundness', 0],
  ],
  Joint: [
    ['pivot', 'Joint position', -1],
    ['joint', 'Flex', -1],
  ],
  'Cover-up': [['cover', 'Old ink coverage', 0]],
  Skin: [
    ['skin', 'Auto skin mask', 0],
    ['texture', 'Skin texture', 0],
    ['age', 'Ink fading', 0],
    ['occlusion', 'Hide outside skin', 0],
  ],
} as const
const placementControls = [
  ['scale', 'Scale', 0.1, 4],
  ['rotation', 'Rotation', -180, 180],
  ['opacity', 'Opacity', 0, 1],
] as const
const tabs = [
  'Shape',
  'Placement',
  'Mesh',
  'Joint',
  'Skin',
  'Cover-up',
] as const
const profiles: [string, Wrap][] = Object.entries(wrapProfiles)

function profile(wrap: Wrap, next: Wrap) {
  return {
    ...next,
    ...(wrap.mesh && next !== wrapProfiles.Flat ? { mesh: wrap.mesh } : {}),
    ...(wrap.skin ? { skin: wrap.skin } : {}),
    ...(wrap.cover ? { cover: wrap.cover } : {}),
    ...(wrap.texture ? { texture: wrap.texture } : {}),
    ...(wrap.age ? { age: wrap.age } : {}),
    ...(wrap.occlusion ? { occlusion: wrap.occlusion } : {}),
  }
}

type Props = Edits &
  Target & {
    fit: () => void
    tryPhoto: () => void
    live: () => void
    findSkin: () => void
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
  live,
  findSkin,
}: Props) {
  const [tab, choose] = useState<(typeof tabs)[number]>('Shape')
  const current = base.layers[selected]!
  const layer = useSyncExternalStore(draft.subscribe, () => {
    const next = draft.read()?.layers[selected]
    if (!next) return current
    const changed =
      tab === 'Placement'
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
  function body() {
    if (!layer.visible)
      return (
        <Text style={s.small}>
          Show the layer in Layers to adjust its shape.
        </Text>
      )
    if (tab === 'Mesh')
      return (
        <WrapPins
          wrap={layer.wrap}
          preview={(next) => preview(shape(next))}
          apply={(next) => apply(shape(next), 'Wrap · Mesh')}
        />
      )
    if (tab === 'Placement')
      return (
        <>
          <Text style={s.small}>
            Auto fit estimates curvature from shading on a flat design. Adjust
            it in Shape.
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
      )
    if ((tab === 'Skin' || tab === 'Cover-up') && !canFit)
      return (
        <Text style={s.small}>
          Choose a design layer above a photo to preview ink on skin.
        </Text>
      )
    return (
      <>
        {tab === 'Shape' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[s.row, { gap: 6 }]}
          >
            {profiles.map(([name, preset]) => (
              <Button
                key={name}
                label={name}
                style={{ paddingHorizontal: 9 }}
                active={
                  !(preset === wrapProfiles.Flat && layer.wrap.mesh) &&
                  controls.Shape.every(
                    ([key]) => preset[key] === layer.wrap[key]
                  ) &&
                  (preset.joint ?? 0) === (layer.wrap.joint ?? 0)
                }
                onPress={() =>
                  apply(shape(profile(layer.wrap, preset)), name + ' wrap')
                }
              />
            ))}
          </ScrollView>
        ) : tab === 'Joint' ? (
          <Text style={s.small}>
            Set the elbow or knee position, then flex the lower part of the
            design.
          </Text>
        ) : tab === 'Cover-up' ? (
          <Text style={s.small}>
            Place the design over old ink. Dark areas cover more than light
            ones. This is a visual estimate.
          </Text>
        ) : (
          <>
            <View style={s.row}>
              <Button
                variant='primary'
                style={s.fill}
                icon={ScanLine}
                label={layer.skinMask ? 'Find skin again' : 'Keep on skin'}
                onPress={findSkin}
              />
              <Button
                label='Clear'
                disabled={!layer.skinMask}
                onPress={() =>
                  apply(setSkinMask(base, selected), 'Clear skin mask')
                }
              />
            </View>
            <Text style={s.small}>
              Hides ink over clothes, hair and background. Run it again if the
              photo moves.
            </Text>
          </>
        )}
        {controls[tab].map(([key, label, min]) => {
          const change = (value: number) =>
            shape({ ...current.wrap, [key]: value })
          return (
            <Range
              key={key}
              label={label}
              min={min}
              value={layer.wrap[key] ?? 0}
              update={(v) => preview(change(v))}
              end={(v) => apply(change(v), 'Wrap · ' + label)}
            />
          )
        })}
      </>
    )
  }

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
        <Button
          variant='icon'
          label='Live camera'
          icon={Camera}
          onPress={live}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[s.row, { gap: 5 }]}
      >
        {tabs.map((item) => (
          <Button
            key={item}
            label={item}
            style={{ paddingHorizontal: 9 }}
            active={item === tab}
            onPress={() => choose(item)}
          />
        ))}
      </ScrollView>
      {body()}
    </View>
  )
}
