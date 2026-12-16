import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { GlassButtonGroupItem } from '@/components/liquid-glass'
import { usePublication } from '../publication'
import type { Locale } from '../i18n'
import { searchLabels } from './search-labels'
import { describePixels, sampleSize, vectorSize, visualScore, visualVersion } from './search-visual'

const accepted = new Set(['image/png','image/jpeg','image/webp','image/gif'])
const extension = /\.(?:png|jpe?g|webp|gif)$/i
const imageId = /^21st-[a-f0-9]{20}$/
const base64 = /^[a-zA-Z0-9+/]+$/
const maxBytes = 8 * 1024 * 1024
const maxPixels = 36_000_000

type VisualIssue = 'visualUnsupported' | 'visualTooLarge' | 'visualInvalid'
type Picture = { url:string; name:string; vector:Uint8Array; token:number }
type VisualCache = { etag:string|null; generation:number; map:Map<string,Uint8Array> }
let cache: VisualCache | undefined

function decodeVector(text:unknown) {
  if (typeof text !== 'string' || text.length !== Math.ceil(vectorSize / 3) * 4 || !base64.test(text)) return
  try {
    const raw = atob(text)
    if (raw.length !== vectorSize) return
    const vector = new Uint8Array(vectorSize)
    for (let i=0; i<vectorSize; i++) vector[i] = raw.charCodeAt(i)
    return vector
  } catch { return }
}

function readVisualIndex(value:unknown) {
  if (!value || typeof value !== 'object') throw new Error('visual')
  const body = value as { version?:unknown; items?:unknown }
  if (body.version !== visualVersion || !Array.isArray(body.items) || body.items.length > 30000) throw new Error('visual')
  const map = new Map<string,Uint8Array>()
  for (const row of body.items) {
    if (!Array.isArray(row) || row.length !== 3 || typeof row[0] !== 'string' || !imageId.test(row[0])) continue
    const vector = decodeVector(row[2])
    if (vector) map.set(row[0], vector)
  }
  return map
}

function useVisualIndex(enabled:boolean) {
  const { generation } = usePublication()
  const [attempt, retry] = useState(0)
  const key = generation + '/' + attempt
  const [reply, setReply] = useState<{key:string; map?:Map<string,Uint8Array>; failed?:boolean}>()
  const current = reply?.key === key ? reply : undefined
  const shared = enabled && cache?.generation === generation ? cache : undefined
  useEffect(() => {
    if (!enabled || shared) return
    if (location.protocol === 'file:') {
      setReply({key, map:new Map()})
      return
    }
    const ctrl = new AbortController()
    let active = true
    const timeout = window.setTimeout(() => {
      ctrl.abort()
      if (active) setReply({key, failed:true})
    }, 20000)
    const previous = cache
    void fetch('/api/21st/visual', {
      signal:ctrl.signal, cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
      headers:previous?.etag ? { 'If-None-Match':previous.etag } : undefined,
    }).then(async response => {
      if (response.status === 304 && previous) return {...previous, generation}
      if (!response.ok) throw new Error('visual')
      return { etag:response.headers.get('etag'), generation, map:readVisualIndex(await response.json()) }
    }).then(next => {
      if (!active) return
      cache = next
      setReply({key, map:next.map})
    }).catch(() => {
      if (active) setReply({key, failed:true})
    }).finally(() => window.clearTimeout(timeout))
    return () => {
      active = false
      ctrl.abort()
      window.clearTimeout(timeout)
    }
  }, [enabled, generation, attempt, key, shared])
  const map = enabled ? current?.map ?? shared?.map : undefined
  const failed = enabled && !map && !!current?.failed
  return { map, failed, retry:()=>retry(n=>n+1) }
}

