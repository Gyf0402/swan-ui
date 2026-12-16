import type { Locale } from '../../i18n.ts'
import { byExample } from './manifest.ts'
import { arcHtml } from './arc.ts'
import { folioHtml } from './folio.ts'
import { tideHtml } from './tide.ts'

export const showcaseCopy = {
  zh: {
    copyLink: '复制链接', linkCopied: '已复制', manualLink: '无法自动复制，请手动复制此链接',
    preview: '实时预览', source: 'HTML 源码', copy: '复制 HTML', copied: '已复制 HTML', copyFailed: '复制失败，请重试',
    download: '下载 HTML', downloaded: '已下载 HTML', downloadFailed: '下载失败，请重试',
    original: '天鹅 UI 原创整页', demo: '交互演示 · 模拟数据', license: 'MIT 许可',
    openNote: '这是可直接打开的单文件 HTML，不加载外部脚本或图片。',
    aboutTitle: '关于这个案例', sourceTitle: '源码', files: 'index.html',
    relatedTitle: '相关推荐',
  },
  en: {
    copyLink: 'Copy link', linkCopied: 'Copied', manualLink: 'Couldn’t copy automatically. Copy this link manually.',
    preview: 'Live preview', source: 'HTML source', copy: 'Copy HTML', copied: 'HTML copied', copyFailed: 'Copy failed. Try again',
    download: 'Download HTML', downloaded: 'HTML downloaded', downloadFailed: 'Download failed. Try again',
    original: 'Original full page by Swan UI', demo: 'Interactive demo · Sample data', license: 'MIT license',
    openNote: 'A self-contained HTML file that opens directly without external scripts or images.',
    aboutTitle: 'About this example', sourceTitle: 'Source', files: 'index.html',
    relatedTitle: 'Related examples',
  },
  ko: {
    copyLink: '링크 복사', linkCopied: '복사됨', manualLink: '자동으로 복사할 수 없습니다. 이 링크를 직접 복사하세요.',
    preview: '실시간 미리보기', source: 'HTML 소스', copy: 'HTML 복사', copied: 'HTML 복사됨', copyFailed: '복사하지 못했습니다. 다시 시도하세요',
    download: 'HTML 다운로드', downloaded: 'HTML 다운로드됨', downloadFailed: '다운로드하지 못했습니다. 다시 시도하세요',
    original: '스완 UI 독자 제작 전체 페이지', demo: '상호작용 예시 · 예시 데이터', license: 'MIT 라이선스',
    openNote: '외부 스크립트나 이미지 없이 바로 열 수 있는 단일 HTML 파일입니다.',
    aboutTitle: '이 예시에 대해', sourceTitle: '소스', files: 'index.html',
    relatedTitle: '관련 예시',
  },
  ja: {
    copyLink: 'リンクをコピー', linkCopied: 'コピー済み', manualLink: '自動でコピーできませんでした。このリンクを手動でコピーしてください。',
    preview: 'ライブプレビュー', source: 'HTML ソース', copy: 'HTML をコピー', copied: 'HTML をコピーしました', copyFailed: 'コピーできませんでした。再試行してください',
    download: 'HTML をダウンロード', downloaded: 'HTML をダウンロードしました', downloadFailed: 'ダウンロードできませんでした。再試行してください',
    original: 'Swan UI オリジナルページ', demo: '操作サンプル · サンプルデータ', license: 'MIT ライセンス',
    openNote: '外部スクリプトや画像を使わず、そのまま開ける単一HTMLファイルです。',
    aboutTitle: 'この事例について', sourceTitle: 'ソース', files: 'index.html',
    relatedTitle: '関連する事例',
  },
  tr: {
    copyLink: 'Bağlantıyı kopyala', linkCopied: 'Kopyalandı', manualLink: 'Otomatik kopyalama başarısız oldu. Bu bağlantıyı elle kopyalayın.',
    preview: 'Canlı önizleme', source: 'HTML kaynağı', copy: 'HTML kopyala', copied: 'HTML kopyalandı', copyFailed: 'Kopyalanamadı. Tekrar dene',
    download: 'HTML indir', downloaded: 'HTML indirildi', downloadFailed: 'İndirilemedi. Tekrar dene',
    original: 'Swan UI özgün tam sayfa', demo: 'Etkileşimli demo · Örnek veri', license: 'MIT lisansı',
    openNote: 'Harici betik veya görsel yüklemeden doğrudan açılan tek dosyalık HTML.',
    aboutTitle: 'Bu örnek hakkında', sourceTitle: 'Kaynak', files: 'index.html',
    relatedTitle: 'İlgili örnekler',
  },
} as const

export function projectHtml(id: string, locale: Locale): string {
  if (id === 'site-tide') return tideHtml(locale)
  if (id === 'site-atelier') return folioHtml(locale)
  if (id === 'site-arc') return arcHtml(locale)
  return ''
}

export function projectReadme(id: string, locale: Locale): string {
  const project = byExample(id)
  if (!project) return ''
  const copy = showcaseCopy[locale]
  return [
    '# ' + project.title[locale],
    project.summary[locale],
    project.category[locale] + ' · ' + project.author,
    copy.original + ' · ' + copy.license,
    copy.demo,
    copy.openNote,
  ].join('\n\n') + '\n'
}
