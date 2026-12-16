import type { Locale } from '../../i18n.ts'

type Show = { name: string; kind: string; color: string; base: number; followers: number }
type Episode = { show: number; title: string; date: string; minutes: number; status: 'published' | 'draft'; lift: number }
type Copy = {
  lang: string
  brand: string
  brandSub: string
  nav: [string, string, string]
  simulate: string
  hello: string
  title: string
  intro: string
  rangeLabel: string
  ranges: [string, string, string]
  export: string
  exported: string
  kpiListens: string
  kpiCompletion: string
  kpiFollowers: string
  kpiDuration: string
  trendTitle: string
  metricListens: string
  metricCompletion: string
  chartNote: string
  showsTitle: string
  allShows: string
  shows: Show[]
  episodesTitle: string
  searchPlaceholder: string
  statusAll: string
  statusPublished: string
  statusDraft: string
  sortListens: string
  sortDate: string
  colEpisode: string
  colShow: string
  colDate: string
  colListens: string
  colCompletion: string
  colStatus: string
  statusLabels: [string, string]
  noEpisodes: string
  episodes: Episode[]
  reportTitle: string
  reportReady: string
  reportLine: string
  reportHint: string
  footer: string
  listensUnit: string
  minutesUnit: string
  followersUnit: string
}

