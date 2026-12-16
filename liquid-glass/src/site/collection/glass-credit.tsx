import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import { GLASS_AUTHOR, REPO_URL, type Locale } from '../i18n'
import { labels } from './labels'

export function GlassCredit({locale}: {locale:Locale}) {
  const t = labels(locale)
  return <p className="sw-glass-credit">
    <strong>{t.glass}</strong>
    <span>© {GLASS_AUTHOR} · MIT</span>
    <a href={REPO_URL} target="_blank" rel="noreferrer">
      {t.glassRepo}<HugeiconsIcon icon={ArrowUpRight01Icon} size={14} aria-hidden />
    </a>
  </p>
}
