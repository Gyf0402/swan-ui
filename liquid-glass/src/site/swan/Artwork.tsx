import { useEffect, useRef } from 'react'
import art from './crystal-1152.webp'
import { material } from './material'
import './artwork.css'

// A sweep takes a picture of the DOM by drawing each canvas and image directly.
// Keep the opaque print out of the scene, including before hydration and when
// animation is disabled. Only the transparent drawing is ever presented.
export function SwanArtwork({ hero = false }: { hero?: boolean }) {
  const image = useRef<HTMLImageElement>(null)
  const still = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const source = image.current!
    const surface = still.current!
    const host = surface.parentElement!
    let drawn: boolean | undefined
    const refresh = () => {
      const dark = document.documentElement.dataset.theme === 'dark'
      if (!source.naturalWidth || drawn === dark || host.dataset.ready === 'true') return
      material(source, dark, surface)
      drawn = dark
    }
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement, { attributes:true, attributeFilter:['data-theme'] })
    if (hero) observer.observe(host, { attributes:true, attributeFilter:['data-ready'] })
    source.addEventListener('load', refresh)
    refresh()
    return () => {
      source.removeEventListener('load', refresh)
      observer.disconnect()
    }
  }, [hero])
  return <>
    <img ref={image} className="swan-source" src={art} alt="" width="1152" height="768"
      fetchPriority={hero ? 'high' : 'auto'} draggable={false} />
    <canvas ref={still} className="swan-still" aria-hidden="true" width="768" height="512" />
  </>
}
