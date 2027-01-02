import { batch, joinGroup, modes, type Scene, type Layer } from '@inkform/core'
import { palette } from '@inkform/theme'
import { useState } from 'react'
import { Modal, ScrollView, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, bg, s } from '../components/ui'
import { Text, LayerName, Pressable } from '../locale'
export function LayerOptions({
  scene,
  index,
  apply,
  split,
  elements,
  close,
}: {
  scene: Scene
  index: number
  apply: (scene: Scene, title: string) => void
  split: (fill: boolean) => void
  elements: () => void
  close: () => void
}) {
  const active = scene.layers[index]!
  const [selected, set] = useState(() =>
    scene.layers.flatMap((l, i) =>
      i === index || (active.group && l.group === active.group) ? [i] : []
    )
  )
  const all = (key: 'locked' | 'reference' | 'visible') =>
    selected.every((i) => scene.layers[i]![key])
  const single =
    active.visible &&
    !active.locked &&
    scene.layers.length < 12 &&
    selected.length === 1 &&
    selected[0] === index
  function update(patch: Partial<Layer>, title: string) {
    apply(batch(scene, selected, patch), title)
  }
  return (
    <Modal onRequestClose={close} animationType='slide'>
      <SafeAreaView style={{ flex: 1, backgroundColor: bg, padding: 18 }}>
        <View style={s.spread}>
          <Text style={s.h}>Layer options</Text>
          <Button label='Done' onPress={close} />
        </View>
        <ScrollView contentContainerStyle={{ gap: 12, paddingVertical: 12 }}>
          {scene.layers.map((l, i) => (
            <Pressable
              key={i}
              accessibilityRole='checkbox'
              accessibilityState={{ checked: selected.includes(i) }}
              onPress={() =>
                set((prev) =>
                  prev.includes(i)
                    ? prev.length === 1
                      ? prev
                      : prev.filter((k) => k !== i)
                    : [...prev, i]
                )
              }
              style={[
                s.row,
                {
                  padding: 12,
                  backgroundColor: selected.includes(i)
                    ? palette.active
                    : palette.button,
                  borderRadius: 12,
                },
              ]}
            >
              <Text style={s.text}>{selected.includes(i) ? '✓' : '○'}</Text>
              <LayerName style={[s.text, { flex: 1 }]}>{l.name}</LayerName>
              {!!l.group && <Text style={s.small}>{'#' + l.group}</Text>}
              {l.reference && <Text style={s.small}>Reference</Text>}
              {l.locked && <Text style={s.small}>Pinned</Text>}
            </Pressable>
          ))}
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button
              label='Group'
              disabled={selected.length < 2}
              onPress={() => apply(joinGroup(scene, selected), 'Group')}
            />
            <Button
              label='Ungroup'
              onPress={() => update({ group: 0 }, 'Ungroup')}
            />
            <Button
              label={all('visible') ? 'Hide' : 'Show'}
              onPress={() => update({ visible: !all('visible') }, 'Visibility')}
            />
            <Button
              label='Lock position'
              active={all('locked')}
              onPress={() =>
                update({ locked: !all('locked') }, 'Lock position')
              }
            />
            <Button
              label='Reference'
              active={all('reference')}
              onPress={() =>
                update({ reference: !all('reference') }, 'Reference')
              }
            />
          </View>
          <Text style={s.small}>
            References stay in the editable project and are excluded from
            artwork exports. Drag a group on the canvas to move it together.
          </Text>
          <Text style={s.h}>Blend mode</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {modes.map((mode) => (
              <Button
                key={mode}
                label={mode}
                active={selected.every((i) => {
                  const l = scene.layers[i]!
                  return (l.ink ? 'Multiply' : (l.blend ?? 'Normal')) === mode
                })}
                onPress={() =>
                  update(
                    {
                      ink: mode === 'Multiply',
                      blend: mode === 'Multiply' ? 'Normal' : mode,
                    },
                    'Blend mode'
                  )
                }
              />
            ))}
          </View>
          <Text style={s.h}>Separate</Text>
          {(
            [
              ['Separate subject and background', () => split(false)],
              ['Separate and rebuild background', () => split(true)],
              ['Separate elements', elements],
            ] as const
          ).map(([label, start]) => (
            <Button
              key={label}
              label={label}
              disabled={!single}
              onPress={() => {
                close()
                start()
              }}
            />
          ))}
          <Text style={s.small}>
            Elements are marks that do not touch, such as designs on a flash
            sheet. Rebuilding samples nearby texture and cannot recover what was
            hidden.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}
