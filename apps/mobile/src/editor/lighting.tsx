import {
  colors,
  defaultLights,
  editLayer,
  type Light,
  moveLight,
  replace,
  rgb,
} from '@inkform/core'
import { en } from '@inkform/i18n'
import { palette } from '@inkform/theme'
import Power from 'lucide-react-native/icons/power'
import { View } from 'react-native'
import { Button, Range, Title, mint, s } from '../components/ui'
import { Text, Pressable } from '../locale'
import { useDraft } from './draft'
import { LightPresets } from './light-presets'
import { Targets, type Target } from './targets'
import type { Edits } from './tools'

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
  all,
  ...target
}: LightControls) {
  const scene = useDraft(draft) ?? base
  const layer = scene.layers[target.selected]
  const lights = layer?.lights ?? scene.lights
  const light = lights[index]!
  const change = (next: Light[]) =>
    layer
      ? editLayer(scene, target.selected, { lights: next })
      : { ...scene, lights: next }
  const update = (delta: Partial<Light>) =>
    change(replace(lights, index, delta))
  const scope = layer ? ' · Layer ' + (target.selected + 1) : ' · All'
  const title = 'Light ' + (index + 1) + scope
  const set = (delta: Partial<Light>) => apply(update(delta), title)
  return (
    <View style={s.panel}>
      <Title
        text={en.lighting + scope}
        reset={() => apply(change(defaultLights()), 'Reset lighting')}
      />
      <Targets {...target} scene={base} all={all} />
      {(!layer || layer.visible) && (
        <LightPresets
          set={(pair, name) => apply(change(pair), name + ' lighting' + scope)}
        />
      )}
      {layer && !layer.visible ? (
        <Text style={s.small}>
          Show the layer in Layers to edit its lighting.
        </Text>
      ) : (
        <>
          <View style={s.row}>
            <Text style={[s.small, s.fill]}>
              Drag the numbered light over the design.
            </Text>
            <Button
              label='Background'
              active={scene.backdrop}
              onPress={() =>
                apply(
                  { ...scene, backdrop: !scene.backdrop },
                  'Light the background'
                )
              }
            />
          </View>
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
                    ['White', 'Amber', 'Coral', 'Lilac', 'Blue', 'Turquoise'][i]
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
            label='Depth'
            min={-1}
            value={light.z}
            text={
              light.z < -0.15 ? 'Behind' : light.z < 0.35 ? 'Side' : 'Front'
            }
            update={(z) =>
              preview(moveLight(base, target.selected, index, { z }))
            }
            end={(z) =>
              apply(moveLight(base, target.selected, index, { z }), title)
            }
          />
          <Range
            label={en.intensity}
            value={light.power}
            update={(power) => preview(update({ power }))}
            end={(power) => set({ power })}
          />
        </>
      )}
    </View>
  )
}