const text: Record<Locale, Copy> = {
  zh: {
    lang: 'zh-CN', brand: '弧线', brandSub: 'ARC RADIO', nav: ['总览', '节目', '单集'], simulate: '模拟数据',
    hello: '晚安，编辑台', title: '今晚，谁在听？', intro: '从收听走势到单集留存，把节目的呼吸看清楚。所有数值均为演示数据。',
    rangeLabel: '时间范围', ranges: ['7 天', '30 天', '90 天'], export: '导出报表', exported: '报表已生成并开始下载',
    kpiListens: '总收听', kpiCompletion: '平均完播率', kpiFollowers: '订阅听众', kpiDuration: '平均收听时长',
    trendTitle: '收听趋势', metricListens: '收听量', metricCompletion: '完播率',
    chartNote: '切换节目或指标，查看按天聚合的模拟走势。',
    showsTitle: '节目对比', allShows: '全部节目',
    shows: [
      { name: '夜航', kind: '深夜谈话', color: '#6c9eff', base: 1380, followers: 12800 },
      { name: '低潮电台', kind: '城市声音', color: '#70d6bb', base: 1060, followers: 9400 },
      { name: '城市切片', kind: '纪实短篇', color: '#f6b06b', base: 810, followers: 7200 },
    ],
    episodesTitle: '单集表现', searchPlaceholder: '搜索单集或节目', statusAll: '全部状态', statusPublished: '已发布',
    statusDraft: '草稿', sortListens: '按收听', sortDate: '按日期', colEpisode: '单集', colShow: '节目', colDate: '日期',
    colListens: '收听', colCompletion: '完播', colStatus: '状态', statusLabels: ['已发布', '草稿'], noEpisodes: '没有匹配的单集，换个关键词试试。',
    episodes: [
      { show: 0, title: '凌晨两点的便利店', date: '05-18', minutes: 36, status: 'published', lift: 1.08 },
      { show: 1, title: '潮水退去后的港口', date: '05-17', minutes: 28, status: 'published', lift: 0.96 },
      { show: 2, title: '一条街的十二种声音', date: '05-15', minutes: 24, status: 'published', lift: 1.14 },
      { show: 0, title: '我们为什么害怕安静', date: '05-11', minutes: 42, status: 'published', lift: 0.92 },
      { show: 1, title: '晚班公交的最后一站', date: '05-09', minutes: 31, status: 'draft', lift: 0.81 },
      { show: 2, title: '修伞的人', date: '05-06', minutes: 19, status: 'published', lift: 1.02 },
      { show: 0, title: '把窗户留一条缝', date: '05-01', minutes: 38, status: 'draft', lift: 0.78 },
    ],
    reportTitle: '本周节目简报', reportReady: '报告已准备好', reportLine: '已汇总选中时间范围、节目与单集的模拟数据。',
    reportHint: '快捷报表会下载为 CSV 文件，仅用于演示。', footer: '弧线 ARC · 原创交互示例 · 模拟收听数据',
    listensUnit: '次', minutesUnit: '分钟', followersUnit: '人',
  },
  en: {
    lang: 'en', brand: 'Arc', brandSub: 'RADIO INSIGHTS', nav: ['Overview', 'Shows', 'Episodes'], simulate: 'Sample data',
    hello: 'Good evening, desk', title: 'Who is listening tonight?', intro: 'See how shows move from listening trends to episode retention. Every number here is sample data.',
    rangeLabel: 'Date range', ranges: ['7 days', '30 days', '90 days'], export: 'Export report', exported: 'Report created and downloading',
    kpiListens: 'Total listens', kpiCompletion: 'Avg. completion', kpiFollowers: 'Subscribers', kpiDuration: 'Avg. listen time',
    trendTitle: 'Listening trend', metricListens: 'Listens', metricCompletion: 'Completion',
    chartNote: 'Switch a show or metric to explore the daily sample trend.',
    showsTitle: 'Show comparison', allShows: 'All shows',
    shows: [
      { name: 'Night Flight', kind: 'Late-night talk', color: '#6c9eff', base: 1380, followers: 12800 },
      { name: 'Low Tide Radio', kind: 'City soundscapes', color: '#70d6bb', base: 1060, followers: 9400 },
      { name: 'City Slices', kind: 'Short documentaries', color: '#f6b06b', base: 810, followers: 7200 },
    ],
    episodesTitle: 'Episode performance', searchPlaceholder: 'Search episodes or shows', statusAll: 'All statuses',
    statusPublished: 'Published', statusDraft: 'Draft', sortListens: 'By listens', sortDate: 'By date', colEpisode: 'Episode',
    colShow: 'Show', colDate: 'Date', colListens: 'Listens', colCompletion: 'Completion', colStatus: 'Status', statusLabels: ['Published', 'Draft'],
    noEpisodes: 'No episodes match. Try another search.',
    episodes: [
      { show: 0, title: 'The convenience store at 2 a.m.', date: '05-18', minutes: 36, status: 'published', lift: 1.08 },
      { show: 1, title: 'The harbour after the tide', date: '05-17', minutes: 28, status: 'published', lift: 0.96 },
      { show: 2, title: 'Twelve sounds from one street', date: '05-15', minutes: 24, status: 'published', lift: 1.14 },
      { show: 0, title: 'Why quiet feels frightening', date: '05-11', minutes: 42, status: 'published', lift: 0.92 },
      { show: 1, title: 'Last stop on the night bus', date: '05-09', minutes: 31, status: 'draft', lift: 0.81 },
      { show: 2, title: 'The umbrella mender', date: '05-06', minutes: 19, status: 'published', lift: 1.02 },
      { show: 0, title: 'Leave the window ajar', date: '05-01', minutes: 38, status: 'draft', lift: 0.78 },
    ],
    reportTitle: 'This week in radio', reportReady: 'Report ready', reportLine: 'Sample totals are ready for the selected range, shows and episodes.',
    reportHint: 'The quick report downloads as a CSV file for demonstration.', footer: 'Arc · Original interactive study · Sample listening data',
    listensUnit: 'plays', minutesUnit: 'min', followersUnit: 'people',
  },
  ko: {
    lang: 'ko-KR', brand: '아크', brandSub: 'ARC RADIO', nav: ['개요', '프로그램', '에피소드'], simulate: '예시 데이터',
    hello: '안녕하세요, 편집 데스크', title: '오늘 밤, 누가 듣고 있나요?', intro: '청취 추이부터 에피소드 완주율까지 프로그램의 호흡을 살펴보세요. 모든 수치는 예시 데이터입니다.',
    rangeLabel: '기간', ranges: ['7일', '30일', '90일'], export: '보고서 내보내기', exported: '보고서를 만들고 다운로드를 시작했습니다',
    kpiListens: '총 청취', kpiCompletion: '평균 완주율', kpiFollowers: '구독자', kpiDuration: '평균 청취 시간',
    trendTitle: '청취 추이', metricListens: '청취량', metricCompletion: '완주율',
    chartNote: '프로그램이나 지표를 바꿔 일별 예시 추이를 살펴보세요.',
    showsTitle: '프로그램 비교', allShows: '모든 프로그램',
    shows: [
      { name: '야간 비행', kind: '심야 대화', color: '#6c9eff', base: 1380, followers: 12800 },
      { name: '저조 라디오', kind: '도시의 소리', color: '#70d6bb', base: 1060, followers: 9400 },
      { name: '도시 조각', kind: '다큐 단편', color: '#f6b06b', base: 810, followers: 7200 },
    ],
    episodesTitle: '에피소드 성과', searchPlaceholder: '에피소드나 프로그램 검색', statusAll: '모든 상태', statusPublished: '게시됨',
    statusDraft: '초안', sortListens: '청취순', sortDate: '날짜순', colEpisode: '에피소드', colShow: '프로그램', colDate: '날짜',
    colListens: '청취', colCompletion: '완주', colStatus: '상태', statusLabels: ['게시됨', '초안'], noEpisodes: '일치하는 에피소드가 없습니다. 다른 검색어를 입력해 보세요.',
    episodes: [
      { show: 0, title: '새벽 두 시의 편의점', date: '05-18', minutes: 36, status: 'published', lift: 1.08 },
      { show: 1, title: '썰물이 빠진 항구', date: '05-17', minutes: 28, status: 'published', lift: 0.96 },
      { show: 2, title: '한 거리의 열두 가지 소리', date: '05-15', minutes: 24, status: 'published', lift: 1.14 },
      { show: 0, title: '우리는 왜 고요함을 두려워할까', date: '05-11', minutes: 42, status: 'published', lift: 0.92 },
      { show: 1, title: '야간 버스의 마지막 정류장', date: '05-09', minutes: 31, status: 'draft', lift: 0.81 },
      { show: 2, title: '우산을 고치는 사람', date: '05-06', minutes: 19, status: 'published', lift: 1.02 },
      { show: 0, title: '창문을 조금 열어 두기', date: '05-01', minutes: 38, status: 'draft', lift: 0.78 },
    ],
    reportTitle: '이번 주 프로그램 브리핑', reportReady: '보고서가 준비되었습니다', reportLine: '선택한 기간과 프로그램, 에피소드의 예시 합계를 정리했습니다.',
    reportHint: '빠른 보고서는 CSV 파일로 다운로드됩니다. 예시 용도입니다.', footer: '아크 ARC · 독자 제작 인터랙션 예시 · 예시 청취 데이터',
    listensUnit: '회', minutesUnit: '분', followersUnit: '명',
  },
  ja: {
    lang: 'ja-JP', brand: 'アーク', brandSub: 'ARC RADIO', nav: ['概要', '番組', 'エピソード'], simulate: 'サンプルデータ',
    hello: 'こんばんは、編集デスク', title: '今夜、誰が聴いている？', intro: '聴取の推移からエピソードの完聴率まで、番組の呼吸を見つめます。数値はすべてサンプルです。',
    rangeLabel: '期間', ranges: ['7日', '30日', '90日'], export: 'レポートを書き出す', exported: 'レポートを作成しダウンロードを開始しました',
    kpiListens: '総聴取', kpiCompletion: '平均完聴率', kpiFollowers: '購読者', kpiDuration: '平均聴取時間',
    trendTitle: '聴取推移', metricListens: '聴取数', metricCompletion: '完聴率',
    chartNote: '番組や指標を切り替えて、日別のサンプル推移を確認できます。',
    showsTitle: '番組比較', allShows: '全番組',
    shows: [
      { name: '夜間飛行', kind: '深夜の対話', color: '#6c9eff', base: 1380, followers: 12800 },
      { name: '低潮ラジオ', kind: '街の音', color: '#70d6bb', base: 1060, followers: 9400 },
      { name: '街の切片', kind: 'ドキュメンタリー', color: '#f6b06b', base: 810, followers: 7200 },
    ],
    episodesTitle: 'エピソードの成績', searchPlaceholder: 'エピソードや番組を検索', statusAll: 'すべての状態', statusPublished: '公開済み',
    statusDraft: '下書き', sortListens: '聴取順', sortDate: '日付順', colEpisode: 'エピソード', colShow: '番組', colDate: '日付',
    colListens: '聴取', colCompletion: '完聴', colStatus: '状態', statusLabels: ['公開済み', '下書き'], noEpisodes: '一致するエピソードがありません。別の言葉で試してください。',
    episodes: [
      { show: 0, title: '午前二時のコンビニ', date: '05-18', minutes: 36, status: 'published', lift: 1.08 },
      { show: 1, title: '潮が引いた港', date: '05-17', minutes: 28, status: 'published', lift: 0.96 },
      { show: 2, title: '一本の通りの十二の音', date: '05-15', minutes: 24, status: 'published', lift: 1.14 },
      { show: 0, title: '静けさが怖い理由', date: '05-11', minutes: 42, status: 'published', lift: 0.92 },
      { show: 1, title: '夜行バスの終点', date: '05-09', minutes: 31, status: 'draft', lift: 0.81 },
      { show: 2, title: '傘を直す人', date: '05-06', minutes: 19, status: 'published', lift: 1.02 },
      { show: 0, title: '窓を少しだけ開けて', date: '05-01', minutes: 38, status: 'draft', lift: 0.78 },
    ],
    reportTitle: '今週の番組ブリーフ', reportReady: 'レポートの準備ができました', reportLine: '選択した期間・番組・エピソードのサンプル集計をまとめました。',
    reportHint: 'クイックレポートはCSVでダウンロードされます。デモ用です。', footer: 'アーク ARC · オリジナル操作サンプル · サンプル聴取データ',
    listensUnit: '回', minutesUnit: '分', followersUnit: '人',
  },
  tr: {
    lang: 'tr-TR', brand: 'Arc', brandSub: 'RADYO ANALİZİ', nav: ['Genel bakış', 'Programlar', 'Bölümler'], simulate: 'Örnek veri',
    hello: 'İyi akşamlar, editör masası', title: 'Bu gece kim dinliyor?', intro: 'Dinlenme eğiliminden bölüm tamamlama oranına kadar programların nabzını gör. Buradaki tüm sayılar örnek veridir.',
    rangeLabel: 'Tarih aralığı', ranges: ['7 gün', '30 gün', '90 gün'], export: 'Raporu dışa aktar', exported: 'Rapor oluşturuldu ve indirme başladı',
    kpiListens: 'Toplam dinlenme', kpiCompletion: 'Ort. tamamlama', kpiFollowers: 'Aboneler', kpiDuration: 'Ort. dinlenme süresi',
    trendTitle: 'Dinlenme eğilimi', metricListens: 'Dinlenme', metricCompletion: 'Tamamlama',
    chartNote: 'Günlük örnek eğilimi görmek için programı veya ölçütü değiştir.',
    showsTitle: 'Program karşılaştırması', allShows: 'Tüm programlar',
    shows: [
      { name: 'Gece Uçuşu', kind: 'Gece sohbeti', color: '#6c9eff', base: 1380, followers: 12800 },
      { name: 'Düşük Gelgit Radyosu', kind: 'Şehir sesleri', color: '#70d6bb', base: 1060, followers: 9400 },
      { name: 'Şehir Dilimleri', kind: 'Kısa belgesel', color: '#f6b06b', base: 810, followers: 7200 },
    ],
    episodesTitle: 'Bölüm performansı', searchPlaceholder: 'Bölüm veya program ara', statusAll: 'Tüm durumlar', statusPublished: 'Yayında',
    statusDraft: 'Taslak', sortListens: 'Dinlenmeye göre', sortDate: 'Tarihe göre', colEpisode: 'Bölüm', colShow: 'Program', colDate: 'Tarih',
    colListens: 'Dinlenme', colCompletion: 'Tamamlama', colStatus: 'Durum', statusLabels: ['Yayında', 'Taslak'], noEpisodes: 'Eşleşen bölüm yok. Başka bir arama dene.',
    episodes: [
      { show: 0, title: 'Gece ikide market', date: '05-18', minutes: 36, status: 'published', lift: 1.08 },
      { show: 1, title: 'Gelgit çekildikten sonra liman', date: '05-17', minutes: 28, status: 'published', lift: 0.96 },
      { show: 2, title: 'Bir sokağın on iki sesi', date: '05-15', minutes: 24, status: 'published', lift: 1.14 },
      { show: 0, title: 'Sessizlikten neden korkarız', date: '05-11', minutes: 42, status: 'published', lift: 0.92 },
      { show: 1, title: 'Gece otobüsünün son durağı', date: '05-09', minutes: 31, status: 'draft', lift: 0.81 },
      { show: 2, title: 'Şemsiye tamircisi', date: '05-06', minutes: 19, status: 'published', lift: 1.02 },
      { show: 0, title: 'Pencereyi aralık bırak', date: '05-01', minutes: 38, status: 'draft', lift: 0.78 },
    ],
    reportTitle: 'Bu haftanın program özeti', reportReady: 'Rapor hazır', reportLine: 'Seçilen aralık, program ve bölümlerin örnek toplamları hazırlandı.',
    reportHint: 'Hızlı rapor CSV dosyası olarak indirilir ve tanıtım amaçlıdır.', footer: 'Arc · Özgün etkileşim örneği · Örnek dinlenme verisi',
    listensUnit: 'kez', minutesUnit: 'dk', followersUnit: 'kişi',
  },
}

