import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { LOCALES, type Locale } from '../i18n'
import { Icon } from './controls'
import { Dialog } from './preview'
import { words } from './words'
import './profile-media.css'

const sizes = {
  cover: { width: 1920, height: 480, limit: 768 * 1024 },
  avatar: { width: 512, height: 512, limit: 256 * 1024 },
}
type Kind = keyof typeof sizes
export type ProfileImages = Partial<Record<Kind, string | null>>
const formats = ['image/png', 'image/jpeg', 'image/webp']

const messages = {
  cover: ['主页封面', 'Profile cover', '프로필 커버', 'プロフィールカバー', 'Profil kapağı'],
  avatar: ['头像', 'Avatar', '프로필 사진', 'プロフィール画像', 'Profil fotoğrafı'],
  uploadCover: ['上传封面', 'Upload cover', '커버 업로드', 'カバーをアップロード', 'Kapak yükle'],
  changeCover: ['更换封面', 'Change cover', '커버 변경', 'カバーを変更', 'Kapağı değiştir'],
  removeCover: ['移除封面', 'Remove cover', '커버 삭제', 'カバーを削除', 'Kapağı kaldır'],
  uploadAvatar: ['上传头像', 'Upload avatar', '사진 업로드', '画像をアップロード', 'Fotoğraf yükle'],
  changeAvatar: ['更换头像', 'Change avatar', '사진 변경', '画像を変更', 'Fotoğrafı değiştir'],
  removeAvatar: ['移除头像', 'Remove avatar', '사진 삭제', '画像を削除', 'Fotoğrafı kaldır'],
  cropCover: ['裁剪封面', 'Crop cover', '커버 자르기', 'カバーを切り抜く', 'Kapağı kırp'],
  cropAvatar: ['裁剪头像', 'Crop avatar', '사진 자르기', '画像を切り抜く', 'Fotoğrafı kırp'],
  recommended: ['推荐尺寸', 'Recommended', '권장 크기', '推奨サイズ', 'Önerilen boyut'],
  limits: ['PNG、JPG 或 WebP，每张不超过 8 MB 和 4000 万像素。', 'PNG, JPG or WebP, up to 8 MB and 40 MP per image.', 'PNG, JPG 또는 WebP 형식으로 장당 최대 8 MB, 4,000만 화소까지 가능합니다.', 'PNG、JPG、WebP に対応。1 枚あたり最大 8 MB、4,000 万画素です。', 'PNG, JPG veya WebP. Görsel başına en fazla 8 MB ve 40 MP.'],
  mobile: ['手机上会裁去封面两侧，请把主体放在中间。', 'Keep the subject centered. Phones crop the sides of the cover.', '모바일에서는 커버 양옆이 잘리니 피사체를 중앙에 두세요.', 'スマートフォンではカバーの両端が切れるため、主役を中央に配置してください。', 'Telefonda kapağın kenarları kırpılır. Ana öğeyi ortada tutun.'],
  move: ['拖动图片调整位置，或使用下方滑块。', 'Drag the image to position it or use the sliders below.', '이미지를 드래그하거나 아래 슬라이더로 위치를 조정하세요.', '画像をドラッグするか、下のスライダーで位置を調整します。', 'Konumu ayarlamak için görseli sürükleyin veya kaydırıcıları kullanın.'],
  zoom: ['缩放', 'Zoom', '확대', 'ズーム', 'Yakınlaştır'],
  x: ['水平位置', 'Horizontal position', '가로 위치', '横位置', 'Yatay konum'],
  y: ['垂直位置', 'Vertical position', '세로 위치', '縦位置', 'Dikey konum'],
  reset: ['重置', 'Reset', '초기화', 'リセット', 'Sıfırla'],
  apply: ['应用裁剪', 'Apply crop', '자르기 적용', '切り抜きを適用', 'Kırpmayı uygula'],
  error: ['无法处理这张图片，请换一张重试。', 'This image could not be processed. Choose another image.', '이미지를 처리할 수 없습니다. 다른 이미지를 선택해 주세요.', 'この画像を処理できません。別の画像を選択してください。', 'Görsel işlenemedi. Başka bir görsel seçin.'],
  pending: ['图片已预览，保存更改后生效。', 'Preview only. Save changes to update your images.', '미리보기입니다. 저장하면 이미지가 적용됩니다.', 'プレビュー中です。変更を保存すると反映されます。', 'Önizleme. Görselleri güncellemek için değişiklikleri kaydedin.'],
} satisfies Record<string, [string, string, string, string, string]>
const text = (locale: Locale) => (key: keyof typeof messages) => messages[key][LOCALES.indexOf(locale)]

