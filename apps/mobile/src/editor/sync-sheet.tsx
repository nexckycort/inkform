import { decodeStudio, type Studio } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useState, useEffect, useRef, useCallback } from 'react'
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Modal,
  NativeModules,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, s, Title, mint } from '../components/ui'
import { Alert, Text, TextInput, useLocale } from '../locale'
import { keepCanvas, restoreIncoming } from './studio-menu'
import {
  receiveRevision,
  revisions,
  validPassphrase,
  createAutoSync,
} from './sync'

const folder: {
  choose: () => Promise<boolean>
  linked: () => Promise<boolean>
  disconnect: () => Promise<void>
  list: () => Promise<unknown>
  push: (name: string) => Promise<void>
  pull: (name: string) => Promise<void>
} = NativeModules.InkSync

async function upload(data: Studio, passphrase?: string) {
  const { name } = await run('pack', { data, passphrase })
  await folder.push(name)
}

async function decrypt(passphrase: string) {
  try {
    const manifest = await run('inspect', { passphrase })
    decodeStudio(manifest)
    return await run('unpack', { manifest, passphrase })
  } finally {
    await run('discard')
  }
}

const status = {
  off: '',
  waiting: 'Automatic sync is on. Waiting for edits to settle.',
  saving: 'Saving encrypted revision…',
  saved: 'Automatic sync is on. Last revision saved.',
  failed: 'Automatic sync stopped. Check folder access and start again.',
}

export function useAutoSync(project: Studio) {
  const [state, setState] = useState<keyof typeof status>('off')
  const [sync] = useState(() => createAutoSync(upload, setState))
  useEffect(() => () => sync.stop(), [sync])
  useEffect(() => sync.schedule(project), [sync, project])
  useEffect(() => {
    if (state === 'failed') Alert.alert('Sync folder', status.failed)
  }, [state])
  return { state, start: sync.start, stop: sync.stop }
}

