import { useEffect, useState } from 'react'
import './style.css'

export type StepScrubberProps = {
  title: string
  chapters: readonly [string, string, string]
  secondsPerChapter: number
  position: number
  playing: boolean
  onSeek: (seconds: number) => void
  onPlayingChange: (playing: boolean) => void
}

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

// Decorative bars, generated once. No audio file is needed.
const wave = Array.from({ length: 96 }, (_, i) => {
  const swell = Math.abs(Math.sin((i + 0.5) * Math.PI / 32))
  const height = 2 + swell * (16 + 8 * Math.sin(i * 0.49) + 6 * Math.sin(i * 2.4))
  return `M${i * 5 + 2.5},${32 - height}v${height * 2}`
}).join('')

export function StepScrubber({
  title, chapters, secondsPerChapter, position, playing, onSeek, onPlayingChange,
}: StepScrubberProps) {
  const span = Number.isFinite(secondsPerChapter) ? Math.max(1, Math.floor(secondsPerChapter)) : 1
  const duration = span * chapters.length
  const time = Number.isFinite(position) ? Math.max(0, Math.min(position, duration)) : 0
  const index = Math.min(Math.floor(time / span), chapters.length - 1)
  const progress = 100 * time / duration
  const tenths = Math.floor(time * 10) % 10
  const action = playing ? '暂停' : time === duration ? '重新播放' : '播放'

  function toggle() {
    if (!playing && time === duration) onSeek(0)
    onPlayingChange(!playing)
  }

  return (
    <section className="swan-step-scrubber" aria-label={title} lang="zh-CN" dir="ltr">
      <div className="ss-heading">
        <button type="button" className="ss-play" onClick={toggle} aria-label={action} title={action}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor">
            <path d={playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4 20 12 7 20Z'} />
          </svg>
        </button>
        <div className="ss-label">
          <strong>{title}</strong>
          <span>第 {index + 1} 章 · {chapters[index]}</span>
        </div>
        <div className="ss-clock">
          <b>{clock(time)}.{tenths}</b> / {clock(duration)}
        </div>
      </div>

      <div className="ss-track">
        <div className="ss-wave" aria-hidden="true">
          <svg viewBox="0 0 480 64" preserveAspectRatio="none">
            <path d={wave} />
            <path d={wave} style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }} />
          </svg>
          <span className="ss-head" style={{ left: `${progress}%` }} />
        </div>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.1}
          value={time}
          aria-label="播放进度"
          aria-valuetext={`${chapters[index]}，${clock(time)}.${tenths}，总长 ${clock(duration)}`}
          onChange={event => onSeek(event.currentTarget.valueAsNumber)}
          onKeyDown={event => {
            if (event.key === ' ') {
              event.preventDefault()
              if (!event.repeat) toggle()
            }
          }}
        />
      </div>

      <div className="ss-chapters">
        {chapters.map((name, i) => (
          <button
            type="button"
            key={i}
            aria-current={index === i ? 'step' : undefined}
            onClick={() => onSeek(i * span)}
          >
            <span>{clock(i * span)}</span>
            {name}
          </button>
        ))}
      </div>
    </section>
  )
}

const chapters = ['浅滩', '潮起', '归航'] as const
const secondsPerChapter = 20
const duration = chapters.length * secondsPerChapter

export default function Demo() {
  const [{ position, playing }, setState] = useState({ position: 27.4, playing: false })

  useEffect(() => {
    if (!playing) return
    // Count elapsed tenths so a delayed interval does not slow the clock.
    let last = Math.floor(performance.now() / 100)
    const timer = window.setInterval(() => {
      const now = Math.floor(performance.now() / 100)
      const ticks = now - last
      last = now
      setState(current => {
        if (!current.playing) return current
        const next = Math.min(duration, (Math.round(current.position * 10) + ticks) / 10)
        return { position: next, playing: next < duration }
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [playing])

  return (
    <div className="swan-step-scrubber-demo">
      <StepScrubber
        title="潮汐手记"
        chapters={chapters}
        secondsPerChapter={secondsPerChapter}
        position={position}
        playing={playing}
        onSeek={value => setState({ position: value, playing: playing && value < duration })}
        onPlayingChange={value => setState(current => ({ ...current, playing: value }))}
      />
    </div>
  )
}
