import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/admin'
import { recordAdminNotification } from '@/lib/admin/notify'
import { buildStayRow, isTableMissing, staySchema } from '@/lib/admin/reservations'

// Public form: status is always 'new' and price is never client-supplied.
const bodySchema = staySchema.omit({ status: true, totalEstimate: true })

export async function POST(req: Request) {
  let json: unknown
  try {
    json = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
  }

  const built = buildStayRow(parsed.data)
  if ('error' in built) {
    return NextResponse.json({ error: built.error }, { status: built.status })
  }
  const row: Record<string, unknown> = { ...built.row, status: 'new' }

  const service = createServiceClient()
  let supabase = service
  if (!supabase) {
    try {
      supabase = await createClient()
    } catch {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 })
    }
  }

  const { data: inserted, error } = await supabase
    .from('accommodation_reservations')
    .insert(row)
    .select('id')
    .single()

  if (error) {
    const missing = isTableMissing(error)
    return NextResponse.json(
      {
        error: missing
          ? 'Reservations table not ready — run scripts/008_accommodation_reservations.sql'
          : error.message,
      },
      { status: missing ? 503 : 500 },
    )
  }

  if (service) {
    await recordAdminNotification(service, {
      type: 'system',
      title: `Stay request: ${row.room_name}`,
      body: `${row.guest_name} · ${row.arrival_date} → ${row.departure_date} · ${row.guests} guests`,
      actorEmail: row.guest_email as string,
      meta: { href: '/admin/reservations?tab=stay', reservationId: inserted?.id },
    })
  }

  return NextResponse.json({ ok: true, id: inserted?.id })
}
