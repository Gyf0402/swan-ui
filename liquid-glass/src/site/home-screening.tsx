import type { ReactNode, RefObject } from 'react'
import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { FilmPlayer } from '@/site/controls/film-player'
import { SwanSelect } from '@/site/controls/choice'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RefObject<HTMLButtonElement | null>
  player: RefObject<HTMLVideoElement | null>
  locale: import('./i18n').Locale
  title: string
  close: string
  failed: boolean
  error: string
  file: string
  chapters: string
  current: string
  options: readonly { seconds: number; title: string }[]
  index: number
  onFailed: () => void
  onSync: () => void
  onSelect: (index: number) => void
  destination: ReactNode
}

/** Loaded after the visitor asks for the film. Keeps the dialog, player and
 * selectors out of the homepage's critical module graph. */
export function HomeScreening({
  open, onOpenChange, trigger, player, locale, title, close, failed, error,
  file, chapters, current, options, index, onFailed, onSync, onSelect, destination,
}: Props) {
  return (
    <GlassDialog open={open} onOpenChange={onOpenChange}>
      <GlassDialogContent
        className="home-screening" dim={0.56} tint={0.91} blur={16}
        finalFocus={() => trigger.current}
      >
        <div className="screening-heading">
          <GlassDialogTitle>{title}</GlassDialogTitle>
          <GlassDialogClose aria-label={close}><HugeiconsIcon icon={Cancel01Icon} size={18} aria-hidden /></GlassDialogClose>
        </div>
        <div className="screening-frame">
          {failed ? (
            <div role="alert">{error}<a href="/film/swan-ui.mp4" target="_blank" rel="noreferrer">{file}</a></div>
          ) : (
            <FilmPlayer locale={locale} title={title} player={player} sync={onSync} failed={onFailed} />
          )}
        </div>
        <div className="screening-actions">
          <SwanSelect className="screening-chapters" caption={current} aria-label={chapters} disabled={failed} value={index} onValueChange={value => {
            onSelect(Number(value))
          }}>
            {options.map((option, i) => (
              <option key={option.seconds} value={i}>
                {Math.floor(option.seconds / 60)}:{String(option.seconds % 60).padStart(2, '0')}　{option.title}
              </option>
            ))}
          </SwanSelect>
          {destination}
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}