const initialCrop = { zoom: 100, x: 50, y: 50 }
const clamp = (amount: number) => Math.max(0, Math.min(100, amount))

// Offsets are percentages of the excess image in each direction. The crop
// always fills the output, including tall phone photos and panoramic images.
function frame(image: HTMLImageElement, kind: Kind, zoom: number) {
  const { width, height } = sizes[kind]
  const scale = Math.min(image.naturalWidth / width, image.naturalHeight / height) * 100 / zoom
  const w = width * scale, h = height * scale
  return { w, h, dx: Math.max(0, image.naturalWidth - w), dy: Math.max(0, image.naturalHeight - h) }
}

async function encode(canvas: HTMLCanvasElement, limit: number) {
  let type = 'image/webp'
  for (const quality of [.92, .8, .65, .48]) {
    const compress = () => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))
    let blob = await compress()
    // Safari can return a PNG when its canvas encoder lacks WebP support.
    if (type === 'image/webp' && blob?.type !== type) {
      type = 'image/jpeg'
      blob = await compress()
    }
    if (blob?.type === type && blob.size <= limit) {
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(reader.error)
        reader.onload = () => resolve(String(reader.result))
        reader.readAsDataURL(blob)
      })
    }
  }
  throw new Error()
}

function CropDialog({ locale, kind, source, close, apply }: {
  locale: Locale
  kind: Kind
  source: File | string
  close: () => void
  apply: (value: string) => void
}) {
  const t = text(locale), w = words(locale)
  const title = t(kind === 'cover' ? 'cropCover' : 'cropAvatar')
  const { width, height, limit } = sizes[kind]
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [crop, setCrop] = useState(initialCrop)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const rect = image && frame(image, kind, crop.zoom)

  useEffect(() => {
    const local = typeof source !== 'string'
    const url = local ? URL.createObjectURL(source) : source
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth * img.naturalHeight > 40_000_000) setError(text(locale)('limits'))
      else setImage(img)
    }
    img.onerror = () => setError(text(locale)('error'))
    img.src = url
    return () => {
      img.onload = img.onerror = null
      if (local) URL.revokeObjectURL(url)
    }
  }, [source, locale])

  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!image || !ctx) return
    const { w, h, dx, dy } = frame(image, kind, crop.zoom)
    ctx.fillStyle = '#f3f4f6'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, dx * crop.x / 100, dy * crop.y / 100, w, h, 0, 0, width, height)
  }, [image, kind, crop, width, height])

  async function finish() {
    if (!canvas.current || busy) return
    setBusy(true)
    try {
      const output = await encode(canvas.current, limit)
      if (canvas.current) apply(output)
    } catch {
      setError(t('error'))
      setBusy(false)
    }
  }

  return <Dialog title={title} wide={kind === 'cover'} onClose={close}>
    <div className="cpm-crop" data-kind={kind} aria-busy={busy}>
      {image && rect ? <>
        <canvas ref={canvas} width={width} height={height} aria-label={title} role="img"
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0 || busy) return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
          }}
          onLostPointerCapture={() => { drag.current = null }}
          onPointerMove={event => {
            const from = drag.current
            if (!from || from.id !== event.pointerId || busy) return
            const box = event.currentTarget.getBoundingClientRect()
            const x = rect.dx ? (from.x - event.clientX) * rect.w * 100 / (box.width * rect.dx) : 0
            const y = rect.dy ? (from.y - event.clientY) * rect.h * 100 / (box.height * rect.dy) : 0
            from.x = event.clientX
            from.y = event.clientY
            setCrop(prev => {
              const nextX = clamp(prev.x + x), nextY = clamp(prev.y + y)
              return nextX === prev.x && nextY === prev.y ? prev : { ...prev, x: nextX, y: nextY }
            })
          }}/>
        <p>{t('move')} {kind === 'cover' && t('mobile')}</p>
        {(['zoom', 'x', 'y'] as const).map(key => {
          const zoom = key === 'zoom'
          const fixed = key === 'x' ? !rect.dx : key === 'y' ? !rect.dy : false
          return <label key={key}>
            <span>{t(key)}</span>
            <input type="range" aria-label={t(key)} min={zoom ? 100 : 0} max={zoom ? 400 : 100}
              value={Math.round(crop[key])} disabled={busy || fixed}
              onChange={event => setCrop({ ...crop, [key]: event.currentTarget.valueAsNumber })}/>
            <span>{Math.round(crop[key])}%</span>
          </label>
        })}
      </> : !error && <p role="status">{w.loading}</p>}
      {error && <p role="alert" className="uc-error">{error}</p>}
      <footer>
        {image ? <GlassButtonGroup size="sm" tempo="quick" className="bg-surface text-foreground" aria-label={title}>
          <GlassButtonGroupItem disabled={busy} onClick={() => setCrop(initialCrop)}>{t('reset')}</GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <GlassButtonGroupItem onClick={close}>{w.cancel}</GlassButtonGroupItem>
          <GlassButtonGroupItem disabled={busy} className="text-brand" onClick={finish}>{busy ? w.loading : t('apply')}</GlassButtonGroupItem>
        </GlassButtonGroup> : <GlassButton size="sm" onClick={close}>{w.cancel}</GlassButton>}
      </footer>
    </div>
  </Dialog>
}