const numberLocale: Record<Locale, string> = {
  zh: 'zh-CN', en: 'en-US', ko: 'ko-KR', ja: 'ja-JP', tr: 'tr-TR',
}

const icon = `<svg class="arc-mark" viewBox="0 0 28 28" aria-hidden="true"><path d="M4 21c2-11 7-16 10-16s8 5 10 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8 21c1.8-6 3.8-9 6-9s4.2 3 6 9" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".6"/><circle cx="14" cy="21" r="2" fill="currentColor"/></svg>`

export function arcHtml(locale: Locale): string {
  const copy = text[locale]
  const payload = JSON.stringify(copy).replace(/</g, '\\u003c')
  const showButtons = copy.shows.map((show, index) => `<button type="button" class="show-row" data-arc-show="${index}" aria-pressed="false">
        <span class="show-dot" style="background:${show.color}"></span>
        <span><b>${show.name}</b><small>${show.kind}</small></span>
        <span class="show-meta">${show.followers.toLocaleString(numberLocale[locale])} ${copy.followersUnit}</span>
      </button>`).join('\n      ')
  return `<!doctype html>
<html lang="${copy.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
  <title>${copy.brand} · ${copy.brandSub}</title>
  <style>
    :root { color-scheme: dark; --bg: #0c0e13; --panel: #141822; --panel-2: #191e2a; --line: rgba(255,255,255,.085); --ink: #f2f5fb; --muted: #8e98ad; --blue: #7aa8ff; --mint: #71d7b9; --amber: #f3b36e; --coral: #f08472; font-family: "Avenir Next", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; scrollbar-width: thin; scrollbar-color: rgba(142,152,173,.38) transparent; }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
    ::-webkit-scrollbar-thumb { border: 3px solid transparent; border-radius: 999px; background: rgba(142,152,173,.38); background-clip: padding-box; }
    ::-webkit-scrollbar-thumb:hover { background: rgba(167,198,255,.62); background-clip: padding-box; }
    body { margin: 0; background: var(--bg); color: var(--ink); -webkit-font-smoothing: antialiased; overflow-x: hidden; }
    button,input { font: inherit; color: inherit; }
    button { cursor: pointer; }
    button:focus-visible,input:focus-visible,a:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
    h1,h2,h3,p { margin: 0; }
    [hidden] { display: none !important; }
    .app { display: grid; grid-template-columns: 196px 1fr; min-height: 100vh; }
    .side { padding: 25px 15px 22px 18px; border-right: 1px solid var(--line); background: #0a0c11; display: flex; flex-direction: column; position: sticky; top: 0; align-self: start; height: 100vh; }
    .arc-brand { display: inline-flex; align-items: center; gap: 9px; color: inherit; text-decoration: none; padding-inline: 5px; }
    .arc-mark { width: 24px; height: 24px; color: var(--blue); }
    .arc-brand b { display: block; font-size: 16px; letter-spacing: -.03em; line-height: 1; }
    .arc-brand small { display: block; margin-top: 4px; font-size: 8px; letter-spacing: .13em; color: var(--muted); font-weight: 700; }
    .side-nav { display: grid; gap: 4px; margin-top: 44px; }
    .side-nav a { display: flex; align-items: center; gap: 9px; padding: 9px 11px; border-radius: 9px; color: var(--muted); font-size: 12px; text-decoration: none; }
    .side-nav a:first-child,.side-nav a:hover { color: var(--ink); background: rgba(255,255,255,.06); }
    .side-nav a::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: currentColor; opacity: .6; }
    .sim-badge { margin-top: auto; display: inline-flex; align-items: center; gap: 7px; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--line); color: var(--muted); font-size: 10px; }
    .sim-badge i { display: block; width: 6px; height: 6px; border-radius: 50%; background: var(--mint); box-shadow: 0 0 10px rgba(113,215,185,.6); }
    .main { min-width: 0; padding: 25px 28px 34px; background: radial-gradient(ellipse at 75% 0%, rgba(65,104,194,.15), transparent 34%), var(--bg); }
    .topbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
    .topbar small { display: block; font-size: 11px; color: var(--muted); letter-spacing: .02em; }
    .topbar h1 { margin-top: 8px; font-size: clamp(25px, 3.2vw, 35px); letter-spacing: -.045em; line-height: 1.1; font-weight: 620; }
    .top-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
    .range-tabs { display: flex; padding: 3px; border: 1px solid var(--line); border-radius: 10px; background: rgba(255,255,255,.025); }
    .range-tabs button { border: 0; background: transparent; border-radius: 7px; padding: 7px 11px; color: var(--muted); font-size: 11px; }
    .range-tabs button[aria-pressed="true"] { background: rgba(255,255,255,.11); color: var(--ink); }
    .export-button { border: 1px solid rgba(122,168,255,.4); border-radius: 9px; padding: 8px 13px; background: rgba(75,119,224,.18); color: #c8dbff; font-size: 11px; font-weight: 650; }
    .export-button:hover { background: rgba(75,119,224,.3); }
    .intro { margin-top: 11px; color: var(--muted); font-size: 12px; line-height: 1.7; max-width: 65ch; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 25px; }
    .kpi { padding: 15px 15px 14px; border: 1px solid var(--line); border-radius: 13px; background: linear-gradient(145deg, rgba(255,255,255,.04), rgba(255,255,255,.015)); min-width: 0; }
    .kpi small { display: block; color: var(--muted); font-size: 10px; }
    .kpi strong { display: block; margin-top: 9px; font-size: clamp(20px, 2.4vw, 28px); line-height: 1; font-weight: 600; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
    .kpi em { display: inline-block; margin-top: 8px; font-style: normal; font-size: 10px; color: var(--mint); }
    .kpi em.down { color: var(--coral); }
    .workspace { display: grid; grid-template-columns: minmax(0,1.56fr) minmax(180px,.64fr); gap: 12px; margin-top: 12px; }
    .panel { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); padding: 17px; min-width: 0; }
    .panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .panel-head h2 { font-size: 13px; font-weight: 650; letter-spacing: -.015em; }
    .panel-head p { margin-top: 4px; color: var(--muted); font-size: 10px; line-height: 1.5; }
    .metric-tabs { display: flex; gap: 3px; flex: none; padding: 2px; border: 1px solid var(--line); border-radius: 8px; }
    .metric-tabs button { border: 0; border-radius: 6px; background: transparent; color: var(--muted); font-size: 10px; padding: 5px 8px; }
    .metric-tabs button[aria-pressed="true"] { background: rgba(255,255,255,.1); color: var(--ink); }
    .chart-shell { margin-top: 16px; border-radius: 10px; background: linear-gradient(180deg, rgba(79,119,214,.08), rgba(79,119,214,.01)); position: relative; }
    #arc-chart { width: 100%; height: 214px; display: block; overflow: visible; }
    .chart-legend { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 8px; color: var(--muted); font-size: 10px; }
    .chart-legend span { display: inline-flex; align-items: center; gap: 5px; }
    .chart-legend i { width: 6px; height: 6px; border-radius: 50%; background: var(--blue); display: block; }
    .chart-legend span:last-child i { background: var(--mint); }
    .shows { margin-top: 12px; }
    .shows-head { margin-bottom: 8px; }
    .show-list { display: grid; gap: 6px; }
    .show-row { display: flex; align-items: center; gap: 9px; width: 100%; text-align: left; border: 1px solid transparent; border-radius: 10px; background: rgba(255,255,255,.025); padding: 9px; }
    .show-row:hover { background: rgba(255,255,255,.055); }
    .show-row[aria-pressed="true"] { border-color: rgba(122,168,255,.45); background: rgba(86,125,213,.14); }
    .show-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
    .show-row > span:nth-child(2) { min-width: 0; flex: 1; }
    .show-row b { display: block; font-size: 11px; font-weight: 600; }
    .show-row small { display: block; margin-top: 2px; color: var(--muted); font-size: 9px; }
    .show-meta { flex: none; color: var(--muted); font-size: 9px; white-space: nowrap; }
    .report-box { margin-top: 11px; border-radius: 11px; padding: 11px; border: 1px dashed rgba(113,215,185,.35); background: rgba(113,215,185,.06); }
    .report-box b { display: block; font-size: 10px; color: var(--mint); }
    .report-box p { margin-top: 5px; color: var(--muted); font-size: 9.5px; line-height: 1.55; }
    .episodes { margin-top: 12px; }
    .episodes-head { align-items: center; flex-wrap: wrap; }
    .episode-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .episode-tools input { width: 160px; height: 32px; border: 1px solid var(--line); border-radius: 8px; background: rgba(255,255,255,.03); padding: 0 10px; font-size: 10px; color: var(--ink); }
    .episode-tools input::placeholder { color: #6f7a90; }
    .chip { border: 1px solid var(--line); background: transparent; border-radius: 8px; padding: 6px 9px; color: var(--muted); font-size: 10px; }
    .chip[aria-pressed="true"] { color: var(--ink); background: rgba(255,255,255,.09); }
    .table-wrap { margin-top: 12px; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th { text-align: left; color: var(--muted); font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; padding: 0 8px 8px; }
    td { padding: 10px 8px; border-top: 1px solid var(--line); font-size: 10.5px; vertical-align: middle; overflow-wrap: anywhere; }
    th:nth-child(1) { width: 34%; } th:nth-child(2) { width: 17%; } th:nth-child(3) { width: 11%; } th:nth-child(4) { width: 14%; } th:nth-child(5) { width: 17%; } th:nth-child(6) { width: 11%; }
    .ep-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .ep-play { border: 0; width: 22px; height: 22px; border-radius: 50%; background: rgba(122,168,255,.14); color: var(--blue); display: grid; place-items: center; font-size: 9px; flex: none; }
    .ep-title b { font-size: 11px; font-weight: 550; }
    .status-dot { display: inline-flex; align-items: center; gap: 5px; color: var(--muted); font-size: 9.5px; white-space: nowrap; }
    .status-dot::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--mint); }
    .status-dot[data-status="draft"]::before { background: var(--amber); }
    .completion { display: flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
    .bar { width: 45px; height: 4px; border-radius: 50px; background: rgba(255,255,255,.09); overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: inherit; background: var(--mint); }
    .empty-row { text-align: center; color: var(--muted); padding: 28px 10px; font-size: 11px; }
    .foot { display: flex; justify-content: space-between; gap: 12px; margin-top: 23px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--muted); font-size: 9.5px; }
    @media (prefers-reduced-motion: no-preference) {
      .kpi, .show-row, .chip, .export-button { transition: background .16s ease, border-color .16s ease, transform .16s ease; }
      .kpi:hover { transform: translateY(-1px); }
    }
    @media (max-width: 900px) {
      .app { grid-template-columns: 1fr; }
      .side { position: static; height: auto; border-right: 0; border-bottom: 1px solid var(--line); padding: 15px 21px; flex-direction: row; align-items: center; gap: 18px; flex-wrap: wrap; }
      .side-nav { display: flex; margin-top: 0; gap: 2px; }
      .side-nav a { padding: 7px 9px; }
      .sim-badge { margin-top: 0; margin-left: auto; padding: 6px 8px; }
      .main { padding: 21px; }
      .kpis { grid-template-columns: repeat(2, 1fr); }
      .workspace { grid-template-columns: 1fr; }
    }
    @media (max-width: 600px) {
      .side { padding: 13px 15px; gap: 10px; }
      .arc-brand small { display: none; }
      .side-nav a:nth-child(3) { display: none; }
      .sim-badge { margin-left: 0; }
      .main { padding: 18px 15px 26px; }
      .topbar { flex-direction: column; gap: 15px; }
      .top-actions { justify-content: flex-start; width: 100%; }
      .kpi { padding: 12px; }
      .kpi strong { font-size: 23px; }
      .panel { padding: 13px; }
      .panel-head { flex-direction: column; gap: 10px; }
      .episode-tools { width: 100%; }
      .episode-tools input { flex: 1; min-width: 130px; }
      th:nth-child(2), td:nth-child(2), th:nth-child(3), td:nth-child(3), th:nth-child(4), td:nth-child(4), th:nth-child(6), td:nth-child(6) { display: none; }
      th:nth-child(1) { width: 58%; } th:nth-child(5) { width: 42%; }
      .foot { flex-direction: column; }
    }
  </style>
</head>
<body>
  <div class="app">
    <aside class="side">
      <a class="arc-brand" href="#top" aria-label="${copy.brand}">${icon}<span><b>${copy.brand}</b><small>${copy.brandSub}</small></span></a>
      <nav class="side-nav" aria-label="${copy.nav[0]}"><a href="#trend">${copy.nav[0]}</a><a href="#shows">${copy.nav[1]}</a><a href="#episodes">${copy.nav[2]}</a></nav>
      <span class="sim-badge"><i></i>${copy.simulate}</span>
    </aside>
    <main class="main" id="top">
      <div class="topbar">
        <div><small>${copy.hello}</small><h1>${copy.title}</h1></div>
        <div class="top-actions">
          <div class="range-tabs" role="group" aria-label="${copy.rangeLabel}">
            ${copy.ranges.map((label, index) => `<button type="button" data-arc-range="${[7, 30, 90][index]}" aria-pressed="${index === 1}">${label}</button>`).join('\n            ')}
          </div>
          <button class="export-button" type="button" data-arc-report>${copy.export} <span aria-hidden="true">↓</span></button>
        </div>
      </div>
      <p class="intro">${copy.intro}</p>
      <section class="kpis" aria-label="${copy.trendTitle}">
        <article class="kpi"><small>${copy.kpiListens}</small><strong data-kpi="listens">—</strong><em data-kpi-trend="listens">+0%</em></article>
        <article class="kpi"><small>${copy.kpiCompletion}</small><strong data-kpi="completion">—</strong><em data-kpi-trend="completion">+0%</em></article>
        <article class="kpi"><small>${copy.kpiFollowers}</small><strong data-kpi="followers">—</strong><em data-kpi-trend="followers">+0%</em></article>
        <article class="kpi"><small>${copy.kpiDuration}</small><strong data-kpi="duration">—</strong><em data-kpi-trend="duration">+0%</em></article>
      </section>
      <div class="workspace">
        <section class="panel" id="trend" aria-labelledby="trend-title">
          <div class="panel-head">
            <div><h2 id="trend-title">${copy.trendTitle}</h2><p>${copy.chartNote}</p></div>
            <div class="metric-tabs" role="group" aria-label="${copy.trendTitle}">
              <button type="button" data-arc-metric="listens" aria-pressed="true">${copy.metricListens}</button>
              <button type="button" data-arc-metric="completion" aria-pressed="false">${copy.metricCompletion}</button>
            </div>
          </div>
          <div class="chart-shell"><svg id="arc-chart" viewBox="0 0 640 214" role="img" aria-label="${copy.trendTitle}"></svg></div>
          <div class="chart-legend"><span><i></i><span id="arc-legend-main">${copy.metricListens}</span></span><span><i></i><span id="arc-range-label">${copy.ranges[1]}</span></span></div>
        </section>
        <section class="panel shows" id="shows" aria-labelledby="shows-title">
          <div class="panel-head shows-head"><div><h2 id="shows-title">${copy.showsTitle}</h2></div></div>
          <div class="show-list" role="group" aria-label="${copy.showsTitle}">
            <button type="button" class="show-row" data-arc-show="all" aria-pressed="true"><span class="show-dot" style="background:#a9b9dc"></span><span><b>${copy.allShows}</b><small>${copy.simulate}</small></span></button>
            ${showButtons}
          </div>
          <div class="report-box" id="arc-report-box" hidden><b>${copy.reportReady}</b><p>${copy.reportLine}</p></div>
        </section>
      </div>
      <section class="panel episodes" id="episodes" aria-labelledby="episodes-title">
        <div class="panel-head episodes-head">
          <div><h2 id="episodes-title">${copy.episodesTitle}</h2></div>
          <div class="episode-tools">
            <input id="arc-search" type="search" data-arc-search aria-label="${copy.searchPlaceholder}" placeholder="${copy.searchPlaceholder}" autocomplete="off">
            <button type="button" class="chip" data-arc-status="all" aria-pressed="true">${copy.statusAll}</button>
            <button type="button" class="chip" data-arc-status="published" aria-pressed="false">${copy.statusPublished}</button>
            <button type="button" class="chip" data-arc-status="draft" aria-pressed="false">${copy.statusDraft}</button>
            <button type="button" class="chip" data-arc-sort="listens" aria-pressed="true">${copy.sortListens}</button>
            <button type="button" class="chip" data-arc-sort="date" aria-pressed="false">${copy.sortDate}</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>${copy.colEpisode}</th><th>${copy.colShow}</th><th>${copy.colDate}</th><th>${copy.colListens}</th><th>${copy.colCompletion}</th><th>${copy.colStatus}</th></tr></thead>
            <tbody id="arc-episodes"></tbody>
          </table>
        </div>
      </section>
      <footer class="foot"><span>${copy.footer}</span><span id="arc-export-status" role="status" aria-live="polite"></span></footer>
    </main>
  </div>
  <script>
    (function () {
      var data = ${payload};
      var state = { range: 30, show: 'all', metric: 'listens', query: '', status: 'all', sort: 'listens', reported: false };
      var locale = ${JSON.stringify(numberLocale[locale])};
      function $(selector) { return document.querySelector(selector); }
      function fmt(n) { return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n); }
      function daily(showIndex, day) {
        var show = data.shows[showIndex];
        var weekend = day % 7 === 0 || day % 7 === 6 ? 1.08 : 1;
        return Math.round(show.base * (0.88 + 0.15 * Math.sin((day + showIndex * 2) * 0.51) + 0.07 * Math.cos((day - showIndex) * 0.29)) * weekend);
      }
      function series(count, metric) {
        var points = [];
        var shows = state.show === 'all' ? [0, 1, 2] : [Number(state.show)];
        for (var i = 0; i < count; i++) {
          var sum = 0;
          shows.forEach(function (index) { sum += daily(index, i); });
          if (metric === 'completion') {
            var center = 68 + (state.show === 'all' ? 3.5 : 1.8) + Math.sin(i * 0.37 + shows[0]) * 2.1;
            points.push(Math.round((center + (sum % 5 - 2) * 0.22) * 10) / 10);
          } else {
            points.push(sum);
          }
        }
        return points;
      }
      function searchKey(value) {
        return value.normalize('NFC').toLocaleLowerCase(locale);
      }
      function currentEpisodes() {
        var rows = data.episodes.map(function (item, index) {
          return { item: item, index: index, listens: Math.round(daily(item.show, 8 + index) * item.lift * (state.range / 7) * 1.4), completion: Math.round(64 + item.lift * 12 + (index % 4) * 2) };
        });
        var q = searchKey(state.query.trim());
        rows = rows.filter(function (row) {
          if (state.show !== 'all' && row.item.show !== Number(state.show)) return false;
          if (state.status !== 'all' && row.item.status !== state.status) return false;
          if (q && searchKey(row.item.title + ' ' + data.shows[row.item.show].name).indexOf(q) === -1) return false;
          return true;
        });
        rows.sort(function (a, b) { return state.sort === 'date' ? b.item.date.localeCompare(a.item.date) : b.listens - a.listens; });
        return rows;
      }
      function renderChart(values) {
        var w = 640, h = 214, padX = 12, padTop = 18, padBottom = 18;
        var max = Math.max.apply(null, values) * 1.08, min = Math.min.apply(null, values) * 0.88;
        if (state.metric === 'completion') { max = Math.max.apply(null, values) + 3; min = Math.min.apply(null, values) - 3; }
        var span = max - min || 1;
        var coords = values.map(function (value, i) {
          var x = padX + (i / (values.length - 1)) * (w - padX * 2);
          var y = padTop + (1 - (value - min) / span) * (h - padTop - padBottom);
          return [x, y];
        });
        var line = coords.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
        var area = line + ' L' + (w - padX) + ' ' + (h - padBottom) + ' L' + padX + ' ' + (h - padBottom) + ' Z';
        var grid = '';
        for (var i = 0; i < 4; i++) {
          var gy = padTop + (i / 3) * (h - padTop - padBottom);
          grid += '<line x1="' + padX + '" y1="' + gy + '" x2="' + (w - padX) + '" y2="' + gy + '" stroke="rgba(255,255,255,.07)" stroke-width="1"/>';
        }
        var points = coords.map(function (p, i) {
          return i % Math.max(1, Math.round(coords.length / 7)) === 0 ? '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.4" fill="#a7c6ff"/>' : '';
        }).join('');
        var stroke = state.metric === 'completion' ? '#71d7b9' : '#7aa8ff';
        var fill = state.metric === 'completion' ? 'rgba(113,215,185,.14)' : 'rgba(122,168,255,.17)';
        $('#arc-chart').innerHTML = '<defs><linearGradient id="arcFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + stroke + '" stop-opacity=".27"/><stop offset="1" stop-color="' + stroke + '" stop-opacity="0"/></linearGradient></defs>' +
          grid + '<path d="' + area + '" fill="url(#arcFill)"/><path d="' + line + '" fill="none" stroke="' + stroke + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' + points;
      }
      function render() {
        var points = series(state.range, state.metric);
        var listenSeries = series(state.range, 'listens');
        var completionSeries = series(state.range, 'completion');
        var listens = listenSeries.reduce(function (a, b) { return a + b; }, 0);
        var completion = Math.round(completionSeries.reduce(function (a, b) { return a + b; }, 0) / completionSeries.length * 10) / 10;
        var followers = state.show === 'all' ? data.shows.reduce(function (a, s) { return a + s.followers; }, 0) : data.shows[Number(state.show)].followers;
        var duration = 31 + (state.show === 'all' ? 2 : Number(state.show) * 3);
        $('[data-kpi="listens"]').textContent = fmt(listens);
        $('[data-kpi="completion"]').textContent = completion + '%';
        $('[data-kpi="followers"]').textContent = fmt(followers);
        $('[data-kpi="duration"]').textContent = duration + ' ' + data.minutesUnit;
        $('[data-kpi-trend="listens"]').textContent = '+8.4%';
        $('[data-kpi-trend="completion"]').textContent = '+1.7%';
        $('[data-kpi-trend="followers"]').textContent = '+3.1%';
        $('[data-kpi-trend="duration"]').textContent = state.show === '1' ? '−0.8%' : '+2.2%';
        $('[data-kpi-trend="duration"]').className = state.show === '1' ? 'down' : '';
        document.querySelectorAll('[data-arc-range]').forEach(function (node) { node.setAttribute('aria-pressed', String(Number(node.dataset.arcRange) === state.range)); });
        document.querySelectorAll('[data-arc-show]').forEach(function (node) { node.setAttribute('aria-pressed', String(node.dataset.arcShow === state.show)); });
        document.querySelectorAll('[data-arc-metric]').forEach(function (node) { node.setAttribute('aria-pressed', String(node.dataset.arcMetric === state.metric)); });
        document.querySelectorAll('[data-arc-status]').forEach(function (node) { node.setAttribute('aria-pressed', String(node.dataset.arcStatus === state.status)); });
        document.querySelectorAll('[data-arc-sort]').forEach(function (node) { node.setAttribute('aria-pressed', String(node.dataset.arcSort === state.sort)); });
        $('#arc-legend-main').textContent = state.metric === 'completion' ? data.metricCompletion : data.metricListens;
        $('#arc-range-label').textContent = state.range + ' · ' + data.ranges[state.range === 7 ? 0 : state.range === 30 ? 1 : 2];
        renderChart(points);
        var rows = currentEpisodes();
        var body = $('#arc-episodes');
        body.innerHTML = '';
        if (!rows.length) {
          body.innerHTML = '<tr><td colspan="6" class="empty-row">' + data.noEpisodes + '</td></tr>';
        } else {
          rows.forEach(function (row) {
            var item = row.item, show = data.shows[item.show];
            var tr = document.createElement('tr');
            tr.setAttribute('data-arc-episode', String(row.index));
            tr.innerHTML = '<td><span class="ep-title"><span class="ep-play" aria-hidden="true">▶</span><b>' + item.title + '</b></span></td>' +
              '<td>' + show.name + '</td><td>' + item.date + '</td><td>' + fmt(row.listens) + '</td>' +
              '<td><span class="completion"><span class="bar"><i style="width:' + row.completion + '%"></i></span>' + row.completion + '%</span></td>' +
              '<td><span class="status-dot" data-status="' + item.status + '">' + data.statusLabels[item.status === 'published' ? 0 : 1] + '</span></td>';
            body.appendChild(tr);
          });
        }
        $('#arc-report-box').hidden = !state.reported;
      }
      function downloadReport() {
        var rows = currentEpisodes();
        var lines = [['episode', 'show', 'date', 'listens', 'completion', 'status'].join(',')];
        rows.forEach(function (row) {
          lines.push(['"' + row.item.title.replace(/"/g, '""') + '"', '"' + data.shows[row.item.show].name.replace(/"/g, '""') + '"', row.item.date, row.listens, row.completion, row.item.status].join(','));
        });
        var blob = new Blob(['\\ufeff' + lines.join('\\n')], { type: 'text/csv;charset=utf-8' });
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'arc-report-' + state.range + '.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1200);
      }
      document.addEventListener('click', function (event) {
        var target = event.target.closest('button');
        if (!target) return;
        if (target.dataset.arcRange !== undefined) { state.range = Number(target.dataset.arcRange); render(); }
        else if (target.dataset.arcShow !== undefined) { state.show = target.dataset.arcShow; render(); }
        else if (target.dataset.arcMetric !== undefined) { state.metric = target.dataset.arcMetric; render(); }
        else if (target.dataset.arcStatus !== undefined) { state.status = target.dataset.arcStatus; render(); }
        else if (target.dataset.arcSort !== undefined) { state.sort = target.dataset.arcSort; render(); }
        else if (target.hasAttribute('data-arc-report')) {
          state.reported = true;
          $('#arc-export-status').textContent = data.exported;
          render();
          downloadReport();
        }
      });
      $('#arc-search').addEventListener('input', function (event) {
        state.query = event.target.value;
        render();
      });
      render();
      parent.postMessage('swan:ready', '*');
      function announceFlow() {
        if (document.documentElement.scrollHeight > window.innerHeight + 96) parent.postMessage('swan:flow', '*');
      }
      window.addEventListener('message', function (event) {
        if (event.source === parent && event.data === 'swan:fit') announceFlow();
      });
      requestAnimationFrame(announceFlow);
    })();
  </script>
</body>
</html>`
}
