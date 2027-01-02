import { palette } from '@inkform/theme'
import Bug from 'lucide-react-native/icons/bug'
import Lightbulb from 'lucide-react-native/icons/lightbulb'
import { useState } from 'react'
import { Switch, View } from 'react-native'
import { Button, mint, s } from '../components/ui'
import { Alert, Text, useLocale } from '../locale'
import { BugReport, FeatureRequest } from './feedback-sheet'
import { nexo, setErrorReports } from './nexo'

export function HelpGroup() {
  const { t } = useLocale()
  const [sheet, show] = useState<'idea' | 'bug'>()
  const [reports, setReports] = useState(nexo.isErrorReportingEnabled)
  if (!nexo.enabled) return null
  const close = () => show(undefined)
  function change(enabled: boolean) {
    const saved = setErrorReports(enabled)
    setReports(nexo.isErrorReportingEnabled())
    if (saved) return
    Alert.alert(
      'Could not save this preference',
      enabled
        ? 'Error reports are still off.'
        : 'Error reports are off for now. They may turn on again after a restart.'
    )
  }
  return (
    <View style={{ gap: 10, paddingTop: 14 }}>
      <Text style={s.text}>Help and feedback</Text>
      <View style={s.row}>
        <Button
          icon={Lightbulb}
          label='Suggest a feature'
          style={s.fill}
          onPress={() => show('idea')}
        />
        <Button
          icon={Bug}
          label='Report a problem'
          style={s.fill}
          onPress={() => show('bug')}
        />
      </View>
      <View style={s.spread}>
        <Text style={s.small}>Send error reports</Text>
        <Switch
          accessibilityLabel={t('Send error reports')}
          value={reports}
          onValueChange={change}
          trackColor={{ false: palette.track, true: mint }}
        />
      </View>
      <Text style={s.small}>
        If something fails, Inkform sends the technical details so we can fix
        it. Your designs and client records are never included.
      </Text>
      {sheet === 'idea' ? <FeatureRequest close={close} /> : null}
      {sheet === 'bug' ? <BugReport close={close} /> : null}
    </View>
  )
}