function ImageField({ locale, kind, value, disabled, change }: {
  locale: Locale
  kind: Kind
  value: string
  disabled: boolean
  change: (image: string | null) => void
}) {
  const t = text(locale)
  const { width, height } = sizes[kind]
  const cover = kind === 'cover'
  const input = useRef<HTMLInputElement>(null)
  const hint = useId()
  const [source, setSource] = useState<File | string>()
  const [invalid, setInvalid] = useState(false)
  const upload = t(cover ? (value ? 'changeCover' : 'uploadCover') : (value ? 'changeAvatar' : 'uploadAvatar'))
  const crop = t(cover ? 'cropCover' : 'cropAvatar')
  const remove = t(cover ? 'removeCover' : 'removeAvatar')
  function update(next: string | null) {
    setSource(undefined)
    setInvalid(false)
    change(next)
  }
  return <section className="cpm-field" data-kind={kind} aria-label={t(kind)}>
    <div>
      <h4>{t(kind)}</h4>
      <p className="cpg-help" id={hint}>{t('recommended')} <bdi>{width} × {height} px · {width / height}:1</bdi></p>
    </div>
    <div className="sn-actions">
      <input hidden type="file" aria-label={upload} disabled={disabled} accept={formats.join(',')} ref={input}
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          const valid = file.size > 0 && file.size <= 8 * 1024 * 1024 && formats.includes(file.type)
          setInvalid(!valid)
          if (valid) setSource(file)
        }}/>
      {value ? <GlassButtonGroup size="sm" tempo="quick" aria-label={t(kind)} disabled={disabled} className="bg-surface text-foreground">
        <GlassButtonGroupItem aria-describedby={hint} onClick={() => input.current?.click()}>
          <Icon name="upload" size={15}/>{upload}
        </GlassButtonGroupItem>
        <GlassButtonGroupItem aria-label={crop} data-swan-hint={crop} onClick={() => setSource(value)}>
          <Icon name="edit" size={15}/><span className="cpm-label">{crop}</span>
        </GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem aria-label={remove} data-swan-hint={remove} className="text-kind-removed" onClick={() => update(null)}>
          <Icon name="remove" size={15}/><span className="cpm-label">{remove}</span>
        </GlassButtonGroupItem>
      </GlassButtonGroup> : <GlassButton size="sm" disabled={disabled} aria-describedby={hint}
        onClick={() => input.current?.click()}><Icon name="upload" size={15}/>{upload}</GlassButton>}
    </div>
    {invalid && <p role="alert" className="cpg-error">{t('limits')}</p>}
    {source && <CropDialog locale={locale} kind={kind} source={source} close={() => setSource(undefined)} apply={update}/>}
  </section>
}

export function ProfileMedia({ locale, cover, avatar, disabled, change }: {
  locale: Locale
  cover: string
  avatar: string
  disabled: boolean
  change: (images: ProfileImages) => void
}) {
  const t = text(locale)
  return <div className="cpm-fields">
    <ImageField locale={locale} kind="cover" value={cover} disabled={disabled} change={cover => change({ cover })}/>
    <ImageField locale={locale} kind="avatar" value={avatar} disabled={disabled} change={avatar => change({ avatar })}/>
    <p className="cpg-help">{t('limits')} {t('mobile')}</p>
  </div>
}

export function PendingImages({ locale }: { locale: Locale }) {
  return <p className="cpg-help" role="status">{text(locale)('pending')}</p>
}
