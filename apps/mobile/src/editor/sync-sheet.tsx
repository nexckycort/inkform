import type { Studio } from '@inkform/core'
import { palette } from '@inkform/theme'
import X from 'lucide-react-native/icons/x'
import { useState, useEffect, useRef, useCallback } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Modal,
  NativeModules,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, s, Title, mint } from '../components/ui'
import { Alert, Text, useLocale } from '../locale'
import { keepCanvas, restoreIncoming } from './studio-menu'
import { receiveRevision, revisions } from './sync'

const folder: {
  choose: () => Promise<boolean>
  linked: () => Promise<boolean>
  disconnect: () => Promise<void>
  list: () => Promise<unknown>
  push: (name: string) => Promise<void>
  pull: (name: string) => Promise<void>
} = NativeModules.InkSync

type Props = {
  project: Studio
  load: (project: Studio) => void
  close: () => void
}
export function SyncSheet({ project, load, close }: Props) {
  const { locale, t } = useLocale()
  const [linked, link] = useState(false)
  const [items, set] = useState<ReturnType<typeof revisions>>([])
  const [busy, mark] = useState(false)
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
    void task(refresh)
  }, [task, refresh])
  function push() {
    Alert.alert(
      'Save a revision',
      'The project includes every image and undo step. Only share it with people you trust.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () =>
            void task(async () => {
              const { name } = await run('pack', { data: project })
              await folder.push(name)
              await refresh()
            }),
        },
      ]
    )
  }
  function pull(name: string) {
    void task(async () => {
      await receiveRevision(name, {
        pull: (key) => folder.pull(key),
        restore: restoreIncoming,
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
        if (!busy) close()
      }}
    >
      <SafeAreaView
        style={[s.fill, { backgroundColor: palette.bg, padding: 18, gap: 14 }]}
      >
        <Title text='Sync folder'>
          <Button
            label='Close'
            disabled={busy}
            icon={X}
            variant='icon'
            onPress={close}
          />
        </Title>
        <Text style={s.small}>
          Choose the same cloud folder on both devices. Your file provider
          handles sync. Each save creates a new revision without client records.
        </Text>
        <View style={s.row}>
          <Button
            style={s.fill}
            label={linked ? 'Disconnect' : 'Choose folder'}
            disabled={busy}
            onPress={() =>
              void task(async () => {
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
        {linked && (
          <>
            <Button
              variant='primary'
              label='Save a revision'
              disabled={busy}
              onPress={push}
            />
            <Text style={s.small}>
              Opening keeps any unsaved canvas as a recovery copy.
            </Text>
            <FlatList
              data={items}
              keyExtractor={(item) => item.name}
              extraData={busy}
              ListEmptyComponent={
                <Text style={s.small}>No revisions in this folder.</Text>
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
                    <Text style={s.text}>
                      {item.date.toLocaleString(locale)}
                    </Text>
                    <Text numberOfLines={1} style={s.small}>
                      {item.name}
                    </Text>
                  </View>
                  <Button
                    label='Open in editor'
                    disabled={busy}
                    onPress={() => pull(item.name)}
                  />
                </View>
              )}
            />
          </>
        )}
      </SafeAreaView>
    </Modal>
  )
}
