import type { Locale } from '../../i18n.ts'

type Print = { title: string; series: string; note: string; base: number }
type Copy = {
  lang: string
  brand: string
  brandSub: string
  nav: [string, string, string]
  cart: string
  openBag: string
  closeBag: string
  eyebrow: string
  titleA: string
  titleB: string
  intro: string
  edition: string
  choosePrint: string
  chooseSize: string
  chooseFrame: string
  sizeLabels: [string, string, string]
  frameLabels: [string, string, string]
  frameNone: string
  frameBlack: string
  frameOak: string
  add: string
  added: string
  limitReached: string
  demoNote: string
  prints: Print[]
  craftTitle: string
  craft: [string, string, string]
  bagTitle: string
  bagEmpty: string
  bagHint: string
  subtotal: string
  remove: string
  decrease: string
  increase: string
  clear: string
  checkout: string
  checkoutNote: string
  footer: string
}

const maxQuantity = 9
const text: Record<Locale, Copy> = {
  zh: {
    lang: 'zh-CN', brand: '折页', brandSub: 'FOLIO PRINT SHOP', nav: ['版画', '纸与装裱', '关于'],
    cart: '购物袋', openBag: '打开购物袋', closeBag: '关闭购物袋',
    eyebrow: '限量印品 · 2026 春季', titleA: '把喜欢的颜色，', titleB: '挂进日常。',
    intro: '每一张都在小批量印刷后手工编号。选一幅版画，换一种装裱，让它成为房间里的一个小停顿。',
    edition: '限量 80 版 · 手工编号', choosePrint: '挑选版画', chooseSize: '画芯尺寸', chooseFrame: '装裱方式',
    sizeLabels: ['A5 · 小尺幅', 'A3 · 标准', 'A2 · 海报'], frameLabels: ['无框', '哑黑', '原木'],
    frameNone: '无框', frameBlack: '哑黑铝框', frameOak: '白橡木框', add: '加入购物袋', added: '已加入购物袋',
    limitReached: `同款、同尺寸、同装裱的版画最多可选 ${maxQuantity} 件。`,
    demoNote: '演示商店 · 不会创建订单或收费。',
    prints: [
      { title: '潮线 No. 1', series: '海岸系列', note: '蓝与留白，像退潮后的一道亮线。', base: 460 },
      { title: '赤陶圆弧', series: '形状练习', note: '暖色块与细线交叠，适合安静的角落。', base: 520 },
      { title: '夜航网格', series: '城市夜景', note: '钴蓝底色和反复出现的窗格节奏。', base: 580 },
    ],
    craftTitle: '一张印品，怎样抵达你家。',
    craft: ['小批量印刷，保留纸张纹理。', '每一张背面手写编号与签名。', '平板包装，边角都有额外保护。'],
    bagTitle: '你的购物袋', bagEmpty: '购物袋还是空的。挑一幅画，让墙面先说话。',
    bagHint: '仅演示装裱和价格，不会扣款。', subtotal: '小计', remove: '移除', decrease: '减少数量',
    increase: '增加数量', clear: '清空', checkout: '生成演示订单', checkoutNote: '演示订单已生成，没有付款发生。',
    footer: '折页 FOLIO · 原创交互示例 · 模拟商品与价格',
  },
  en: {
    lang: 'en', brand: 'Folio', brandSub: 'PRINT SHOP', nav: ['Prints', 'Paper & frames', 'About'],
    cart: 'Bag', openBag: 'Open shopping bag', closeBag: 'Close shopping bag',
    eyebrow: 'Limited prints · Spring 2026', titleA: 'Hang the colors you love', titleB: 'in everyday life.',
    intro: 'Each run is printed in a small batch and numbered by hand. Choose a print, try a frame, and give the room a quiet pause.',
    edition: 'Edition of 80 · Hand numbered', choosePrint: 'Choose a print', chooseSize: 'Print size', chooseFrame: 'Frame',
    sizeLabels: ['A5 · Small', 'A3 · Standard', 'A2 · Poster'], frameLabels: ['Unframed', 'Matte black', 'Oak'],
    frameNone: 'Unframed', frameBlack: 'Matte black aluminum', frameOak: 'White oak', add: 'Add to bag', added: 'Added to bag',
    limitReached: `Limit of ${maxQuantity} for this print, size and frame.`,
    demoNote: 'Demonstration shop. No order is created and no payment is taken.',
    prints: [
      { title: 'Tide Line No. 1', series: 'Coast series', note: 'Blue and openness, like a bright line left by the ebb.', base: 460 },
      { title: 'Terracotta Arc', series: 'Shape study', note: 'Warm blocks and fine lines for a quiet corner.', base: 520 },
      { title: 'Night Flight Grid', series: 'City after dark', note: 'Cobalt ground with the rhythm of repeating windows.', base: 580 },
    ],
    craftTitle: 'How a print reaches your wall.',
    craft: ['Small-batch printing keeps the grain of the paper.', 'Every print is numbered and signed on the back.', 'Flat-packed with extra protection at every corner.'],
    bagTitle: 'Your bag', bagEmpty: 'Your bag is empty. Pick a print and let the wall speak first.',
    bagHint: 'Framing and prices are for demonstration only. No payment is taken.', subtotal: 'Subtotal', remove: 'Remove',
    decrease: 'Decrease quantity', increase: 'Increase quantity', clear: 'Clear', checkout: 'Create demo order',
    checkoutNote: 'Demo order created. No payment was made.', footer: 'Folio · Original interactive study · Sample items and prices',
  },
  ko: {
    lang: 'ko-KR', brand: '폴리오', brandSub: 'FOLIO PRINT SHOP', nav: ['판화', '종이와 액자', '소개'],
    cart: '쇼핑백', openBag: '쇼핑백 열기', closeBag: '쇼핑백 닫기',
    eyebrow: '한정판 · 2026 봄', titleA: '좋아하는 색을,', titleB: '일상에 걸어 두세요.',
    intro: '작은 수량으로 인쇄한 뒤 하나하나 번호를 매깁니다. 판화를 고르고 액자를 바꾸며 방에 작은 쉼표를 더해 보세요.',
    edition: '80판 한정 · 수작업 번호', choosePrint: '판화 선택', chooseSize: '작품 크기', chooseFrame: '액자',
    sizeLabels: ['A5 · 작은 크기', 'A3 · 표준', 'A2 · 포스터'], frameLabels: ['액자 없음', '매트 블랙', '오크'],
    frameNone: '액자 없음', frameBlack: '매트 블랙 알루미늄', frameOak: '화이트 오크', add: '쇼핑백에 담기', added: '쇼핑백에 담았어요',
    limitReached: `같은 작품, 크기, 액자 조합은 최대 ${maxQuantity}개까지 담을 수 있습니다.`,
    demoNote: '데모 상점입니다. 주문이 생성되거나 결제되지 않습니다.',
    prints: [
      { title: '물결선 No. 1', series: '해안 시리즈', note: '썰물이 남긴 밝은 선처럼 푸른색과 여백을 담았어요.', base: 460 },
      { title: '테라코타 호', series: '형태 연습', note: '따뜻한 색면과 가는 선이 조용한 모서리에 어울려요.', base: 520 },
      { title: '야간 비행 격자', series: '도시의 밤', note: '코발트 바탕 위에 반복되는 창문의 리듬을 담았어요.', base: 580 },
    ],
    craftTitle: '한 장의 판화가 벽에 닿기까지.',
    craft: ['소량 인쇄로 종이의 결을 살립니다.', '모든 작품 뒷면에 번호와 서명을 남깁니다.', '모서리를 보호해 납작하게 포장합니다.'],
    bagTitle: '나의 쇼핑백', bagEmpty: '쇼핑백이 비어 있어요. 한 장 골라 벽에 먼저 말을 걸어 보세요.',
    bagHint: '액자와 가격은 예시이며 결제되지 않습니다.', subtotal: '합계', remove: '삭제',
    decrease: '수량 줄이기', increase: '수량 늘리기', clear: '비우기', checkout: '데모 주문 만들기',
    checkoutNote: '데모 주문이 만들어졌습니다. 결제는 진행되지 않았습니다.', footer: '폴리오 FOLIO · 독자 제작 인터랙션 예시 · 예시 상품과 가격',
  },
  ja: {
    lang: 'ja-JP', brand: '折頁', brandSub: 'FOLIO PRINT SHOP', nav: ['版画', '紙と額装', 'について'],
    cart: 'バッグ', openBag: 'ショッピングバッグを開く', closeBag: 'ショッピングバッグを閉じる',
    eyebrow: '限定版画 · 2026 春', titleA: '好きな色を、', titleB: '日々の壁へ。',
    intro: '小さなロットで刷り、一枚ずつ手作業で番号を入れています。版画を選び、額装を試して、部屋に小さな余白を。',
    edition: '80部限定 · 手書き番号', choosePrint: '版画を選ぶ', chooseSize: '作品サイズ', chooseFrame: '額装',
    sizeLabels: ['A5 · 小さめ', 'A3 · 標準', 'A2 · ポスター'], frameLabels: ['額なし', 'マットブラック', 'オーク'],
    frameNone: '額なし', frameBlack: 'マットブラックアルミ', frameOak: 'ホワイトオーク', add: 'バッグに入れる', added: 'バッグに入れました',
    limitReached: `同じ作品・サイズ・額装の組み合わせは ${maxQuantity} 点までです。`,
    demoNote: 'デモショップです。注文は作成されず、決済も発生しません。',
    prints: [
      { title: '潮線 No. 1', series: '海岸シリーズ', note: '引き潮のあとに残る明るい線のような、青と余白。', base: 460 },
      { title: 'テラコッタの弧', series: 'かたちの練習', note: '暖かな色面と細い線を、静かな隅に。', base: 520 },
      { title: '夜間飛行グリッド', series: '街の夜', note: 'コバルトの地に、窓のリズムを重ねました。', base: 580 },
    ],
    craftTitle: '一枚の版画が壁に届くまで。',
    craft: ['小ロット印刷で紙の質感を残します。', 'すべての作品の裏に番号と署名を入れます。', '角を守って平らに梱包します。'],
    bagTitle: 'ショッピングバッグ', bagEmpty: 'バッグは空です。一枚選んで、壁に最初の言葉を。',
    bagHint: '額装と価格はサンプルです。決済は行われません。', subtotal: '小計', remove: '削除',
    decrease: '数量を減らす', increase: '数量を増やす', clear: '空にする', checkout: 'デモ注文を作成',
    checkoutNote: 'デモ注文を作成しました。決済は行われていません。', footer: '折頁 FOLIO · オリジナル操作サンプル · サンプル商品と料金',
  },
  tr: {
    lang: 'tr-TR', brand: 'Folio', brandSub: 'PRINT SHOP', nav: ['Baskılar', 'Kâğıt ve çerçeve', 'Hakkında'],
    cart: 'Çanta', openBag: 'Alışveriş çantasını aç', closeBag: 'Alışveriş çantasını kapat',
    eyebrow: 'Sınırlı baskılar · Bahar 2026', titleA: 'Sevdiğin renkleri', titleB: 'günlük hayata as.',
    intro: 'Her seri küçük partide basılır ve elle numaralandırılır. Bir baskı seç, çerçeveyi dene ve odaya sakin bir mola ekle.',
    edition: '80 adet sınırlı · Elle numaralı', choosePrint: 'Baskı seç', chooseSize: 'Baskı boyutu', chooseFrame: 'Çerçeve',
    sizeLabels: ['A5 · Küçük', 'A3 · Standart', 'A2 · Poster'], frameLabels: ['Çerçevesiz', 'Mat siyah', 'Meşe'],
    frameNone: 'Çerçevesiz', frameBlack: 'Mat siyah alüminyum', frameOak: 'Beyaz meşe', add: 'Çantaya ekle', added: 'Çantaya eklendi',
    limitReached: `Bu baskı, boyut ve çerçeve seçimi için en fazla ${maxQuantity} adet ekleyebilirsin.`,
    demoNote: 'Tanıtım mağazasıdır. Sipariş oluşturulmaz, ödeme alınmaz.',
    prints: [
      { title: 'Gelgit Çizgisi No. 1', series: 'Kıyı serisi', note: 'Mavi ve boşluk, gelgitin bıraktığı parlak bir çizgi gibi.', base: 460 },
      { title: 'Terakota Yay', series: 'Biçim çalışması', note: 'Sıcak lekeler ve ince çizgiler sakin bir köşe için.', base: 520 },
      { title: 'Gece Uçuşu Izgarası', series: 'Şehrin gecesi', note: 'Kobalt zemin üzerinde tekrar eden pencerelerin ritmi.', base: 580 },
    ],
    craftTitle: 'Bir baskı duvarına nasıl ulaşır.',
    craft: ['Küçük partide baskı, kâğıdın dokusunu korur.', 'Her baskının arkası elle numaralandırılır ve imzalanır.', 'Köşeleri korunarak düz paketlenir.'],
    bagTitle: 'Çantan', bagEmpty: 'Çantan boş. Bir baskı seç, önce duvar konuşsun.',
    bagHint: 'Çerçeve ve fiyatlar yalnızca örnektir. Ödeme alınmaz.', subtotal: 'Ara toplam', remove: 'Kaldır',
    decrease: 'Adedi azalt', increase: 'Adedi artır', clear: 'Temizle', checkout: 'Demo sipariş oluştur',
    checkoutNote: 'Demo sipariş oluşturuldu. Ödeme yapılmadı.', footer: 'Folio · Özgün etkileşim örneği · Örnek ürün ve fiyatlar',
  },
}

