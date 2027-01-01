import { createLocaleStore, layerName } from '@inkform/i18n'
import { type ComponentProps, useSyncExternalStore } from 'react'
import {
  Alert as NativeAlert,
  Pressable as NativePressable,
  Text as NativeText,
  TextInput as NativeInput,
} from 'react-native'
import { run } from '../modules/inkform-engine/src'

function deviceLanguage() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale
  } catch {
    return undefined
  }
}

const store = createLocaleStore(
  deviceLanguage(),
  (language) => run('language', { language }),
  () => Alert.alert('Inkform', 'Could not save the language preference.')
)

export const { setLocale, restore: restoreLocale } = store
export function useLocale() {
  return useSyncExternalStore(store.subscribe, store.read)
}

export function LayerName({
  children,
  ...props
}: ComponentProps<typeof NativeText> & { children: string }) {
  const { locale } = useLocale()
  return (
    <NativeText accessibilityLanguage={locale} {...props}>
      {layerName(locale, children)}
    </NativeText>
  )
}

export function Text({
  children,
  accessibilityLabel,
  ...props
}: ComponentProps<typeof NativeText>) {
  const { t, locale } = useLocale()
  const content =
    typeof children === 'string'
      ? t(children)
      : Array.isArray(children) && locale !== 'en'
        ? children.map((part) => (typeof part === 'string' ? t(part) : part))
        : children
  return (
    <NativeText
      accessibilityLanguage={locale}
      {...props}
      accessibilityLabel={accessibilityLabel && t(accessibilityLabel)}
    >
      {content}
    </NativeText>
  )
}

export function Pressable({
  accessibilityLabel,
  ...props
}: ComponentProps<typeof NativePressable>) {
  const { t, locale } = useLocale()
  return (
    <NativePressable
      accessibilityLanguage={locale}
      {...props}
      accessibilityLabel={accessibilityLabel && t(accessibilityLabel)}
    />
  )
}

export function TextInput({
  placeholder,
  accessibilityLabel,
  ...props
}: ComponentProps<typeof NativeInput>) {
  const { t, locale } = useLocale()
  return (
    <NativeInput
      accessibilityLanguage={locale}
      {...props}
      placeholder={placeholder && t(placeholder)}
      accessibilityLabel={accessibilityLabel && t(accessibilityLabel)}
    />
  )
}

export const Alert: Pick<typeof NativeAlert, 'alert'> = {
  alert(title, message, buttons, options) {
    const { t } = store.read()
    NativeAlert.alert(
      title && t(title),
      message && t(message),
      buttons?.map((button) => ({
        ...button,
        text: button.text && t(button.text),
      })),
      options
    )
  },
}
