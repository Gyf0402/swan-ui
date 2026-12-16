import { Link } from '@tanstack/react-router'
import { GlassButton, GlassCard } from '@/components/liquid-glass'
import { REPO_URL, localeParam, type Locale } from './i18n'
import { UI } from './ui'
import { SwanArtwork } from './swan/Artwork'

const projects = [
  ['Liquid Glass UI', 'Bilal Abdullah Gürşen · MIT', REPO_URL],
  ['UI SDK', '@ui-sdk/react · @ui-sdk/core', 'https://www.npmjs.com/package/@ui-sdk/react'],
  ['React', 'React DOM', 'https://react.dev/'],
  ['Hugeicons', '@hugeicons/react', 'https://hugeicons.com/'],
]

export function SponsorsPage({ locale }: { locale: Locale }) {
  const t = UI[locale].sponsors
  return (
    <article className="mx-auto flex w-full max-w-[760px] min-w-0 flex-col gap-5 py-10 md:py-14">
      <header className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[40px] leading-[1.05] tracking-[-0.01em] text-foreground">{t.title}</h1>
          <p className="mt-5 max-w-[60ch] text-lead text-muted-foreground">{t.description}</p>
        </div>
        <div className="relative w-64 select-none sm:w-[38%]" aria-hidden="true"><SwanArtwork /></div>
      </header>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {projects.map(([name, author, href]) => (
          <GlassCard key={name} className="flex flex-col items-start gap-3 p-6" style={{ borderRadius: 26 }}>
            <h2 className="text-title font-semibold">{name}</h2>
            <p className="text-ui text-muted-foreground">{author}</p>
            <GlassButton size="sm" asChild><a href={href} target="_blank" rel="noreferrer">{UI[locale].docs.open} ↗</a></GlassButton>
          </GlassCard>
        ))}
      </div>
    </article>
  )
}

export function SponsorRail({ locale }: { locale: Locale }) {
  return (
    <section className="mt-8 overflow-hidden rounded-xl border border-border">
      <Link className="flex justify-between border-b border-border px-3 py-2 text-caption font-medium" to="/{-$locale}/sponsors" params={{ locale: localeParam(locale) }}>
        {UI[locale].sponsors.title}<span aria-hidden>→</span>
      </Link>
      <a className="flex flex-col gap-1 px-3 py-4 text-ui font-medium" href={REPO_URL} target="_blank" rel="noreferrer">
        Liquid Glass UI ↗<span className="text-caption font-normal text-muted-foreground">Bilal Abdullah Gürşen · MIT</span>
      </a>
    </section>
  )
}

export function DocSponsors({ locale }: { locale: Locale }) {
  return <div className="xl:hidden"><SponsorRail locale={locale} /></div>
}