const numberLocale: Record<Locale, string> = {
  zh: 'zh-CN', en: 'en-US', ko: 'ko-KR', ja: 'ja-JP', tr: 'tr-TR',
}
const sizeAdd = [0, 140, 280]
const frameAdd = [0, 180, 260]
const frameClasses = ['none', 'black', 'oak']

function money(locale: Locale, value: number) {
  return '¥' + new Intl.NumberFormat(numberLocale[locale], { maximumFractionDigits: 0 }).format(value)
}

const icon = `<svg class="folio-mark" viewBox="0 0 30 30" aria-hidden="true"><rect x="3" y="3" width="24" height="24" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 21 15 8l6 13M11.2 16.5h7.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`

function artSvg(index: number) {
  if (index === 0) return `<svg viewBox="0 0 360 450" aria-hidden="true"><rect width="360" height="450" fill="#e9e3d6"/><rect x="0" y="0" width="360" height="142" fill="#163c73"/><circle cx="263" cy="103" r="40" fill="#f1a36b"/><path d="M0 287c86-58 150-23 211-75s99-24 149-2v240H0Z" fill="#2259a7"/><path d="M0 342c97-49 175-35 241-8s88 4 119-14v130H0Z" fill="#102d55"/><path d="M0 301c94-43 151-12 210-50s104-25 150-6" fill="none" stroke="#f5f0e4" stroke-width="6"/><path d="M0 322c90-29 154-11 221-27" fill="none" stroke="#95c8ec" stroke-width="2.5"/></svg>`
  if (index === 1) return `<svg viewBox="0 0 360 450" aria-hidden="true"><rect width="360" height="450" fill="#e9d6c2"/><path d="M52 115c74-72 204-48 242 31 42 89-24 173-118 198-87 23-173-44-160-132 5-34 14-65 36-97Z" fill="#c85f45"/><circle cx="230" cy="172" r="68" fill="#e0a074"/><path d="M32 354c98-68 205-73 296-26" fill="none" stroke="#34231d" stroke-width="2"/><path d="M40 373c92-51 193-52 280-8" fill="none" stroke="#34231d" stroke-width="1" opacity=".55"/><rect x="38" y="56" width="22" height="22" fill="#20201d"/></svg>`
  return `<svg viewBox="0 0 360 450" aria-hidden="true"><rect width="360" height="450" fill="#152a5b"/><g fill="none" stroke="#7598e5" stroke-width="1.2" opacity=".75"><path d="M22 60h316M22 112h316M22 164h316M22 216h316M22 268h316M22 320h316M22 372h316M54 34v384M115 34v384M176 34v384M237 34v384M298 34v384"/></g><circle cx="176" cy="205" r="74" fill="#e8664d"/><path d="M102 205h148M176 131v148" stroke="#f6d5b6" stroke-width="3"/><circle cx="269" cy="92" r="14" fill="#e8c568"/><rect x="48" y="292" width="52" height="52" fill="#8fb3ee"/><rect x="237" y="268" width="32" height="32" fill="#f2f0e6"/></svg>`
}

