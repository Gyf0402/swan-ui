import { useEffect, useRef } from 'react'
import { Player } from '@remotion/player'

// 21st.video/1 ships responsive scenes. All current scenes support 16:9.
export default function Video({ Component, defaults, meta, tile }) {
  const player = useRef(null)
  const timing = meta.timing
  const duration = timing.duration.default
  const poster = meta.preview?.poster
  const frame = poster?.frame ?? timing.markers?.[poster?.marker ?? 'settled'] ?? timing.markers?.settled
  const initialFrame = Math.max(0, Math.min(duration - 1, Math.round(frame ?? duration / 2)))
  const props = defaults ?? meta.defaults

  // Open on a legible frame, but start the first playback at the beginning
  // unless the visitor has already chosen a different frame on the timeline.
  useEffect(() => {
    const api = player.current
    if (tile || !api) return
    const start = () => {
      api.removeEventListener('play', start)
      if (api.getCurrentFrame() === initialFrame) api.seekTo(0)
    }
    api.addEventListener('play', start)
    return () => api.removeEventListener('play', start)
  }, [initialFrame, tile])

  return <Player
    ref={player}
    component={Component}
    inputProps={props}
    compositionWidth={1920}
    compositionHeight={1080}
    fps={timing.fps}
    durationInFrames={duration}
    initialFrame={initialFrame}
    controls={!tile}
    initiallyShowControls={!tile}
    clickToPlay={!tile}
    spaceKeyToPlayOrPause={!tile}
    autoPlay={false}
    loop={!!timing.loop}
    moveToBeginningWhenEnded={false}
    allowFullscreen={false}
    doubleClickToFullscreen={false}
    initiallyMuted
    showVolumeControls={false}
    numberOfSharedAudioTags={0}
    errorFallback={({ error }) => { throw error }}
    style={{ width: '100%', height: '100dvh', backgroundColor: props.background ?? props.paper }}
  />
}
