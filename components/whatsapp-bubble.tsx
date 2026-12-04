'use client'

import { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { useTranslations } from '@/lib/i18n-context'
import { WHATSAPP_DIGITS } from '@/lib/whatsapp'

const WA_ICON = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
)

export function WhatsAppBubble() {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const { locale } = useTranslations()

  const t = (fr: string, en: string, es: string, ar: string) => {
    if (locale === 'fr') return fr
    if (locale === 'es') return es
    if (locale === 'ar') return ar
    return en
  }

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 800)
    return () => clearTimeout(timer)
  }, [])

  const waUrl = `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(
    t(
      'Bonjour, je souhaite avoir des informations sur vos cours de wingfoil.',
      'Hello, I would like information about your wingfoil lessons.',
      'Hola, me gustaría información sobre sus clases de wingfoil.',
      'مرحباً، أود الحصول على معلومات حول دروس الوينج فويل.'
    )
  )}`

  return (
    // Wrapper ignores clicks so the hidden popup's box never blocks page content beneath it
    <div
      className="pointer-events-none fixed bottom-6 right-6 z-50 flex flex-col items-end gap-3.5"
      style={{
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(24px)',
        transition: 'opacity 600ms var(--ease-premium), transform 600ms var(--ease-premium)',
      }}
    >
      {/* Popup card — anchored above the button */}
      <div
        role="dialog"
        aria-label="WhatsApp chat"
        style={{
          opacity: open ? 1 : 0,
          transform: open ? 'translateY(0) scale(1)' : 'translateY(12px) scale(0.95)',
          pointerEvents: open ? 'auto' : 'none',
          transition: 'opacity 400ms var(--ease-premium), transform 400ms var(--ease-premium)',
          transformOrigin: 'bottom right',
        }}
        className="w-76 overflow-hidden rounded-[24px] border border-[#072A5A]/6 bg-white/95 shadow-[0_25px_60px_rgba(0,70,164,0.10)] backdrop-blur-xl"
      >
        {/* Green header */}
        <div className="flex items-center justify-between bg-[#25D366] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center text-white shrink-0">
              <span className="w-6 h-6">{WA_ICON}</span>
            </div>
            <div>
              <p className="text-white font-semibold text-sm leading-tight">Wing Kite Dakhla</p>
              <span className="flex items-center gap-1.5 text-white/80 text-xs">
                <span className="w-2 h-2 rounded-full bg-white/80 inline-block" />
                {t('En ligne', 'Online', 'En línea', 'متصل')}
              </span>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="text-white/70 hover:text-white transition-colors rounded-full p-1 hover:bg-white/15"
            aria-label={t('Fermer', 'Close', 'Cerrar', 'إغلاق')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {/* Chat bubble */}
          <div className="mb-5 rounded-[16px] rounded-tl-none border border-[#dcfce7] bg-[#f0fdf4] px-4 py-3.5">
            <p className="text-small text-[#3D4F6F]">
              {t(
                'Bonjour ! Notre équipe est disponible sur WhatsApp pour répondre à vos questions.',
                'Hi! Our team is available on WhatsApp to answer your questions.',
                '¡Hola! Nuestro equipo está disponible en WhatsApp para responder tus preguntas.',
                'مرحباً! فريقنا متاح على واتساب للإجابة على أسئلتك.'
              )}
            </p>
            <p className="mt-1.5 text-end text-xs text-[#7A8AA3]">
              {t('à l\'instant', 'just now', 'ahora mismo', 'الآن')}
            </p>
          </div>

          {/* CTA button */}
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-pill-sm w-full bg-[#25D366] text-small text-white shadow-[0_10px_30px_rgba(37,211,102,0.28)] hover:bg-[#1ebe5d]"
          >
            <span className="w-5 h-5 shrink-0">{WA_ICON}</span>
            {t('Démarrer une conversation', 'Start a conversation', 'Iniciar conversación', 'ابدأ محادثة')}
          </a>
        </div>
      </div>

      {/* Floating trigger button */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="WhatsApp"
        className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_10px_30px_rgba(37,211,102,0.32)] transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 hover:scale-105 hover:bg-[#1ebe5d] hover:shadow-[0_25px_60px_rgba(37,211,102,0.32)] active:scale-100"
      >
        {/* Outer pulse ring */}
        <span className="absolute inset-0 rounded-full bg-[#25D366]/25" aria-hidden />

        {/* Icon swap */}
        <span
          className="w-7 h-7 transition-all duration-300"
          style={{
            opacity: open ? 0 : 1,
            transform: open ? 'rotate(90deg) scale(0.7)' : 'rotate(0deg) scale(1)',
            position: open ? 'absolute' : 'relative',
          }}
        >
          {WA_ICON}
        </span>
        <X
          className="w-6 h-6 absolute transition-all duration-300"
          style={{
            opacity: open ? 1 : 0,
            transform: open ? 'rotate(0deg) scale(1)' : 'rotate(-90deg) scale(0.7)',
          }}
        />
      </button>
    </div>
  )
}
