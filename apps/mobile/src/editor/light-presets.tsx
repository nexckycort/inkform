import { colors, rgb, type Light } from '@inkform/core'
import { palette } from '@inkform/theme'
import { View } from 'react-native'
import { s } from '../components/ui'
import { Text, Pressable } from '../locale'

type Lamp = readonly [
  x: number,
  y: number,
  z: number,
  power: number,
  color: number,
]
const presets: readonly { name: string; lamps: readonly [Lamp, Lamp] }[] = [
  {
    name: 'Studio',
    lamps: [
      [-0.5, -0.45, 0.6, 0.85, 0],
      [0.6, 0.25, 0.4, 0.25, 0],
    ],
  },
  {
    name: 'Front',
    lamps: [
      [0, -0.15, 0.8, 0.85, 0],
      [0.5, 0.4, 0.8, 0, 0],
    ],
  },
  {
    name: 'Backlight',
    lamps: [
      [0.3, -0.3, -0.9, 1, 0],
      [-0.45, 0.1, -0.7, 0, 0],
    ],
  },
  {
    name: 'Split',
    lamps: [
      [-0.6, -0.3, 0.4, 0.95, 5],
      [0.6, 0.15, -0.6, 0.95, 1],
    ],
  },
  {
    name: 'Neon',
    lamps: [
      [-0.6, -0.3, -0.5, 1, 4],
      [0.6, 0.2, -0.5, 1, 2],
    ],
  },
  {
    name: 'Dusk',
    lamps: [
      [-0.55, -0.45, 0.4, 0.75, 3],
      [0.6, 0.2, -0.4, 0.95, 1],
    ],
  },
]
const hex = (lamp: Lamp) => colors[lamp[4]]!

export function LightPresets({
  set,
}: {
  set: (lights: Light[], name: string) => void
}) {
  return (
    <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
      {presets.map(({ name, lamps }) => (
        <Pressable
          key={name}
          accessibilityLabel={name + ' lighting'}
          accessibilityRole='button'
          onPress={() =>
            set(
              lamps.map((lamp) => {
                const [x, y, z, power] = lamp
                return { x, y, z, power, color: rgb(hex(lamp)) }
              }),
              name
            )
          }
          style={({ pressed }) => [
            s.row,
            s.center,
            {
              flexGrow: 1,
              flexBasis: '30%',
              gap: 6,
              minHeight: 36,
              paddingHorizontal: 4,
              borderRadius: 10,
              backgroundColor: pressed ? palette.active : palette.button,
            },
          ]}
        >
          <View style={{ flexDirection: 'row' }}>
            {lamps.map((lamp, i) => (
              <View
                key={i}
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  marginLeft: i ? -3 : 0,
                  backgroundColor: hex(lamp),
                }}
              />
            ))}
          </View>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.text, { fontSize: 12, flexShrink: 1 }]}
          >
            {name === 'Split' ? 'Split light' : name}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}
