import { z } from 'zod'
import { getHotel, getMealPlan, getRoom, nightsBetween } from '@/lib/accommodation'
import { pickLocale } from '@/lib/cms/types'

export const RESERVATION_KINDS = ['stay', 'contact'] as const
export type ReservationKind = (typeof RESERVATION_KINDS)[number]

export const RESERVATION_STATUSES = ['new', 'contacted', 'confirmed', 'cancelled'] as const
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]

export const CONTACT_SUBJECTS = ['booking', 'info', 'other'] as const
export type ContactSubject = (typeof CONTACT_SUBJECTS)[number]

export const RESERVATION_TABLE: Record<ReservationKind, string> = {
  stay: 'accommodation_reservations',
  contact: 'contact_submissions',
}

export type StayReservation = {
  id: string
  hotel_id: string
  hotel_name: string
  room_id: string
  room_name: string
  meal_plan: string
  guests: number
  arrival_date: string
  departure_date: string
  nights: number
  price_per_night: number | null
  total_estimate: number | null
  guest_name: string
  guest_email: string
  guest_phone: string | null
  notes: string
  locale: string | null
  status: ReservationStatus
  created_at: string
  updated_at?: string
}

export type ContactSubmission = {
  id: string
  name: string
  email: string
  phone: string | null
  subject: string | null
  message: string
  locale: string | null
  status: ReservationStatus
  created_at: string
}

export function parseKind(value: string | null): ReservationKind | null {
  return value && (RESERVATION_KINDS as readonly string[]).includes(value)
    ? (value as ReservationKind)
    : null
}

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable()

export const staySchema = z.object({
  hotelId: z.string().min(1),
  roomId: z.string().min(1),
  mealPlan: z.enum(['bb', 'hb', 'fb']),
  guests: z.number().int().min(1).max(20),
  arrival: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departure: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: optionalText(40),
  notes: optionalText(2000),
  locale: z.string().max(8).optional(),
  status: z.enum(RESERVATION_STATUSES).optional(),
  /** Admin override; omitted/null = computed from catalog price. */
  totalEstimate: z.number().min(0).max(1_000_000).optional().nullable(),
})

export type StayInput = z.infer<typeof staySchema>

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: optionalText(40),
  subject: z.enum(CONTACT_SUBJECTS),
  message: z.string().trim().min(1).max(2000),
  locale: z.string().max(8).optional(),
  status: z.enum(RESERVATION_STATUSES).optional(),
})

export type ContactInput = z.infer<typeof contactSchema>

/** Validates a stay against the room catalog and builds the DB row. */
export function buildStayRow(data: StayInput): { row: Record<string, unknown> } | { error: string; status: number } {
  const hotel = getHotel(data.hotelId)
  const room = getRoom(data.hotelId, data.roomId)
  if (!hotel || !room) return { error: 'Unknown room', status: 404 }
  if (data.guests > room.maxGuests) {
    return { error: `Max ${room.maxGuests} guests for this room`, status: 400 }
  }

  const nights = nightsBetween(data.arrival, data.departure)
  if (nights < 1) return { error: 'Departure must be after arrival', status: 400 }

  const meal = getMealPlan(room, data.mealPlan)
  if (!meal) return { error: 'Invalid meal plan', status: 400 }

  const locale = data.locale || 'fr'
  const computed = Math.round(meal.pricePerNight * nights * 100) / 100
  const row: Record<string, unknown> = {
    hotel_id: hotel.id,
    hotel_name: pickLocale(hotel.name, locale),
    room_id: room.id,
    room_name: pickLocale(room.name, locale),
    meal_plan: meal.id,
    guests: data.guests,
    arrival_date: data.arrival,
    departure_date: data.departure,
    nights,
    price_per_night: meal.pricePerNight,
    total_estimate: data.totalEstimate ?? computed,
    guest_name: data.name,
    guest_email: data.email.toLowerCase(),
    guest_phone: data.phone || null,
    notes: data.notes || '',
    locale,
  }
  if (data.status) row.status = data.status
  return { row }
}

export function buildContactRow(data: ContactInput): Record<string, unknown> {
  const row: Record<string, unknown> = {
    name: data.name,
    email: data.email.toLowerCase(),
    phone: data.phone || null,
    subject: data.subject,
    message: data.message,
    locale: data.locale || 'en',
  }
  if (data.status) row.status = data.status
  return row
}

export function isTableMissing(error: { code?: string; message?: string } | null) {
  if (!error) return false
  const msg = (error.message || '').toLowerCase()
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  )
}
