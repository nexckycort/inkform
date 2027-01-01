import { stencilPresets, type Stencil } from '@inkform/core'
import { useState } from 'react'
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
  ['preserve', 'Fine lines'],
  ['weight', 'Line weight'],
  ['shade', 'Shadow dots'],
] as const
export function Looks({ base, draft, preview, apply }: Edits) {
  const scene = useDraft(draft) ?? base
  const [patternTab, setPatternTab] = useState(false)
  const change = (patch: Partial<Stencil>) => ({
    ...scene,
    stencil: { ...scene.stencil, ...patch },
  })
  const stencil = scene.style === 'transfer'
  return (
    <View style={s.panel}>
      <Title
        text={stencil ? 'Stencil' : 'Style'}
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
      {stencil ? (
        <>
          <View style={s.row}>
            <Button
              label={patternTab ? 'Presets' : 'Pattern'}
              onPress={() => setPatternTab(!patternTab)}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.row}
            >
              {patternTab
                ? (['Solid', 'Dash', 'Dot'] as const).map((pattern) => (
                    <Button
                      key={pattern}
                      label={pattern}
                      active={(scene.stencil.pattern ?? 'Solid') === pattern}
                      onPress={() =>
                        apply(change({ pattern }), pattern + ' line')
                      }
                    />
                  ))
                : Object.entries(stencilPresets).map(([name, preset]) => (
                    <Button
                      key={name}
                      label={name}
                      active={
                        (scene.stencil.subject ?? 'General') ===
                          preset.subject &&
                        settings.every(
                          ([key]) => (scene.stencil[key] ?? 0) === preset[key]
                        )
                      }
                      onPress={() => apply(change(preset), name + ' stencil')}
                    />
                  ))}
            </ScrollView>
          </View>
          {patternTab && (scene.stencil.pattern ?? 'Solid') !== 'Solid' ? (
            <Range
              label='Spacing'
              value={scene.stencil.spacing ?? 0.4}
              update={(spacing) => preview(change({ spacing }))}
              end={(spacing) => apply(change({ spacing }), 'Line spacing')}
            />
          ) : (
            <Range
              label='Detail'
              value={scene.stencil.detail}
              update={(detail) => preview(change({ detail }))}
              end={(detail) => apply(change({ detail }), 'Detail')}
            />
          )}
          {settings.slice(1).map(([key, label]) => (
            <Range
              key={key}
              label={label}
              value={scene.stencil[key] ?? 0}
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
