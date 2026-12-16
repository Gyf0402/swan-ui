import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { SwanSelect } from '@/site/controls/choice'
import { useAccount, type Profile } from '../account'
import { localizedPath, type Locale } from '../i18n'
import { Icon } from '../space/controls'
import { api, ApiIssue } from '../space/model'
import { Badge } from '../space/portal'
import { Avatar, Dialog } from '../space/preview'
import './community-social.css'

const copyRows = {
  interaction: ['讨论', 'Discussion', '토론', 'ディスカッション', 'Tartışma'],
  like: ['喜欢', 'Like', '좋아요', 'いいね', 'Beğen'],
  unlike: ['取消喜欢', 'Unlike', '좋아요 취소', 'いいねを取り消す', 'Beğenmekten vazgeç'],
  commentOne: ['1 条评论', '1 comment', '댓글 1개', 'コメント1件', '1 yorum'],
  commentsCount: ['{n} 条评论', '{n} comments', '댓글 {n}개', 'コメント{n}件', '{n} yorum'],
  loading: ['正在加载互动内容…', 'Loading interaction…', '참여 정보를 불러오는 중…', 'コミュニティ情報を読み込み中…', 'Etkileşim yükleniyor…'],
  loadFailed: ['互动内容暂时无法加载。', 'Interaction could not be loaded.', '참여 정보를 불러오지 못했습니다.', 'コミュニティ情報を読み込めませんでした。', 'Etkileşim şu anda yüklenemedi.'],
  retry: ['重试', 'Retry', '다시 시도', '再試行', 'Yeniden dene'],
  sort: ['评论排序', 'Sort comments', '댓글 정렬', 'コメントの並び替え', 'Yorumları sırala'],
  latest: ['最新', 'Latest', '최신순', '新しい順', 'En yeni'],
  earliest: ['最早', 'Earliest', '오래된순', '古い順', 'En eski'],
  signInToComment: ['登录后发表评论', 'Sign in to comment', '로그인 후 댓글을 남겨 주세요', 'ログインしてコメントする', 'Yorum yapmak için giriş yapın'],
  commentsClosed: ['评论已关闭', 'Comments are closed.', '댓글이 닫혀 있습니다.', 'コメントは締め切られています。', 'Yorumlar kapalı.'],
  composerLabel: ['发表评论', 'Post a comment', '댓글 남기기', 'コメントを投稿', 'Yorum yap'],
  composerPlaceholder: ['写下你的看法（2–600 字）', 'Share your thoughts (2–600 characters)', '감상을 남겨 주세요(2–600자)', '感想を書いてください（2～600文字）', 'Düşüncelerini paylaş (2–600 karakter)'],
  replyPlaceholder: ['写下你的回复（2–600 字）', 'Write a reply (2–600 characters)', '답글을 입력하세요(2–600자)', '返信を書いてください（2～600文字）', 'Bir yanıt yazın (2–600 karakter)'],
  post: ['发表', 'Post', '게시', '投稿', 'Gönder'],
  posting: ['发表中…', 'Posting…', '게시 중…', '投稿中…', 'Gönderiliyor…'],
  reply: ['回复', 'Reply', '답글', '返信', 'Yanıtla'],
  replying: ['回复中…', 'Replying…', '답글 작성 중…', '返信中…', 'Yanıtlanıyor…'],
  replyDone: ['回复已发表。', 'Reply posted.', '답글을 게시했습니다.', '返信を投稿しました。', 'Yanıt gönderildi.'],
  edit: ['编辑', 'Edit', '수정', '編集', 'Düzenle'],
  editPlaceholder: ['修改评论', 'Edit comment', '댓글 수정', 'コメントを編集', 'Yorumu düzenle'],
  editDone: ['评论已更新。', 'Comment updated.', '댓글을 수정했습니다.', 'コメントを更新しました。', 'Yorum güncellendi.'],
  delete: ['删除', 'Delete', '삭제', '削除', 'Sil'],
  deleteTitle: ['删除这条评论？', 'Delete this comment?', '이 댓글을 삭제할까요?', 'このコメントを削除しますか？', 'Bu yorum silinsin mi?'],
  deleteBody: ['删除后无法恢复。已有回复会保留在讨论中。', 'Deletion is permanent. Existing replies stay in the conversation.', '삭제하면 되돌릴 수 없습니다. 기존 답글은 대화에 남습니다.', '削除すると元に戻せません。既存の返信は会話に残ります。', 'Bu işlem geri alınamaz. Mevcut yanıtlar tartışmada kalır.'],
  deleteConfirm: ['删除评论', 'Delete comment', '댓글 삭제', 'コメントを削除', 'Yorumu sil'],
  deleting: ['删除中…', 'Deleting…', '삭제 중…', '削除中…', 'Siliniyor…'],
  deleteDone: ['评论已删除。', 'Comment deleted.', '댓글을 삭제했습니다.', 'コメントを削除しました。', 'Yorum silindi.'],
  hide: ['隐藏', 'Hide', '숨기기', '非表示', 'Gizle'],
  hideDone: ['评论已隐藏。', 'Comment hidden.', '댓글을 숨겼습니다.', 'コメントを非表示にしました。', 'Yorum gizlendi.'],
  restore: ['恢复', 'Restore', '복원', '復元', 'Geri getir'],
  restoreDone: ['评论已恢复。', 'Comment restored.', '댓글을 복원했습니다.', 'コメントを表示に戻しました。', 'Yorum geri getirildi.'],
  report: ['举报', 'Report', '신고', '通報', 'Bildir'],
  reportTitle: ['举报评论', 'Report comment', '댓글 신고', 'コメントを通報', 'Yorumu bildir'],
  reportIntro: ['举报 {name} 的评论', 'Report a comment by {name}', '{name}님의 댓글 신고', '{name}さんのコメントを通報', '{name} adlı kullanıcının yorumunu bildir'],
  reportReason: ['举报类型', 'Reason', '신고 유형', '通報の種類', 'Bildirim türü'],
  reportNote: ['补充说明（可选）', 'Additional details (optional)', '추가 설명(선택)', '補足（任意）', 'Ek açıklama (isteğe bağlı)'],
  reportNotePlaceholder: ['请说明具体问题…', 'Describe the issue…', '문제를 구체적으로 알려 주세요…', '具体的な問題を書いてください…', 'Sorunu kısaca açıklayın…'],
  reportSubmit: ['提交举报', 'Submit report', '신고 접수', '通報を送信', 'Bildirimi gönder'],
  reportSubmitting: ['提交中…', 'Submitting…', '접수 중…', '送信中…', 'Gönderiliyor…'],
  spam: ['垃圾信息', 'Spam', '스팸', 'スパム', 'Spam'],
  abuse: ['辱骂或骚扰', 'Abuse or harassment', '욕설·괴롭힘', '嫌がらせ・暴言', 'Taciz veya hakaret'],
  privacy: ['隐私泄露', 'Privacy violation', '개인정보 침해', 'プライバシー侵害', 'Gizlilik ihlali'],
  copyright: ['版权侵权', 'Copyright infringement', '저작권 침해', '著作権侵害', 'Telif hakkı ihlali'],
  other: ['其他', 'Other', '기타', 'その他', 'Diğer'],
  reportDone: ['举报已提交，我们会进行核查。', 'Report submitted for review.', '신고가 접수되었습니다. 검토하겠습니다.', '通報を受け付けました。内容を確認します。', 'Bildirim alındı. İnceleyeceğiz.'],
  reported: ['已举报', 'Reported', '신고됨', '通報済み', 'Bildirildi'],
  cancel: ['取消', 'Cancel', '취소', 'キャンセル', 'İptal'],
  save: ['保存', 'Save', '저장', '保存', 'Kaydet'],
  saving: ['保存中…', 'Saving…', '저장 중…', '保存中…', 'Kaydediliyor…'],
  edited: ['已编辑', 'Edited', '수정됨', '編集済み', 'Düzenlendi'],
  hiddenComment: ['这条评论暂不可见。', 'This comment is unavailable.', '이 댓글은 현재 볼 수 없습니다.', 'このコメントは表示できません。', 'Bu yorum kullanılamıyor.'],
  hiddenOwn: ['这条评论已被作品作者或运营隐藏。', 'This comment was hidden by the work author or a moderator.', '작품 작성자 또는 운영진이 댓글을 숨겼습니다.', '作品の作者または運営により非表示にされました。', 'Yorumunuz çalışma sahibi veya moderatör tarafından gizlendi.'],
  hiddenMod: ['已隐藏', 'Hidden', '숨김', '非表示', 'Gizli'],
  hiddenReason: ['隐藏原因：{reason}', 'Reason: {reason}', '숨김 사유: {reason}', '非表示の理由：{reason}', 'Gizleme nedeni: {reason}'],
  deletedComment: ['这条评论已删除。', 'This comment was deleted.', '삭제된 댓글입니다.', '削除されたコメントです。', 'Bu yorum silindi.'],
  repliesMore: ['展开其余 {n} 条回复', 'Show {n} more replies', '답글 {n}개 더 보기', 'ほかの返信 {n} 件を表示', '{n} yanıt daha göster'],
  repliesLess: ['收起回复', 'Show fewer replies', '답글 접기', '返信を折りたたむ', 'Yanıtları gizle'],
  commentsMore: ['展开其余 {n} 条评论', 'Show {n} more comments', '댓글 {n}개 더 보기', 'ほかのコメント {n} 件を表示', '{n} yorum daha göster'],
  commentsLess: ['收起评论', 'Show fewer comments', '댓글 접기', 'コメントを折りたたむ', 'Yorumları gizle'],
  emptyTitle: ['还没有评论', 'No comments yet', '아직 댓글이 없습니다', 'まだコメントはありません', 'Henüz yorum yok'],
  charCount: ['{n}/600', '{n}/600', '{n}/600', '{n}/600', '{n}/600'],
  shortError: ['评论至少需要 2 个字符。', 'Comments need at least 2 characters.', '댓글은 2자 이상이어야 합니다.', 'コメントは2文字以上で入力してください。', 'Yorum en az 2 karakter olmalıdır.'],
  longError: ['评论不能超过 600 个字符。', 'Comments cannot exceed 600 characters.', '댓글은 600자를 넘을 수 없습니다.', 'コメントは600文字以内で入力してください。', 'Yorum 600 karakteri aşamaz.'],
  failed: ['操作失败，请稍后重试。', 'Something went wrong. Please try again.', '작업을 완료하지 못했습니다. 다시 시도해 주세요.', '操作を完了できませんでした。もう一度お試しください。', 'İşlem tamamlanamadı. Lütfen tekrar deneyin.'],
  invalidRequest: ['请检查输入内容后再试。', 'Check your entry and try again.', '입력 내용을 확인한 뒤 다시 시도해 주세요.', '入力内容を確認して、もう一度お試しください。', 'Girdiyi kontrol edip tekrar deneyin.'],
  unauthorized: ['登录已过期，请重新登录。', 'Your session has expired. Sign in again.', '로그인이 만료되었습니다. 다시 로그인해 주세요.', 'ログインの有効期限が切れました。再度ログインしてください。', 'Oturumunuz sona erdi. Lütfen yeniden giriş yapın.'],
  forbidden: ['没有执行此操作的权限。', 'You do not have permission to do that.', '이 작업을 수행할 권한이 없습니다.', 'この操作を行う権限がありません。', 'Bu işlemi yapma izniniz yok.'],
  notFound: ['内容已不存在或不可用。', 'This content is no longer available.', '콘텐츠를 찾을 수 없습니다.', 'コンテンツは見つかりません。', 'İçerik artık kullanılamıyor.'],
  conflict: ['内容已有更新，请重试。', 'This content changed. Try again.', '내용이 변경되었습니다. 다시 시도해 주세요.', '内容が更新されました。もう一度お試しください。', 'İçerik değişti. Lütfen yeniden deneyin.'],
  rateLimited: ['操作过于频繁，请稍后再试。', 'Too many attempts. Please wait a moment.', '요청이 많습니다. 잠시 후 다시 시도해 주세요.', '操作が多すぎます。しばらく待ってからお試しください。', 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.'],
  commentDone: ['评论已发表。', 'Comment posted.', '댓글을 게시했습니다.', 'コメントを投稿しました。', 'Yorum gönderildi.'],
  memberFallback: ['社区成员', 'Community member', '커뮤니티 회원', 'コミュニティメンバー', 'Topluluk üyesi'],
  actionFor: ['{action}：{name}', '{action}: {name}', '{name}님의 댓글: {action}', '{action}：{name}', '{action}: {name}'],
  commentActions: ['{name} 的评论操作', 'Actions for {name}', '{name}님의 댓글 작업', '{name}さんのコメント操作', '{name} adlı kullanıcının yorum işlemleri'],
  repliesFor: ['{name} 的回复', 'Replies to {name}', '{name}님의 댓글에 대한 답글', '{name}さんへの返信', '{name} adlı kullanıcının yorumuna yanıtlar'],
  commentList: ['评论列表', 'Comments', '댓글 목록', 'コメント一覧', 'Yorumlar'],
  likeStatus: ['{action}，共 {count} 个', '{action}, {count} likes', '{action}, {count}개', '{action}、{count}件', '{action}, {count} beğeni'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>

type Copy = { [Key in keyof typeof copyRows]: string }
const copyTables = new Map<Locale, Copy>()

function copyFor(locale: Locale): Copy {
  const cached = copyTables.get(locale)
  if (cached) return cached
  const index = { zh: 0, en: 1, ko: 2, ja: 3, tr: 4 }[locale]
  const table = Object.fromEntries(Object.entries(copyRows).map(([key, values]) => [key, values[index]])) as Copy
  copyTables.set(locale, table)
  return table
}

export type SocialAuthor = {
  handle: string
  nickname: string
  avatar: string
  certified: boolean
  profileHidden?: boolean
}

export type SocialComment = {
  id: string
  body: string
  parent: string
  created: number | string
  updated?: number | string | null
  edited?: boolean | number | string | null
  state: 'visible' | 'hidden' | 'deleted'
  reason: string
  author: SocialAuthor
  mine: boolean
  canManage: boolean
  canModerate: boolean
  canReply: boolean
  replies: SocialComment[]
}

export type SocialLikes = {
  count: number
  liked: boolean
}

export type SocialFeed = {
  work?: {
    id: string
    title: string
    creator: string
    kind: string
    license: string
  }
  likes: SocialLikes
  comments: {
    total: number
    sort: string
    items: SocialComment[]
    canComment: boolean
  }
  viewer: {
    signedIn: boolean
  }
}

export type WorkSocialTarget = string | { readonly id: string }

export type WorkSocialProps = {
  locale: Locale
  work: WorkSocialTarget
  onCount?: (count: number) => void
}

type ReportReason = 'spam' | 'abuse' | 'privacy' | 'copyright' | 'other'
type Notice = { kind: 'success' | 'error'; text: string }
type Scoped<T> = { key: string; value: T }

const reportReasons: readonly ReportReason[] = ['spam', 'abuse', 'privacy', 'copyright', 'other']
const visibleCommentLimit = 6
const visibleReplyLimit = 3

function resolveWorkId(work: WorkSocialTarget): string {
  const value = typeof work === 'string' ? work : work.id
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed.startsWith('work:') ? trimmed.slice(5) : trimmed
}

function normalizedCount(value: unknown): number {
  const count = Number(value)
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0
}

function normalizeLikes(value?: Partial<SocialLikes> | null): SocialLikes {
  return { count: normalizedCount(value?.count), liked: !!value?.liked }
}

function normalizeAuthor(value?: Partial<SocialAuthor> | null): SocialAuthor {
  return {
    handle: typeof value?.handle === 'string' ? value.handle : '',
    nickname: typeof value?.nickname === 'string' && value.nickname ? value.nickname : '',
    avatar: typeof value?.avatar === 'string' ? value.avatar : '',
    certified: !!value?.certified,
    profileHidden: !!value?.profileHidden,
  }
}

function normalizeComment(value: SocialComment): SocialComment {
  return {
    id: typeof value?.id === 'string' ? value.id : '',
    body: typeof value?.body === 'string' ? value.body : '',
    parent: typeof value?.parent === 'string' ? value.parent : '',
    created: typeof value?.created === 'number' || typeof value?.created === 'string' ? value.created : 0,
    updated: value?.updated,
    edited: value?.edited ?? false,
    state: value?.state === 'hidden' || value?.state === 'deleted' ? value.state : 'visible',
    reason: typeof value?.reason === 'string' ? value.reason : '',
    author: normalizeAuthor(value?.author),
    mine: !!value?.mine,
    canManage: !!value?.canManage,
    canModerate: !!value?.canModerate,
    canReply: !!value?.canReply,
    replies: Array.isArray(value?.replies) ? value.replies.map(normalizeComment) : [],
  }
}

function normalizeFeed(value: SocialFeed): SocialFeed {
  const items = Array.isArray(value?.comments?.items) ? value.comments.items.map(normalizeComment) : []
  const fallbackTotal = items.reduce((total, comment) => total + 1 + comment.replies.length, 0)
  return {
    work: value?.work,
    likes: normalizeLikes(value?.likes),
    comments: {
      total: value?.comments?.total === undefined ? fallbackTotal : normalizedCount(value.comments.total),
      sort: typeof value?.comments?.sort === 'string' ? value.comments.sort : 'new',
      items,
      canComment: value?.comments?.canComment !== false,
    },
    viewer: { signedIn: !!value?.viewer?.signedIn },
  }
}

function isSocialFeed(value: unknown): value is SocialFeed {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<SocialFeed>
  return !!candidate.likes && typeof candidate.likes === 'object' &&
    !!candidate.comments && typeof candidate.comments === 'object' &&
    Array.isArray(candidate.comments.items) && !!candidate.viewer
}

function timestampValue(value: number | string | null | undefined): number {
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value
  if (typeof value === 'string') {
    if (/^\d+$/.test(value)) return timestampValue(Number(value))
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function sortTopLevel(comments: readonly SocialComment[], order: 'latest' | 'earliest'): SocialComment[] {
  return [...comments].sort((first, second) => {
    const difference = timestampValue(first.created) - timestampValue(second.created)
    return order === 'latest' ? -difference : difference
  })
}

function sortReplies(comments: readonly SocialComment[]): SocialComment[] {
  return [...comments].sort((first, second) => timestampValue(first.created) - timestampValue(second.created))
}

function formatCount(value: number, locale: Locale): string {
  return normalizedCount(value).toLocaleString(locale)
}

function formatTimestamp(value: number | string | null | undefined, locale: Locale) {
  const numeric = timestampValue(value)
  if (!numeric) return null
  const date = new Date(numeric)
  if (Number.isNaN(date.getTime())) return null
  const formatter = new Intl.DateTimeFormat(locale, {
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  return { iso: date.toISOString(), label: formatter.format(date), full: date.toLocaleString(locale) }
}

function replaceTokens(template: string, tokens: Record<string, string>): string {
  return Object.entries(tokens).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), template)
}

function issueMessage(error: unknown, locale: Locale, copy: Copy): string {
  if (!(error instanceof ApiIssue)) return copy.failed
  if (error.status === 401) return copy.unauthorized
  if (error.status === 403) return copy.forbidden
  if (error.status === 404) return copy.notFound
  if (error.status === 409) return copy.conflict
  if (error.status === 413 || error.status === 422) return copy.invalidRequest
  if (error.status === 429) return copy.rateLimited
  if (error.status === 400) return locale === 'zh' && error.message.trim() ? error.message.trim() : copy.invalidRequest
  return locale === 'zh' && error.message.trim() ? error.message.trim() : copy.failed
}

function localizedAuthorName(author: SocialAuthor, copy: Copy): string {
  if (author.profileHidden && (!author.nickname || author.nickname === '社区成员')) return copy.memberFallback
  return author.nickname || copy.memberFallback
}

function HeartIcon({ filled }: { filled: boolean }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20.8 4.8a5.4 5.4 0 0 0-7.7 0L12 5.9l-1.1-1.1a5.4 5.4 0 0 0-7.7 7.7L12 21l8.8-8.5a5.4 5.4 0 0 0 0-7.7Z"/>
  </svg>
}

// Keep drafts when a sort or a collapsed thread unmounts the editor. Only
// the active field subscribes, so keystrokes do not redraw the comment tree.
function createDraft() {
  let value = ''
  const listeners = new Set<() => void>()
  return {
    read: () => value,
    set(next: string) {
      if (next === value) return
      value = next
      listeners.forEach(listener => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
type Draft = ReturnType<typeof createDraft>

type CommentFormProps = {
  copy: Copy
  draft: Draft
  label: string
  placeholder: string
  submitLabel: string
  busyLabel: string
  busy: boolean
  error: string
  autoFocus?: boolean
  compact?: boolean
  clearError: () => void
  onSubmit: (body: string) => void
  onCancel?: () => void
}

function CommentForm({
  copy,
  draft,
  label,
  placeholder,
  submitLabel,
  busyLabel,
  busy,
  error,
  autoFocus = false,
  compact = false,
  clearError,
  onSubmit,
  onCancel,
}: CommentFormProps) {
  const fieldId = useId()
  const value = useSyncExternalStore(draft.subscribe, draft.read, draft.read)
  const [validation, setValidation] = useState('')
  const shownError = validation || error
  const countId = `${fieldId}-count`
  const errorId = `${fieldId}-error`

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const clean = value.trim()
    if (clean.length < 2) {
      setValidation(copy.shortError)
      return
    }
    if (clean.length > 600) {
      setValidation(copy.longError)
      return
    }
    setValidation('')
    onSubmit(clean)
  }

  function change(next: string) {
    if (validation) setValidation('')
    if (error) clearError()
    draft.set(next)
  }

  return <form className={`work-social__form${compact ? ' work-social__form--compact' : ''}`} noValidate onSubmit={submit}>
    <textarea id={fieldId} className="work-social__textarea" value={value} rows={2}
      maxLength={600} placeholder={placeholder} dir="auto" autoFocus={autoFocus || undefined}
      disabled={busy} aria-label={label} aria-invalid={shownError ? true : undefined}
      aria-describedby={shownError ? `${countId} ${errorId}` : countId}
      onChange={event => change(event.currentTarget.value)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape' && onCancel && !busy) {
          event.preventDefault()
          onCancel()
        } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }
      }}
    />
    <div className="work-social__form-meta">
      <span id={countId} className="work-social__count" data-warning={value.length > 0 && value.length < 2 ? true : undefined}>
        {replaceTokens(copy.charCount, { n: String(value.length) })}
      </span>
      <div className="work-social__form-actions sn-actions">
        {onCancel && <GlassButton size="sm" onClick={onCancel} disabled={busy}>{copy.cancel}</GlassButton>}
        <GlassButton size="sm" tempo="quick" type="submit" material="tinted" className="uc-primary work-social__submit" disabled={busy || !value.trim()}
          aria-keyshortcuts="Control+Enter Meta+Enter" aria-busy={busy || undefined}>
          {busy ? busyLabel : submitLabel}
        </GlassButton>
      </div>
    </div>
    <p id={errorId} role="alert" aria-live="assertive" className="work-social__form-error" hidden={!shownError}>{shownError}</p>
  </form>
}

type CommentHandlers = {
  locale: Locale
  copy: Copy
  editingId: string | null
  editDraft: Draft
  editBusy: boolean
  editErrors: Record<string, string>
  replyTo: string | null
  replyDraft: Draft
  replyBusy: boolean
  replyErrors: Record<string, string>
  expandedReplies: ReadonlySet<string>
  reportedIds: ReadonlySet<string>
  pendingComments: ReadonlySet<string>
  startReply: (comment: SocialComment) => void
  cancelReply: () => void
  clearReplyError: (commentId: string) => void
  submitReply: (comment: SocialComment, body: string) => void
  startEdit: (comment: SocialComment) => void
  cancelEdit: () => void
  clearEditError: (commentId: string) => void
  submitEdit: (comment: SocialComment, body: string) => void
  openDelete: (comment: SocialComment) => void
  openReport: (comment: SocialComment) => void
  changeVisibility: (comment: SocialComment, action: 'hide' | 'restore') => void
  toggleReplies: (commentId: string) => void
}

function CommentCard({ comment, depth, handlers }: { comment: SocialComment; depth: number; handlers: CommentHandlers }) {
  const instanceId = useId()
  const replyButton = useRef<HTMLButtonElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const { copy, locale } = handlers
  const replies = useMemo(() => sortReplies(comment.replies || []), [comment.replies])
  const timestamp = useMemo(() => formatTimestamp(comment.created, locale), [comment.created, locale])
  const repliesOpen = replies.length <= visibleReplyLimit || handlers.expandedReplies.has(comment.id)
  const visibleReplies = repliesOpen ? replies : replies.slice(0, visibleReplyLimit)
  const repliesId = `${instanceId}-replies`
  const hiddenForViewer = comment.state === 'hidden' && !comment.canModerate && !comment.mine
  const repliesLabel = hiddenForViewer
    ? copy.commentList
    : replaceTokens(copy.repliesFor, { name: localizedAuthorName(comment.author, copy) })

  function replyBlock() {
    if (!replies.length) return null
    return <div className="work-social__replies" data-depth={Math.min(depth + 1, 2)}>
      <ol id={repliesId} className="work-social__reply-list" aria-label={repliesLabel}>
        {visibleReplies.map(reply => <CommentCard key={reply.id} comment={reply} depth={depth + 1} handlers={handlers}/>)}
      </ol>
      {replies.length > visibleReplyLimit && <button type="button" className="work-social__more work-social__more--inline"
        aria-expanded={repliesOpen} aria-controls={repliesId} onClick={() => handlers.toggleReplies(comment.id)}>
        <Icon name="down" size={14}/>
        {repliesOpen ? copy.repliesLess : replaceTokens(copy.repliesMore, { n: String(replies.length - visibleReplyLimit) })}
      </button>}
    </div>
  }

  if (comment.state === 'deleted' || hiddenForViewer) {
    return <li className="work-social__item" data-depth={Math.min(depth, 2)}>
      <article className="work-social__comment work-social__comment--tombstone" data-state={comment.state} aria-label={comment.state === 'deleted' ? copy.deletedComment : copy.hiddenComment}>
        <p className="work-social__tombstone">{comment.state === 'deleted' ? copy.deletedComment : copy.hiddenComment}</p>
      </article>
      {replyBlock()}
    </li>
  }

  const authorName = localizedAuthorName(comment.author, copy)
  const linked = !comment.author.profileHidden && !!comment.author.handle
  const authorContent = <>
    <span className="work-social__avatar"><Avatar name={authorName} size={depth ? 28 : 32} photo={comment.author.avatar || undefined}/></span>
    <span className="work-social__author-name"><bdi>{authorName}</bdi></span>
  </>
  const authorNode = linked
    ? <a className="work-social__author" href={localizedPath('/community?author=' + encodeURIComponent(comment.author.handle), locale)}>{authorContent}</a>
    : <span className="work-social__author">{authorContent}</span>
  const editing = handlers.editingId === comment.id
  const replying = handlers.replyTo === comment.id
  const pending = handlers.pendingComments.has(comment.id)
  const reported = handlers.reportedIds.has(comment.id)
  const actionLabel = (action: string) => replaceTokens(copy.actionFor, { action, name: authorName })
  const hiddenReason = comment.reason.trim()

  return <li className="work-social__item" data-depth={Math.min(depth, 2)}>
    <article className="work-social__comment" data-state={comment.state}>
      <div className="work-social__content">
        <header className="work-social__meta">
          <div className="work-social__identity">
            {authorNode}
            {comment.author.certified && <Badge locale={locale}/>}
          </div>
          {comment.state === 'hidden' && <span className="work-social__state">{copy.hiddenMod}</span>}
          {timestamp && <time dateTime={timestamp.iso} title={timestamp.full}>{timestamp.label}</time>}
          {comment.edited && <span>{copy.edited}</span>}
        </header>
        {comment.state === 'hidden' && <p className="work-social__moderation">{comment.mine ? copy.hiddenOwn : copy.hiddenMod}</p>}
        {comment.state === 'hidden' && hiddenReason && <p className="work-social__reason">{replaceTokens(copy.hiddenReason, { reason: hiddenReason })}</p>}
        <p className="work-social__body" dir="auto">{comment.body}</p>
        <div className="work-social__actions" role="group" aria-label={replaceTokens(copy.commentActions, { name: authorName })}>
          {comment.canReply && comment.state === 'visible' && <button ref={replyButton} type="button" className="work-social__action"
            aria-label={actionLabel(copy.reply)} aria-expanded={replying} onClick={() => handlers.startReply(comment)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
              <path d="m10 5-7 6 7 6m-7-6h10a7 7 0 0 1 7 7v1"/>
            </svg>{copy.reply}
          </button>}
          {comment.mine && comment.state === 'visible' && <button ref={editButton} type="button" className="work-social__action"
            aria-label={actionLabel(copy.edit)} aria-expanded={editing} onClick={() => handlers.startEdit(comment)}>
            {copy.edit}
          </button>}
          {(comment.mine || comment.canModerate) && <button type="button" className="work-social__action"
            aria-label={actionLabel(copy.delete)} onClick={() => handlers.openDelete(comment)}>
            {copy.delete}
          </button>}
          {comment.canModerate && comment.state === 'visible' && <button type="button" className="work-social__action"
            aria-label={actionLabel(copy.hide)} disabled={pending} aria-busy={pending || undefined}
            onClick={() => handlers.changeVisibility(comment, 'hide')}>
            {copy.hide}
          </button>}
          {comment.canModerate && comment.state === 'hidden' && <button type="button" className="work-social__action"
            aria-label={actionLabel(copy.restore)} disabled={pending} aria-busy={pending || undefined}
            onClick={() => handlers.changeVisibility(comment, 'restore')}>
            {copy.restore}
          </button>}
          {!comment.mine && comment.state === 'visible' && <button type="button" className="work-social__action"
            aria-label={actionLabel(reported ? copy.reported : copy.report)} disabled={reported}
            onClick={() => handlers.openReport(comment)}>
            {reported ? copy.reported : copy.report}
          </button>}
        </div>
        {editing && <CommentForm compact autoFocus copy={copy} draft={handlers.editDraft} label={copy.editPlaceholder}
          placeholder={copy.editPlaceholder} submitLabel={copy.save} busyLabel={copy.saving} busy={handlers.editBusy}
          error={handlers.editErrors[comment.id] || ''} clearError={() => handlers.clearEditError(comment.id)}
          onCancel={() => { handlers.cancelEdit(); editButton.current?.focus() }} onSubmit={body => handlers.submitEdit(comment, body)}/>}
        {replying && <CommentForm compact autoFocus copy={copy} draft={handlers.replyDraft}
          label={actionLabel(copy.reply)}
          placeholder={copy.replyPlaceholder}
          submitLabel={copy.reply} busyLabel={copy.replying} busy={handlers.replyBusy}
          error={handlers.replyErrors[comment.id] || ''} clearError={() => handlers.clearReplyError(comment.id)}
          onCancel={() => { handlers.cancelReply(); replyButton.current?.focus() }} onSubmit={body => handlers.submitReply(comment, body)}/>}
      </div>
    </article>
    {replyBlock()}
  </li>
}

function ReportNote({ copy, draft, busy }: { copy: Copy; draft: Draft; busy: boolean }) {
  const countId = useId()
  const note = useSyncExternalStore(draft.subscribe, draft.read, draft.read)
  return <label>
    <span>{copy.reportNote}</span>
    <textarea className="sn-field" value={note} rows={4} maxLength={300} dir="auto" disabled={busy}
      aria-label={copy.reportNote} aria-describedby={countId} placeholder={copy.reportNotePlaceholder}
      onChange={event => draft.set(event.currentTarget.value)}/>
    <small id={countId} className="work-social__count">{note.length}/300</small>
  </label>
}

export function WorkSocial({ locale, work, onCount }: WorkSocialProps) {
  const copy = useMemo(() => copyFor(locale), [locale])
  const { profile, enter } = useAccount()
  const workId = resolveWorkId(work)
  const workKey = workId
  const actorKey = profile?.user.id || 'guest'
  const endpoint = `/api/creator?id=${encodeURIComponent('work:' + workKey)}`
  const headingId = useId()
  const commentsListId = useId()

  const [feedFor, setFeedFor] = useState<Scoped<SocialFeed> | null>(null)
  const [likesFor, setLikesFor] = useState<Scoped<SocialLikes>>({ key: workKey, value: { count: 0, liked: false } })
  const [loading, setLoading] = useState(true)
  const [loadIssueFor, setLoadIssueFor] = useState<Scoped<unknown> | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [likePending, setLikePending] = useState(false)
  const [order, setOrder] = useState<'latest' | 'earliest'>('latest')
  const [commentsExpanded, setCommentsExpanded] = useState(false)
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(() => new Set())
  const [composerDraft] = useState(createDraft)
  const [composerBusy, setComposerBusy] = useState(false)
  const [composerError, setComposerError] = useState('')
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [replyDraft] = useState(createDraft)
  const [replyBusy, setReplyBusy] = useState(false)
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft] = useState(createDraft)
  const [editBusy, setEditBusy] = useState(false)
  const [editErrors, setEditErrors] = useState<Record<string, string>>({})
  const [deleteTarget, setDeleteTarget] = useState<SocialComment | null>(null)
  const [reportTarget, setReportTarget] = useState<SocialComment | null>(null)
  const [reportReason, setReportReason] = useState<ReportReason>('spam')
  const [reportNote] = useState(createDraft)
  const [dialogBusy, setDialogBusy] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set())
  const [pendingComments, setPendingComments] = useState<Set<string>>(() => new Set())
  const [notice, setNotice] = useState<Notice | null>(null)

  const mounted = useRef(false)
  const workKeyRef = useRef(workKey)
  const fetchSequence = useRef(0)
  const likeToken = useRef(0)
  const likeLock = useRef(false)
  const composerLock = useRef(false)
  const replyLock = useRef(false)
  const editLock = useRef(false)
  const dialogLock = useRef(false)
  const visibilityLocks = useRef(new Set<string>())
  const lastReportedCount = useRef<number | null>(null)
  const countListener = useRef(onCount)
  workKeyRef.current = workKey
  countListener.current = onCount

  const currentFeed = feedFor?.key === workKey ? feedFor.value : null
  const currentLikes = likesFor.key === workKey ? likesFor.value : currentFeed?.likes ?? { count: 0, liked: false }
  const loadIssue = loadIssueFor?.key === workKey ? loadIssueFor.value : null
  const showLoading = loading || (feedFor?.key !== workKey && !loadIssue)
  const orderedComments = useMemo(() => sortTopLevel(currentFeed?.comments.items || [], order), [currentFeed?.comments.items, order])
  const visibleComments = commentsExpanded ? orderedComments : orderedComments.slice(0, visibleCommentLimit)
  const hiddenTopLevel = Math.max(0, orderedComments.length - visibleCommentLimit)
  const totalComments = currentFeed ? currentFeed.comments.total : 0
  const countLabel = replaceTokens(totalComments === 1 ? copy.commentOne : copy.commentsCount, { n: formatCount(totalComments, locale) })
  const countFormatter = (value: number) => formatCount(value, locale)
  const likeAction = currentLikes.liked ? copy.unlike : copy.like
  const likeLabel = replaceTokens(copy.likeStatus, { action: likeAction, count: countFormatter(currentLikes.count) })
  const loadMessage = loadIssue ? issueMessage(loadIssue, locale, copy) : copy.loadFailed

  function markReportedCount(count: number) {
    if (lastReportedCount.current === count) return
    lastReportedCount.current = count
    countListener.current?.(count)
  }

  function sameWork(key: string) {
    return mounted.current && workKeyRef.current === key
  }

  function applyFeed(next: SocialFeed, key: string) {
    if (!sameWork(key)) return
    const normalized = normalizeFeed(next)
    setFeedFor({ key, value: normalized })
    if (!likeLock.current) {
      setLikesFor({ key, value: normalized.likes })
      markReportedCount(normalized.likes.count)
    }
  }

  function setNoticeMessage(kind: Notice['kind'], text: string) {
    setNotice({ kind, text })
  }

  function setCommentPending(commentId: string, pending: boolean) {
    setPendingComments(current => {
      const next = new Set(current)
      if (pending) next.add(commentId)
      else next.delete(commentId)
      return next
    })
  }

  function clearReplyError(commentId: string) {
    setReplyErrors(current => {
      if (!current[commentId]) return current
      const next = { ...current }
      delete next[commentId]
      return next
    })
  }

  function clearEditError(commentId: string) {
    setEditErrors(current => {
      if (!current[commentId]) return current
      const next = { ...current }
      delete next[commentId]
      return next
    })
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    lastReportedCount.current = null
    likeToken.current += 1
    likeLock.current = false
    composerLock.current = false
    replyLock.current = false
    editLock.current = false
    dialogLock.current = false
    visibilityLocks.current = new Set()
    setFeedFor(null)
    setLikesFor({ key: workKey, value: { count: 0, liked: false } })
    setLoading(true)
    setLoadIssueFor(null)
    setLikePending(false)
    setOrder('latest')
    setCommentsExpanded(false)
    setExpandedReplies(new Set())
    composerDraft.set('')
    setComposerBusy(false)
    setComposerError('')
    setReplyTo(null)
    replyDraft.set('')
    setReplyBusy(false)
    setReplyErrors({})
    setEditingId(null)
    editDraft.set('')
    setEditBusy(false)
    setEditErrors({})
    setDeleteTarget(null)
    setReportTarget(null)
    setReportReason('spam')
    reportNote.set('')
    setDialogBusy(false)
    setDialogError('')
    setReportedIds(new Set())
    setPendingComments(new Set())
    setNotice(null)
  }, [workKey])

  useEffect(() => {
    const controller = new AbortController()
    const sequence = ++fetchSequence.current
    setLoading(true)
    setLoadIssueFor(null)
    if (!workKey) {
      setLoading(false)
      setLoadIssueFor({ key: workKey, value: new ApiIssue(404, '') })
      return () => controller.abort()
    }
    void api<SocialFeed>(endpoint, undefined, undefined, controller.signal).then(response => {
      if (controller.signal.aborted || sequence !== fetchSequence.current) return
      const normalized = normalizeFeed(response)
      setFeedFor({ key: workKey, value: normalized })
      if (!likeLock.current) {
        setLikesFor({ key: workKey, value: normalized.likes })
        markReportedCount(normalized.likes.count)
      }
      setLoading(false)
    }).catch(error => {
      if (controller.signal.aborted || sequence !== fetchSequence.current) return
      setFeedFor(null)
      setLoading(false)
      setLoadIssueFor({ key: workKey, value: error })
    })
    return () => controller.abort()
  }, [endpoint, actorKey, reloadKey, workKey])

  useEffect(() => {
    if (!notice || notice.kind !== 'success') return
    const timer = window.setTimeout(() => setNotice(current => current === notice ? null : current), 4000)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function sendLike(signed: Profile) {
    if (likeLock.current || !currentFeed) return
    const requestedWork = workKeyRef.current
    const token = ++likeToken.current
    const previous = { ...currentLikes }
    const liked = !previous.liked
    const optimistic = { count: Math.max(0, previous.count + (liked ? 1 : -1)), liked }
    likeLock.current = true
    setLikePending(true)
    setNotice(null)
    setLikesFor({ key: requestedWork, value: optimistic })
    setFeedFor(current => current?.key === requestedWork
      ? { key: requestedWork, value: { ...current.value, likes: optimistic } }
      : current)
    markReportedCount(optimistic.count)
    try {
      const response = await api<{ ok?: boolean; likes?: SocialLikes }>('/api/network', {
        action: 'react',
        work: requestedWork,
        liked,
      }, signed.user.id)
      if (!sameWork(requestedWork) || token !== likeToken.current) return
      if (!response?.likes) throw new Error('invalid response')
      const confirmed = normalizeLikes(response.likes)
      setLikesFor({ key: requestedWork, value: confirmed })
      setFeedFor(current => current?.key === requestedWork
        ? { key: requestedWork, value: { ...current.value, likes: confirmed } }
        : current)
      markReportedCount(confirmed.count)
    } catch (error) {
      if (!sameWork(requestedWork) || token !== likeToken.current) return
      setLikesFor({ key: requestedWork, value: previous })
      setFeedFor(current => current?.key === requestedWork
        ? { key: requestedWork, value: { ...current.value, likes: previous } }
        : current)
      markReportedCount(previous.count)
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
      setNoticeMessage('error', issueMessage(error, locale, copy))
    } finally {
      if (token !== likeToken.current) return
      likeLock.current = false
      if (sameWork(requestedWork)) setLikePending(false)
    }
  }

  function toggleLike() {
    if (likeLock.current || !currentFeed) return
    if (profile) void sendLike(profile)
    else enter(signed => {
      void sendLike(signed)
    })
  }

  async function submitComment(body: string) {
    if (composerLock.current) return
    if (!profile) {
      setComposerError(copy.unauthorized)
      enter()
      return
    }
    const requestedWork = workKeyRef.current
    composerLock.current = true
    setComposerBusy(true)
    setComposerError('')
    setNotice(null)
    try {
      const response = await api<SocialFeed>('/api/network', {
        action: 'comment',
        work: requestedWork,
        body,
      }, profile.user.id)
      if (!sameWork(requestedWork)) return
      if (isSocialFeed(response)) applyFeed(response, requestedWork)
      else setReloadKey(value => value + 1)
      composerDraft.set('')
      setOrder('latest')
      setNoticeMessage('success', copy.commentDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      setComposerError(issueMessage(error, locale, copy))
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
    } finally {
      composerLock.current = false
      if (sameWork(requestedWork)) setComposerBusy(false)
    }
  }

  function prepareReply(comment: SocialComment) {
    setEditingId(null)
    editDraft.set('')
    setReplyTo(comment.id)
    replyDraft.set('')
    clearReplyError(comment.id)
    setNotice(null)
    if (comment.replies.length > visibleReplyLimit) {
      setExpandedReplies(current => {
        const next = new Set(current)
        next.add(comment.id)
        return next
      })
    }
  }

  function startReply(comment: SocialComment) {
    if (replyTo === comment.id) {
      setReplyTo(null)
      replyDraft.set('')
      clearReplyError(comment.id)
      return
    }
    if (!profile) {
      enter(() => prepareReply(comment))
      return
    }
    prepareReply(comment)
  }

  function cancelReply() {
    if (replyLock.current) return
    if (replyTo) clearReplyError(replyTo)
    setReplyTo(null)
    replyDraft.set('')
  }

  async function submitReply(comment: SocialComment, body: string) {
    if (replyLock.current) return
    if (!profile) {
      setReplyErrors(current => ({ ...current, [comment.id]: copy.unauthorized }))
      enter()
      return
    }
    const requestedWork = workKeyRef.current
    replyLock.current = true
    setReplyBusy(true)
    clearReplyError(comment.id)
    setNotice(null)
    try {
      const response = await api<SocialFeed>('/api/network', {
        action: 'comment',
        work: requestedWork,
        body,
        parent: comment.id,
      }, profile.user.id)
      if (!sameWork(requestedWork)) return
      if (isSocialFeed(response)) applyFeed(response, requestedWork)
      else setReloadKey(value => value + 1)
      setReplyTo(null)
      replyDraft.set('')
      setExpandedReplies(current => {
        const next = new Set(current)
        next.add(comment.id)
        return next
      })
      setNoticeMessage('success', copy.replyDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      setReplyErrors(current => ({ ...current, [comment.id]: issueMessage(error, locale, copy) }))
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
    } finally {
      replyLock.current = false
      if (sameWork(requestedWork)) setReplyBusy(false)
    }
  }

  function prepareEdit(comment: SocialComment) {
    setReplyTo(null)
    replyDraft.set('')
    setEditingId(comment.id)
    editDraft.set(comment.body)
    clearEditError(comment.id)
    setNotice(null)
  }

  function startEdit(comment: SocialComment) {
    if (editingId === comment.id) {
      cancelEdit()
      return
    }
    if (!profile) {
      enter(() => prepareEdit(comment))
      return
    }
    prepareEdit(comment)
  }

  function cancelEdit() {
    if (editLock.current) return
    if (editingId) clearEditError(editingId)
    setEditingId(null)
    editDraft.set('')
  }

  async function submitEdit(comment: SocialComment, body: string) {
    if (editLock.current) return
    if (!profile) {
      setEditErrors(current => ({ ...current, [comment.id]: copy.unauthorized }))
      enter()
      return
    }
    const requestedWork = workKeyRef.current
    editLock.current = true
    setEditBusy(true)
    clearEditError(comment.id)
    setNotice(null)
    try {
      const response = await api<SocialFeed>('/api/network', {
        action: 'editComment',
        id: comment.id,
        body,
      }, profile.user.id)
      if (!sameWork(requestedWork)) return
      if (isSocialFeed(response)) applyFeed(response, requestedWork)
      else setReloadKey(value => value + 1)
      setEditingId(null)
      editDraft.set('')
      setNoticeMessage('success', copy.editDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      setEditErrors(current => ({ ...current, [comment.id]: issueMessage(error, locale, copy) }))
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
    } finally {
      editLock.current = false
      if (sameWork(requestedWork)) setEditBusy(false)
    }
  }

  function prepareDelete(comment: SocialComment) {
    setDialogError('')
    setDialogBusy(false)
    setReportTarget(null)
    setDeleteTarget(comment)
  }

  function openDelete(comment: SocialComment) {
    if (!profile) {
      enter(() => prepareDelete(comment))
      return
    }
    prepareDelete(comment)
  }

  function closeDelete() {
    if (dialogBusy || dialogLock.current) return
    setDeleteTarget(null)
    setDialogError('')
  }

  async function confirmDelete() {
    if (!deleteTarget || dialogLock.current) return
    if (!profile) {
      setDialogError(copy.unauthorized)
      enter()
      return
    }
    const requestedWork = workKeyRef.current
    const targetId = deleteTarget.id
    dialogLock.current = true
    setDialogBusy(true)
    setDialogError('')
    setNotice(null)
    try {
      const response = await api<SocialFeed>('/api/network', {
        action: 'deleteComment',
        id: targetId,
      }, profile.user.id)
      if (!sameWork(requestedWork)) return
      if (isSocialFeed(response)) applyFeed(response, requestedWork)
      else setReloadKey(value => value + 1)
      if (replyTo === targetId) setReplyTo(null)
      if (editingId === targetId) setEditingId(null)
      setDeleteTarget(null)
      setNoticeMessage('success', copy.deleteDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      setDialogError(issueMessage(error, locale, copy))
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
    } finally {
      dialogLock.current = false
      if (sameWork(requestedWork)) setDialogBusy(false)
    }
  }

  function prepareReport(comment: SocialComment) {
    setDialogError('')
    setDialogBusy(false)
    setDeleteTarget(null)
    setReportReason('spam')
    reportNote.set('')
    setReportTarget(comment)
  }

  function openReport(comment: SocialComment) {
    if (!profile) {
      enter(() => prepareReport(comment))
      return
    }
    prepareReport(comment)
  }

  function closeReport() {
    if (dialogBusy || dialogLock.current) return
    setReportTarget(null)
    setDialogError('')
    reportNote.set('')
  }

  async function submitReport() {
    if (!reportTarget || dialogLock.current) return
    if (!profile) {
      setDialogError(copy.unauthorized)
      enter()
      return
    }
    const requestedWork = workKeyRef.current
    const targetId = reportTarget.id
    dialogLock.current = true
    setDialogBusy(true)
    setDialogError('')
    setNotice(null)
    try {
      await api<{ ok?: boolean; reported?: boolean }>('/api/network', {
        action: 'reportComment',
        id: targetId,
        reason: reportReason,
        note: reportNote.read().trim(),
      }, profile.user.id)
      if (!sameWork(requestedWork)) return
      setReportedIds(current => {
        const next = new Set(current)
        next.add(targetId)
        return next
      })
      setReportTarget(null)
      reportNote.set('')
      setNoticeMessage('success', copy.reportDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      setDialogError(issueMessage(error, locale, copy))
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
    } finally {
      dialogLock.current = false
      if (sameWork(requestedWork)) setDialogBusy(false)
    }
  }

  async function performVisibility(comment: SocialComment, action: 'hide' | 'restore', signed: Profile) {
    if (visibilityLocks.current.has(comment.id)) return
    const requestedWork = workKeyRef.current
    visibilityLocks.current.add(comment.id)
    setCommentPending(comment.id, true)
    setNotice(null)
    try {
      const response = await api<SocialFeed>('/api/network', {
        action: action === 'hide' ? 'hideComment' : 'restoreComment',
        id: comment.id,
      }, signed.user.id)
      if (!sameWork(requestedWork)) return
      if (isSocialFeed(response)) applyFeed(response, requestedWork)
      else setReloadKey(value => value + 1)
      if (action === 'hide') {
        if (replyTo === comment.id) setReplyTo(null)
        if (editingId === comment.id) setEditingId(null)
      }
      setNoticeMessage('success', action === 'hide' ? copy.hideDone : copy.restoreDone)
    } catch (error) {
      if (!sameWork(requestedWork)) return
      if (error instanceof ApiIssue && error.status === 401) window.dispatchEvent(new Event('focus'))
      setNoticeMessage('error', issueMessage(error, locale, copy))
    } finally {
      visibilityLocks.current.delete(comment.id)
      if (sameWork(requestedWork)) setCommentPending(comment.id, false)
    }
  }

  function changeVisibility(comment: SocialComment, action: 'hide' | 'restore') {
    if (visibilityLocks.current.has(comment.id)) return
    if (profile) {
      void performVisibility(comment, action, profile)
      return
    }
    enter(signed => {
      void performVisibility(comment, action, signed)
    })
  }

  function toggleReplies(commentId: string) {
    setExpandedReplies(current => {
      const next = new Set(current)
      if (next.has(commentId)) next.delete(commentId)
      else next.add(commentId)
      return next
    })
  }

  const handlers: CommentHandlers = {
    locale,
    copy,
    editingId,
    editDraft,
    editBusy,
    editErrors,
    replyTo,
    replyDraft,
    replyBusy,
    replyErrors,
    expandedReplies,
    reportedIds,
    pendingComments,
    startReply,
    cancelReply,
    clearReplyError,
    submitReply,
    startEdit,
    cancelEdit,
    clearEditError,
    submitEdit,
    openDelete,
    openReport,
    changeVisibility,
    toggleReplies,
  }

  return <section className="work-social" aria-labelledby={headingId} aria-busy={(showLoading || likePending) || undefined}>
    <header className="work-social__header">
      <div className="work-social__heading">
        <h2 id={headingId}>{copy.interaction}</h2>
        {currentFeed && <span>{countLabel}</span>}
      </div>
      <div className="work-social__toolbar sn-actions">
        {orderedComments.length > 1 && <GlassTabs size="sm" className="work-social__sort" aria-label={copy.sort}
          value={order} onValueChange={setOrder}
          options={[{value: 'latest', label: copy.latest}, {value: 'earliest', label: copy.earliest}]}/>}
        <GlassButton size="sm" tempo="quick" className="work-social__like"
          aria-pressed={currentLikes.liked} aria-label={likeLabel} data-swan-hint={likeAction}
          disabled={!currentFeed || likePending} aria-busy={likePending || undefined} onClick={toggleLike}>
          <HeartIcon filled={currentLikes.liked}/>{countFormatter(currentLikes.count)}
        </GlassButton>
      </div>
    </header>

    <div className="work-social__live" role="status" aria-live="polite" aria-atomic="true">
      {notice?.kind === 'success' ? notice.text : ''}
    </div>
    <div className="work-social__live work-social__live--error" role="alert" aria-live="assertive" aria-atomic="true">
      {notice?.kind === 'error' ? notice.text : ''}
    </div>

    {currentFeed ? <>
      {!currentFeed.comments.canComment
        ? <div className="work-social__signin" role="status">{copy.commentsClosed}</div>
        : !profile
          ? <div className="work-social__signin">
            <GlassButton size="sm" onClick={() => enter()}>{copy.signInToComment}</GlassButton>
          </div>
          : <div className="work-social__composer">
            <CommentForm copy={copy} draft={composerDraft} label={copy.composerLabel} placeholder={copy.composerPlaceholder}
              submitLabel={copy.post} busyLabel={copy.posting} busy={composerBusy} error={composerError}
              clearError={() => setComposerError('')} onSubmit={body => void submitComment(body)}/>
          </div>}

      {orderedComments.length === 0
        ? <p className="work-social__empty" role="status">{copy.emptyTitle}</p>
        : <div className="work-social__thread">
          <ol id={commentsListId} className="work-social__list" aria-label={copy.commentList}>
            {visibleComments.map(comment => <CommentCard key={comment.id} comment={comment} depth={0} handlers={handlers}/>)}
          </ol>
          {hiddenTopLevel > 0 && <GlassButton size="sm" tempo="quick" className="work-social__more" aria-expanded={commentsExpanded}
            aria-controls={commentsListId} onClick={() => setCommentsExpanded(value => !value)}>
            <Icon name="down" size={15}/>
            {commentsExpanded ? copy.commentsLess : replaceTokens(copy.commentsMore, { n: String(hiddenTopLevel) })}
          </GlassButton>}
        </div>}
    </> : showLoading
      ? <div className="work-social__loading" role="status" aria-live="polite" aria-busy="true">
        <span className="work-social__spinner" aria-hidden/>
        <span>{copy.loading}</span>
      </div>
      : <div className="work-social__load-error" role="alert">
        <Icon name="feedback" size={22}/>
        <div><strong>{copy.loadFailed}</strong><p>{loadMessage}</p></div>
        <GlassButton size="sm" onClick={() => setReloadKey(value => value + 1)} disabled={showLoading}>{copy.retry}</GlassButton>
      </div>}

    {deleteTarget && <Dialog title={copy.deleteTitle} onClose={closeDelete}>
      <div className="work-social-dialog">
        <p>{copy.deleteBody}</p>
        {dialogError && <p className="work-social__form-error" role="alert">{dialogError}</p>}
        <footer>
          <GlassButtonGroup size="sm" tempo="quick" className="bg-surface text-foreground" disabled={dialogBusy}
            aria-label={copy.deleteTitle} aria-busy={dialogBusy || undefined}>
            <GlassButtonGroupItem onClick={closeDelete}>{copy.cancel}</GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
            <GlassButtonGroupItem className="text-kind-removed work-social__submit" onClick={confirmDelete}>
              {dialogBusy ? copy.deleting : copy.deleteConfirm}
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </footer>
      </div>
    </Dialog>}

    {reportTarget && <Dialog title={copy.reportTitle} onClose={closeReport}>
      <form className="work-social-dialog work-social-dialog__form" noValidate onSubmit={event => {
        event.preventDefault()
        void submitReport()
      }}>
        <p>{replaceTokens(copy.reportIntro, { name: localizedAuthorName(reportTarget.author, copy) })}</p>
        <label>
          <span>{copy.reportReason}</span>
          <SwanSelect value={reportReason} disabled={dialogBusy} aria-label={copy.reportReason}
            onValueChange={value => setReportReason(value as ReportReason)}>
            {reportReasons.map(reason => <option key={reason} value={reason}>{copy[reason]}</option>)}
          </SwanSelect>
        </label>
        <ReportNote copy={copy} draft={reportNote} busy={dialogBusy}/>
        {dialogError && <p className="work-social__form-error" role="alert">{dialogError}</p>}
        <footer>
          <GlassButton size="sm" disabled={dialogBusy} onClick={closeReport}>{copy.cancel}</GlassButton>
          <GlassButton size="sm" type="submit" material="tinted" className="uc-primary work-social__submit" disabled={dialogBusy}
            aria-busy={dialogBusy || undefined}>
            {dialogBusy ? copy.reportSubmitting : copy.reportSubmit}
          </GlassButton>
        </footer>
      </form>
    </Dialog>}
  </section>
}
