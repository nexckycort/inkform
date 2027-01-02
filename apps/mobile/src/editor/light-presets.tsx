import { colors, frontDepth, rgb, type Light } from '@inkform/core'
import { palette } from '@inkform/theme'
import { View } from 'react-native'
import { s } from '../components/ui'
import { Text, Pressable } from '../locale'

const presets = [
  { name: 'Studio', left: 0, right: 0, key: 0.7, fill: 0.25 },
  { name: 'Split', left: 5, right: 1, key: 0.94, fill: 0.92 },
  { name: 'Neon', left: 4, right: 2, key: 0.94, fill: 0.88 },
  { name: 'Dusk', left: 3, right: 1, key: 0.72, fill: 0.83 },
] as const
export function LightPresets({
  set,
}: {
  set: (lights: Light[], name: string) => void
}) {
  return (
    <View style={[s.row, { gap: 6 }]}>
      {presets.map(({ name, left, right, key, fill }) => (
        <Pressable
          key={name}
          accessibilityLabel={name + ' lighting'}
          accessibilityRole='button'
          onPress={() =>
            set(
              [
                {
                  x: -0.87,
                  y: -0.33,
                  z: frontDepth(-0.87, -0.33),
                  color: rgb(colors[left]),
                  power: key,
                },
                {
                  x: 0.91,
                  y: 0.16,
                  z: frontDepth(0.91, 0.16),
                  color: rgb(colors[right]),
                  power: fill,
                },
              ],
              name
            )
          }
          style={({ pressed }) => [
            s.row,
            s.center,
            s.fill,
            {
              gap: 5,
              minHeight: 31,
              borderRadius: 10,
              backgroundColor: pressed ? palette.active : palette.button,
            },
          ]}
        >
          <View style={s.row}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: colors[left],
              }}
            />
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                marginLeft: -13,
                opacity: 0.84,
                backgroundColor: colors[right],
              }}
            />
          </View>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.text, { fontSize: 11, flexShrink: 1 }]}
          >
            {name === 'Split' ? 'Split light' : name}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}
