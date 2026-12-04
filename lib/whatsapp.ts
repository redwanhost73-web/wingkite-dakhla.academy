/** School WhatsApp — digits only for wa.me / API links. */
export const WHATSAPP_DIGITS = '212766910203'
export const WHATSAPP_TEL = `+${WHATSAPP_DIGITS}`
export const WHATSAPP_DISPLAY = '+212 766-910203'

export function buildWhatsAppUrl(text: string) {
  return `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(text)}`
}

/**
 * Opens WhatsApp with a prefilled message (client-only).
 * Uses same-tab navigation — mobile browsers block window.open() after async fetch.
 */
export function openWhatsApp(text: string) {
  if (typeof window === 'undefined') return
  window.location.assign(buildWhatsAppUrl(text))
}

export function formatContactWhatsAppMessage(data: {
  name: string
  email: string
  phone?: string | null
  subject: string
  message: string
}) {
  const subjectLabel =
    data.subject === 'booking'
      ? 'Booking request'
      : data.subject === 'info'
        ? 'General inquiry'
        : 'Other request'

  return [
    `*New contact — ${subjectLabel}*`,
    '',
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    data.phone?.trim() ? `Phone: ${data.phone.trim()}` : null,
    '',
    data.message.trim(),
  ]
    .filter((line) => line !== null)
    .join('\n')
}

export function formatStayWhatsAppMessage(data: {
  hotelName: string
  roomName: string
  arrival: string
  departure: string
  nights: number
  guests: number
  mealPlan: string
  estimate: string
  name: string
  email: string
  phone?: string | null
  notes?: string | null
}) {
  return [
    '*New stay request*',
    '',
    `Hotel: ${data.hotelName}`,
    `Room: ${data.roomName}`,
    `Dates: ${data.arrival} → ${data.departure} (${data.nights} nights)`,
    `Guests: ${data.guests}`,
    `Meal plan: ${data.mealPlan}`,
    `Estimate: ${data.estimate}`,
    '',
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    data.phone?.trim() ? `Phone: ${data.phone.trim()}` : null,
    data.notes?.trim() ? `Notes: ${data.notes.trim()}` : null,
  ]
    .filter((line) => line !== null)
    .join('\n')
}
