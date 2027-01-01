import { clamp, Light } from '@inkform/core'
import { palette } from '@inkform/theme'
import Slider from '@react-native-community/slider'
import type { LucideIcon } from 'lucide-react-native'
import RotateCcw from 'lucide-react-native/icons/rotate-ccw'
import React from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  GestureResponderEvent,
  StyleProp,
  ViewStyle,
} from 'react-native'
import Svg, {
  Defs,
  RadialGradient,
  Stop,
  Circle,
  Path,
  Ellipse,
  Line,
} from 'react-native-svg'
import { useLocale } from '../../locale'

export const mint = palette.mint,
  bg = palette.bg,
  faded = palette.faded
export const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  spread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  text: { color: palette.text, fontSize: 14, fontWeight: '600' },
  small: { color: faded, fontSize: 12, fontWeight: '500' },
  h: {
    color: palette.heading,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  button: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.button,
  },
  panel: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: palette.sheet,
    gap: 10,
    borderTopWidth: 1,
    borderColor: palette.line,
  },
  field: {
    borderWidth: 1,
    borderColor: palette.inputLine,
    backgroundColor: palette.input,
    borderRadius: 12,
    color: palette.white,
    fontSize: 15,
    padding: 12,
  },
  floating: {
    borderRadius: 14,
    borderColor: palette.floatingLine,
    borderWidth: 1,
    backgroundColor: palette.floating,
    paddingHorizontal: 10,
    minHeight: 36,
  },
})
type Action = {
  icon?: LucideIcon
  label: string
  literal?: boolean
  onPress: () => void
  onLongPress?: () => void
  active?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  variant?: 'icon' | 'primary' | 'regular'
}
export function Button({
  icon: Icon,
  label,
  literal,
  onPress,
  onLongPress,
  disabled,
  active,
  style,
  variant,
}: Action) {
  const { t, locale } = useLocale()
  const title = literal ? label : t(label)
  const primary = variant === 'primary',
    compact = variant === 'icon'
  const color = primary ? palette.onMint : active ? mint : palette.icon
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLanguage={locale}
      accessibilityLabel={title}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onLongPress={onLongPress}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        s.button,
        !compact && { flexShrink: 1 },
        compact && {
          paddingHorizontal: 0,
          width: 36,
          backgroundColor: 'transparent',
        },
        active && { backgroundColor: palette.active },
        primary && { backgroundColor: mint },
        style,
        { opacity: disabled ? 0.28 : pressed ? 0.6 : 1 },
      ]}
    >
      {Icon && (
        <Icon size={compact ? 20 : 17} color={color} strokeWidth={1.9} />
      )}
      {!compact && (
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={{ flexShrink: 1, fontSize: 13, fontWeight: '700', color }}
        >
          {title}
        </Text>
      )}
    </Pressable>
  )
}
export function Title({
  text,
  reset,
  children,
}: {
  text: string
  reset?: () => void
  children?: React.ReactNode
}) {
  const { t, locale } = useLocale()
  return (
    <View style={s.spread}>
      <Text accessibilityLanguage={locale} style={[s.h, { flexShrink: 1 }]}>
        {t(text)}
      </Text>
      {children ?? (
        <Button
          variant='icon'
          label='Reset'
          icon={RotateCcw}
          onPress={() => reset?.()}
        />
      )}
    </View>
  )
}
export function Range({
  label,
  value,
  min = 0,
  max = 1,
  unit = '%',
  factor = 100,
  update,
  end,
}: {
  label: string
  value: number
  min?: number
  max?: number
  unit?: string
  factor?: number
  update: (v: number) => void
  end: (v: number) => void
}) {
  const { t, locale } = useLocale()
  const title = t(label)
  return (
    <View style={[s.row, { gap: 4 }]}>
      <Text
        accessibilityLanguage={locale}
        style={[s.small, { color: palette.label }]}
      >
        {title}
      </Text>
      <Slider
        accessibilityLanguage={locale}
        accessibilityLabel={title}
        style={{ flex: 1, height: 34 }}
        minimumValue={min}
        maximumValue={max}
        value={value}
        minimumTrackTintColor={mint}
        maximumTrackTintColor={palette.track}
        thumbTintColor={mint}
        onValueChange={update}
        onSlidingComplete={end}
      />
      <Text
        style={[
          s.small,
          {
            minWidth: 40,
            textAlign: 'right',
            fontVariant: ['tabular-nums'],
            color: palette.value,
          },
        ]}
      >
        {factor === 2
          ? (value * factor)
              .toFixed(1)
              .replace('.', locale === 'es' ? ',' : '.')
          : Math.round(value * factor)}
        {unit}
      </Text>
    </View>
  )
}
export function Logo() {
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Svg width={27} height={29} viewBox='0 0 28 30'>
        <Path
          fill={mint}
          d='M0 20 9 2h6L5 22zm7 4L18 2h7L12 28H6zm9 4L27 6v12l-5 10z'
        />
      </Svg>
      <Text
        style={{
          color: palette.white,
          fontSize: 21,
          letterSpacing: -1.1,
          fontWeight: '800',
        }}
      >
        Inkform
      </Text>
    </View>
  )
}
export function Orb({
  light,
  size,
  angle,
  move,
  end,
}: {
  light: Light
  size: number
  angle?: boolean
  move: (x: number, y: number) => void
  end: () => void
}) {
  const { t, locale } = useLocale()
  const set = (e: GestureResponderEvent) => {
    let x = (e.nativeEvent.locationX / size - 0.5) * 2.3,
      y = (e.nativeEvent.locationY / size - 0.5) * 2.3
    const k = Math.max(1, Math.hypot(x, y))
    move(clamp(x / k, -1, 1), clamp(y / k, -1, 1))
  }
  const { x, y } = light
  const color =
    '#' +
    light.color
      .map((c) =>
        Math.round(c * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  return (
    <View
      accessibilityLanguage={locale}
      accessibilityLabel={t(angle ? 'Light angle' : 'Light direction')}
      style={{ width: size, height: size }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={set}
      onResponderMove={set}
      onResponderRelease={end}
      onResponderTerminate={end}
    >
      <Svg
        pointerEvents='none'
        width={size}
        height={size}
        viewBox='0 0 120 120'
      >
        <Defs>
          <RadialGradient
            id='sphere'
            cx={60 + x * 38}
            cy={60 + y * 38}
            rx='78'
            ry='78'
            gradientUnits='userSpaceOnUse'
          >
            <Stop offset='0' stopColor={palette.white} />
            <Stop offset='0.22' stopColor={color} />
            <Stop offset={0.56} stopColor={color} stopOpacity={0.62} />
            <Stop offset={0.86} stopColor={palette.sphere} />
            <Stop offset='1' stopColor={palette.shadow} />
          </RadialGradient>
        </Defs>
        <Circle
          cx='60'
          cy='60'
          r='56'
          stroke={palette.orbit}
          strokeDasharray='2 5'
          fill='none'
        />
        <Circle cx='60' cy='60' r='47' fill={palette.sphereBase} />
        {!angle ? (
          <Circle cx='60' cy='60' r='47' fill='url(#sphere)' />
        ) : (
          <>
            <Circle cx='60' cy='60' r='47' fill='url(#sphere)' opacity={0.64} />
            {[15, 30, 47].map((r) => (
              <React.Fragment key={r}>
                <Ellipse
                  cx='60'
                  cy='60'
                  rx={r}
                  ry='47'
                  stroke={palette.globe}
                  fill='none'
                />
                <Ellipse
                  cx='60'
                  cy='60'
                  rx='47'
                  ry={r}
                  stroke={palette.globe}
                  fill='none'
                />
              </React.Fragment>
            ))}
            <Line
              x1='60'
              y1='60'
              x2={60 + 50 * x}
              y2={60 + 50 * y}
              stroke={mint}
              strokeWidth={2}
            />
          </>
        )}
        <Circle
          cx={60 + 50 * x}
          cy={60 + 50 * y}
          r='7.5'
          fill={mint}
          stroke={palette.handle}
          strokeWidth='2.5'
        />
        <Circle cx={60 + 50 * x} cy={60 + 50 * y} r='2' fill={palette.shadow} />
      </Svg>
    </View>
  )
}
