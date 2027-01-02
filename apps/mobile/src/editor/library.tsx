import {
  appointmentFile,
  matchesFlash,
  clientHistory,
  decodeStudio,
  emptyDetails,
  latestProjects,
  projectDetails,
  type LibraryItem,
  type ProjectDetails,
  type Studio,
} from '@inkform/core'
import { palette } from '@inkform/theme'
import ArrowLeft from 'lucide-react-native/icons/arrow-left'
import X from 'lucide-react-native/icons/x'
import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text as PlainText,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { run } from '../../modules/inkform-engine/src'
import { Button, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Alert, Pressable, Text, TextInput, useLocale } from '../locale'
import {
  DetailsForm,
  Presentation,
  previewUri,
  ProjectCard,
  styles,
} from './library-details'
import { FlashFilters } from './library-flash'
import { keepCanvas } from './studio-menu'

type Props = {
  project: Studio
  root: string
  load: (project: Studio) => void
  close: () => void
}

type Form = {
  title: 'New project' | 'New version' | 'Edit details' | 'Duplicate'
  initial: ProjectDetails
  caption: string
  source?: string
  parent?: string
}
type Page =
  | Form
  | { title: 'Library' }
  | {
      title: 'Project' | 'Presentation' | 'Versions' | 'Client history'
      id: string
    }

const tabs = ['Projects', 'Flash', 'Appointments'] as const
type Tab = (typeof tabs)[number]

function Catalog({
  items,
  root,
  select,
  children,
  tab,
}: {
  items: readonly LibraryItem[]
  root: string
  select: (entry: LibraryItem) => void
  children?: React.ReactNode
  tab?: Tab
}) {
  const { locale } = useLocale()
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const [filter, setFilter] = useState({ category: '', tag: '' })
  const rows = items.filter(({ details: d }) =>
    tab === 'Flash'
      ? matchesFlash(d, term, filter.category, filter.tag)
      : [
          d.name,
          d.flash,
          d.category,
          d.tags,
          d.placement,
          d.client,
          d.contact,
          d.appointment,
        ].some((v) => v?.toLowerCase().includes(term))
  )
  return (
    <FlatList
      keyboardShouldPersistTaps='handled'
      ListHeaderComponent={
        <View style={{ gap: 14 }}>
          {children}
          <TextInput
            value={query}
            accessibilityLabel='Search projects'
            placeholder={
              tab === 'Flash'
                ? 'Search designs, collections, categories or tags'
                : 'Search designs, clients or collections'
            }
            placeholderTextColor={palette.faded}
            style={s.field}
            autoCorrect={false}
            onChangeText={setQuery}
          />
          {tab === 'Flash' ? (
            <FlashFilters items={items} filter={filter} set={setFilter} />
          ) : null}
        </View>
      }
      contentContainerStyle={styles.content}
      data={rows}
      initialNumToRender={8}
      keyExtractor={(entry) => entry.id}
      ListEmptyComponent={
        <Text style={s.text}>
          {term || filter.category || filter.tag
            ? 'No matches.'
            : tab === 'Appointments'
              ? 'Save a project with a date and time to see it here.'
              : tab === 'Flash'
                ? 'Add a collection name to a project to list it here.'
                : 'Save the current canvas to start your library.'}
        </Text>
      }
      renderItem={({ item }) => {
        const d = item.details
        return (
          <Pressable
            accessibilityRole='button'
            onPress={() => select(item)}
            style={[styles.card, s.row]}
          >
            <Image
              source={{ uri: previewUri(root, item.id) }}
              resizeMode='contain'
              style={styles.thumbnail}
            />
            <View style={[s.fill, styles.section]}>
              <PlainText style={s.text}>
                {d.name} · v{item.revision}
              </PlainText>
              {tab === 'Flash' ? (
                <PlainText style={styles.accent}>
                  {[d.flash, d.category, d.tags].filter(Boolean).join(' · ')}
                </PlainText>
              ) : (
                <>
                  {d.client ? (
                    <PlainText style={s.text}>{d.client}</PlainText>
                  ) : null}
                  {d.appointment ? (
                    <PlainText style={styles.accent}>{d.appointment}</PlainText>
                  ) : null}
                  {item.approval ? (
                    <Text style={styles.accent}>Approved</Text>
                  ) : null}
                </>
              )}
              <PlainText style={s.small}>
                {new Date(item.created).toLocaleString(locale)}
              </PlainText>
            </View>
          </Pressable>
        )
      }}
    />
  )
}