export function useVisualFinder(enabled:boolean) {
  const [picture, setPicture] = useState<Picture>()
  const [decoding, setDecoding] = useState(false)
  const [error, setError] = useState<VisualIssue>()
  const work = useRef(0)
  useEffect(() => () => { work.current++ }, [])
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url) }, [picture])
  const active = enabled && !!picture
  const index = useVisualIndex(active)
  const scores = useMemo(() => {
    if (!active || !picture || !index.map) return
    const result = new Map<string,number>()
    for (const [id, vector] of index.map) result.set(id, visualScore(picture.vector, vector))
    return result
  }, [active, picture, index.map])
  async function pick(file:File) {
    const ticket = ++work.current
    setError(undefined)
    const type = (file.type || '').toLowerCase()
    if ((type && !accepted.has(type)) || (!type && !extension.test(file.name))) {
      setDecoding(false)
      setError('visualUnsupported')
      return
    }
    if (!file.size || file.size > maxBytes) {
      setDecoding(false)
      setError(file.size ? 'visualTooLarge' : 'visualInvalid')
      return
    }
    setDecoding(true)
    let temporary = ''
    try {
      temporary = URL.createObjectURL(file)
      const image = new Image()
      image.decoding = 'async'
      image.src = temporary
      await image.decode()
      if (ticket !== work.current) { URL.revokeObjectURL(temporary); return }
      const width = image.naturalWidth, height = image.naturalHeight
      if (!width || !height) throw new Error('image')
      if (width * height > maxPixels) {
        URL.revokeObjectURL(temporary)
        setDecoding(false)
        setError('visualTooLarge')
        return
      }
      const canvas = document.createElement('canvas')
      canvas.width = sampleSize
      canvas.height = sampleSize
      const context = canvas.getContext('2d', { willReadFrequently:true })
      if (!context) throw new Error('canvas')
      context.clearRect(0,0,sampleSize,sampleSize)
      context.drawImage(image,0,0,sampleSize,sampleSize)
      const vector = describePixels(context.getImageData(0,0,sampleSize,sampleSize).data)
      if (ticket !== work.current) { URL.revokeObjectURL(temporary); return }
      setPicture({url:temporary, name:file.name || 'image', vector, token:ticket})
      setDecoding(false)
    } catch {
      if (temporary) URL.revokeObjectURL(temporary)
      if (ticket === work.current) {
        setDecoding(false)
        setError('visualInvalid')
      }
    }
  }
  function clear() {
    work.current++
    setDecoding(false)
    setError(undefined)
    setPicture(undefined)
  }
  return {
    active, picture, decoding, error, scores,
    pending:active && !index.map && !index.failed,
    failed:active && index.failed,
    retry:index.retry,
    pick, clear,
  }
}

export function VisualFinder({locale, finder}:{locale:Locale; finder:ReturnType<typeof useVisualFinder>}) {
  const copy = searchLabels(locale)
  const input = useRef<HTMLInputElement>(null)
  const hint = useId()
  const [dragging, setDragging] = useState(false)
  const picture = finder.active ? finder.picture : undefined
  const count = finder.scores?.size
  const text = finder.decoding ? copy.visualDecode :
    finder.pending ? copy.visualPreparing :
    finder.failed ? copy.visualFailed :
    count !== undefined ? copy.visualFound.replace('{n}', count.toLocaleString(locale)) :
    copy.visualPreparing
  return <div className="sw-visual" data-active={finder.active || undefined} data-drag={dragging || undefined}
    onDragOver={event=>{
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      if (!dragging) setDragging(true)
    }}
    onDragLeave={event=>{
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
    }}
    onDrop={event=>{
      event.preventDefault()
      setDragging(false)
      const file = event.dataTransfer.files?.[0]
      if (!file) return
      void finder.pick(file)
    }}>
    <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif"
      aria-label={copy.visualPick} onChange={event=>{
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void finder.pick(file)
      }}/>
    <GlassButtonGroupItem className={picture ? 'sw-visual-change' : 'sw-visual-pick'}
      aria-label={copy.visualPick} aria-describedby={picture ? hint+'-status' : hint}
      aria-busy={finder.decoding || finder.pending} title={picture?.name ?? copy.visualPick}
      onClick={()=>input.current?.click()}>
      {picture ? <img src={picture.url} alt="" width={24} height={24}/> :
      <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="10" r="1.6"/>
        <path d="m4 17 4.4-4.2a2 2 0 0 1 2.7 0L16 17m-2-2 1.8-1.7a2 2 0 0 1 2.7 0L20 15"/>
      </svg>}
      <span id={hint+'-status'} className="sw-visual-label" role="status" aria-live="polite">
        {picture ? text : finder.decoding ? copy.visualDecode : copy.visualPick}
      </span>
    </GlassButtonGroupItem>
    {picture && <GlassButtonGroupItem className="sw-visual-clear" aria-label={copy.visualClear} title={copy.visualClear}
      onClick={event=>{
        event.currentTarget.closest('.sw-visual')?.querySelector<HTMLElement>('.sw-visual-change')?.focus()
        finder.clear()
      }}>
      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </GlassButtonGroupItem>}
    <span id={hint} className="sw-visual-hint">{copy.visualHint}</span>
  </div>
}
