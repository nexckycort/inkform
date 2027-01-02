import {
  decodeStudio,
  emptyDetails,
  upscaleSize,
  type Scene,
  type Studio,
} from '@inkform/core'
import { languageNames } from '@inkform/i18n'
import { palette } from '@inkform/theme'
import Expand from 'lucide-react-native/icons/expand'
import FolderOpen from 'lucide-react-native/icons/folder-open'
import ImagePlus from 'lucide-react-native/icons/image-plus'
import Languages from 'lucide-react-native/icons/languages'
import Layers from 'lucide-react-native/icons/layers'
import Save from 'lucide-react-native/icons/save'
import Type from 'lucide-react-native/icons/type'
import X from 'lucide-react-native/icons/x'
import { useEffect } from 'react'
import {
  BackHandler,
  NativeModules,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, mint, s, Title } from '../components/ui'
import { HelpGroup } from '../diagnostics/help-group'
import { Alert, Pressable, Text, useLocale } from '../locale'

export async function keepCanvas(project: Studio, name: string) {
  const copy = await run('library', {
    action: 'save',
    recover: true,
    data: project,
    details: {
      ...emptyDetails,
      name: name + ' · ' + new Date().toLocaleString(),
    },
  })
  if (copy.action !== 'save')
    throw new Error('Could not save the current design.')
}

export async function openFile() {
  if (!(await NativeModules.InkDocuments.open())) return undefined
  try {
    const manifest = await run('inspect')
    decodeStudio(manifest)
    return await run('unpack', { manifest })
  } finally {
    await run('discard')
  }
}

export async function saveFile(project: Studio) {
  const { name } = await run('pack', { data: project })
  await NativeModules.InkDocuments.save(name)
}

export type StudioAction =
  | 'body'
  | 'exportPsd'
  | 'importPsd'
  | 'library'
  | 'sample'
  | 'gallery'
  | 'add'
  | 'lettering'
  | 'open'
  | 'save'
  | 'upscale'
export function StudioMenu({
  close,
  perform,
  scene,
}: {
  close: () => void
  perform: (action: StudioAction) => void
  scene: Scene
}) {
  const { locale, setLocale, t } = useLocale()
  const insets = useSafeAreaInsets()
  const size = upscaleSize(scene)
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => listener.remove()
  }, [close])
  const rows = [
    ['library', 'Projects & clients', FolderOpen],
    ['gallery', 'New from gallery', ImagePlus],
    ['add', 'Add photo', Layers],
    ['lettering', 'Add lettering', Type],
    [
      'upscale',
      size ? t('Upscale · {size} px', { size }) : 'At maximum resolution',
      Expand,
    ],
    ['open', 'Open project file', FolderOpen],
    ['body', '3D body preview', Layers],
    ['importPsd', 'Import layered PSD', FolderOpen],
    ['exportPsd', 'Export layered PSD', Save],
    ['save', 'Save project file', Save],
    ['sample', 'Sample project', ImagePlus],
  ] as const
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { justifyContent: 'flex-end', backgroundColor: palette.scrim },
      ]}
      accessibilityViewIsModal
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessibilityLabel='Close'
      />
      <View
        style={[
          s.panel,
          {
            maxHeight: '96%',
            backgroundColor: palette.sheet,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <Title text='Studio'>
          <Button label='Close' variant='icon' icon={X} onPress={close} />
        </Title>
        <ScrollView contentContainerStyle={{ gap: 4 }}>
          {rows.map(([action, label, Icon]) => {
            const disabled =
              (scene.layers.length >= 12 &&
                (action === 'lettering' || action === 'add')) ||
              (action === 'upscale' && !size)
            return (
              <Pressable
                key={action}
                accessibilityRole='button'
                accessibilityLabel={label}
                disabled={disabled}
                style={({ pressed }) => [
                  s.row,
                  {
                    borderRadius: 12,
                    minHeight: 46,
                    paddingHorizontal: 14,
                    opacity: disabled ? 0.4 : pressed ? 0.65 : 1,
                    backgroundColor:
                      action === 'library' ? palette.active : palette.button,
                  },
                ]}
                onPress={() => {
                  if (action === 'upscale') {
                    Alert.alert(
                      'Upscale',
                      'Resize and sharpen visible layers into one image. Undo restores the layers.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Upscale', onPress: () => perform(action) },
                      ]
                    )
                  } else if (action === 'exportPsd') {
                    Alert.alert(
                      'Export layered PSD',
                      'Hidden layers are included. Reference layers are excluded.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Continue', onPress: () => perform(action) },
                      ]
                    )
                  } else if (action === 'save') {
                    Alert.alert(
                      'Save project file',
                      'This unencrypted project includes every image and undo step. Only share it with people you trust.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Continue', onPress: () => perform(action) },
                      ]
                    )
                  } else perform(action)
                }}
              >
                <Icon
                  color={action === 'library' ? mint : palette.icon}
                  size={18}
                />
                <Text style={s.text}>{label}</Text>
              </Pressable>
            )
          })}
          <View style={[s.row, { paddingTop: 10 }]}>
            <Languages size={19} color={palette.icon} />
            <Button
              active={locale === 'en'}
              literal
              label={languageNames.en}
              style={s.fill}
              onPress={() => void setLocale('en')}
            />
            <Button
              active={locale === 'es'}
              literal
              label={languageNames.es}
              style={s.fill}
              onPress={() => void setLocale('es')}
            />
          </View>
          <HelpGroup />
        </ScrollView>
      </View>
    </View>
  )
}
