'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { BedDouble, Mail, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { AdminPageHeader } from '@/components/admin/admin-ui'
import { AdminDrawer } from '@/components/admin/admin-drawer'
import { ConfirmDialog } from '@/components/admin/confirm-dialog'
import { refreshNotificationsEvent } from '@/components/admin/notification-center'
import { FormField, SelectField, TextField, formControlClassName } from '@/components/ui/form-field'
import { PhoneInput } from '@/components/ui/phone-input'
import { HOTELS, getMealPlan, getRoom, nightsBetween } from '@/lib/accommodation'
import { pickLocale } from '@/lib/cms/types'
import {
  CONTACT_SUBJECTS,
  RESERVATION_STATUSES,
  type ContactSubmission,
  type ReservationKind,
  type ReservationStatus,
  type StayReservation,
} from '@/lib/admin/reservations'
import { cn } from '@/lib/utils'

const STATUS_STYLE: Record<ReservationStatus, string> = {
  new: 'bg-amber-50 text-amber-800',
  contacted: 'bg-sky-50 text-sky-800',
  confirmed: 'bg-emerald-50 text-emerald-800',
  cancelled: 'bg-red-50 text-red-700',
}

const MEAL_LABEL: Record<string, string> = {
  bb: 'Bed & Breakfast',
  hb: 'Half Board',
  fb: 'Full Board',
}

const SUBJECT_LABEL: Record<string, string> = {
  booking: 'Booking request',
  info: 'General inquiry',
  other: 'Other',
}

const LOCALES = ['fr', 'en', 'es', 'ar'] as const

type StayForm = {
  hotelId: string
  roomId: string
  mealPlan: string
  guests: string
  arrival: string
  departure: string
  name: string
  email: string
  phone: string
  notes: string
  locale: string
  status: ReservationStatus
  totalEstimate: string
}

type ContactForm = {
  name: string
  email: string
  phone: string
  subject: string
  message: string
  locale: string
  status: ReservationStatus
}

function computeEstimate(f: Pick<StayForm, 'hotelId' | 'roomId' | 'mealPlan' | 'arrival' | 'departure'>) {
  const room = getRoom(f.hotelId, f.roomId)
  const meal = room ? getMealPlan(room, f.mealPlan) : undefined
  const nights = f.arrival && f.departure ? nightsBetween(f.arrival, f.departure) : 0
  if (!meal || nights < 1) return null
  return { nights, total: Math.round(meal.pricePerNight * nights * 100) / 100 }
}

function emptyStay(): StayForm {
  const hotel = HOTELS[0]
  const room = hotel?.rooms[0]
  return {
    hotelId: hotel?.id ?? '',
    roomId: room?.id ?? '',
    mealPlan: room?.mealPlans[0]?.id ?? 'bb',
    guests: '1',
    arrival: '',
    departure: '',
    name: '',
    email: '',
    phone: '',
    notes: '',
    locale: 'fr',
    status: 'new',
    totalEstimate: '',
  }
}

function stayToForm(r: StayReservation): StayForm {
  const form: StayForm = {
    hotelId: r.hotel_id,
    roomId: r.room_id,
    mealPlan: r.meal_plan,
    guests: String(r.guests),
    arrival: r.arrival_date,
    departure: r.departure_date,
    name: r.guest_name,
    email: r.guest_email,
    phone: r.guest_phone ?? '',
    notes: r.notes ?? '',
    locale: r.locale ?? 'fr',
    status: r.status,
    totalEstimate: '',
  }
  // Only surface a custom total when it differs from the catalog price
  const computed = computeEstimate(form)
  if (r.total_estimate != null && Number(r.total_estimate) !== computed?.total) {
    form.totalEstimate = String(r.total_estimate)
  }
  return form
}

function emptyContact(): ContactForm {
  return { name: '', email: '', phone: '', subject: 'booking', message: '', locale: 'fr', status: 'new' }
}

