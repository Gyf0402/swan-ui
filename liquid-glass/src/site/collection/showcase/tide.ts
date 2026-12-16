import type { Locale } from '../../i18n.ts'

type Island = { name: string; place: string; note: string; extra: number }
type Room = { name: string; detail: string; rate: number }
type Moment = { time: string; title: string; body: string }
type Copy = {
  lang: string
  brand: string
  brandEn: string
  nav: [string, string, string]
  eyebrow: string
  titleA: string
  titleB: string
  intro: string
  primary: string
  secondary: string
  artAlt: string
  tideNow: string
  tideNote: string
  plannerTitle: string
  plannerHint: string
  islandLabel: string
  roomLabel: string
  nightsLabel: string
  guestsLabel: string
  less: string
  more: string
  summaryTitle: string
  from: string
  perNight: string
  nightsUnit: string
  guestsUnit: string
  plan: string
  planned: string
  reset: string
  planHint: string
  plannedHint: string
  islandOptions: Island[]
  rooms: Room[]
  momentsTitle: string
  moments: Moment[]
  footer: string
}

const text: Record<Locale, Copy> = {
  zh: {
    lang: 'zh-CN', brand: '潮汐里', brandEn: 'TIDE ISLAND STAYS',
    nav: ['岛居', '行程', '旅人手记'],
    eyebrow: '海岛旅居提案 · 第 04 期', titleA: '把日子，', titleB: '交给潮汐。',
    intro: '挑一座岛，留几晚给海风。沿着潮线找房间，把早餐、渡轮和日落排进同一张行程单。',
    primary: '开始选岛', secondary: '查看今日潮汐', artAlt: '蓝色海面、远岛与一轮暖色落日',
    tideNow: '今日潮位', tideNote: '退潮 14:26 · 适合环岛',
    plannerTitle: '慢慢选一间房', plannerHint: '所有价格与档期为演示数据，不会提交真实预订。',
    islandLabel: '选择海岛', roomLabel: '选择房型', nightsLabel: '入住晚数', guestsLabel: '出行人数',
    less: '减少', more: '增加', summaryTitle: '你的岛居行程', from: '合计约', perNight: '每晚起',
    nightsUnit: '晚', guestsUnit: '位', plan: '整理这份行程', planned: '行程已整理', reset: '重新调整',
    planHint: '演示行程，不会扣款或提交预订。', plannedHint: '已经排好。再到岛上慢慢决定。',
    islandOptions: [
      { name: '嵊泗 · 花鸟岛', place: '东海', note: '白色灯塔与慢行小径', extra: 0 },
      { name: '东山 · 南门湾', place: '闽南', note: '临海旧街与傍晚渔火', extra: 130 },
      { name: '涠洲 · 滴水丹屏', place: '北部湾', note: '火山礁岸与橘色落日', extra: 260 },
    ],
    rooms: [
      { name: '潮声一居', detail: '朝东 · 36㎡ · 双人早餐', rate: 780 },
      { name: '松影阁楼', detail: '带露台 · 48㎡ · 可住 4 人', rate: 1080 },
      { name: '礁石小院', detail: '独立小院 · 62㎡ · 户外浴缸', rate: 1480 },
    ],
    momentsTitle: '上岛以后，不赶时间。',
    moments: [
      { time: '06:40', title: '跟着退潮走一圈', body: '从灯塔后的小路下到礁石滩，潮池里还留着昨夜的海。' },
      { time: '17:20', title: '去渔港等一盏灯', body: '在堤岸挑一家小馆，让刚靠岸的渔获决定今晚的菜单。' },
      { time: '20:10', title: '把窗推到海风里', body: '没有节目单。听浪、翻书，或者早点睡，明早再去看海。' },
    ],
    footer: '潮汐里 · 原创交互示例 · 模拟预订与价格',
  },
  en: {
    lang: 'en', brand: 'Tide', brandEn: 'ISLAND STAYS',
    nav: ['Stays', 'Journey', 'Field notes'],
    eyebrow: 'Island stay notes · No. 04', titleA: 'Let the day follow', titleB: 'the tide.',
    intro: 'Pick an island and give a few nights to the sea breeze. Find a room along the shoreline, then fit breakfast, ferries and sunset into one quiet plan.',
    primary: 'Choose an island', secondary: 'See today’s tide', artAlt: 'A blue sea, distant islands and a warm setting sun',
    tideNow: 'Today’s tide', tideNote: 'Low tide 14:26 · Good for a coastal walk',
    plannerTitle: 'Find your room, slowly', plannerHint: 'Prices and dates are demonstration data. No booking will be made.',
    islandLabel: 'Island', roomLabel: 'Room', nightsLabel: 'Nights', guestsLabel: 'Guests',
    less: 'Decrease', more: 'Increase', summaryTitle: 'Your island plan', from: 'Estimated total', perNight: 'per night from',
    nightsUnit: 'nights', guestsUnit: 'guests', plan: 'Save this plan', planned: 'Plan ready', reset: 'Edit again',
    planHint: 'A demonstration itinerary. No charge and no reservation.', plannedHint: 'All set. You can decide the rest on the island.',
    islandOptions: [
      { name: 'Shengsi · Huaniao', place: 'East China Sea', note: 'A white lighthouse and quiet footpaths', extra: 0 },
      { name: 'Dongshan · Nanmen', place: 'Southern Fujian', note: 'Old seaside lanes and evening lanterns', extra: 130 },
      { name: 'Weizhou · Dishui', place: 'Gulf of Tonkin', note: 'Volcanic cliffs and orange sunsets', extra: 260 },
    ],
    rooms: [
      { name: 'Tide Studio', detail: 'East-facing · 36 m² · Breakfast for two', rate: 780 },
      { name: 'Pine Loft', detail: 'Terrace · 48 m² · Sleeps four', rate: 1080 },
      { name: 'Reef Courtyard', detail: 'Private yard · 62 m² · Outdoor bath', rate: 1480 },
    ],
    momentsTitle: 'Once you arrive, there is no hurry.',
    moments: [
      { time: '06:40', title: 'Walk out with the ebb', body: 'Take the path behind the lighthouse to the rocks, where tide pools keep the night sea.' },
      { time: '17:20', title: 'Wait for a lamp at the harbour', body: 'Pick a small table by the quay and let the day’s catch write the menu.' },
      { time: '20:10', title: 'Open the window to the breeze', body: 'No schedule. Listen to the waves, read, or sleep early and meet the sea again.' },
    ],
    footer: 'Tide · Original interactive study · Sample stays and prices',
  },
  ko: {
    lang: 'ko-KR', brand: '타이드', brandEn: 'ISLAND STAYS',
    nav: ['숙소', '일정', '여행 노트'],
    eyebrow: '섬 체류 제안 · 04호', titleA: '하루를 맡겨요,', titleB: '밀물과 썰물에.',
    intro: '섬 하나를 고르고 며칠을 바람에게 내어 주세요. 해안을 따라 방을 고르고 아침, 배, 노을을 한 장의 일정에 담아 보세요.',
    primary: '섬 고르기', secondary: '오늘의 조수 보기', artAlt: '푸른 바다와 먼 섬, 따뜻한 노을',
    tideNow: '오늘의 조위', tideNote: '간조 14:26 · 해안 산책에 좋아요',
    plannerTitle: '천천히 방을 골라요', plannerHint: '가격과 날짜는 예시이며 실제 예약은 진행되지 않습니다.',
    islandLabel: '섬 선택', roomLabel: '객실 선택', nightsLabel: '숙박', guestsLabel: '인원',
    less: '줄이기', more: '늘리기', summaryTitle: '나의 섬 일정', from: '예상 합계', perNight: '1박 기준',
    nightsUnit: '박', guestsUnit: '명', plan: '일정 정리하기', planned: '일정 완성', reset: '다시 조정',
    planHint: '예시 일정입니다. 결제나 예약은 진행되지 않습니다.', plannedHint: '정리됐어요. 나머지는 섬에서 천천히 정해요.',
    islandOptions: [
      { name: '성스 · 화냐오', place: '동중국해', note: '하얀 등대와 조용한 산책로', extra: 0 },
      { name: '둥산 · 난먼만', place: '민난', note: '바닷가 옛 골목과 저녁 불빛', extra: 130 },
      { name: '웨이저우 · 디수이', place: '통킹만', note: '화산 절벽과 주황빛 노을', extra: 260 },
    ],
    rooms: [
      { name: '파도 스튜디오', detail: '동향 · 36㎡ · 2인 조식', rate: 780 },
      { name: '소나무 로프트', detail: '테라스 · 48㎡ · 최대 4인', rate: 1080 },
      { name: '리프 안뜰', detail: '독채 마당 · 62㎡ · 야외 욕조', rate: 1480 },
    ],
    momentsTitle: '섬에 도착하면, 서두르지 않아요.',
    moments: [
      { time: '06:40', title: '썰물을 따라 걸어요', body: '등대 뒤 길로 바위 해안에 내려가면 조수 웅덩이에 밤바다가 남아 있어요.' },
      { time: '17:20', title: '어항에서 불빛을 기다려요', body: '부둣가 작은 식당에 앉아 오늘 들어온 해산물로 저녁을 정해요.' },
      { time: '20:10', title: '창을 활짝 열어요', body: '정해진 프로그램은 없어요. 파도를 듣거나 책을 읽고, 일찍 자고 내일 다시 바다를 만나요.' },
    ],
    footer: '타이드 · 독자 제작 인터랙션 예시 · 예시 숙박과 가격',
  },
  ja: {
    lang: 'ja-JP', brand: '潮汐里', brandEn: 'ISLAND STAYS',
    nav: ['島の宿', '旅程', '旅のノート'],
    eyebrow: '島の滞在提案 · 第 04 号', titleA: '日々を、', titleB: '潮にまかせる。',
    intro: '島をひとつ選び、海風に数泊をゆずる。潮の線に沿って部屋を探し、朝食も船も夕日も一つの旅程にまとめよう。',
    primary: '島を選ぶ', secondary: '今日の潮を見る', artAlt: '青い海と遠い島、暖かな夕日',
    tideNow: '今日の潮位', tideNote: '干潮 14:26 · 海岸散歩に',
    plannerTitle: 'ゆっくり部屋を選ぶ', plannerHint: '価格と日付はサンプルです。実際の予約は行われません。',
    islandLabel: '島を選ぶ', roomLabel: '客室', nightsLabel: '泊数', guestsLabel: '人数',
    less: '減らす', more: '増やす', summaryTitle: 'あなたの島の旅程', from: '合計目安', perNight: '1泊から',
    nightsUnit: '泊', guestsUnit: '名', plan: '旅程をまとめる', planned: '旅程をまとめました', reset: 'もう一度調整',
    planHint: 'サンプルの旅程です。決済や予約は行われません。', plannedHint: 'まとまりました。続きは島でゆっくり決めましょう。',
    islandOptions: [
      { name: '嵊泗 · 花鳥島', place: '東シナ海', note: '白い灯台と静かな小道', extra: 0 },
      { name: '東山 · 南門湾', place: '福建省南部', note: '海辺の旧街道と夕暮れの漁り火', extra: 130 },
      { name: '涠洲 · 滴水丹屏', place: 'トンキン湾', note: '火山の岩岸と橙色の夕日', extra: 260 },
    ],
    rooms: [
      { name: '潮騒スタジオ', detail: '東向き · 36㎡ · 朝食2名', rate: 780 },
      { name: '松影ロフト', detail: 'テラス付き · 48㎡ · 4名まで', rate: 1080 },
      { name: '岩の小さな庭', detail: '独立した庭 · 62㎡ · 屋外浴槽', rate: 1480 },
    ],
    momentsTitle: '島に着いたら、急がない。',
    moments: [
      { time: '06:40', title: '引き潮に合わせて歩く', body: '灯台の裏の小道から岩場へ。潮だまりに昨夜の海が残っています。' },
      { time: '17:20', title: '漁港で灯りを待つ', body: '岸壁の小さな店に座り、水揚げされた魚で今夜の一皿を決めよう。' },
      { time: '20:10', title: '窓いっぱいに海風を入れる', body: '予定はありません。波を聞き、本を読み、早く眠って明日また海へ。' },
    ],
    footer: '潮汐里 · オリジナル操作サンプル · サンプルの宿泊と料金',
  },
  tr: {
    lang: 'tr-TR', brand: 'Tide', brandEn: 'ISLAND STAYS',
    nav: ['Konaklamalar', 'Rota', 'Ada notları'],
    eyebrow: 'Ada konaklama notları · No. 04', titleA: 'Günün akışını', titleB: 'gelgite bırak.',
    intro: 'Bir ada seç, birkaç geceyi deniz esintisine ayır. Kıyı boyunca bir oda bul; kahvaltıyı, vapuru ve gün batımını sakin bir planda buluştur.',
    primary: 'Ada seç', secondary: 'Bugünün gelgitine bak', artAlt: 'Mavi deniz, uzak adalar ve sıcak gün batımı',
    tideNow: 'Bugünün gelgiti', tideNote: 'Alçak gelgit 14:26 · Kıyı yürüyüşü için uygun',
    plannerTitle: 'Odanı acele etmeden seç', plannerHint: 'Fiyatlar ve tarihler örnek veridir. Gerçek rezervasyon yapılmaz.',
    islandLabel: 'Ada seçimi', roomLabel: 'Oda seçimi', nightsLabel: 'Gece', guestsLabel: 'Kişi',
    less: 'Azalt', more: 'Artır', summaryTitle: 'Ada planın', from: 'Tahmini toplam', perNight: 'gecelik başlangıç',
    nightsUnit: 'gece', guestsUnit: 'kişi', plan: 'Planı hazırla', planned: 'Plan hazır', reset: 'Yeniden düzenle',
    planHint: 'Örnek bir plandır. Ödeme alınmaz, rezervasyon yapılmaz.', plannedHint: 'Hazır. Gerisini adada yavaşça karar verirsin.',
    islandOptions: [
      { name: 'Shengsi · Huaniao', place: 'Doğu Çin Denizi', note: 'Beyaz deniz feneri ve sakin patikalar', extra: 0 },
      { name: 'Dongshan · Nanmen', place: 'Güney Fujian', note: 'Eski kıyı sokakları ve akşam ışıkları', extra: 130 },
      { name: 'Weizhou · Dishui', place: 'Tonkin Körfezi', note: 'Volkanik kayalıklar ve turuncu gün batımları', extra: 260 },
    ],
    rooms: [
      { name: 'Gelgit Stüdyosu', detail: 'Doğuya bakar · 36 m² · İki kişilik kahvaltı', rate: 780 },
      { name: 'Çam Çatı Katı', detail: 'Teraslı · 48 m² · Dört kişiye kadar', rate: 1080 },
      { name: 'Resif Avlusu', detail: 'Özel avlu · 62 m² · Açık hava banyosu', rate: 1480 },
    ],
    momentsTitle: 'Adaya varınca acele yok.',
    moments: [
      { time: '06:40', title: 'Gelgit çekilirken yürü', body: 'Deniz fenerinin arkasındaki patikadan kayalıklara in; gelgit havuzlarında gece denizi kalır.' },
      { time: '17:20', title: 'Limanda bir ışık bekle', body: 'Rıhtımdaki küçük sofraya otur; günün avı akşam menünü belirlesin.' },
      { time: '20:10', title: 'Pencereyi esintiye aç', body: 'Program yok. Dalgaları dinle, kitap oku ya da erken uyu; yarın yine denize çık.' },
    ],
    footer: 'Tide · Özgün etkileşim örneği · Örnek konaklama ve fiyatlar',
  },
}

