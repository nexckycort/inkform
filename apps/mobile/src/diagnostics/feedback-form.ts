const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const emailLooksValid = (value: string) =>
  value.trim() === '' || address.test(value.trim())

export function feedbackPayload(form: { message: string; email: string }) {
  const message = form.message.trim()
  const email = form.email.trim()
  if (!message || !emailLooksValid(email)) return undefined
  return email ? { message, email } : { message }
}
