import {
  projectQuote,
  type LibraryItem,
  type ProjectDetails,
} from '@inkform/core'
import { palette } from '@inkform/theme'
import { useState } from 'react'
import {
  Image,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  Text as RawText,
} from 'react-native'
import { Button, s } from '../components/ui'
import { Text, TextInput, Alert, useLocale } from '../locale'

export const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  card: { backgroundColor: palette.bg, borderRadius: 14, padding: 14, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { minHeight: 46 },
  section: { gap: 6 },
  accent: { color: palette.mint, fontWeight: '600' },
  thumbnail: {
    width: 66,
    height: 76,
    backgroundColor: palette.stage,
    borderRadius: 8,
  },
  error: { color: palette.red },
})

export function previewUri(root: string, id: string) {
  return 'file://' + root + '/library/' + id + '/preview.png'
}

function Price({
  details,
  client = false,
}: {
  details: ProjectDetails
  client?: boolean
}) {
  const { t, locale } = useLocale()
  const amount = (value: string) =>
    value.replace(/[.,](?=\d+$)/, locale === 'es' ? ',' : '.')
  if (!details.quote && !details.deposit && (!details.budget || client))
    return null
  let quote
  try {
    quote = projectQuote(details)
  } catch (error) {
    quote = error instanceof Error ? error.message : 'Invalid quote'
  }
  if (typeof quote === 'string')
    return <Text style={styles.error}>{quote}</Text>
  return (
    <View style={styles.card}>
      {!client && details.budget ? (
        <RawText style={s.text}>
          {t('Budget')} · {details.currency} {amount(details.budget)}
        </RawText>
      ) : null}
      {quote.total ? (
        <RawText style={s.text}>
          {t('Quote')} · {amount(quote.total)}
        </RawText>
      ) : null}
      {quote.deposit ? (
        <RawText style={s.text}>
          {t('Deposit')} · {amount(quote.deposit)}
        </RawText>
      ) : null}
      {quote.due ? (
        <RawText style={styles.accent}>
          {t('Balance due')} · {amount(quote.due)}
        </RawText>
      ) : null}
      {!client && quote.over ? (
        <RawText style={styles.error}>
          {t('Over budget by {amount}', { amount: amount(quote.over) })}
        </RawText>
      ) : null}
    </View>
  )
}

export function DetailsForm({
  initial,
  caption,
  save,
}: {
  initial: ProjectDetails
  caption: string
  save: (details: ProjectDetails) => void
}) {
  const [value, set] = useState(initial)
  function field(key: keyof ProjectDetails, label: string, numeric = false) {
    return (
      <View style={styles.section}>
        <Text style={s.text}>{label}</Text>
        <TextInput
          style={s.field}
          accessibilityLabel={label}
          value={value[key]}
          autoCorrect={false}
          autoCapitalize={key === 'currency' ? 'characters' : 'sentences'}
          keyboardType={numeric ? 'decimal-pad' : 'default'}
          maxLength={key === 'notes' ? 2000 : key === 'currency' ? 3 : 120}
          multiline={key === 'notes'}
          onChangeText={(text) => set((old) => ({ ...old, [key]: text }))}
        />
      </View>
    )
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps='handled'
      contentContainerStyle={styles.content}
    >
      <Text style={s.text}>{caption}</Text>
      {field('name', 'Project name')}
      {field('placement', 'Placement and size')}
      {field('flash', 'Flash collection')}
      <Text style={s.small}>
        Leave the collection blank to keep this design out of Flash.
      </Text>
      <Text accessibilityRole='header' style={s.h}>
        Client
      </Text>
      {field('client', 'Client name')}
      {field('contact', 'Phone or email')}
      {field('notes', 'Private notes')}
      {field('appointment', 'Appointment · YYYY-MM-DD HH:mm')}
      <Text style={s.small}>
        Local time, 24-hour clock. This stays in Inkform.
      </Text>
      <Text accessibilityRole='header' style={s.h}>
        Estimate
      </Text>
      {field('currency', 'Currency code')}
      {field('budget', 'Client budget', true)}
      {field('quote', 'Quoted price', true)}
      {field('deposit', 'Deposit paid', true)}
      <Price details={value} />
      <Button
        label='Save project'
        style={styles.action}
        variant='primary'
        onPress={() => save(value)}
      />
    </ScrollView>
  )
}