function contactToForm(r: ContactSubmission): ContactForm {
  return {
    name: r.name,
    email: r.email,
    phone: r.phone ?? '',
    subject: r.subject && (CONTACT_SUBJECTS as readonly string[]).includes(r.subject) ? r.subject : 'other',
    message: r.message,
    locale: r.locale ?? 'fr',
    status: r.status,
  }
}

async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const details = data?.details?.fieldErrors
    const firstField = details ? Object.entries(details).find(([, v]) => Array.isArray(v) && v.length) : null
    const msg = firstField ? `${firstField[0]}: ${(firstField[1] as string[])[0]}` : data?.error
    const err = new Error(msg || `Request failed (${res.status})`) as Error & { setupRequired?: boolean }
    err.setupRequired = Boolean(data?.setupRequired)
    throw err
  }
  return data as T
}

export function ReservationsManager() {
  const [tab, setTab] = useState<ReservationKind>('stay')
  const [stays, setStays] = useState<StayReservation[]>([])
  const [contacts, setContacts] = useState<ContactSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [setupRequired, setSetupRequired] = useState<ReservationKind[]>([])
  const [filter, setFilter] = useState<'all' | ReservationStatus>('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)

  const [stayDrawer, setStayDrawer] = useState<{ id: string | null } | null>(null)
  const [stayForm, setStayForm] = useState<StayForm>(emptyStay)
  const [contactDrawer, setContactDrawer] = useState<{ id: string | null } | null>(null)
  const [contactForm, setContactForm] = useState<ContactForm>(emptyContact)
  const [pendingDelete, setPendingDelete] = useState<{ kind: ReservationKind; id: string; label: string } | null>(
    null,
  )

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    if (t === 'stay' || t === 'contact') setTab(t)
  }, [])

  const switchTab = (next: ReservationKind) => {
    setTab(next)
    const url = new URL(window.location.href)
    url.searchParams.set('tab', next)
    window.history.replaceState(null, '', url)
  }

  const load = useCallback(async () => {
    setLoading(true)
    const missing: ReservationKind[] = []
    const fetchKind = async <T,>(kind: ReservationKind): Promise<T[]> => {
      try {
        const data = await api<{ rows: T[] }>(`/api/admin/reservations?kind=${kind}`)
        return data.rows
      } catch (err) {
        if ((err as { setupRequired?: boolean }).setupRequired) missing.push(kind)
        else toast.error(err instanceof Error ? err.message : 'Failed to load')
        return []
      }
    }
    const [s, c] = await Promise.all([
      fetchKind<StayReservation>('stay'),
      fetchKind<ContactSubmission>('contact'),
    ])
    setStays(s)
    setContacts(c)
    setSetupRequired(missing)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const visibleStays = useMemo(() => {
    const q = search.trim().toLowerCase()
    return stays.filter(
      (r) =>
        (filter === 'all' || r.status === filter) &&
        (!q ||
          [r.guest_name, r.guest_email, r.guest_phone, r.room_name, r.hotel_name, r.notes]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))),
    )
  }, [stays, filter, search])

  const visibleContacts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return contacts.filter(
      (r) =>
        (filter === 'all' || r.status === filter) &&
        (!q ||
          [r.name, r.email, r.phone, r.message, r.subject]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))),
    )
  }, [contacts, filter, search])

  const newCount = (rows: { status: ReservationStatus }[]) => rows.filter((r) => r.status === 'new').length

  const setStatus = async (kind: ReservationKind, id: string, status: ReservationStatus) => {
    try {
      await api(`/api/admin/reservations/${id}?kind=${kind}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      toast.success(`Marked ${status}`)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed')
    }
  }

  const openCreate = () => {
    if (tab === 'stay') {
      setStayForm(emptyStay())
      setStayDrawer({ id: null })
    } else {
      setContactForm(emptyContact())
      setContactDrawer({ id: null })
    }
  }

  const saveStay = async (e: FormEvent) => {
    e.preventDefault()
    if (!stayDrawer) return
    setBusy(true)
    try {
      const payload = {
        hotelId: stayForm.hotelId,
        roomId: stayForm.roomId,
        mealPlan: stayForm.mealPlan,
        guests: Number(stayForm.guests),
        arrival: stayForm.arrival,
        departure: stayForm.departure,
        name: stayForm.name,
        email: stayForm.email,
        phone: stayForm.phone || null,
        notes: stayForm.notes,
        locale: stayForm.locale,
        status: stayForm.status,
        totalEstimate: stayForm.totalEstimate.trim() === '' ? null : Number(stayForm.totalEstimate),
      }
      if (stayDrawer.id) {
        await api(`/api/admin/reservations/${stayDrawer.id}?kind=stay`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        toast.success('Reservation updated')
      } else {
        await api('/api/admin/reservations?kind=stay', { method: 'POST', body: JSON.stringify(payload) })
        toast.success('Reservation created')
        refreshNotificationsEvent()
      }
      setStayDrawer(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const saveContact = async (e: FormEvent) => {
    e.preventDefault()
    if (!contactDrawer) return
    setBusy(true)
    try {
      const payload = { ...contactForm, phone: contactForm.phone || null }
      if (contactDrawer.id) {
        await api(`/api/admin/reservations/${contactDrawer.id}?kind=contact`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        toast.success('Request updated')
      } else {
        await api('/api/admin/reservations?kind=contact', { method: 'POST', body: JSON.stringify(payload) })
        toast.success('Request created')
        refreshNotificationsEvent()
      }
      setContactDrawer(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setBusy(true)
    try {
      await api(`/api/admin/reservations/${pendingDelete.id}?kind=${pendingDelete.kind}`, { method: 'DELETE' })
      toast.success('Deleted')
      setPendingDelete(null)
      refreshNotificationsEvent()
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    } finally {
      setBusy(false)
    }
  }

  const selectedHotel = HOTELS.find((h) => h.id === stayForm.hotelId)
  const selectedRoom = getRoom(stayForm.hotelId, stayForm.roomId)
  const estimate = computeEstimate(stayForm)

  const rowActions = (kind: ReservationKind, id: string, status: ReservationStatus, label: string, onEdit: () => void) => (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Status"
        value={status}
        onChange={(e) => setStatus(kind, id, e.target.value as ReservationStatus)}
        className="h-8 rounded-full border border-[#072A5A]/12 bg-white px-3 text-[0.7rem] font-bold uppercase tracking-wide text-[#072A5A]"
      >
        {RESERVATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={onEdit}
        aria-label="Edit"
        className="inline-flex h-8 w-8 items-center justify-center rounded-full ring-1 ring-[#072A5A]/12 hover:bg-[#F5F7FA]"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setPendingDelete({ kind, id, label })}
        aria-label="Delete"
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-red-600 ring-1 ring-red-200 hover:bg-red-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  )

  const statusPill = (status: ReservationStatus) => (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide',
        STATUS_STYLE[status] ?? 'bg-slate-100 text-slate-700',
      )}
    >
      {status}
    </span>
  )

  const contactLine = (email: string, phone: string | null) => (
    <>
      <a className="font-medium text-[#0046A4] hover:underline" href={`mailto:${email}`}>
        {email}
      </a>
      {phone ? (
        <>
          {' · '}
          <a className="font-medium text-[#0046A4] hover:underline" href={`tel:${phone}`}>
            {phone}
          </a>
        </>
      ) : null}
    </>
  )

  const visible = tab === 'stay' ? visibleStays : visibleContacts

  return (
    <div>
      <Toaster position="top-right" richColors />
      <AdminPageHeader
        title="Reservations"
        description="Stay requests from Hébergement and messages from the Contact page. Create, edit, update status or delete."
        backHref="/admin"
        backLabel="Dashboard"
        actions={
          <>
            <button
              type="button"
              onClick={() => load()}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-[#072A5A]/10 bg-white px-3 text-xs font-bold text-[#072A5A] hover:bg-[#F5F7FA]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0B1F3B] px-3.5 text-xs font-bold text-white hover:bg-[#0046A4]"
            >
              <Plus className="h-3.5 w-3.5" />
              {tab === 'stay' ? 'New stay' : 'New request'}
            </button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            { id: 'stay', label: 'Stays', icon: BedDouble, rows: stays },
            { id: 'contact', label: 'Contact requests', icon: Mail, rows: contacts },
          ] as const
        ).map((t) => {
          const n = newCount(t.rows)
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold',
                tab === t.id ? 'bg-[#0B1F3B] text-white' : 'bg-white text-[#3D4F6F] ring-1 ring-[#072A5A]/10',
              )}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
              <span className="text-xs font-semibold opacity-70">{t.rows.length}</span>
              {n > 0 ? (
                <span className="rounded-full bg-amber-400 px-1.5 text-[0.65rem] font-bold text-[#0B1F3B]">
                  {n} new
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {setupRequired.includes(tab) && (
        <p className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Table missing. Run{' '}
          <code className="rounded bg-white px-1">
            {tab === 'stay' ? 'scripts/008_accommodation_reservations.sql' : 'scripts/002_cms_schema.sql'}
          </code>{' '}
          in Supabase, then refresh.
        </p>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', ...RESERVATION_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            className={cn(
              'rounded-full px-3 py-1.5 text-xs font-bold capitalize',
              filter === s ? 'bg-[#0B1F3B] text-white' : 'bg-white text-[#3D4F6F] ring-1 ring-[#072A5A]/10',
            )}
          >
            {s}
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A8AA3]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, room…"
            className="h-9 w-full rounded-full border border-[#072A5A]/10 bg-white pl-8 pr-3 text-xs text-[#072A5A] outline-none focus:border-[#0046A4]/40"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#072A5A]/8 bg-white">
        {loading ? (
          <p className="px-5 py-10 text-center text-sm text-[#7A8AA3]">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#7A8AA3]">
            {search || filter !== 'all' ? 'No matching entries.' : 'Nothing here yet.'}
          </p>
        ) : tab === 'stay' ? (
          <ul className="divide-y divide-[#072A5A]/6">
            {visibleStays.map((r) => (
              <li key={r.id} className="px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {statusPill(r.status)}
                      <p className="font-heading text-lg font-bold text-[#072A5A]">
                        {r.room_name}
                        <span className="font-semibold text-[#7A8AA3]"> · {r.hotel_name}</span>
                      </p>
                    </div>
                    <p className="mt-1 text-sm text-[#3D4F6F]">
                      {r.arrival_date} → {r.departure_date} · {r.nights} night{r.nights === 1 ? '' : 's'} ·{' '}
                      {r.guests} guest{r.guests === 1 ? '' : 's'} · {MEAL_LABEL[r.meal_plan] || r.meal_plan}
                      {r.total_estimate != null ? ` · ≈ €${Number(r.total_estimate).toFixed(2)}` : ''}
                    </p>
                    <p className="mt-2 text-sm font-semibold text-[#072A5A]">
                      {r.guest_name} {contactLine(r.guest_email, r.guest_phone)}
                    </p>
                    {r.notes ? <p className="mt-2 whitespace-pre-line text-sm text-[#5A6B85]">{r.notes}</p> : null}
                    <p className="mt-2 text-[0.65rem] font-semibold uppercase tracking-wider text-[#7A8AA3]">
                      {new Date(r.created_at).toLocaleString()} · locale {r.locale || '—'}
                    </p>
                  </div>
                  {rowActions('stay', r.id, r.status, `${r.guest_name} — ${r.room_name}`, () => {
                    setStayForm(stayToForm(r))
                    setStayDrawer({ id: r.id })
                  })}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-[#072A5A]/6">
            {visibleContacts.map((r) => (
              <li key={r.id} className="px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {statusPill(r.status)}
                      <p className="font-heading text-lg font-bold text-[#072A5A]">
                        {r.name}
                        <span className="font-semibold text-[#7A8AA3]">
                          {' '}
                          · {SUBJECT_LABEL[r.subject ?? ''] || r.subject || 'Message'}
                        </span>
                      </p>
                    </div>
                    <p className="mt-1 text-sm">{contactLine(r.email, r.phone)}</p>
                    <p className="mt-2 whitespace-pre-line text-sm text-[#3D4F6F]">{r.message}</p>
                    <p className="mt-2 text-[0.65rem] font-semibold uppercase tracking-wider text-[#7A8AA3]">
                      {new Date(r.created_at).toLocaleString()} · locale {r.locale || '—'}
                    </p>
                  </div>
                  {rowActions('contact', r.id, r.status, r.name, () => {
                    setContactForm(contactToForm(r))
                    setContactDrawer({ id: r.id })
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Stay create/edit */}
      <AdminDrawer
        open={Boolean(stayDrawer)}
        onOpenChange={(o) => !o && setStayDrawer(null)}
        title={stayDrawer?.id ? 'Edit stay reservation' : 'New stay reservation'}
        description="Room, dates and price are validated against the Hébergement catalog."
      >
        <form onSubmit={saveStay} className="space-y-4">
          <SelectField
            label="Hotel"
            required
            value={stayForm.hotelId}
            onChange={(e) => {
              const hotel = HOTELS.find((h) => h.id === e.target.value)
              const room = hotel?.rooms[0]
              setStayForm((f) => ({
                ...f,
                hotelId: e.target.value,
                roomId: room?.id ?? '',
                mealPlan: room?.mealPlans[0]?.id ?? 'bb',
              }))
            }}
          >
            {HOTELS.map((h) => (
              <option key={h.id} value={h.id}>
                {pickLocale(h.name, 'en')}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Room"
            required
            value={stayForm.roomId}
            onChange={(e) => {
              const room = getRoom(stayForm.hotelId, e.target.value)
              setStayForm((f) => ({
                ...f,
                roomId: e.target.value,
                mealPlan: room && getMealPlan(room, f.mealPlan) ? f.mealPlan : room?.mealPlans[0]?.id ?? 'bb',
              }))
            }}
          >
            {selectedHotel?.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {pickLocale(r.name, 'en')} (max {r.maxGuests})
              </option>
            ))}
          </SelectField>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Meal plan"
              required
              value={stayForm.mealPlan}
              onChange={(e) => setStayForm((f) => ({ ...f, mealPlan: e.target.value }))}
            >
              {selectedRoom?.mealPlans.map((m) => (
                <option key={m.id} value={m.id}>
                  {MEAL_LABEL[m.id]} · €{m.pricePerNight}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Guests"
              type="number"
              min={1}
              max={selectedRoom?.maxGuests ?? 20}
              required
              value={stayForm.guests}
              onChange={(e) => setStayForm((f) => ({ ...f, guests: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Arrival"
              type="date"
              required
              value={stayForm.arrival}
              onChange={(e) => setStayForm((f) => ({ ...f, arrival: e.target.value }))}
            />
            <TextField
              label="Departure"
              type="date"
              required
              min={stayForm.arrival || undefined}
              value={stayForm.departure}
              onChange={(e) => setStayForm((f) => ({ ...f, departure: e.target.value }))}
            />
          </div>
          <TextField
            label="Custom total (€)"
            type="number"
            min={0}
            step="0.01"
            value={stayForm.totalEstimate}
            placeholder={estimate ? estimate.total.toFixed(2) : 'Auto'}
            hint={
              estimate
                ? `Catalog price: €${estimate.total.toFixed(2)} for ${estimate.nights} night${estimate.nights === 1 ? '' : 's'}. Leave empty to use it.`
                : 'Leave empty to compute from the catalog.'
            }
            onChange={(e) => setStayForm((f) => ({ ...f, totalEstimate: e.target.value }))}
          />
          <TextField
            label="Guest name"
            required
            value={stayForm.name}
            onChange={(e) => setStayForm((f) => ({ ...f, name: e.target.value }))}
          />
          <TextField
            label="Email"
            type="email"
            required
            value={stayForm.email}
            onChange={(e) => setStayForm((f) => ({ ...f, email: e.target.value }))}
          />
          <PhoneInput
            label="Phone"
            value={stayForm.phone}
            onChange={(phone) => setStayForm((f) => ({ ...f, phone }))}
            autoDetect={false}
            defaultCountry="MA"
          />
          <FormField label="Notes" htmlFor="stay-notes">
            <textarea
              id="stay-notes"
              rows={3}
              value={stayForm.notes}
              onChange={(e) => setStayForm((f) => ({ ...f, notes: e.target.value }))}
              className={cn(formControlClassName, 'h-auto py-3')}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Status"
              value={stayForm.status}
              onChange={(e) => setStayForm((f) => ({ ...f, status: e.target.value as ReservationStatus }))}
            >
              {RESERVATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Language"
              value={stayForm.locale}
              onChange={(e) => setStayForm((f) => ({ ...f, locale: e.target.value }))}
            >
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </SelectField>
          </div>
          <DrawerButtons busy={busy} onCancel={() => setStayDrawer(null)} isEdit={Boolean(stayDrawer?.id)} />
        </form>
      </AdminDrawer>

      {/* Contact create/edit */}
      <AdminDrawer
        open={Boolean(contactDrawer)}
        onOpenChange={(o) => !o && setContactDrawer(null)}
        title={contactDrawer?.id ? 'Edit contact request' : 'New contact request'}
        description="Messages and booking requests from the Contact page."
      >
        <form onSubmit={saveContact} className="space-y-4">
          <TextField
            label="Name"
            required
            value={contactForm.name}
            onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))}
          />
          <TextField
            label="Email"
            type="email"
            required
            value={contactForm.email}
            onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
          />
          <PhoneInput
            label="Phone"
            value={contactForm.phone}
            onChange={(phone) => setContactForm((f) => ({ ...f, phone }))}
            autoDetect={false}
            defaultCountry="MA"
          />
          <SelectField
            label="Subject"
            value={contactForm.subject}
            onChange={(e) => setContactForm((f) => ({ ...f, subject: e.target.value }))}
          >
            {CONTACT_SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {SUBJECT_LABEL[s]}
              </option>
            ))}
          </SelectField>
          <FormField label="Message" htmlFor="contact-message" required>
            <textarea
              id="contact-message"
              rows={5}
              required
              value={contactForm.message}
              onChange={(e) => setContactForm((f) => ({ ...f, message: e.target.value }))}
              className={cn(formControlClassName, 'h-auto py-3')}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="Status"
              value={contactForm.status}
              onChange={(e) => setContactForm((f) => ({ ...f, status: e.target.value as ReservationStatus }))}
            >
              {RESERVATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Language"
              value={contactForm.locale}
              onChange={(e) => setContactForm((f) => ({ ...f, locale: e.target.value }))}
            >
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </SelectField>
          </div>
          <DrawerButtons busy={busy} onCancel={() => setContactDrawer(null)} isEdit={Boolean(contactDrawer?.id)} />
        </form>
      </AdminDrawer>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title="Delete this entry?"
        description={`${pendingDelete?.label ?? ''} will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete"
        tone="danger"
        loading={busy}
        onConfirm={confirmDelete}
      />
    </div>
  )
}

function DrawerButtons({ busy, onCancel, isEdit }: { busy: boolean; onCancel: () => void; isEdit: boolean }) {
  return (
    <div className="flex gap-2 pt-2">
      <button
        type="button"
        onClick={onCancel}
        className="h-11 flex-1 rounded-full border border-[#072A5A]/15 text-sm font-bold"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy}
        className="h-11 flex-1 rounded-full bg-[#0B1F3B] text-sm font-bold text-white hover:bg-[#0046A4] disabled:opacity-60"
      >
        {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create'}
      </button>
    </div>
  )
}
