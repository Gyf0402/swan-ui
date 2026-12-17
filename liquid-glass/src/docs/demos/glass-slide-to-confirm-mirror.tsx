import { HugeiconsIcon } from '@hugeicons/react'
import { AlarmClockIcon } from '@hugeicons/core-free-icons'
import { useEffect, useRef, useState } from 'react'

import { GlassSlideToConfirm } from '@/components/liquid-glass'
import { usePreviewPlayback } from '../../site/collection/preview-playback'

const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// An alarm laid on its side: your own clock on the left, Snooze and the slide stacked on the
// right. Snooze is a plain button, no glass: flat orange. The track is bare (`fill={false}`):
// the thumb pulls no fill behind it and bends the label alone. With `mirror`, the held thumb's
// rim picks up the orange button above it.
// Where the two would not fit side by side (a phone), the clock moves on top.
export default function Demo() {
  // Read after mounting, so the server's time is never shown.
  const [time, setTime] = useState('')
  const playback = usePreviewPlayback()
  const scope = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setTime(clock())
    const id = setInterval(() => setTime(clock()), 1000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (!playback) return
    let cancelled = false
    const timers = new Set<number>()
    const wait = (ms: number) => new Promise<void>(resolve => {
      const id = window.setTimeout(() => {
        timers.delete(id)
        resolve()
      }, ms)
      timers.add(id)
    })
    const send = (target: Element, type: string, x: number, y: number) => {
      target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', isPrimary: true,
        button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
      }))
    }
    const loop = async () => {
      await wait(700)
      while (!cancelled) {
        const root = scope.current?.querySelector<HTMLElement>('[role="slider"]')
        if (!root) { await wait(300); continue }
        if (root.getAttribute('data-state') !== 'idle') { await wait(250); continue }
        const box = root.getBoundingClientRect()
        const thumb = root.querySelector<HTMLElement>('[data-glass-slide="thumb"]') ?? root
        const hit = thumb.getBoundingClientRect()
        const y = box.top + box.height / 2
        const start = hit.left + hit.width / 2
        // The card scales .sw-sample, so use the component's unscaled travel
        // (W - h) in client coordinates instead of the visual card width.
        const travel = Math.max(1, root.offsetWidth - root.offsetHeight)
        const end = start + travel + 6
        send(root, 'pointerdown', start, y)
        for (let step = 1; step <= 80 && !cancelled; step++) {
          await wait(50)
          if (!cancelled) send(root, 'pointermove', start + (end - start) * step / 80, y)
        }
        if (!cancelled) send(root, 'pointerup', end, y)
        for (let spin = 0; spin < 20 && !cancelled; spin++) {
          await wait(250)
          if (root.getAttribute('data-state') === 'idle') break
        }
        await wait(700)
      }
    }
    void loop()
    return () => {
      cancelled = true
      for (const id of timers) window.clearTimeout(id)
      timers.clear()
    }
  }, [playback])

  return (
    <div ref={scope} className="@container w-full max-w-2xl">
      <div className="flex flex-col items-center gap-8 @lg:flex-row @lg:justify-between">
        <div className="flex flex-col items-center @lg:items-start">
          <p className="flex items-center gap-2 text-lg text-neutral-600 dark:text-neutral-400">
            <HugeiconsIcon icon={AlarmClockIcon} className="size-5" />
            <span>
              <span className="font-light">Time to</span> <span className="font-display">wake up</span>
            </span>
          </p>
          <p className={`mt-1 text-7xl font-semibold tracking-tight text-neutral-900 tabular-nums dark:text-white ${time ? '' : 'invisible'}`}>{time || '00:00'}</p>
        </div>
        <div className="flex w-full max-w-72 flex-col gap-3">
          <button
            type="button"
            className="h-24 w-full cursor-pointer rounded-full bg-orange-500 text-xl font-semibold text-white transition-transform duration-150 outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 motion-safe:active:scale-[0.97]"
          >
            Snooze
          </button>
          <GlassSlideToConfirm
            size="xl"
            fill={false}
            mirror
            icon={<span className="size-7 rounded-md bg-current" />}
            fillClassName="bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
            successLabel="Stopped"
            resetAfter={2600}
            onConfirm={() => {}}
          >
            Slide to stop
          </GlassSlideToConfirm>
        </div>
      </div>
    </div>
  )
}