function Approval({ item }: { item: LibraryItem }) {
  const { t, locale } = useLocale()
  return item.approval ? (
    <RawText style={styles.accent}>
      {t('Approved by {name}', { name: item.approval.signer })} ·{' '}
      {new Date(item.approval.at).toLocaleString(locale)}
    </RawText>
  ) : null
}

type Artwork = { item: LibraryItem; root: string }

export function Presentation({
  root,
  item,
  approve,
}: Artwork & { approve: (signer: string) => void }) {
  const { t } = useLocale()
  const { details: d } = item
  const [signer, setSigner] = useState('')
  const [image, setImage] = useState<'pending' | 'loaded' | 'failed'>('pending')
  const { height } = useWindowDimensions()
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps='handled'
    >
      <Image
        accessible
        accessibilityLabel={d.name}
        source={{ uri: previewUri(root, item.id) }}
        resizeMode='contain'
        style={{ height: Math.max(240, height * 0.52) }}
        onLoad={() => setImage('loaded')}
        onError={() => setImage('failed')}
      />
      {image === 'failed' ? (
        <Text style={styles.error}>
          Preview unavailable. Save a new version to present it.
        </Text>
      ) : null}
      <RawText style={s.h}>
        {d.name} · v{item.revision}
      </RawText>
      {d.placement ? <RawText style={s.text}>{d.placement}</RawText> : null}
      {d.appointment ? (
        <RawText style={s.text}>
          {t('Appointment')} · {d.appointment}
        </RawText>
      ) : null}
      <Price details={d} client />
      {item.approval ? (
        <Approval item={item} />
      ) : (
        <>
          <Text style={s.text}>
            Enter your name to approve this design. Inkform stores your name and
            the time with this version on this device.
          </Text>
          <TextInput
            accessibilityLabel='Name for approval'
            placeholder='Your name'
            placeholderTextColor={palette.faded}
            value={signer}
            onChangeText={setSigner}
            style={s.field}
            maxLength={120}
          />
          <Button
            variant='primary'
            label='Approve design'
            style={styles.action}
            disabled={image !== 'loaded' || !signer.trim()}
            onPress={() =>
              Alert.alert(
                'Approve this version?',
                'This approval stays with the saved design. Changes require a new version.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Approve', onPress: () => approve(signer.trim()) },
                ]
              )
            }
          />
        </>
      )}
    </ScrollView>
  )
}

export function ProjectCard({
  item,
  root,
  children,
}: Artwork & { children: React.ReactNode }) {
  const { t, locale } = useLocale()
  const d = item.details
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Image
          accessible
          accessibilityLabel={d.name}
          source={{ uri: previewUri(root, item.id) }}
          resizeMode='contain'
          style={{ height: 186 }}
        />
        <RawText accessibilityRole='header' style={s.h}>
          {d.name} · v{item.revision}
        </RawText>
        <RawText style={s.small}>
          {new Date(item.created).toLocaleString(locale)}
        </RawText>
        <Approval item={item} />
        {d.flash ? (
          <RawText style={styles.accent}>Flash · {d.flash}</RawText>
        ) : null}
        {d.placement ? <RawText style={s.text}>{d.placement}</RawText> : null}
        {d.client ? <RawText style={s.text}>{d.client}</RawText> : null}
        {d.contact ? (
          <RawText selectable style={s.text}>
            {d.contact}
          </RawText>
        ) : null}
        {d.appointment ? (
          <RawText style={s.text}>
            {t('Appointment')} · {d.appointment}
          </RawText>
        ) : null}
        {d.notes ? (
          <RawText style={s.small}>
            {t('Private notes')} · {d.notes}
          </RawText>
        ) : null}
      </View>
      <Price details={d} />
      {children}
    </ScrollView>
  )
}