const numberLocale: Record<Locale, string> = {
  zh: 'zh-CN', en: 'en-US', ko: 'ko-KR', ja: 'ja-JP', tr: 'tr-TR',
}

function money(locale: Locale, value: number) {
  return '¥' + new Intl.NumberFormat(numberLocale[locale], { maximumFractionDigits: 0 }).format(value)
}

function total(copy: Copy, island: number, room: number, nights: number, guests: number) {
  const pickedIsland = copy.islandOptions[island]
  const pickedRoom = copy.rooms[room]
  return (pickedRoom.rate + pickedIsland.extra) * nights + Math.max(0, guests - 2) * 160
}

function dateLine(locale: Locale, nights: number) {
  const start = Date.UTC(2026, 5, 12)
  const end = start + nights * 86400000
  const formatter = new Intl.DateTimeFormat(numberLocale[locale], { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return formatter.format(start) + ' – ' + formatter.format(end)
}

const icon = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7 18c3-2.6 6-2.6 9 0s6 2.6 9 0M9 22c2.5-2 5-2 7.5 0s5 2 7.5 0M11 13.5c1.6-2.4 3.4-3.6 5.4-3.6 2.7 0 4.3 1.7 4.7 4.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`

export function tideHtml(locale: Locale): string {
  const copy = text[locale]
  const initialIsland = copy.islandOptions[0]
  const initialRoom = copy.rooms[0]
  const initialNights = 3
  const initialGuests = 2
  const initialTotal = total(copy, 0, 0, initialNights, initialGuests)
  const payload = JSON.stringify({
    ...copy,
    initialNights,
    initialGuests,
    currency: '¥',
  }).replace(/</g, '\\u003c')
  const islands = copy.islandOptions.map((item, index) => `<button type="button" role="radio" aria-checked="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-tide-island="${index}">
            <span class="island-top"><b>${item.name}</b><small>${item.place}</small></span>
            <span class="island-note">${item.note}</span>
          </button>`).join('\n          ')
  const rooms = copy.rooms.map((item, index) => `<button type="button" aria-pressed="${index === 0}" data-tide-room="${index}">
            <span class="room-glyph" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="room-copy"><b>${item.name}</b><small>${item.detail}</small></span>
            <span class="room-rate"><b>${money(locale, item.rate)}</b><small>${copy.perNight}</small></span>
          </button>`).join('\n          ')
  const moments = copy.moments.map((item, index) => `<article class="moment">
            <span class="moment-time">${item.time}</span>
            <div><span class="moment-index">0${index + 1}</span><h3>${item.title}</h3><p>${item.body}</p></div>
          </article>`).join('\n          ')
  return `<!doctype html>
<html lang="${copy.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
  <title>${copy.brand} · ${copy.brandEn}</title>
  <style>
    :root { color-scheme: light; --ink: #12323b; --muted: #557078; --paper: #f4f1e8; --card: #fbfaf5; --sea: #0b7480; --sea-deep: #07515b; --coral: #db7858; --line: rgba(18,50,59,.14); --soft: rgba(11,116,128,.1); font-family: "Avenir Next", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; scrollbar-width: thin; scrollbar-color: rgba(11,116,128,.42) transparent; }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
    ::-webkit-scrollbar-thumb { border: 3px solid transparent; border-radius: 999px; background: rgba(11,116,128,.42); background-clip: padding-box; }
    ::-webkit-scrollbar-thumb:hover { background: rgba(7,81,91,.66); background-clip: padding-box; }
    body { margin: 0; background: var(--paper); color: var(--ink); -webkit-font-smoothing: antialiased; overflow-x: hidden; }
    button { font: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--sea); outline-offset: 3px; }
    h1, h2, h3, p { margin: 0; }
    .wrap { width: min(100% - 56px, 1180px); margin-inline: auto; }
    .site-nav { height: 78px; display: flex; align-items: center; justify-content: space-between; gap: 24px; }
    .brand { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; color: inherit; font-weight: 700; letter-spacing: -.02em; }
    .mark { width: 30px; height: 30px; color: var(--sea); flex: none; }
    .brand small { display: block; font-size: 9px; letter-spacing: .16em; font-weight: 650; color: var(--muted); margin-top: 1px; }
    .nav-links { display: flex; align-items: center; gap: 30px; font-size: 13px; color: var(--muted); }
    .nav-links a { color: inherit; text-decoration: none; }
    .nav-links a:hover { color: var(--ink); }
    .nav-pill { padding: 9px 16px; border-radius: 999px; background: var(--ink); color: var(--paper) !important; }
    .hero { display: grid; grid-template-columns: 1.02fr .98fr; gap: 44px; align-items: center; padding: 40px 0 82px; }
    .eyebrow { display: inline-flex; align-items: center; gap: 9px; font-size: 12px; letter-spacing: .08em; color: var(--sea); text-transform: uppercase; font-weight: 650; }
    .eyebrow::before { content: ""; width: 24px; height: 1px; background: currentColor; }
    h1 { margin-top: 20px; font-family: "Iowan Old Style", "Songti SC", "Noto Serif SC", Georgia, serif; font-size: clamp(48px, 6.4vw, 82px); line-height: .98; letter-spacing: -.055em; font-weight: 500; }
    h1 em { display: block; font-style: italic; color: var(--sea); }
    .intro { margin-top: 25px; max-width: 47ch; color: var(--muted); font-size: 16px; line-height: 1.8; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 11px; margin-top: 31px; }
    .button { min-height: 44px; padding: 0 19px; border-radius: 999px; border: 1px solid var(--line); background: transparent; color: inherit; display: inline-flex; align-items: center; justify-content: center; gap: 9px; font-weight: 650; font-size: 13px; text-decoration: none; }
    .button.primary { background: var(--sea); color: white; border-color: var(--sea); box-shadow: 0 12px 24px -15px rgba(7,81,91,.75); }
    .button:hover { transform: translateY(-1px); }
    .button { transition: transform .18s ease, background .18s ease; }
    .hero-art { position: relative; min-height: 430px; border-radius: 30px; overflow: hidden; background: linear-gradient(155deg, #d8e9e7 0%, #91c7c7 34%, #2d8d96 62%, #155565 100%); isolation: isolate; box-shadow: 0 30px 70px -42px #083d47; }
    .sun { position: absolute; width: 155px; height: 155px; right: 48px; top: 54px; border-radius: 50%; background: #f2a272; box-shadow: 0 0 60px rgba(244,177,127,.65); }
    .far-island { position: absolute; inset: auto 0 32% 0; height: 32%; width: 100%; }
    .hero-art svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .tide-card { position: absolute; left: 22px; right: 22px; bottom: 22px; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 15px 17px; border-radius: 18px; color: #f7fbf9; background: rgba(5,54,63,.35); border: 1px solid rgba(255,255,255,.22); backdrop-filter: blur(14px); }
    .tide-card { scroll-margin-top: 24px; }
    .tide-card:target { outline: 2px solid white; outline-offset: 3px; }
    .tide-card b { display: block; font-size: 13px; letter-spacing: .02em; }
    .tide-card small { display: block; margin-top: 3px; font-size: 11px; opacity: .78; }
    .tide-level { text-align: right; font-variant-numeric: tabular-nums; }
    .tide-level strong { font-size: 22px; font-weight: 550; }
    .planner-shell { position: relative; margin-top: -34px; z-index: 3; }
    .planner { border-radius: 27px; background: rgba(251,250,245,.94); border: 1px solid var(--line); box-shadow: 0 26px 70px -46px rgba(19,58,65,.45); padding: 27px 28px; backdrop-filter: blur(18px); }
    .section-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; padding-bottom: 19px; border-bottom: 1px solid var(--line); }
    .section-head h2 { font-family: "Iowan Old Style", "Songti SC", Georgia, serif; font-size: 27px; font-weight: 550; letter-spacing: -.035em; }
    .section-head p { max-width: 36ch; font-size: 11.5px; line-height: 1.6; color: var(--muted); }
    .planner-grid { display: grid; grid-template-columns: 1.2fr .8fr; gap: 27px; padding-top: 23px; }
    .field + .field { margin-top: 21px; }
    .field-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
    .field-head label, .field-head span { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); font-weight: 700; }
    .island-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
    .island-grid button { text-align: left; min-height: 92px; padding: 12px; border-radius: 14px; border: 1px solid var(--line); background: rgba(255,255,255,.38); display: flex; flex-direction: column; justify-content: space-between; transition: background .18s, border-color .18s; }
    .island-grid button:hover { background: rgba(255,255,255,.8); }
    .island-grid button[aria-checked="true"] { background: var(--sea); border-color: var(--sea); color: white; }
    .island-grid button[aria-checked="true"] small, .island-grid button[aria-checked="true"] .island-note { color: rgba(255,255,255,.76); }
    .island-top { display: flex; justify-content: space-between; gap: 6px; align-items: baseline; }
    .island-top b { font-size: 12px; font-weight: 650; }
    .island-top small { font-size: 9px; color: var(--muted); white-space: nowrap; }
    .island-note { font-size: 10px; color: var(--muted); line-height: 1.45; }
    .room-list { display: grid; gap: 8px; }
    .room-list button { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 9px 10px; border: 1px solid var(--line); border-radius: 13px; background: rgba(255,255,255,.38); }
    .room-list button[aria-pressed="true"] { border-color: var(--sea); background: rgba(11,116,128,.075); }
    .room-glyph { width: 33px; height: 33px; border-radius: 9px; background: #dce9e5; flex: none; display: grid; grid-template-columns: repeat(3,1fr); gap: 2px; align-items: end; padding: 7px; }
    .room-glyph i { display: block; border-radius: 2px 2px 0 0; background: var(--sea); }
    .room-glyph i:nth-child(1) { height: 35%; opacity: .45; }
    .room-glyph i:nth-child(2) { height: 80%; opacity: .7; }
    .room-glyph i:nth-child(3) { height: 55%; }
    .room-copy { flex: 1; min-width: 0; }
    .room-copy b, .room-rate b { display: block; font-size: 12px; font-weight: 650; }
    .room-copy small, .room-rate small { display: block; color: var(--muted); font-size: 9.5px; margin-top: 2px; }
    .room-rate { text-align: right; flex: none; font-variant-numeric: tabular-nums; }
    .steppers { display: flex; align-items: center; gap: 8px; }
    .steps-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; }
    .stepper { display: flex; align-items: center; justify-content: space-between; gap: 8px; border: 1px solid var(--line); border-radius: 13px; padding: 5px 6px; }
    .stepper button { width: 30px; height: 30px; border: 0; border-radius: 50%; background: rgba(11,116,128,.1); color: var(--sea); font-size: 17px; line-height: 1; }
    .stepper output { font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .summary { display: flex; flex-direction: column; justify-content: space-between; border-radius: 19px; background: var(--ink); color: #eff7f4; padding: 21px; min-height: 100%; }
    .summary .kicker { font-size: 10px; letter-spacing: .13em; text-transform: uppercase; color: #a6c7c7; }
    .summary-place { margin-top: 24px; }
    .summary-place b { display: block; font-family: "Iowan Old Style", "Songti SC", Georgia, serif; font-size: 25px; line-height: 1.1; font-weight: 500; letter-spacing: -.035em; }
    .summary-place span { display: block; margin-top: 9px; color: #b2cccc; font-size: 11px; line-height: 1.55; }
    .price { margin: 24px 0 6px; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .price small { font-size: 10px; color: #a6c7c7; }
    .price strong { font-size: 30px; font-weight: 500; letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
    .price-detail { color: #b2cccc; font-size: 10.5px; line-height: 1.6; }
    .summary button { width: 100%; margin-top: 18px; }
    .summary .button { border-color: rgba(255,255,255,.18); color: #f5faf8; }
    .summary .button.primary { background: #e4efea; color: var(--ink); border-color: #e4efea; box-shadow: none; }
    .summary .button[hidden] { display: none; }
    .summary-note { margin-top: 10px; color: #9fbdbb; font-size: 10px; line-height: 1.55; min-height: 2.8em; }
    .moments { padding: 72px 0 84px; }
    .moments-head { display: flex; align-items: baseline; justify-content: space-between; gap: 18px; margin-bottom: 25px; }
    .moments-head h2 { font-family: "Iowan Old Style", "Songti SC", Georgia, serif; font-size: clamp(28px, 3.5vw, 42px); font-weight: 500; letter-spacing: -.045em; }
    .moment-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
    .moment { padding: 19px 0 0; border-top: 1px solid var(--line); }
    .moment-time { font-size: 11px; font-variant-numeric: tabular-nums; color: var(--sea); font-weight: 700; }
    .moment-index { display: block; margin-top: 25px; font-size: 10px; color: var(--muted); letter-spacing: .12em; }
    .moment h3 { margin-top: 7px; font-family: "Iowan Old Style", "Songti SC", Georgia, serif; font-size: 21px; line-height: 1.25; font-weight: 550; letter-spacing: -.025em; }
    .moment p { margin-top: 10px; color: var(--muted); font-size: 12px; line-height: 1.75; }
    .site-footer { display: flex; justify-content: space-between; gap: 16px; padding: 19px 0 28px; border-top: 1px solid var(--line); color: var(--muted); font-size: 10px; }
    @media (prefers-reduced-motion: no-preference) {
      .wave-a { animation: drift 9s ease-in-out infinite alternate; }
      .wave-b { animation: drift 12s ease-in-out infinite alternate-reverse; }
      @keyframes drift { to { transform: translateX(18px); } }
    }
    @media (max-width: 900px) {
      .hero { grid-template-columns: 1fr; gap: 26px; padding-top: 24px; }
      .hero-art { min-height: 330px; }
      .planner-grid { grid-template-columns: 1fr; }
      .summary { min-height: 310px; }
    }
    @media (max-width: 620px) {
      .wrap { width: min(100% - 30px, 1180px); }
      .site-nav { height: 64px; }
      .nav-links a:not(.nav-pill) { display: none; }
      .hero { padding-bottom: 64px; }
      h1 { font-size: clamp(45px, 14vw, 65px); }
      .hero-art { min-height: 290px; border-radius: 22px; }
      .tide-card { left: 12px; right: 12px; bottom: 12px; }
      .planner { padding: 20px 16px; border-radius: 21px; }
      .section-head { align-items: flex-start; flex-direction: column; gap: 8px; }
      .island-grid { grid-template-columns: 1fr; }
      .island-grid button { min-height: 69px; }
      .island-note { display: none; }
      .steps-row { grid-template-columns: 1fr; }
      .moments { padding: 50px 0 58px; }
      .moment-grid { grid-template-columns: 1fr; gap: 22px; }
      .moment-index { margin-top: 13px; }
      .site-footer { flex-direction: column; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="site-nav">
      <a class="brand" href="#top" aria-label="${copy.brand}">${icon}<span>${copy.brand}<small>${copy.brandEn}</small></span></a>
      <nav class="nav-links" aria-label="${copy.nav[0]}">
        <a href="#stay">${copy.nav[0]}</a>
        <a href="#plan">${copy.nav[1]}</a>
        <a href="#moments">${copy.nav[2]}</a>
        <a href="#stay" class="nav-pill">${copy.primary}</a>
      </nav>
    </header>
    <main id="top">
      <section class="hero" aria-labelledby="tide-title">
        <div>
          <span class="eyebrow">${copy.eyebrow}</span>
          <h1 id="tide-title">${copy.titleA}<em>${copy.titleB}</em></h1>
          <p class="intro">${copy.intro}</p>
          <div class="hero-actions">
            <a class="button primary" href="#stay">${copy.primary} <span aria-hidden="true">↘</span></a>
            <a class="button" href="#tide-now">${copy.secondary}</a>
          </div>
        </div>
        <div class="hero-art">
          <span class="sun"></span>
          <svg viewBox="0 0 600 430" preserveAspectRatio="none" role="img" aria-label="${copy.artAlt}">
            <path d="M0 250C90 190 135 225 210 214c82-12 122-57 208-33 78 22 113 13 182-21v270H0Z" fill="#1a6977" opacity=".7"/>
            <path d="M0 296c112-38 186 16 277-5 104-24 190-10 323 33v106H0Z" fill="#0c4f5c" opacity=".9"/>
            <path class="wave-a" d="M-40 338c110-24 178 20 273 0s193-15 407 26" fill="none" stroke="#c8eded" stroke-opacity=".7" stroke-width="2"/>
            <path class="wave-b" d="M-40 366c126-19 224 15 319-2s195 2 360 30" fill="none" stroke="#ecfafa" stroke-opacity=".4" stroke-width="1.3"/>
          </svg>
          <div class="tide-card" id="tide-now" tabindex="-1" role="region" aria-labelledby="tide-now-title">
            <div><b id="tide-now-title">${copy.tideNow}</b><small>${copy.tideNote}</small></div>
            <div class="tide-level"><strong>1.8<small> m</small></strong></div>
          </div>
        </div>
      </section>
      <section class="planner-shell" id="stay" aria-labelledby="stay-title">
        <div class="planner">
          <div class="section-head">
            <h2 id="stay-title">${copy.plannerTitle}</h2>
            <p>${copy.plannerHint}</p>
          </div>
          <div class="planner-grid">
            <div>
              <div class="field">
                <div class="field-head"><span id="tide-island-label">${copy.islandLabel}</span></div>
                <div class="island-grid" role="radiogroup" aria-labelledby="tide-island-label">
                  ${islands}
                </div>
              </div>
              <div class="field">
                <div class="field-head"><span>${copy.roomLabel}</span></div>
                <div class="room-list">
                  ${rooms}
                </div>
              </div>
              <div class="steps-row">
                <div class="stepper" role="group" aria-label="${copy.nightsLabel}">
                  <button type="button" data-tide-step="nights" data-delta="-1" aria-label="${copy.less} ${copy.nightsLabel}">−</button>
                  <output id="tide-nights" aria-live="polite">${initialNights} ${copy.nightsUnit}</output>
                  <button type="button" data-tide-step="nights" data-delta="1" aria-label="${copy.more} ${copy.nightsLabel}">+</button>
                </div>
                <div class="stepper" role="group" aria-label="${copy.guestsLabel}">
                  <button type="button" data-tide-step="guests" data-delta="-1" aria-label="${copy.less} ${copy.guestsLabel}">−</button>
                  <output id="tide-guests" aria-live="polite">${initialGuests} ${copy.guestsUnit}</output>
                  <button type="button" data-tide-step="guests" data-delta="1" aria-label="${copy.more} ${copy.guestsLabel}">+</button>
                </div>
              </div>
            </div>
            <aside class="summary" id="plan" aria-label="${copy.summaryTitle}">
              <div>
                <span class="kicker">${copy.summaryTitle}</span>
                <div class="summary-place"><b id="tide-island-name">${initialIsland.name}</b><span id="tide-room-name">${initialRoom.name} · ${initialRoom.detail}</span></div>
                <div class="price"><small>${copy.from}</small><strong id="tide-price">${money(locale, initialTotal)}</strong></div>
                <p class="price-detail"><span id="tide-dates">${dateLine(locale, initialNights)}</span> · <span id="tide-counts">${initialNights} ${copy.nightsUnit} / ${initialGuests} ${copy.guestsUnit}</span></p>
              </div>
              <div>
                <button class="button primary" type="button" data-tide-plan>${copy.plan}</button>
                <button class="button" type="button" data-tide-reset hidden>${copy.reset}</button>
                <p class="summary-note" id="tide-status" role="status" aria-live="polite">${copy.planHint}</p>
              </div>
            </aside>
          </div>
        </div>
      </section>
      <section class="moments" id="moments" aria-labelledby="moments-title">
        <div class="moments-head"><h2 id="moments-title">${copy.momentsTitle}</h2></div>
        <div class="moment-grid">
          ${moments}
        </div>
      </section>
    </main>
    <footer class="site-footer"><span>${copy.footer}</span><span>${copy.brand} / ${copy.brandEn}</span></footer>
  </div>
  <script>
    (function () {
      var data = ${payload};
      var state = { island: 0, room: 0, nights: data.initialNights, guests: data.initialGuests, planned: false };
      var numberLocale = ${JSON.stringify(numberLocale[locale])};
      var dateLocale = numberLocale;
      function $(selector) { return document.querySelector(selector); }
      function price() {
        return (data.rooms[state.room].rate + data.islandOptions[state.island].extra) * state.nights + Math.max(0, state.guests - 2) * 160;
      }
      function dates() {
        var start = Date.UTC(2026, 5, 12), end = start + state.nights * 86400000;
        var fmt = new Intl.DateTimeFormat(dateLocale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
        return fmt.format(start) + ' – ' + fmt.format(end);
      }
      function money(value) {
        return '¥' + new Intl.NumberFormat(numberLocale, { maximumFractionDigits: 0 }).format(value);
      }
      function render() {
        var island = data.islandOptions[state.island], room = data.rooms[state.room];
        document.querySelectorAll('[data-tide-island]').forEach(function (node) {
          var active = Number(node.dataset.tideIsland) === state.island;
          node.setAttribute('aria-checked', String(active));
          node.tabIndex = active ? 0 : -1;
        });
        document.querySelectorAll('[data-tide-room]').forEach(function (node) {
          node.setAttribute('aria-pressed', String(Number(node.dataset.tideRoom) === state.room));
        });
        $('#tide-island-name').textContent = island.name;
        $('#tide-room-name').textContent = room.name + ' · ' + room.detail;
        $('#tide-price').textContent = money(price());
        $('#tide-dates').textContent = dates();
        $('#tide-counts').textContent = state.nights + ' ' + data.nightsUnit + ' / ' + state.guests + ' ' + data.guestsUnit;
        $('#tide-nights').textContent = state.nights + ' ' + data.nightsUnit;
        $('#tide-guests').textContent = state.guests + ' ' + data.guestsUnit;
        var plan = $('[data-tide-plan]'), reset = $('[data-tide-reset]'), status = $('#tide-status');
        plan.textContent = state.planned ? data.planned : data.plan;
        reset.hidden = !state.planned;
        status.textContent = state.planned ? data.plannedHint : data.planHint;
      }
      document.addEventListener('click', function (event) {
        var target = event.target.closest('button');
        if (!target) return;
        if (target.dataset.tideIsland !== undefined) {
          state.island = Number(target.dataset.tideIsland); state.planned = false; render();
        } else if (target.dataset.tideRoom !== undefined) {
          state.room = Number(target.dataset.tideRoom); state.planned = false; render();
        } else if (target.dataset.tideStep) {
          var delta = Number(target.dataset.delta);
          if (target.dataset.tideStep === 'nights') state.nights = Math.max(1, Math.min(14, state.nights + delta));
          else state.guests = Math.max(1, Math.min(6, state.guests + delta));
          state.planned = false; render();
        } else if (target.hasAttribute('data-tide-plan')) {
          state.planned = true; render();
        } else if (target.hasAttribute('data-tide-reset')) {
          state.planned = false; render();
        }
      });
      document.addEventListener('keydown', function (event) {
        var target = event.target.closest('[data-tide-island]');
        if (!target) return;
        var count = data.islandOptions.length;
        var current = state.island;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') state.island = (current + 1) % count;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') state.island = (current - 1 + count) % count;
        else if (event.key === 'Home') state.island = 0;
        else if (event.key === 'End') state.island = count - 1;
        else return;
        event.preventDefault();
        state.planned = false;
        render();
        $('[data-tide-island="' + state.island + '"]').focus();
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
