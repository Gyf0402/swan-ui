import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu'
import type { Locale } from './i18n'
import { FONT_FAMILIES, FONT_SIZES, useFontFamily, useFontSize, type FontFamily } from './typography'
import { UI } from './ui'

const FONT_PREVIEW: Record<FontFamily, string | undefined> = {
  default: undefined,
  system: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "ui-serif, Georgia, Cambria, 'Times New Roman', serif",
  mono: "'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
}

export function GlobeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65">
      <circle cx="12" cy="12" r="9.6" />
      <ellipse cx="12" cy="12" rx="4.4" ry="9.6" />
      <path d="M2.4 12h19.2" />
    </svg>
  )
}

export function TypographyIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 18 8.25 6 13 18" />
      <path d="M5.1 14.2h6.3" />
      <path d="M15.4 12.2c.6-.8 1.5-1.2 2.5-1.2 1.6 0 2.6.9 2.6 2.5V18" />
      <path d="M20.5 14.8h-2.4c-1.5 0-2.6.7-2.6 1.7 0 1 .9 1.6 2.1 1.6 1.2 0 2.3-.6 2.9-1.6" />
    </svg>
  )
}

export function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="m3 10 5 5 9-10" />
    </svg>
  )
}

export function TypographyMenu({
  locale,
  triggerClassName = 'size-8! p-0!',
  hint = false,
}: {
  locale: Locale
  triggerClassName?: string
  hint?: boolean
}) {
  const [font, setFont] = useFontFamily()
  const [size, setSize] = useFontSize()
  const t = UI[locale].typography
  return (
    <GlassDropdownMenu tempo="quick">
      <GlassDropdownMenuTrigger
        aria-label={t.label}
        title={hint ? undefined : t.label}
        data-swan-hint={hint ? t.label : undefined}
        className={triggerClassName}
      >
        <TypographyIcon />
      </GlassDropdownMenuTrigger>
      <GlassDropdownMenuContent align="end" className="min-w-44! preference-menu">
        <div className="px-3.5 pt-1.5 pb-1 text-caption font-medium text-current/55 select-none">{t.font}</div>
        {FONT_FAMILIES.map((item) => (
          <GlassDropdownMenuItem key={item} aria-current={item === font} onSelect={() => setFont(item)} className="justify-between text-body-sm">
            <span style={FONT_PREVIEW[item] ? { fontFamily: FONT_PREVIEW[item] } : undefined}>{t.fonts[item]}</span>
            {item === font && <CheckIcon />}
          </GlassDropdownMenuItem>
        ))}
        <GlassDropdownMenuSeparator />
        <div className="px-3.5 pt-1.5 pb-1 text-caption font-medium text-current/55 select-none">{t.size}</div>
        {FONT_SIZES.map((item) => (
          <GlassDropdownMenuItem key={item} aria-current={item === size} onSelect={() => setSize(item)} className="justify-between text-body-sm">
            <span>{t.sizes[item]}</span>
            {item === size && <CheckIcon />}
          </GlassDropdownMenuItem>
        ))}
      </GlassDropdownMenuContent>
    </GlassDropdownMenu>
  )
}

export function TypographyPanel({ locale }: { locale: Locale }) {
  const [font, setFont] = useFontFamily()
  const [size, setSize] = useFontSize()
  const t = UI[locale].typography
  const pill =
    'inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg border px-1 py-1 text-ui [overflow-wrap:anywhere] font-medium transition-colors duration-150'
  return (
    <div className="flex flex-col gap-4 border-t border-rail pt-5">
      <div className="flex flex-col gap-2">
        <p className="px-3 text-caption font-medium text-muted-foreground">{t.font}</p>
        <div role="group" aria-label={t.font} className="grid grid-cols-2 gap-1.5 px-3">
          {FONT_FAMILIES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === font}
              onClick={() => setFont(item)}
              style={FONT_PREVIEW[item] ? { fontFamily: FONT_PREVIEW[item] } : undefined}
              className={`${pill} ${item === font ? 'border-foreground/30 bg-muted text-foreground' : 'border-border bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
            >
              {t.fonts[item]}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className="px-3 text-caption font-medium text-muted-foreground">{t.size}</p>
        <div role="group" aria-label={t.size} className="grid grid-cols-3 gap-1.5 px-3 max-[400px]:grid-cols-1">
          {FONT_SIZES.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={item === size}
              onClick={() => setSize(item)}
              className={`${pill} ${item === size ? 'border-foreground/30 bg-muted text-foreground' : 'border-border bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground'}`}
            >
              {t.sizes[item]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
