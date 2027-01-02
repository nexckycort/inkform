import { useEffect, useState } from 'react'
import { NativeModules, ScrollView, View } from 'react-native'
import { Button, s } from '../components/ui'
import { reportError } from '../diagnostics/report-error'
import { Alert, Text, TextInput, useLocale } from '../locale'
import { type Printer, printer, readPrinters } from './calibration'

export function PrinterProfiles({
  current,
  select,
}: {
  current?: Printer
  select: (value?: Printer) => void
}) {
  const { t, locale } = useLocale()
  const [items, setItems] = useState<Printer[]>([])
  const [editing, edit] = useState(false)
  const [name, setName] = useState('')
  const [reading, setReading] = useState('')
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const saved = readPrinters(await NativeModules.InkOutput.printers())
        if (active) setItems(saved)
      } catch (e) {
        reportError('printer-profiles', e)
        if (active) setFailed(true)
      } finally {
        if (active) setBusy(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [])
  async function save(next: Printer[], choice?: Printer) {
    setBusy(true)
    try {
      await NativeModules.InkOutput.savePrinters(JSON.stringify(next))
      setItems(next)
      select(choice)
      edit(false)
    } catch (e) {
      reportError('printer-profiles', e)
      Alert.alert('Printer calibration', 'Could not save printer profiles.')
    } finally {
      setBusy(false)
    }
  }
  const entry = printer(name, reading)
  const duplicate = items.some(
    (item) => item.name === entry?.name && item.name !== current?.name
  )
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.text}>Printer calibration</Text>
      {failed ? (
        <Text style={s.small}>Could not load printer profiles.</Text>
      ) : null}
      <ScrollView
        horizontal
        contentContainerStyle={s.row}
        keyboardShouldPersistTaps='handled'
      >
        <Button
          label='No correction'
          active={!current}
          disabled={busy}
          onPress={() => {
            select()
            edit(false)
          }}
        />
        {items.map((item) => (
          <Button
            key={item.name}
            label={
              item.name + ' · ' + item.measured.toLocaleString(locale) + ' mm'
            }
            active={current?.name === item.name}
            disabled={busy}
            onPress={() => {
              select(item)
              edit(false)
            }}
          />
        ))}
        <Button
          label={current ? 'Edit printer' : 'Add printer'}
          disabled={busy || failed}
          onPress={() => {
            setName(current?.name ?? '')
            setReading(current ? current.measured.toLocaleString(locale) : '')
            edit(true)
          }}
        />
      </ScrollView>
      {current ? (
        <Text style={s.small}>
          {t('PDF correction')} ·{' '}
          {(5000 / current.measured).toLocaleString(locale, {
            maximumFractionDigits: 2,
          })}
          % · {current.name}
        </Text>
      ) : null}
      {editing ? (
        <>
          <Text style={s.small}>
            Measure the 50 mm guide at 100% scale. Enter 40–60 mm. Use the same
            printer and settings for the corrected PDF.
          </Text>
          <TextInput
            style={s.field}
            value={name}
            maxLength={48}
            placeholder='Printer name'
            accessibilityLabel='Printer name'
            onChangeText={setName}
          />
          <TextInput
            style={s.field}
            value={reading}
            maxLength={5}
            keyboardType='decimal-pad'
            placeholder='Measured length (mm)'
            accessibilityLabel='Measured length (mm)'
            onChangeText={setReading}
          />
          {duplicate ? (
            <Text style={s.small}>Choose a unique printer name.</Text>
          ) : null}
          <View style={s.row}>
            <Button
              label='Cancel'
              disabled={busy}
              onPress={() => edit(false)}
            />
            {current ? (
              <Button
                label='Delete'
                disabled={busy}
                onPress={() =>
                  void save(items.filter((p) => p.name !== current.name))
                }
              />
            ) : null}
            <Button
              label='Save'
              disabled={busy || !entry || duplicate}
              onPress={() => {
                if (entry)
                  void save(
                    [...items.filter((p) => p.name !== current?.name), entry],
                    entry
                  )
              }}
            />
          </View>
        </>
      ) : null}
    </View>
  )
}
