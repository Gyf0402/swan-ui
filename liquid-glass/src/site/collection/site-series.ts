import type { L } from '../i18n.ts'
import { lang } from './showcase/manifest.ts'
import type { SiteRow } from './site-catalog.ts'

type Series = { id: string; title: L; guide: L; project: string; examples: string[] }

// Ordered by the interaction a visitor can explore. The examples are separate
// studies, not claims that their implementations are embedded in the page.
export const siteSeries: Series[] = [
  {
    id: 'booking',
    title: lang('旅行预订', 'Booking', '여행 예약', '旅行予約', 'Rezervasyon'),
    guide: lang(
      '在海岛民宿里规划行程，再试试按预算筛选和翻看电子票。',
      'Plan an island stay, then explore budget filters and a digital ticket.',
      '섬 여행 일정을 짜고 예산 필터와 디지털 티켓 예제를 살펴보세요.',
      '島での滞在を計画したら、予算の絞り込みや電子チケットも試してみましょう。',
      'Ada tatilini planla, ardından bütçe filtresini ve dijital bileti dene.',
    ),
    project: 'site-tide',
    examples: ['sample-budget-range-slider', 'sample-tilt-pass'],
  },
  {
    id: 'storefront',
    title: lang('商店购物', 'Storefront', '온라인 쇼핑', 'オンラインストア', 'Mağaza'),
    guide: lang(
      '挑选海报和画框，体验购物袋，再比较价格方案与登录表单。',
      'Choose a print and frame, try the bag, then compare pricing and sign-in patterns.',
      '포스터와 액자를 장바구니에 담아 보고 요금제와 로그인 양식을 비교하세요.',
      'ポスターと額を選んでバッグに追加し、料金プランやログインフォームも見比べてみましょう。',
      'Bir baskı ve çerçeve seçip sepete ekle. Fiyat tablosunu ve giriş formunu da incele.',
    ),
    project: 'site-atelier',
    examples: ['sample-tier-pricing', 'sample-glass-sign-in'],
  },
  {
    id: 'dashboard',
    title: lang('数据看板', 'Dashboards', '대시보드', 'ダッシュボード', 'Veri panosu'),
    guide: lang(
      '用电台数据对比节目，再试试表格排序和键盘快捷指令。',
      'Compare radio shows, then try table sorting and keyboard commands.',
      '라디오 프로그램을 비교하고 표 정렬과 키보드 명령도 사용해 보세요.',
      'ラジオ番組を比較し、表の並べ替えやキーボード操作も試してみましょう。',
      'Radyo programlarını karşılaştır. Tablo sıralamasını ve klavye komutlarını dene.',
    ),
    project: 'site-arc',
    examples: ['sample-signal-data-grid', 'sample-quick-command'],
  },
]

export function availableSeries(rows: SiteRow[]) {
  const byId = new Map(rows.map(row => [row.id, row]))
  return siteSeries.flatMap(series => {
    const cards = [series.project, ...series.examples].map(id => byId.get(id))
    // Hide the editorial link if its guide would refer to an unavailable study.
    return cards.every((row): row is SiteRow => !!row) ? [{ ...series, cards }] : []
  })
}
