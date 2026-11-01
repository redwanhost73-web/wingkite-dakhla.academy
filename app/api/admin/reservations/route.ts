import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/cms/require-admin'
import { createServiceClient } from '@/lib/supabase/admin'
import { recordAdminNotification } from '@/lib/admin/notify'
import {
  RESERVATION_STATUSES,
  RESERVATION_TABLE,
  buildContactRow,
  buildStayRow,
  contactSchema,
  isTableMissing,
  parseKind,
  staySchema,
} from '@/lib/admin/reservations'

function dbError(error: { code?: string; message: string }) {
  if (isTableMissing(error)) {
    return NextResponse.json({ error: error.message, setupRequired: true }, { status: 503 })
  }
  return NextResponse.json({ error: error.message }, { status: 500 })
}

export async function GET(request: Request) {
  const admin = await requireAdmin()
  if (admin.error) return admin.error

  const url = new URL(request.url)
  const kind = parseKind(url.searchParams.get('kind'))
  if (!kind) return NextResponse.json({ error: 'Invalid kind' }, { status: 400 })

  const supabase = createServiceClient() ?? admin.supabase
  let query = supabase
    .from(RESERVATION_TABLE[kind])
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500)

  const status = url.searchParams.get('status')
  if (status && (RESERVATION_STATUSES as readonly string[]).includes(status)) {
    query = query.eq('status', status)
  }

  const { data, error } = await query
  if (error) return dbError(error)

  return NextResponse.json({ rows: data ?? [] })
}

export async function POST(request: Request) {
  const admin = await requireAdmin()
  if (admin.error || !admin.user) return admin.error!

  const kind = parseKind(new URL(request.url).searchParams.get('kind'))
  if (!kind) return NextResponse.json({ error: 'Invalid kind' }, { status: 400 })

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  let row: Record<string, unknown>
  if (kind === 'stay') {
    const parsed = staySchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
    }
    const built = buildStayRow(parsed.data)
    if ('error' in built) return NextResponse.json({ error: built.error }, { status: built.status })
    row = built.row
  } else {
    const parsed = contactSchema.safeParse(json)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
    }
    row = buildContactRow(parsed.data)
  }

  const service = createServiceClient()
  const supabase = service ?? admin.supabase
  const { data, error } = await supabase.from(RESERVATION_TABLE[kind]).insert(row).select('*').single()
  if (error) return dbError(error)

  if (service) {
    await recordAdminNotification(service, {
      type: 'system',
      title: kind === 'stay' ? 'Stay reservation created' : 'Contact request created',
      body: String(row.guest_name ?? row.name ?? ''),
      actorId: admin.user.id,
      actorEmail: admin.user.email,
      meta: { href: `/admin/reservations?tab=${kind}`, id: data?.id },
    })
  }

  return NextResponse.json({ ok: true, row: data })
}
