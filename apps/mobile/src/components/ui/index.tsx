import { palette } from '@inkform/theme'
import Slider from '@react-native-community/slider'
import type { LucideIcon } from 'lucide-react-native'
import RotateCcw from 'lucide-react-native/icons/rotate-ccw'
import React from 'react'
import {
  Image,
  View,
  Text,
  StyleSheet,
  Pressable,
  StyleProp,
  ViewStyle,
} from 'react-native'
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
  text,
  update,
  end,
}: {
  label: string
  value: number
  min?: number
  max?: number
  unit?: string
  factor?: number
  text?: string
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
            minWidth: text === undefined ? 40 : 52,
            textAlign: 'right',
            fontVariant: ['tabular-nums'],
            color: palette.value,
          },
        ]}
      >
        {text !== undefined
          ? t(text)
          : factor === 2
            ? (value * factor)
                .toFixed(1)
                .replace('.', locale === 'es' ? ',' : '.')
            : Math.round(value * factor)}
        {text === undefined && unit}
      </Text>
    </View>
  )
}
export function Logo() {
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Image
        source={require('../../../assets/emblem.png')}
        style={{ width: 34, height: 34, borderRadius: 10 }}
      />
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
