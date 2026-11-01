import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/cms/require-admin'
import { createServiceClient } from '@/lib/supabase/admin'
import { recordAdminNotification } from '@/lib/admin/notify'
import {
  RESERVATION_TABLE,
  buildContactRow,
  buildStayRow,
  contactSchema,
  parseKind,
  staySchema,
  type ContactSubmission,
  type StayReservation,
} from '@/lib/admin/reservations'

type Ctx = { params: Promise<{ id: string }> }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Re-shapes a stored stay row into the create/update payload so partial patches can be merged. */
function stayToInput(r: StayReservation) {
  return {
    hotelId: r.hotel_id,
    roomId: r.room_id,
    mealPlan: r.meal_plan,
    guests: r.guests,
    arrival: r.arrival_date,
    departure: r.departure_date,
    name: r.guest_name,
    email: r.guest_email,
    phone: r.guest_phone,
    notes: r.notes,
    locale: r.locale ?? undefined,
    status: r.status,
    totalEstimate: r.total_estimate == null ? null : Number(r.total_estimate),
  }
}

function contactToInput(r: ContactSubmission) {
  return {
    name: r.name,
    email: r.email,
    phone: r.phone,
    subject: r.subject ?? 'other',
    message: r.message,
    locale: r.locale ?? undefined,
    status: r.status,
  }
}

async function resolve(request: Request, ctx: Ctx) {
  const admin = await requireAdmin()
  if (admin.error || !admin.user) return { error: admin.error! }

  const { id } = await ctx.params
  if (!UUID_RE.test(id)) return { error: NextResponse.json({ error: 'Invalid id' }, { status: 400 }) }

  const kind = parseKind(new URL(request.url).searchParams.get('kind'))
  if (!kind) return { error: NextResponse.json({ error: 'Invalid kind' }, { status: 400 }) }

  const service = createServiceClient()
  const supabase = service ?? admin.supabase
  const table = RESERVATION_TABLE[kind]

  const { data: existing, error } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
  if (error) return { error: NextResponse.json({ error: error.message }, { status: 500 }) }
  if (!existing) return { error: NextResponse.json({ error: 'Reservation not found' }, { status: 404 }) }

  return { admin, id, kind, service, supabase, table, existing, error: null }
}

export async function GET(request: Request, ctx: Ctx) {
  const r = await resolve(request, ctx)
  if (r.error) return r.error
  return NextResponse.json({ row: r.existing })
}

export async function PATCH(request: Request, ctx: Ctx) {
  const r = await resolve(request, ctx)
  if (r.error) return r.error

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  let patch: Record<string, unknown>
  const keys = Object.keys(body)
  if (keys.length === 1 && keys[0] === 'status') {
    // Quick status change — skip full re-validation so legacy rows stay editable
    const parsed = staySchema.shape.status.safeParse(body.status)
    if (!parsed.success || !parsed.data) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }
    patch = { status: parsed.data }
  } else if (r.kind === 'stay') {
    const merged = { ...stayToInput(r.existing as StayReservation), ...body }
    // Changing room/meal/dates without an explicit total → recompute from catalog
    const repriced = ['hotelId', 'roomId', 'mealPlan', 'arrival', 'departure'].some((k) => k in body)
    if (repriced && !('totalEstimate' in body)) merged.totalEstimate = null
    const parsed = staySchema.safeParse(merged)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
    }
    const built = buildStayRow(parsed.data)
    if ('error' in built) return NextResponse.json({ error: built.error }, { status: built.status })
    patch = built.row
  } else {
    const parsed = contactSchema.safeParse({ ...contactToInput(r.existing as ContactSubmission), ...body })
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
    }
    patch = buildContactRow(parsed.data)
  }

  const { data, error } = await r.supabase.from(r.table).update(patch).eq('id', r.id).select('*').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true, row: data })
}

export async function DELETE(request: Request, ctx: Ctx) {
  const r = await resolve(request, ctx)
  if (r.error) return r.error

  const { error } = await r.supabase.from(r.table).delete().eq('id', r.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (r.service) {
    const e = r.existing as Record<string, unknown>
    await recordAdminNotification(r.service, {
      type: 'system',
      title: r.kind === 'stay' ? 'Stay reservation deleted' : 'Contact request deleted',
      body: String(e.guest_name ?? e.name ?? r.id),
      actorId: r.admin.user.id,
      actorEmail: r.admin.user.email,
      meta: { href: `/admin/reservations?tab=${r.kind}`, id: r.id },
    })
  }

  return NextResponse.json({ ok: true })
}
