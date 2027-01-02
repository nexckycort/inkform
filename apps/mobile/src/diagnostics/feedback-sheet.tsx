import { palette, spacing } from '@inkform/theme'
import { useBugReport, useFeatureRequest } from '@nexckycort/nexo/react'
import X from 'lucide-react-native/icons/x'
import { useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, s, Title } from '../components/ui'
import { Text, TextInput } from '../locale'
import { emailLooksValid, feedbackPayload } from './feedback-form'

type Sheet = { close: () => void }

export function FeatureRequest({ close }: Sheet) {
  return (
    <Form
      submission={useFeatureRequest()}
      close={close}
      title='Suggest a feature'
      intro='Tell us what you would like to do with Inkform.'
      placeholder='I would like to…'
    />
  )
}

export function BugReport({ close }: Sheet) {
  return (
    <Form
      submission={useBugReport()}
      close={close}
      title='Report a problem'
      intro='Tell us what you were doing and what happened. Your designs are not sent.'
      placeholder='When I export a design…'
    />
  )
}

function Form({
  submission: { send, state },
  close,
  title,
  intro,
  placeholder,
}: Sheet & {
  submission: ReturnType<typeof useFeatureRequest>
  title: string
  intro: string
  placeholder: string
}) {
  const insets = useSafeAreaInsets()
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const payload = feedbackPayload({ message, email })
  const valid = emailLooksValid(email)
  const sending = state === 'sending'
  const done = state === 'sent' || state === 'queued'
  return (
    <Modal transparent animationType='slide' onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
        accessibilityViewIsModal
      >
        <View
          style={[
            s.panel,
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          <Title text={title}>
            <Button label='Close' icon={X} variant='icon' onPress={close} />
          </Title>
          {done ? (
            <View style={styles.content}>
              <Text style={s.text}>
                {state === 'sent'
                  ? 'Thank you. We received your message.'
                  : 'Thank you. It will be sent when you are online.'}
              </Text>
              <Button label='Close' variant='primary' onPress={close} />
            </View>
          ) : (
            <ScrollView
              keyboardShouldPersistTaps='handled'
              contentContainerStyle={styles.content}
            >
              <Text style={s.small}>{intro}</Text>
              <TextInput
                accessibilityLabel='Message'
                placeholder={placeholder}
                placeholderTextColor={palette.faded}
                style={[s.field, styles.message]}
                value={message}
                onChangeText={setMessage}
                editable={!sending}
                multiline
                maxLength={4000}
              />
              <TextInput
                accessibilityLabel='Email (optional)'
                placeholder='Email (optional)'
                placeholderTextColor={palette.faded}
                style={s.field}
                value={email}
                onChangeText={setEmail}
                editable={!sending}
                keyboardType='email-address'
                autoCapitalize='none'
                autoCorrect={false}
                autoComplete='email'
                maxLength={200}
              />
              <Text style={[s.small, !valid && styles.warning]}>
                {valid ? 'We only use it to reply to you.' : 'Check the email.'}
              </Text>
              {state === 'error' ? (
                <Text style={[s.small, styles.warning]}>
                  Could not send the message. Try again.
                </Text>
              ) : null}
              <Button
                label={sending ? 'Sending…' : 'Send'}
                variant='primary'
                disabled={!payload || sending}
                onPress={() => {
                  if (payload) void send(payload)
                }}
              />
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: palette.scrim,
  },
  sheet: {
    maxHeight: '94%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  content: { gap: spacing.md },
  message: { minHeight: 130, textAlignVertical: 'top' },
  warning: { color: palette.red },
})
