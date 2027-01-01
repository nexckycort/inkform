import { stencilPresets, type Stencil } from '@inkform/core'
import { ScrollView, View } from 'react-native'
import { Button, Range, Title, s } from '../components/ui'
import { useDraft } from './draft'
import type { Edits } from './tools'

const filters = {
  original: 'Original',
  transfer: 'Stencil',
  graphite: 'Graphite',
  noir: 'Black',
  stencil: 'Classic',
}
const settings = [
  ['detail', 'Detail'],
  ['weight', 'Line weight'],
  ['shade', 'Shadow dots'],
] as const
export function Looks({ base, draft, preview, apply }: Edits) {
  const scene = useDraft(draft) ?? base
  const change = (patch: Partial<Stencil>) => ({
    ...scene,
    stencil: { ...scene.stencil, ...patch },
  })
  return (
    <View style={s.panel}>
      <Title
        text={scene.style === 'transfer' ? 'Stencil' : 'Style'}
        reset={() =>
          apply(
            {
              ...scene,
              style: 'original',
              contrast: 0,
              stencil: { ...stencilPresets.Fine },
            },
            'Reset style'
          )
        }
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.row}
      >
        {Object.entries(filters).map(([style, label]) => (
          <Button
            key={style}
            label={label}
            active={style === scene.style}
            onPress={() => apply({ ...scene, style }, label)}
          />
        ))}
      </ScrollView>
      {scene.style === 'transfer' ? (
        <>
          <View style={s.row}>
            {Object.entries(stencilPresets).map(([name, preset]) => (
              <Button
                key={name}
                style={s.fill}
                label={name}
                active={settings.every(
                  ([key]) => scene.stencil[key] === preset[key]
                )}
                onPress={() => apply(change(preset), name + ' stencil')}
              />
            ))}
          </View>
          {settings.map(([key, label]) => (
            <Range
              key={key}
              label={label}
              value={scene.stencil[key]}
              update={(value) => preview(change({ [key]: value }))}
              end={(value) => apply(change({ [key]: value }), label)}
            />
          ))}
        </>
      ) : (
        <Range
          label='Contrast'
          value={scene.contrast}
          min={-0.7}
          update={(contrast) => preview({ ...scene, contrast })}
          end={(contrast) => apply({ ...scene, contrast }, 'Contrast')}
        />
      )}
    </View>
  )
}
