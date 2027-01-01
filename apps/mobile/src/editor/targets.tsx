import type { Scene } from '@inkform/core'
import { palette } from '@inkform/theme'
import Layers from 'lucide-react-native/icons/layers-3'
import { useRef, useEffect } from 'react'
import { Image, ScrollView, View } from 'react-native'
import { mint, s } from '../components/ui'
import { Text, Pressable } from '../locale'

export type Target = {
  root: string
  selected: number
  selectLayer: (index: number) => void
}
export function Targets({
  root,
  selected,
  selectLayer,
  scene,
  all,
}: Target & { scene: Scene; all?: () => void }) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null)
  useEffect(() => {
    scroll.current?.scrollTo({
      x: Math.max(0, (selected - 1) * 72),
      animated: true,
    })
  }, [selected])
  return (
    <View style={[s.row, { gap: 7 }]}>
      {all && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='All layers'
          accessibilityState={{ selected: selected < 0 }}
          onPress={all}
          style={[
            s.button,
            selected < 0 && { backgroundColor: palette.active },
          ]}
        >
          <Layers size={16} color={selected < 0 ? mint : palette.label} />
          <Text
            style={[
              s.text,
              { fontSize: 12, color: selected < 0 ? mint : palette.label },
            ]}
          >
            All
          </Text>
        </Pressable>
      )}
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 7 }}
      >
        {scene.layers.map((layer, i) => {
          const active = selected === i
          return (
            <Pressable
              key={layer.file + '-' + i}
              accessibilityRole='button'
              accessibilityLabel={'Layer ' + (i + 1) + ', ' + layer.name}
              accessibilityState={{
                selected: active,
                disabled: !layer.visible,
              }}
              disabled={!layer.visible}
              onPress={() => selectLayer(i)}
              style={[
                s.button,
                {
                  paddingHorizontal: 7,
                  width: 65,
                  borderWidth: 1,
                  borderColor: active ? mint : palette.track,
                  backgroundColor: active ? palette.active : palette.button,
                  opacity: layer.visible ? 1 : 0.4,
                },
              ]}
            >
              <Image
                resizeMode='contain'
                resizeMethod='resize'
                source={{ uri: 'file://' + root + '/' + layer.file }}
                style={{
                  width: 23,
                  height: 28,
                  borderRadius: 4,
                  backgroundColor: palette.white,
                }}
              />
              <Text
                style={[
                  s.text,
                  { fontSize: 12, color: active ? mint : palette.label },
                ]}
              >
                {i + 1}
              </Text>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}
