import { localizedPath, SWAN_ORIGIN, type Locale } from '../../i18n.ts'

type Label = Record<Locale,string>
export const lang=(zh:string,en:string,ko:string,ja:string,tr:string):Label=>({zh,en,ko,ja,tr})
export type Example={
 id:string; title:Label; category:Label; summary:Label; topic:'life'|'business'|'creative'
 tags:string[]; author:string; html:true; group:'web'|'app'
}
export const originals:Example[]=[
 {
  id:'site-tide',author:'天鹅 UI',html:true,group:'web',topic:'life',
  title:lang('潮汐里 · 海岛旅行','Tide / Island stays','타이드 · 섬 여행','タイド · 島の宿','Tide · Ada konaklamaları'),
  category:lang('旅行预订','Travel booking','여행 예약','旅行予約','Seyahat'),
  summary:lang('切换海岛与房型，调整住宿天数和人数，查看完整行程。示例不会提交真实订单。','Explore islands and rooms, adjust your stay and preview an itinerary. No bookings are made.','섬과 객실을 고른 후 일정과 인원을 변경하세요. 예약은 진행되지 않습니다.','島と客室を選んで、滞在日数と人数を調整できます。実際の予約は行いません。','Adayı, oda tipini ve kişi sayısını seçerek planı incele. Gerçek rezervasyon yapılmaz.'),
  tags:['旅行','酒店','民宿','海岛','预约','风景','预订','landing page','travel','hotel','vacation','booking','hero','illustration','island']
 },
 {
  id:'site-atelier',author:'天鹅 UI',html:true,group:'web',topic:'creative',
  title:lang('折页 · 海报商店','Folio / Print shop','폴리오 · 포스터 숍','フォリオ · ポスター店','Folio · Baskı mağazası'),
  category:lang('独立设计商店','Design store','디자인 스토어','デザインストア','Tasarım mağazası'),
  summary:lang('浏览限量版画，预览装裱效果，选尺寸并加入购物袋。仅演示，不会收费。','Browse art prints, choose a size and frame, and try the shopping bag. No payments are taken.','판화를 감상하고 크기와 액자를 골라 장바구니에 담아 보세요. 결제되지 않습니다.','版画を見て、サイズと額装を選び、カートを試せます。決済は発生しません。','Baskıları keşfet, çerçeve ve boyut seçip çantana ekle. Ödeme yapılmaz.'),
  tags:['海报','创意','商店','海报设计','排版','购物车','商品','艺术','画廊','作品集','电商','art','collection','portfolio','gallery','shop','ecommerce','poster','cart']
 },
 {
  id:'site-arc',author:'天鹅 UI',html:true,group:'app',topic:'business',
  title:lang('弧线 · 电台数据台','Arc / Radio insights','아크 · 라디오 분석','アーク · ラジオ分析','Arc · Radyo analizi'),
  category:lang('数据看板','Dashboard','대시보드','ダッシュボード','Gösterge paneli'),
  summary:lang('用模拟收听数据查看趋势、对比节目、筛选单集并导出报表。','Explore listening trends, compare shows, filter episodes and export a report with sample data.','샘플 청취 데이터로 추이를 살피고 방송을 비교하거나 에피소드를 내보내세요.','サンプルの聴取データを使って、番組の比較、絞り込み、書き出しを試せます。','Örnek dinlenme verileriyle programları karşılaştır, bölümleri filtrele ve rapor indir.'),
  tags:['电台','分析','后台','音乐','播客','仪表盘','数据','图表','管理','表格','应用','app','dark','saas','podcast','analytics','dashboard','chart','table','radio']
 },
]
export const byExample=(id:string)=>originals.find(row=>row.id===id)
export const examplePath=(id:string)=>'/sites?project='+id
// Use the configured public origin even when the page runs behind a proxy or in a local preview.
export const exampleUrl=(id:string,locale:Locale)=>SWAN_ORIGIN+localizedPath(examplePath(id),locale)
