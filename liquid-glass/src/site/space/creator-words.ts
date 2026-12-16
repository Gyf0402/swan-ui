import type { Locale } from '../i18n'

const labels={
  open:['作品分析','Work analytics','작품 분석','作品の分析','Eser analizi'],
  overview:['数据概览','Overview','개요','概要','Genel bakış'],
  days90:['近 90 天','90 days','90일','90日','90 gün'],
  views:['详情浏览','Detail views','상세 조회','詳細の閲覧','Detay görüntüleme'],
  copies:['源码复制','Source copies','소스 복사','コードのコピー','Kod kopyalama'],
  saved:['期间有效收藏','Active saves in period','기간 내 유효 저장','期間中の有効な保存','Dönemdeki etkin kayıtlar'],
  remixes:['期间公开二创','Remixes in period','기간 내 공개 리믹스','期間中の公開アレンジ','Dönemdeki remiksler'],
  earned:['期间模拟分成','Demo earnings in period','기간 내 모의 수입','期間中の模擬収益','Dönemdeki demo kazancı'],
  totalRemixes:['公开二创','Public remixes','공개 리믹스','公開アレンジ','Herkese açık remiksler'],
  none:['还没有公开二创。','No public remixes yet.','아직 공개된 리믹스가 없습니다.','公開アレンジはまだありません。','Henüz herkese açık remiks yok.'],
  revenue:['累计模拟分成','Total demo earnings','누적 모의 수입','累計模擬収益','Toplam demo kazancı'],
  hold:['其中退款处理中','Held for refunds','환불 처리 중','うち返金処理中','İade için bekleyen'],
  sold:['有效订单','Active orders','유효한 주문','有効な注文','Geçerli siparişler'],
  offline:['本站未开通支付，没有可统计的收益。','Payments are unavailable on this site. There is no earnings data.','사이트 결제가 활성화되지 않아 수입 데이터가 없습니다.','このサイトでは支払いが無効のため、収益データはありません。','Bu sitede ödemeler kapalı. Kazanç verisi yok.'],
  unavailable:['未统计','No data','집계 안 됨','未集計','Veri yok'],
  disabled:['本站已暂停匿名浏览和复制统计。','Anonymous view and copy counts are paused.','익명 조회 및 복사 집계가 일시 중지되었습니다.','匿名の閲覧・コピー集計を停止中です。','Anonim görüntüleme ve kopyalama sayımları duraklatıldı.'],
  restricted:['该作品当前不统计源码复制。','Source copies are currently untracked for this work.','이 작품은 소스 복사 횟수를 집계하지 않습니다.','現在、この作品のコピーは集計されません。','Bu eser için kod kopyalamaları şu anda sayılmıyor.'],
  privacy:['北京时间。浏览和复制按匿名操作次数汇总，未记录的日期以横线表示。','Beijing time. Views and copies count anonymous actions. A dash marks days with no data.','베이징 시간 기준입니다. 조회와 복사는 익명으로 집계되며, 기록이 없는 날짜는 대시로 표시됩니다.','北京時間です。閲覧とコピーは匿名の操作回数です。記録のない日は横線で表示します。','Pekin saati. Görüntüleme ve kopyalamalar anonim olarak sayılır. Tire, veri olmayan günleri gösterir.'],
  saveInfo:['按收藏日期统计仍有效的收藏，排除本人和已停用账号。缺少日期的收藏仅计入累计。','Counts current saves by date, excluding your own and disabled accounts. Undated saves appear only in the total.','현재 유효한 저장을 날짜별로 집계합니다. 본인 및 비활성 계정은 제외되며, 날짜 없는 저장은 누적치에만 포함됩니다.','現在も有効な保存を日付別に表示。自分と停止中のアカウントは除き、日付のない保存は累計のみに含めます。','Kendi kayıtlarınız ve devre dışı hesaplar hariç, geçerli kayıtlar tarihe göre gösterilir. Tarihsizler yalnızca toplama dahildir.'],
  remixInfo:['仅显示当前公开的直接二创，按其最新发布时间统计。','Only direct public remixes are counted, by last publication date.','현재 공개된 직접 리믹스만 최근 게시일로 집계합니다.','直接の公開アレンジのみ、最新の公開日で集計します。','Yalnızca doğrudan ve herkese açık remiksler son yayım tarihine göre sayılır.'],
  incomeInfo:['按支付日期统计模拟分成，包含退款处理中金额，扣除已退款订单。','Demo earnings use the payment date and include pending refunds. Refunded orders are excluded.','모의 수입은 결제일 기준이며 환불 대기 금액을 포함하고 환불 완료 주문을 제외합니다.','模擬収益は支払日ごとに集計。返金処理中の金額を含み、返金済みの注文は除きます。','Demo kazancı ödeme tarihine göre hesaplanır. Bekleyen iadeler dahil, iade edilenler hariçtir.'],
  daily:['按日查看','Daily breakdown','일별 보기','日別の内訳','Günlük döküm'],
  date:['日期','Date','날짜','日付','Tarih'],
  trend:['变化趋势','Trend','추세','推移','Eğilim'],
  choose:['切换作品','Choose a work','작품 선택','作品を切り替え','Eser seç'],
} as const
export function creatorWords(locale:Locale){
  const i={zh:0,en:1,ko:2,ja:3,tr:4}[locale]
  return Object.fromEntries(Object.entries(labels).map(([key,row])=>[key,row[i]])) as Record<keyof typeof labels,string>
}