async function read(id: string) {
  const result = await run('library', { action: 'open', id })
  if (result.action !== 'open' || result.item.id !== id)
    throw new Error('Could not open this version.')
  return decodeStudio(result.data)
}

export function Library({ project, root, load, close }: Props) {
  const { t } = useLocale()
  const insets = useSafeAreaInsets()
  const [pages, setPages] = useState<Page[]>([{ title: 'Library' }])
  const [tab, setTab] = useState<Tab>('Projects')
  const [items, setItems] = useState<readonly LibraryItem[]>([])
  const [skipped, setSkipped] = useState(0)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const locked = useRef(false)
  const page = pages[pages.length - 1]!
  const selected =
    'id' in page ? items.find((it) => it.id === page.id) : undefined
  const go = (next: Page) => setPages((old) => [...old, next])
  const leave = () => setPages((old) => old.slice(0, -1))
  function back() {
    if (busy) return
    if (pages.length === 1) return close()
    if ('initial' in page) {
      Alert.alert(
        'Discard changes?',
        'The project details on this form will be lost.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: leave },
        ]
      )
    } else leave()
  }
  useEffect(() => {
    let active = true
    void run('library', { action: 'list' })
      .then((result) => {
        if (!active) return
        if (result.action !== 'list')
          throw new Error('Could not list projects.')
        setItems(result.items)
        setSkipped(result.skipped)
      })
      .catch((e) => {
        reportError('library-list', e)
        if (active)
          setError(
            'Could not read the library. Close and reopen it to try again.'
          )
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function task(work: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    try {
      await work()
    } catch (e) {
      reportError('library', e)
      Alert.alert(
        'Library',
        e instanceof Error ? e.message : 'Could not complete this action.'
      )
    } finally {
      setBusy(false)
      locked.current = false
    }
  }

  function save(form: Form, value: ProjectDetails) {
    void task(async () => {
      const details = projectDetails(value)
      const data = form.source ? await read(form.source) : project
      const result = await run('library', {
        action: 'save',
        details,
        data,
        parent: form.parent,
      })
      if (result.action !== 'save')
        throw new Error('Could not save this version.')
      setItems((old) => [result.item, ...old])
      setTab('Projects')
      setPages([{ title: 'Library' }, { title: 'Project', id: result.item.id }])
    })
  }

  function open(id: string) {
    void task(async () => {
      const next = await read(id)
      await keepCanvas(project, t('Recovered canvas'))
      load(next)
      close()
    })
  }

  function remove(entry: LibraryItem) {
    Alert.alert(
      'Delete this version?',
      'This removes the saved design, its client details and any approval for this version. Other versions and the working canvas stay intact.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            void task(async () => {
              const result = await run('library', {
                action: 'delete',
                id: entry.id,
              })
              if (result.action !== 'delete')
                throw new Error('Could not delete this version.')
              setItems((old) => old.filter((it) => it.id !== entry.id))
              setPages([{ title: 'Library' }])
            }),
        },
      ]
    )
  }

  function exportAppointment(entry: LibraryItem) {
    void task(async () => {
      const url = appointmentFile(entry, new Date())
      const { default: Share } = await import('react-native-share')
      const filename = 'Inkform-' + entry.id
      await Share.open({
        url,
        filename: Platform.OS === 'ios' ? filename + '.ics' : filename,
        type: 'text/calendar',
        useInternalStorage: true,
        failOnCancel: false,
        title: t('Export calendar event'),
      })
    })
  }

  function approve(id: string, signer: string) {
    void task(async () => {
      const result = await run('library', { action: 'approve', id, signer })
      if (result.action !== 'approve')
        throw new Error('Could not record approval.')
      setItems((old) => old.map((it) => (it.id === id ? result.item : it)))
    })
  }

  function content() {
    if (error) return <Text style={styles.error}>{error}</Text>
    if ('initial' in page)
      return (
        <DetailsForm
          initial={page.initial}
          caption={page.caption}
          save={(value) => save(page, value)}
        />
      )
    const catalog = {
      root,
      select: (it: LibraryItem) => go({ title: 'Project', id: it.id }),
    }
    if (!selected) {
      const projects = latestProjects(items)
      const rows =
        tab === 'Flash'
          ? projects.filter((it) => it.details.flash)
          : tab === 'Appointments'
            ? projects
                .filter((it) => it.details.appointment)
                .sort((a, b) =>
                  a.details.appointment.localeCompare(b.details.appointment)
                )
            : projects
      if (busy) return null
      return (
        <Catalog key={tab} {...catalog} items={rows} tab={tab}>
          <Button
            label='Save current canvas'
            variant='primary'
            style={styles.action}
            onPress={() =>
              go({
                title: 'New project',
                initial: emptyDetails,
                caption:
                  'Save the current design and its history on this device.',
              })
            }
          />
          <View style={styles.wrap}>
            {tabs.map((label) => (
              <Button
                key={label}
                label={label}
                active={tab === label}
                onPress={() => setTab(label)}
              />
            ))}
          </View>
          {skipped > 0 ? (
            <Text style={styles.error}>
              {t(
                skipped === 1
                  ? 'One unavailable record preserved.'
                  : '{count} unavailable records preserved.',
                { count: skipped }
              )}
            </Text>
          ) : null}
        </Catalog>
      )
    }

    const { id, details: d } = selected
    if (page.title === 'Presentation')
      return (
        <Presentation
          root={root}
          item={selected}
          approve={(signer) => approve(id, signer)}
        />
      )
    if (page.title === 'Client history')
      return <Catalog {...catalog} items={clientHistory(items, d)} />
    if (page.title === 'Versions')
      return (
        <Catalog
          {...catalog}
          items={items
            .filter((v) => v.series === selected.series)
            .sort((a, b) => b.revision - a.revision)}
        />
      )
    return (
      <ProjectCard root={root} item={selected}>
        <Button
          label='Open in editor'
          variant='primary'
          style={styles.action}
          onPress={() => open(id)}
        />
        <Text style={s.small}>
          Opening keeps any unsaved canvas as a recovery copy.
        </Text>
        {d.appointment ? (
          <View style={styles.section}>
            <Button
              label='Export calendar event'
              onPress={() => exportAppointment(selected)}
            />
            <Text style={s.small}>
              Share a one-hour Inkform event in local time without client or
              design details.
            </Text>
          </View>
        ) : null}
        <View style={styles.wrap}>
          <Button
            label='Present to client'
            onPress={() => go({ title: 'Presentation', id })}
          />
          <Button
            label='Versions'
            onPress={() => go({ title: 'Versions', id })}
          />
          {d.client || d.contact ? (
            <Button
              label='Client history'
              onPress={() => go({ title: 'Client history', id })}
            />
          ) : null}
        </View>
        <Button
          label='Save canvas as new version'
          style={styles.action}
          onPress={() =>
            go({
              title: 'New version',
              initial: d,
              parent: id,
              caption:
                'Use the current editor canvas with these project details. Previous versions keep their own approvals.',
            })
          }
        />
        <View style={styles.wrap}>
          <Button
            label='Edit details'
            onPress={() =>
              go({
                title: 'Edit details',
                initial: d,
                parent: id,
                source: id,
                caption:
                  'Save updated details with this saved artwork as a new version.',
              })
            }
          />
          <Button
            label='Duplicate'
            onPress={() =>
              go({
                title: 'Duplicate',
                source: id,
                initial: {
                  ...emptyDetails,
                  name: d.name.slice(0, 112) + ' · ' + t('Copy'),
                  currency: d.currency,
                  placement: d.placement,
                },
                caption:
                  'Create a separate project with this artwork and history. Client information and approvals stay with the original.',
              })
            }
          />
          <Button label='Delete version' onPress={() => remove(selected)} />
        </View>
      </ProjectCard>
    )
  }

  return (
    <Modal visible animationType='slide' onRequestClose={back}>
      <KeyboardAvoidingView
        accessibilityViewIsModal
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          s.panel,
          s.fill,
          {
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 12),
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
          },
        ]}
      >
        <View style={s.row}>
          <Button
            variant='icon'
            icon={pages.length === 1 ? X : ArrowLeft}
            label={pages.length === 1 ? 'Close library' : 'Go back'}
            onPress={back}
            disabled={busy}
          />
          <Text accessibilityRole='header' style={s.h}>
            {page.title}
          </Text>
        </View>
        <View
          key={page.title}
          style={s.fill}
          accessibilityElementsHidden={busy}
          importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}
        >
          {content()}
        </View>
        {busy ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              s.center,
              { backgroundColor: palette.scrim },
            ]}
          >
            <ActivityIndicator
              accessibilityLabel={t('Updating library')}
              color={palette.mint}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  )
}