type Props = {
  autoSync: ReturnType<typeof useAutoSync>
  project: Studio
  load: (project: Studio) => void
  close: () => void
}
export function SyncSheet({ project, load, close, autoSync }: Props) {
  const { locale, t } = useLocale()
  const [linked, link] = useState(false)
  const [items, set] = useState<ReturnType<typeof revisions>>([])
  const [working, mark] = useState(false)
  const [passphrase, enter] = useState('')
  const [confirmation, confirm] = useState('')
  const automatic = autoSync.state !== 'off' && autoSync.state !== 'failed'
  const busy = working || autoSync.state === 'saving'
  const canRead = validPassphrase(passphrase)
  const canWrite = canRead && passphrase === confirmation
  const field = {
    style: s.field,
    secureTextEntry: true,
    autoCorrect: false,
    maxLength: 256,
    editable: !busy,
    placeholderTextColor: palette.faded,
  }
  const lock = useRef(false)
  const task = useCallback(async (action: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    mark(true)
    try {
      await action()
    } catch (e) {
      Alert.alert(
        'Sync folder',
        e instanceof Error ? e.message : 'Could not access the folder.'
      )
    } finally {
      lock.current = false
      mark(false)
    }
  }, [])
  const refresh = useCallback(async () => {
    const active = await folder.linked()
    link(active)
    set(active ? revisions(await folder.list()) : [])
  }, [])
  useEffect(() => {
    if (autoSync.state !== 'saving') void task(refresh)
  }, [task, refresh, autoSync.state])
  function start() {
    Alert.alert(
      'Start automatic sync',
      'Save this canvas and its full history to the linked folder after 30 seconds without edits. Sync ends when you switch projects or restart the app.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => {
            autoSync.start(project, passphrase)
            enter('')
            confirm('')
          },
        },
      ]
    )
  }
  function push() {
    Alert.alert(
      passphrase ? 'Save encrypted revision' : 'Save unencrypted revision',
      'The project includes every image and undo step. Only share it with people you trust.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () =>
            void task(async () => {
              await upload(project, passphrase || undefined)
              await refresh()
            }),
        },
      ]
    )
  }
  function pull(name?: string) {
    void task(async () => {
      if (!name) {
        if (!(await NativeModules.InkDocuments.open())) return
        const next = await decrypt(passphrase)
        await keepCanvas(project, t('Recovered canvas'))
        load(next)
      } else
        await receiveRevision(name, {
          pull: (key) => folder.pull(key),
          restore: passphrase ? () => decrypt(passphrase) : restoreIncoming,
          preserve: () => keepCanvas(project, t('Recovered canvas')),
          load,
        })
      close()
    })
  }
  return (
    <Modal
      visible
      onRequestClose={() => {
        if (!working) close()
      }}
    >
      <SafeAreaView
        style={[s.fill, { backgroundColor: palette.bg, padding: 18, gap: 14 }]}
      >
        <Title text='Sync folder'>
          <Button
            label='Close'
            disabled={working}
            icon={X}
            variant='icon'
            onPress={close}
          />
        </Title>
        <KeyboardAvoidingView
          style={s.fill}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <FlatList
            keyboardShouldPersistTaps='handled'
            data={items}
            keyExtractor={(item) => item.name}
            ListHeaderComponent={
              <View style={{ gap: 10, paddingBottom: 14 }}>
                <Text style={s.small}>
                  Use 12 or more characters. Confirm only when saving. Lost
                  passphrases cannot be recovered.
                </Text>
                <TextInput
                  {...field}
                  autoCapitalize='none'
                  placeholder='Backup passphrase'
                  accessibilityLabel='Backup passphrase'
                  value={passphrase}
                  onChangeText={enter}
                />
                <TextInput
                  {...field}
                  autoCapitalize='none'
                  placeholder='Confirm passphrase'
                  accessibilityLabel='Confirm passphrase'
                  value={confirmation}
                  onChangeText={confirm}
                />
                <Button
                  label='Save encrypted file'
                  disabled={busy || !canWrite}
                  onPress={() =>
                    void task(async () => {
                      const { name } = await run('pack', {
                        data: project,
                        passphrase,
                      })
                      await NativeModules.InkDocuments.save(name)
                    })
                  }
                />
                <Button
                  label='Open encrypted file'
                  disabled={busy || !canRead}
                  onPress={() => pull()}
                />
                <Text style={s.small}>
                  Choose the same cloud folder on both devices. Your file
                  provider handles sync. Each save creates a new revision
                  without client records.
                </Text>
                <View style={s.row}>
                  <Button
                    style={s.fill}
                    label={linked ? 'Disconnect' : 'Choose folder'}
                    disabled={busy}
                    onPress={() =>
                      void task(async () => {
                        autoSync.stop()
                        if (linked) await folder.disconnect()
                        else if (!(await folder.choose())) return
                        await refresh()
                      })
                    }
                  />
                  {linked && (
                    <Button
                      label='Refresh'
                      disabled={busy}
                      onPress={() => void task(refresh)}
                    />
                  )}
                </View>
                {busy && <ActivityIndicator color={mint} />}
                {autoSync.state !== 'off' && (
                  <Text style={s.small}>{status[autoSync.state]}</Text>
                )}
                {automatic && (
                  <Button
                    label='Stop automatic sync'
                    disabled={busy}
                    onPress={autoSync.stop}
                  />
                )}
                {linked && (
                  <>
                    {!automatic && (
                      <Button
                        label='Start automatic sync'
                        disabled={busy || !canWrite}
                        onPress={start}
                      />
                    )}
                    <Button
                      variant='primary'
                      label={
                        passphrase
                          ? 'Save encrypted revision'
                          : 'Save unencrypted revision'
                      }
                      disabled={
                        busy ||
                        ((!!passphrase || !!confirmation) && !canWrite) ||
                        (automatic && !passphrase)
                      }
                      onPress={push}
                    />
                    <Text style={s.small}>
                      Opening keeps any unsaved canvas as a recovery copy.
                    </Text>
                    <Text style={s.small}>
                      Leave the passphrase empty for unencrypted revisions.
                    </Text>
                  </>
                )}
              </View>
            }
            ListEmptyComponent={
              linked ? (
                <Text style={s.small}>No revisions in this folder.</Text>
              ) : undefined
            }
            renderItem={({ item }) => (
              <View
                style={[
                  s.spread,
                  {
                    borderBottomColor: palette.line,
                    borderBottomWidth: 1,
                    paddingVertical: 14,
                  },
                ]}
              >
                <View style={s.fill}>
                  <Text style={s.text}>{item.date.toLocaleString(locale)}</Text>
                  <Text numberOfLines={1} style={s.small}>
                    {item.name}
                  </Text>
                </View>
                <Button
                  label='Open in editor'
                  disabled={busy || (!!passphrase && !canRead)}
                  onPress={() => pull(item.name)}
                />
              </View>
            )}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}
