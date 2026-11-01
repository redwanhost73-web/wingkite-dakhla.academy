import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/admin'
import { recordAdminNotification } from '@/lib/admin/notify'
import { buildContactRow, contactSchema, isTableMissing } from '@/lib/admin/reservations'

// Public form: status is always 'new'; message minimum matches the client form.
const bodySchema = contactSchema.omit({ status: true }).extend({
  message: z.string().trim().min(10).max(2000),
})

const subjectLabel: Record<string, string> = {
  booking: 'Booking request',
  info: 'General inquiry',
  other: 'Other request',
}

export async function POST(req: Request) {
  let json: unknown

  try {
    json = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid fields', details: parsed.error.flatten() }, { status: 400 })
  }

  const data = parsed.data
  const row: Record<string, unknown> = { ...buildContactRow(data), status: 'new' }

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
    .from('contact_submissions')
    .insert(row)
    .select('id')
    .single()

  if (error) {
    const missing = isTableMissing(error)
    return NextResponse.json(
      {
        error: missing
          ? 'Contact table not ready — run scripts/002_cms_schema.sql'
          : 'Unable to save your request right now.',
      },
      { status: missing ? 503 : 500 },
    )
  }

  if (service) {
    const phoneText = data.phone?.trim() || ''
    await recordAdminNotification(service, {
      type: 'system',
      title: `${subjectLabel[data.subject] || 'New contact request'} from ${data.name}`,
      body: [`Email: ${data.email}`, phoneText ? `Phone: ${phoneText}` : null, '', data.message]
        .filter((line) => line !== null)
        .join('\n'),
      actorEmail: data.email,
      meta: {
        href: '/admin/reservations?tab=contact',
        submissionId: inserted?.id,
        subject: data.subject,
        locale: data.locale || 'en',
      },
    })
  }

  return NextResponse.json({ ok: true, id: inserted?.id })
}