function productCard(copy: Copy, locale: Locale, print: Print, index: number) {
  return `<button type="button" class="print-card" data-folio-print="${index}" aria-pressed="${index === 0}">
      <span class="print-art art-${index}" aria-hidden="true">${artSvg(index)}</span>
      <span class="print-copy"><small>${print.series}</small><b>${print.title}</b><span>${money(locale, print.base)} · ${copy.edition}</span></span>
    </button>`
}

export function folioHtml(locale: Locale): string {
  const copy = text[locale]
  const initial = copy.prints[0]
  const initialPrice = initial.base + sizeAdd[1] + frameAdd[1]
  const payload = JSON.stringify({
    ...copy,
    maxQuantity,
    sizeAdd,
    frameAdd,
    frameClasses,
  }).replace(/</g, '\\u003c')
  const artSlides = copy.prints.map((_, index) => `<div class="art-slide${index === 0 ? ' is-active' : ''}" data-art="${index}" aria-hidden="${index !== 0}">${artSvg(index)}</div>`).join('\n            ')
  const sizes = copy.sizeLabels.map((label, index) => `<button type="button" data-folio-size="${index}" aria-pressed="${index === 1}">${label}</button>`).join('\n            ')
  const frames = copy.frameLabels.map((label, index) => `<button type="button" data-folio-frame="${index}" aria-pressed="${index === 1}">${label}</button>`).join('\n            ')
  const prints = copy.prints.map((print, index) => productCard(copy, locale, print, index)).join('\n        ')
  const craft = copy.craft.map((item, index) => `<article><span>0${index + 1}</span><p>${item}</p></article>`).join('\n        ')
  return `<!doctype html>
<html lang="${copy.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
  <title>${copy.brand} · ${copy.brandSub}</title>
  <style>
    :root { color-scheme: light; --paper: #f1eee6; --paper-soft: #f8f5ee; --ink: #171714; --muted: #6e6a61; --line: rgba(23,23,20,.16); --blue: #214bc2; --coral: #d75a40; --display: "Iowan Old Style", "Songti SC", "Noto Serif SC", Georgia, serif; font-family: "Avenir Next", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; scrollbar-width: thin; scrollbar-color: rgba(33,75,194,.36) transparent; }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
    ::-webkit-scrollbar-thumb { border: 3px solid transparent; border-radius: 999px; background: rgba(33,75,194,.36); background-clip: padding-box; }
    ::-webkit-scrollbar-thumb:hover { background: rgba(33,75,194,.58); background-clip: padding-box; }
    body { margin: 0; background: var(--paper); color: var(--ink); -webkit-font-smoothing: antialiased; overflow-x: hidden; }
    button { font: inherit; color: inherit; cursor: pointer; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--blue); outline-offset: 3px; }
    h1,h2,h3,p { margin: 0; }
    [hidden] { display: none !important; }
    .wrap { width: min(100% - 56px, 1180px); margin-inline: auto; }
    .shop-nav { height: 76px; display: flex; align-items: center; justify-content: space-between; gap: 20px; border-bottom: 1px solid var(--line); }
    .folio-brand { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; color: inherit; }
    .folio-mark { width: 29px; height: 29px; color: var(--ink); flex: none; }
    .folio-brand b { display: block; font-family: var(--display); font-size: 23px; line-height: 1; letter-spacing: -.04em; }
    .folio-brand small { display: block; margin-top: 3px; font-size: 8px; letter-spacing: .15em; color: var(--muted); font-weight: 700; }
    .nav-center { display: flex; align-items: center; gap: 27px; font-size: 12px; color: var(--muted); }
    .nav-center a { color: inherit; text-decoration: none; }
    .nav-center a:hover { color: var(--ink); }
    .bag-button { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: transparent; border-radius: 999px; padding: 9px 14px; font-size: 12px; font-weight: 650; }
    .bag-button:hover { background: var(--paper-soft); }
    .bag-count { min-width: 20px; height: 20px; border-radius: 50%; background: var(--ink); color: var(--paper); display: inline-grid; place-items: center; font-size: 10px; font-variant-numeric: tabular-nums; }
    .hero { display: grid; grid-template-columns: .88fr 1.12fr; gap: 46px; align-items: center; padding: 37px 0 46px; }
    .eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 11px; text-transform: uppercase; letter-spacing: .1em; color: var(--coral); font-weight: 700; }
    .eyebrow::before { content: ""; width: 22px; height: 1px; background: currentColor; }
    .hero h1 { margin-top: 17px; font-family: var(--display); font-size: clamp(42px, 5.4vw, 68px); line-height: 1.03; letter-spacing: -.055em; font-weight: 500; }
    .hero h1 em { display: block; font-weight: 400; color: var(--blue); }
    .hero-copy { margin-top: 20px; max-width: 42ch; color: var(--muted); font-size: 14px; line-height: 1.8; }
    .hero-note { margin-top: 21px; display: inline-flex; align-items: center; gap: 9px; font-size: 11px; color: var(--muted); }
    .hero-note::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: var(--coral); }
    .studio { display: grid; grid-template-columns: 1fr 1fr; gap: 31px; align-items: stretch; }
    .showcase-view { border-radius: 25px; background: #d9d2c4; border: 1px solid var(--line); padding: 24px; display: flex; flex-direction: column; justify-content: center; min-height: 435px; position: relative; overflow: hidden; }
    .showcase-view::before { content: ""; position: absolute; inset: 0; background: radial-gradient(circle at 80% 12%, rgba(255,255,255,.55), transparent 38%), linear-gradient(160deg, rgba(255,255,255,.12), transparent); pointer-events: none; }
    .frame { position: relative; z-index: 1; width: min(64%, 285px); aspect-ratio: 4 / 5; margin: 4px auto 0; padding: 13px; background: #1c1c1a; box-shadow: 0 28px 45px -28px rgba(28,20,12,.7); transition: background .24s ease, padding .24s ease, box-shadow .24s ease; }
    .frame[data-frame="none"] { background: #e7e1d5; padding: 0; box-shadow: 0 17px 35px -23px rgba(28,20,12,.38); }
    .frame[data-frame="oak"] { background: linear-gradient(100deg, #c69e70, #e1c198 46%, #b1885e); padding: 15px; }
    .art-stage { width: 100%; height: 100%; position: relative; overflow: hidden; background: #e9e3d6; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
    .art-stage::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 32px rgba(255,255,255,.12); pointer-events: none; }
    .art-slide { position: absolute; inset: 0; opacity: 0; transition: opacity .26s ease; }
    .art-slide.is-active { opacity: 1; }
    .art-slide svg { display: block; width: 100%; height: 100%; }
    .view-label { position: absolute; z-index: 2; left: 18px; bottom: 17px; display: inline-flex; align-items: center; gap: 7px; padding: 7px 10px; border-radius: 999px; background: rgba(248,245,238,.78); backdrop-filter: blur(8px); font-size: 10px; color: #34312c; }
    .view-label::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--coral); }
    .control-panel { display: flex; flex-direction: column; justify-content: space-between; gap: 22px; padding: 8px 0; }
    .print-heading small { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: .12em; color: var(--muted); font-weight: 700; }
    .print-heading h2 { margin-top: 8px; font-family: var(--display); font-size: 33px; line-height: 1.08; letter-spacing: -.04em; font-weight: 500; }
    .print-heading p { margin-top: 10px; color: var(--muted); font-size: 12px; line-height: 1.7; max-width: 36ch; }
    .options { display: grid; gap: 16px; }
    .option-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; }
    .option-head b { font-size: 10px; letter-spacing: .11em; text-transform: uppercase; }
    .option-head small { font-size: 10px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .segmented { display: flex; flex-wrap: wrap; gap: 5px; padding: 4px; background: rgba(23,23,20,.055); border-radius: 12px; }
    .segmented button { flex: 1; min-width: 72px; border: 0; border-radius: 9px; padding: 8px 9px; background: transparent; font-size: 11px; color: var(--muted); }
    .segmented button[aria-pressed="true"] { background: var(--paper-soft); color: var(--ink); box-shadow: 0 1px 6px rgba(34,28,20,.12); font-weight: 650; }
    .purchase-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-top: 16px; border-top: 1px solid var(--line); }
    .price-stack small { display: block; font-size: 10px; color: var(--muted); }
    .price-stack strong { display: block; margin-top: 3px; font-family: var(--display); font-size: 27px; font-weight: 500; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
    .add-button { border: 0; border-radius: 999px; background: var(--ink); color: var(--paper-soft); min-height: 43px; padding: 0 20px; font-size: 12px; font-weight: 650; transition: transform .18s ease, background .18s ease; }
    .add-button:hover { transform: translateY(-1px); background: var(--blue); }
    .demo-note { font-size: 10px; color: var(--muted); line-height: 1.55; }
    .add-status { min-height: 1.5em; margin-top: 8px; font-size: 10px; color: var(--blue); }
    .print-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 26px 0 62px; }
    .print-card { display: flex; gap: 12px; align-items: center; text-align: left; padding: 10px; border: 1px solid var(--line); border-radius: 15px; background: rgba(248,245,238,.36); transition: border-color .18s, background .18s, transform .18s; }
    .print-card:hover { background: rgba(248,245,238,.8); transform: translateY(-2px); }
    .print-card[aria-pressed="true"] { border-color: var(--blue); background: var(--paper-soft); box-shadow: 0 12px 28px -23px #11245e; }
    .print-art { width: 61px; aspect-ratio: 4/5; overflow: hidden; border-radius: 6px; flex: none; display: block; background: #d8d2c5; }
    .print-art svg { display: block; width: 100%; height: 100%; }
    .print-copy { min-width: 0; }
    .print-copy small { display: block; color: var(--muted); font-size: 9px; }
    .print-copy b { display: block; margin-top: 4px; font-family: var(--display); font-size: 17px; line-height: 1.1; letter-spacing: -.025em; font-weight: 550; }
    .print-copy span { display: block; margin-top: 8px; color: var(--muted); font-size: 9.5px; line-height: 1.45; }
    .craft { border-top: 1px solid var(--line); padding: 38px 0 42px; }
    .craft h2 { font-family: var(--display); font-weight: 500; font-size: clamp(25px, 3vw, 36px); letter-spacing: -.04em; }
    .craft-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 23px; }
    .craft article { padding-top: 13px; border-top: 1px solid var(--line); }
    .craft article span { font-size: 10px; color: var(--coral); font-weight: 700; }
    .craft article p { margin-top: 14px; color: var(--muted); font-size: 12px; line-height: 1.7; }
    .site-footer { display: flex; justify-content: space-between; gap: 14px; padding: 18px 0 26px; border-top: 1px solid var(--line); color: var(--muted); font-size: 10px; }
    .bag-layer { position: fixed; inset: 0; z-index: 50; background: rgba(19,18,15,.28); backdrop-filter: blur(3px); display: flex; justify-content: flex-end; }
    .bag-panel { width: min(400px, 100%); height: 100%; background: var(--paper-soft); padding: 24px; display: flex; flex-direction: column; box-shadow: -24px 0 60px -35px rgba(0,0,0,.45); overflow-y: auto; }
    .bag-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding-bottom: 18px; border-bottom: 1px solid var(--line); }
    .bag-top h2 { font-family: var(--display); font-size: 27px; font-weight: 500; letter-spacing: -.03em; }
    .bag-close { border: 1px solid var(--line); background: transparent; border-radius: 50%; width: 33px; height: 33px; font-size: 17px; line-height: 1; }
    .bag-empty { margin-block: 32px; color: var(--muted); font-size: 12px; line-height: 1.8; }
    .bag-items { list-style: none; padding: 0; margin: 15px 0 0; display: grid; gap: 12px; }
    .bag-item { display: grid; grid-template-columns: 54px 1fr auto; gap: 10px; align-items: center; padding: 9px 0; border-bottom: 1px solid var(--line); }
    .bag-thumb { width: 54px; aspect-ratio: 4/5; overflow: hidden; border-radius: 5px; }
    .bag-thumb svg { width: 100%; height: 100%; display: block; }
    .bag-item b { display: block; font-size: 12px; }
    .bag-item small { display: block; margin-top: 3px; color: var(--muted); font-size: 10px; line-height: 1.4; }
    .qty { display: inline-flex; align-items: center; gap: 4px; margin-top: 6px; }
    .qty button { width: 22px; height: 22px; border-radius: 50%; border: 1px solid var(--line); background: transparent; font-size: 12px; line-height: 1; }
    .qty output { min-width: 15px; text-align: center; font-size: 11px; font-variant-numeric: tabular-nums; }
    .item-actions { text-align: right; display: grid; gap: 9px; justify-items: end; }
    .item-actions strong { font-family: var(--display); font-size: 17px; font-weight: 500; font-variant-numeric: tabular-nums; }
    .item-actions button { border: 0; background: transparent; color: var(--muted); font-size: 10px; text-decoration: underline; text-underline-offset: 3px; }
    .bag-bottom { margin-top: auto; padding-top: 24px; }
    .bag-total { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 15px; border-bottom: 1px solid var(--line); }
    .bag-total span { font-size: 11px; color: var(--muted); }
    .bag-total strong { font-family: var(--display); font-size: 26px; font-weight: 500; font-variant-numeric: tabular-nums; }
    .bag-checkout { width: 100%; margin-top: 15px; }
    .bag-note { margin-top: 9px; color: var(--muted); font-size: 10px; line-height: 1.55; }
    .bag-note[data-limit] { color: var(--blue); font-size: 12px; font-weight: 600; }
    @media (prefers-reduced-motion: no-preference) {
      .frame { transition: background .3s ease, padding .3s ease; }
    }
    @media (max-width: 900px) {
      .hero { grid-template-columns: 1fr; gap: 26px; }
      .studio { gap: 22px; }
      .print-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 680px) {
      .wrap { width: min(100% - 30px, 1180px); }
      .shop-nav { height: 64px; }
      .nav-center { display: none; }
      .hero { padding-top: 28px; }
      .studio { grid-template-columns: 1fr; }
      .showcase-view { min-height: 365px; }
      .frame { width: min(57%, 235px); }
      .craft-grid { grid-template-columns: 1fr; }
      .site-footer { flex-direction: column; }
      .bag-panel { padding: 18px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="shop-nav">
      <a class="folio-brand" href="#top" aria-label="${copy.brand}">${icon}<span><b>${copy.brand}</b><small>${copy.brandSub}</small></span></a>
      <nav class="nav-center" aria-label="${copy.nav[0]}"><a href="#prints">${copy.nav[0]}</a><a href="#craft">${copy.nav[1]}</a><a href="#about">${copy.nav[2]}</a></nav>
      <button class="bag-button" type="button" data-folio-bag-open aria-label="${copy.openBag}" aria-haspopup="dialog" aria-expanded="false">${copy.cart} <span class="bag-count" data-folio-count>0</span></button>
    </header>
    <main id="top">
      <section class="hero" aria-labelledby="folio-title">
        <div>
          <span class="eyebrow">${copy.eyebrow}</span>
          <h1 id="folio-title">${copy.titleA}<em>${copy.titleB}</em></h1>
          <p class="hero-copy">${copy.intro}</p>
          <span class="hero-note">${copy.edition}</span>
        </div>
        <div class="showcase-view" id="folio-showcase-view" role="group" aria-label="${initial.title}">
          <div class="frame" id="folio-frame" data-frame="black">
            <div class="art-stage">
              ${artSlides}
            </div>
          </div>
          <span class="view-label" id="folio-view-label">${initial.title} · ${copy.sizeLabels[1]}</span>
        </div>
      </section>
      <section class="studio" aria-label="${copy.choosePrint}">
        <div class="control-panel">
          <div class="print-heading">
            <small id="folio-print-index">${copy.choosePrint} · 01 / ${String(copy.prints.length).padStart(2, '0')}</small>
            <h2 id="folio-print-title">${initial.title}</h2>
            <p id="folio-print-note">${initial.note}</p>
          </div>
          <div class="options">
            <div>
              <div class="option-head"><b>${copy.chooseSize}</b><small id="folio-size-label">${copy.sizeLabels[1]}</small></div>
              <div class="segmented" role="group" aria-label="${copy.chooseSize}">
                ${sizes}
              </div>
            </div>
            <div>
              <div class="option-head"><b>${copy.chooseFrame}</b><small id="folio-frame-label">${copy.frameLabels[1]}</small></div>
              <div class="segmented" role="group" aria-label="${copy.chooseFrame}">
                ${frames}
              </div>
            </div>
          </div>
          <div>
            <div class="purchase-row">
              <div class="price-stack"><small>${copy.edition}</small><strong id="folio-price">${money(locale, initialPrice)}</strong></div>
              <button class="add-button" type="button" data-folio-add>${copy.add}</button>
            </div>
            <p class="add-status" id="folio-add-status" role="status" aria-live="polite"></p>
            <p class="demo-note">${copy.demoNote}</p>
          </div>
        </div>
        <div class="print-grid" id="prints">
          ${prints}
        </div>
      </section>
      <section class="craft" id="craft" aria-labelledby="craft-title">
        <h2 id="craft-title">${copy.craftTitle}</h2>
        <div class="craft-grid">${craft}</div>
      </section>
    </main>
    <footer class="site-footer" id="about"><span>${copy.footer}</span><span>${copy.brand} / ${copy.brandSub}</span></footer>
  </div>
  <div class="bag-layer" data-folio-bag hidden>
    <aside class="bag-panel" role="dialog" aria-modal="true" aria-labelledby="bag-title">
      <div class="bag-top">
        <div><span class="eyebrow">${copy.cart}</span><h2 id="bag-title">${copy.bagTitle}</h2></div>
        <button class="bag-close" type="button" data-folio-bag-close aria-label="${copy.closeBag}">×</button>
      </div>
      <p class="bag-empty" id="folio-bag-empty">${copy.bagEmpty}</p>
      <ul class="bag-items" id="folio-bag-items"></ul>
      <div class="bag-bottom">
        <div class="bag-total"><span>${copy.subtotal}</span><strong id="folio-subtotal">¥0</strong></div>
        <button class="add-button bag-checkout" type="button" data-folio-checkout>${copy.checkout}</button>
        <p class="bag-note" id="folio-bag-note" role="status" aria-live="polite">${copy.bagHint}</p>
        <button class="item-actions" type="button" data-folio-clear style="border:0;background:transparent;color:var(--muted);font-size:10px;text-decoration:underline;text-underline-offset:3px;padding:5px 0 0">${copy.clear}</button>
      </div>
    </aside>
  </div>
  <script>
    (function () {
      var data = ${payload};
      var state = { print: 0, size: 1, frame: 1, bag: [], note: data.bagHint };
      var numberLocale = ${JSON.stringify(numberLocale[locale])};
      function $(selector) { return document.querySelector(selector); }
      function money(value) {
        return '¥' + new Intl.NumberFormat(numberLocale, { maximumFractionDigits: 0 }).format(value);
      }
      function priceOf(print, size, frame) {
        return data.prints[print].base + data.sizeAdd[size] + data.frameAdd[frame];
      }
      function changeQuantity(row, delta) {
        var next = row.qty + delta;
        state.note = next > data.maxQuantity ? data.limitReached : data.bagHint;
        if (next < 1 || next > data.maxQuantity) return false;
        row.qty = next;
        return true;
      }
      function total() {
        return state.bag.reduce(function (sum, row) {
          return sum + (data.prints[row.print].base + data.sizeAdd[row.size] + data.frameAdd[row.frame]) * row.qty;
        }, 0);
      }
      function art(index) {
        return $('[data-art="' + index + '"]').innerHTML;
      }
      function render() {
        var print = data.prints[state.print];
        document.querySelectorAll('[data-folio-print]').forEach(function (node) {
          node.setAttribute('aria-pressed', String(Number(node.dataset.folioPrint) === state.print));
        });
        document.querySelectorAll('[data-folio-size]').forEach(function (node) {
          node.setAttribute('aria-pressed', String(Number(node.dataset.folioSize) === state.size));
        });
        document.querySelectorAll('[data-folio-frame]').forEach(function (node) {
          node.setAttribute('aria-pressed', String(Number(node.dataset.folioFrame) === state.frame));
        });
        document.querySelectorAll('[data-art]').forEach(function (node) {
          var active = Number(node.dataset.art) === state.print;
          node.classList.toggle('is-active', active);
          node.setAttribute('aria-hidden', String(!active));
        });
        $('#folio-frame').setAttribute('data-frame', data.frameClasses[state.frame]);
        $('#folio-showcase-view').setAttribute('aria-label', print.title);
        $('#folio-print-index').textContent = data.choosePrint + ' · ' + String(state.print + 1).padStart(2, '0') + ' / ' + String(data.prints.length).padStart(2, '0');
        $('#folio-print-title').textContent = print.title;
        $('#folio-print-note').textContent = print.note;
        $('#folio-size-label').textContent = data.sizeLabels[state.size];
        $('#folio-frame-label').textContent = data.frameLabels[state.frame];
        $('#folio-view-label').textContent = print.title + ' · ' + data.sizeLabels[state.size];
        $('#folio-price').textContent = money(priceOf(state.print, state.size, state.frame));
        var count = state.bag.reduce(function (sum, row) { return sum + row.qty; }, 0);
        $('[data-folio-count]').textContent = String(count);
        $('#folio-subtotal').textContent = money(total());
        $('#folio-bag-empty').hidden = state.bag.length > 0;
        $('[data-folio-clear]').hidden = state.bag.length === 0;
        $('[data-folio-checkout]').hidden = state.bag.length === 0;
        var list = $('#folio-bag-items');
        list.innerHTML = '';
        state.bag.forEach(function (row, index) {
          var item = document.createElement('li');
          item.className = 'bag-item';
          item.innerHTML = '<span class="bag-thumb">' + art(row.print) + '</span>' +
            '<div><b>' + data.prints[row.print].title + '</b><small>' + data.sizeLabels[row.size] + ' · ' + data.frameLabels[row.frame] + '</small>' +
            '<span class="qty"><button type="button" data-folio-qty="' + index + '" data-delta="-1" aria-label="' + data.decrease + '">−</button>' +
            '<output>' + row.qty + '</output><button type="button" data-folio-qty="' + index + '" data-delta="1" aria-label="' + data.increase + '">+</button></span></div>' +
            '<span class="item-actions"><strong>' + money((data.prints[row.print].base + data.sizeAdd[row.size] + data.frameAdd[row.frame]) * row.qty) + '</strong>' +
            '<button type="button" data-folio-remove="' + index + '">' + data.remove + '</button></span>';
          list.appendChild(item);
        });
        $('#folio-add-status').textContent = '';
        var note = $('#folio-bag-note');
        note.toggleAttribute('data-limit', state.note === data.limitReached);
        note.textContent = state.note;
      }
      function openBag(open, opener) {
        var layer = $('[data-folio-bag]');
        if (open) {
          if (layer.hidden) state.opener = opener || document.activeElement;
          layer.hidden = false;
          $('[data-folio-bag-open]').setAttribute('aria-expanded', 'true');
          $('[data-folio-bag-close]').focus();
        } else {
          var wasOpen = !layer.hidden;
          layer.hidden = true;
          $('[data-folio-bag-open]').setAttribute('aria-expanded', 'false');
          if (wasOpen && state.opener && state.opener.isConnected) state.opener.focus();
          state.opener = null;
        }
      }
      document.addEventListener('click', function (event) {
        if (event.target === $('[data-folio-bag]')) { openBag(false); return; }
        var target = event.target.closest('button');
        if (!target) return;
        if (target.dataset.folioPrint !== undefined) { state.print = Number(target.dataset.folioPrint); render(); }
        else if (target.dataset.folioSize !== undefined) { state.size = Number(target.dataset.folioSize); render(); }
        else if (target.dataset.folioFrame !== undefined) { state.frame = Number(target.dataset.folioFrame); render(); }
        else if (target.hasAttribute('data-folio-add')) {
          var key = state.print + ':' + state.size + ':' + state.frame;
          var found = state.bag.find(function (row) { return row.key === key; });
          if (!found) {
            found = { key: key, print: state.print, size: state.size, frame: state.frame, qty: 0 };
            state.bag.push(found);
          }
          var added = changeQuantity(found, 1);
          render();
          $('#folio-add-status').textContent = added ? data.added : data.limitReached;
          window.setTimeout(function () { openBag(true, target); }, 230);
        } else if (target.hasAttribute('data-folio-bag-open')) openBag(true, target);
        else if (target.hasAttribute('data-folio-bag-close')) openBag(false);
        else if (target.dataset.folioQty !== undefined) {
          var row = state.bag[Number(target.dataset.folioQty)];
          if (row) {
            changeQuantity(row, Number(target.dataset.delta));
            render();
            var selector = '[data-folio-qty="' + target.dataset.folioQty + '"][data-delta="' + target.dataset.delta + '"]';
            $(selector).focus({ preventScroll: true });
          }
        } else if (target.dataset.folioRemove !== undefined) {
          var removeIndex = Number(target.dataset.folioRemove);
          state.bag.splice(removeIndex, 1);
          state.note = data.bagHint;
          render();
          var nextRemove = state.bag.length ? $('[data-folio-remove="' + Math.min(removeIndex, state.bag.length - 1) + '"]') : null;
          (nextRemove || $('[data-folio-bag-close]')).focus();
        } else if (target.hasAttribute('data-folio-clear')) {
          state.bag = []; state.note = data.bagHint; render();
          $('[data-folio-bag-close]').focus();
        } else if (target.hasAttribute('data-folio-checkout')) {
          state.note = data.checkoutNote; render();
        }
      });
      document.addEventListener('keydown', function (event) {
        var layer = $('[data-folio-bag]');
        if (layer.hidden) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          openBag(false);
          return;
        }
        if (event.key !== 'Tab') return;
        var focusable = Array.prototype.slice.call(layer.querySelectorAll('button:not([disabled])')).filter(function (node) {
          return !node.hidden && node.getClientRects().length > 0;
        });
        if (!focusable.length) return;
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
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
