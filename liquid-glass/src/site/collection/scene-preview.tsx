import { useId, type ReactNode } from 'react'
import type { Locale } from '../i18n'
import './scenes.css'

type Copy = (zh: string, en: string, ko: string, ja: string, tr: string) => string
type PanelProps = { t: Copy; i: number; id: string }
const ink = '#191923'
const muted = '#787880'
const overcast = '#f3f3f5'
const series = (n: number) => Array.from({ length: n }, (_, i) => i)

function label(
  x: number,
  y: number,
  text: string,
  size = 15,
  color = ink,
  bold = 500,
  align: 'start' | 'middle' | 'end' = 'middle',
) {
  return (
    <text x={x} y={y} fill={color} fontWeight={bold} fontSize={size} textAnchor={align}>
      {text}
    </text>
  )
}

function box(x: number, y: number, w: number, h: number, r = 0, color = 'white') {
  return <rect x={x} y={y} width={w} height={h} rx={r} fill={color} />
}

function gradient(id: string, top: string, bottom: string, middle?: string) {
  return (
    <linearGradient id={id} x2="20%" y2="100%">
      <stop stopColor={top} />
      {middle && <stop offset=".56" stopColor={middle} />}
      <stop offset="1" stopColor={bottom} />
    </linearGradient>
  )
}

function tick(x: number, y: number, r: number, color = ink) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 20})`}>
      <circle r={20} fill={color} />
      <path d="m-9 0 6 6 12-13" stroke="white" strokeWidth={3.2} strokeLinecap="round" fill="none" />
    </g>
  )
}

// Portrait artboards use a shared hardware silhouette, at full scale on the 640 × 400 canvas.
function phone(x: number, bg: string, children: ReactNode, dark = false) {
  const color = dark ? 'white' : ink
  return (
    <g transform={`translate(${x} 18)`}>
      <rect x="-5" y="-5" width="208" height="374" rx="32" fill="#141419" stroke="#fff" strokeOpacity=".42" strokeWidth="2" />
      {box(0, 0, 198, 364, 27, bg)}
      {label(28, 19, '9:41', 10, color, 700)}
      {box(72, 7, 54, 14, 7, '#101014')}
      <path d="M148 19v-3m4 3v-5m4 5v-7m4 7v-9" stroke={color} strokeWidth="2.5" />
      {box(165, 12, 13, 7, 2, color)}
      {children}
      {box(65, 354, 68, 4, 2, color)}
    </g>
  )
}

function Login({ t, i, id }: PanelProps) {
  const title = [
    t('欢迎回来', 'Welcome back', '다시 만나요', 'おかえりなさい', 'Tekrar merhaba'),
    t('检查你的邮箱', 'Check your email', '이메일 확인', 'メールを確認', 'E-postanı kontrol et'),
    t('登录成功', 'Signed in', '로그인 완료', 'ログイン完了', 'Giriş yapıldı'),
  ]
  const cta = [
    t('发送验证码', 'Send code', '코드 전송', 'コードを送信', 'Kod gönder'),
    t('验证并登录', 'Verify code', '코드 확인', '認証する', 'Doğrula'),
    t('进入工作台', 'Open workspace', '작업 공간 열기', 'ワークスペースへ', 'Çalışma alanı'),
  ]
  return (
    <>
      {gradient(id, '#213177', '#ffcaba', '#9b91ee')}
      {box(0, 0, 640, 400, 0, `url(#${id})`)}
      {series(65).map((n) => (
        <circle key={n} cx={(n * 137) % 640} cy={(n * n * 47) % 139} r={(n % 3) * 0.4 + 0.45} fill="white" opacity=".78" />
      ))}
      <circle cx="148" cy="176" r="69" fill="#ffdfb8" />
      {['#736cc3', '#574593', '#343274', '#201e4b'].map((c, n) => (
        <path key={c} d={`M0 ${193 + n * 39} Q100 ${230 + n * 50} 220 ${196 + n * 24} T640 ${83 + n * 48}V400H0Z`} fill={c} />
      ))}
      <path d="M0 205q136-15 229 44t411 75V400H0Z" fill="#454089" />
      <path d="M0 255q100-18 241 53t399 57V400H0Z" fill="#262361" />
      <path d="M0 288q91 3 212 60t428 30V400H0Z" fill="#161840" />
      <g fill="white" transform="translate(45 47)">
        <path d="M0-17Q0 0-17 0 0 0 0 17 0 0 17 0 0 0 0-17" />
        {label(24, 8, 'Drift', 25, 'white', 650, 'start')}
      </g>
      {box(297, 42, 303, 316, 22)}
      {i === 2 ? tick(448, 127, 32, '#5950d1') : <path d="m432 108 16-32 16 32-16-8Z" fill="#5950d1" />}
      {label(448, i === 2 ? 198 : 148, title[i], 23, ink, 700)}
      {i !== 2 && (
        <>
          {i === 0 && box(325, 171, 247, 47, 10, overcast)}
          {label(448, i === 0 ? 200 : 177, 'studio@example.com', 15, i === 0 ? ink : muted)}
          {i === 1 &&
            series(6).map((n) => (
              <g key={n}>
                {box(328 + 41 * n, 197, 35, 42, 8, overcast)}
                {label(345 + 41 * n, 224, '3857  '[n], 18, ink, 650)}
              </g>
            ))}
        </>
      )}
      {box(325, 251, 247, 46, 23, '#282442')}
      {label(448, 280, cta[i], 16, 'white', 600)}
      {i === 1 && label(448, 328, t('修改邮箱', 'Change email', '이메일 변경', 'メールを変更', 'Adres değiştir'), 13, muted)}
    </>
  )
}

function bloom(x: number, y: number, r: number, c: string, core: string) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 50})`}>
      {series(10).map((n) => (
        <ellipse key={n} cy="-28" rx="12.5" ry="24" fill={c} transform={`rotate(${n * 36})`} />
      ))}
      <circle r={24} fill={core} />
      <path d="M-6-6v5m12-5v5m-14 7q8 9 16 0" stroke="#28180e" strokeLinecap="round" strokeWidth="2.8" fill="none" />
    </g>
  )
}

function Onboarding({ t, i }: PanelProps) {
  const title = [
    t('你好，新朋友', 'Hello, friend', '반가워요', 'こんにちは', 'Merhaba'),
    t('你对什么感兴趣？', 'Your interests', '관심사 선택', '好きなことは？', 'İlgi alanların'),
    t('为你推荐', 'Just for you', '맞춤 추천', 'おすすめ', 'Sana özel'),
  ]
  const tags = [
    t('植物', 'Plants', '식물', '植物', 'Bitkiler'),
    t('设计', 'Design', '디자인', 'デザイン', 'Tasarım'),
    t('艺术', 'Art', '예술', 'アート', 'Sanat'),
    t('旅行', 'Travel', '여행', '旅', 'Seyahat'),
  ]
  return (
    <>
      {box(0, 0, 640, 400, 0, '#afe3cc')}
      {bloom(22, 342, 172, '#388971', '#ffd638')}
      {bloom(597, 50, 177, '#fc7046', '#ffe3bb')}
      {bloom(117, 83, 48, '#ffefaf', '#ff9147')}
      {bloom(518, 321, 62, '#7962ba', '#ffcc42')}
      {phone(
        221,
        '#fffaed',
        <>
          {series(3).map((n) => (
            <rect key={n} x={73 + n * 19} y="38" width="15" height="4" rx="2" fill={n === i ? ink : '#dedbd0'} />
          ))}
          {i === 0 && (
            <>
              {bloom(99, 126, 64, '#ff7140', '#ffce36')}
              {label(
                99,
                250,
                t(
                  '选择兴趣，发现新灵感',
                  'Pick topics for your feed',
                  '관심사로 추천 받기',
                  '興味に合わせてご提案',
                  'Akışın için konu seç',
                ),
                12,
                '#655e4f',
              )}
            </>
          )}
          {label(99, i === 0 ? 225 : 86, title[i], 20, ink, 700)}
          {i === 1 && (
            <>
              {tags.map((name, n) => (
                <g key={n}>
                  {box(16 + (n % 2) * 85, 126 + Math.floor(n / 2) * 58, 80, 46, 14, n === 0 || n === 2 ? '#aee3cd' : '#f3ead3')}
                  {label(56 + (n % 2) * 85, 154 + Math.floor(n / 2) * 58, name, 14, ink, 600)}
                </g>
              ))}
              {label(99, 265, t('跳过', 'Skip', '건너뛰기', 'スキップ', 'Atla'), 13, muted)}
            </>
          )}
          {i === 2 && (
            <>
              {box(16, 104, 166, 161, 12, '#b2dac7')}
              {bloom(99, 173, 53, '#ffe3af', '#fc7851')}
              {label(99, 250, t('植物插画', 'Botanical art', '식물 일러스트', '植物画', 'Botanik sanatı'), 15, ink, 650)}
            </>
          )}
          {box(16, 294, 166, 39, 20, ink)}
          {label(
            99,
            319,
            (i === 2
              ? t('开始探索', 'Explore', '둘러보기', '見てみる', 'Keşfet')
              : t('继续', 'Continue', '계속', '次へ', 'Devam')) + '   →',
            14,
            'white',
            650,
          )}
        </>,
      )}
    </>
  )
}

function Pricing({ t, i }: PanelProps) {
  const yearly = t('年付', 'Yearly', '연간', '年払い', 'Yıllık')
  const month = t('月付', 'Monthly', '월간', '月払い', 'Aylık')
  const cta = t('选择', 'Choose', '선택', '選択', 'Seç')
  return (
    <>
      {box(0, 0, 640, 400, 0, '#f2efe9')}
      {label(
        320,
        56,
        i === 2
          ? t('确认方案', 'Confirm your plan', '요금제 확인', 'プランを確認', 'Planı onayla')
          : t('选择适合你的方案', 'Choose your plan', '요금제 선택', 'プランを選ぶ', 'Planını seç'),
        29,
        ink,
        700,
      )}
      {box(211, 78, 218, 42, 22, '#e4e1dc')}
      {box(i ? 320 : 215, 82, 105, 34, 19)}
      {label(267, 104, month, 15, i ? muted : ink, 600)}
      {label(372, 104, yearly, 15, i ? ink : muted, 600)}
      {['Solo', 'Studio', 'Team'].map((name, n) => {
        const price = (i ? [4, 12, 32] : [5, 15, 40])[n]
        const accent = n === 1
        const color = accent ? '#fff' : ink
        const surface = accent ? '#302b41' : '#fff'
        const tint = ['#f37b3d', '#c6ee7e', '#ad9fe9'][n]
        return (
          <g transform={`translate(${28 + 199 * n} 143)`} key={name} opacity={i === 2 && !accent ? 0.5 : 1}>
            {box(0, 0, 186, 230, 16, surface)}
            {label(17, 42, name, 21, color, 630, 'start')}
            <g transform="translate(149 35)">
              {series(12).map((z) => (
                <ellipse key={z} transform={`rotate(${15 * z})`} rx={n + 3} ry={19} stroke={tint} strokeWidth="1.6" fill="none" />
              ))}
            </g>
            {label(17, 99, '$' + price, 38, color, 630, 'start')}
            {label(17, 130, i ? yearly + '   $' + price * 12 : month, 14, color, 500, 'start')}
            {label(17, 154, '✓   ' + [10, 50, 200][n] + ' GB', 14, color, 500, 'start')}
            {box(13, 178, 160, 38, 20, accent ? tint : overcast)}
            {label(93, 202, i === 2 && accent ? '✓   $144' : cta, 15, ink, 680)}
          </g>
        )
      })}
    </>
  )
}

function headphones(scale: number, x: number, y: number, id: string) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) rotate(16)`}>
      <path d="M-102 0V-28A102 102 0 0 1 102-28V0" fill="none" stroke="#302f2c" strokeWidth="13" />
      <path d="M-102-16V-28A102 102 0 0 1 102-28V-16" fill="none" stroke={`url(#${id})`} strokeWidth="29" strokeLinecap="round" />
      {[-1, 1].map((n) => (
        <g key={n} transform={`translate(${n * 93} 41) rotate(${n * 16}) scale(${n} 1)`}>
          {box(-8, -45, 12, 86, 6, '#181b1a')}
          {box(-33, -48, 42, 118, 20, `url(#${id}c)`)}
          {box(5, -52, 35, 118, 18, `url(#${id})`)}
          <path d="M24-70v57" stroke="#d1bc9e" strokeWidth="9" strokeLinecap="round" />
          <circle cx="24" cy="-11" r="11" fill="#ccb895" />
          <circle cx="24" cy="-11" r="6" fill="#806c54" />
        </g>
      ))}
    </g>
  )
}

function Checkout({ t, i, id }: PanelProps) {
  const title = [
    t('购物袋', 'Your bag', '장바구니', 'マイバッグ', 'Sepetin'),
    t('确认订单', 'Checkout', '결제', 'お支払い', 'Ödeme'),
    t('订单已确认', 'Order placed', '주문 완료', '注文完了', 'Sipariş alındı'),
  ]
  const action = [
    t('去结算', 'Checkout', '결제하기', 'レジに進む', 'Ödemeye geç'),
    '$149.00',
    t('查看订单', 'View order', '주문 보기', '注文を見る', 'Siparişi gör'),
  ]
  return (
    <>
      {gradient(id, '#eedec6', '#887566', '#c8ad8d')}
      {gradient(id + 'c', '#6a6357', '#2f261d', '#493d34')}
      {gradient(id + 'b', '#e5d7c6', '#a5876a')}
      {box(0, 0, 640, 400, 0, `url(#${id}b)`)}
      <ellipse cx="177" cy="346" rx="118" ry="12" fill="#53331b" opacity=".09" />
      <ellipse cx="177" cy="346" rx="91" ry="8" fill="#53331b" opacity=".07" />
      {headphones(1.05, 177, 206, id)}
      {phone(
        377,
        '#fffdf9',
        <>
          {label(17, 63, title[i], 20, ink, 700, 'start')}
          {box(17, 85, 164, 86, 10, '#f2ebe2')}
          {headphones(0.26, 99, 134, id)}
          {label(17, 200, 'Sonar 02', 14, ink, 680, 'start')}
          {label(181, 200, '1 × $144', 13, ink, 500, 'end')}
          {label(17, 222, t('运费', 'Shipping', '배송비', '送料', 'Kargo'), 13, muted, 500, 'start')}
          {label(181, 222, '$5', 13, ink, 500, 'end')}
          <path d="M17 235h164" stroke="#e7e0d8" />
          {label(
            17,
            261,
            i === 0 ? t('合计', 'Total', '합계', '合計', 'Toplam') : i === 1 ? '••••  3782' : '#00818',
            14,
            ink,
            700,
            'start',
          )}
          {label(181, 261, '$149', 16, ink, 680, 'end')}
          {box(16, 292, 166, 40, 20, '#352e28')}
          {label(99, 318, action[i], 15, 'white', 650)}
          {i === 1 && (
            <>
              {box(20, 296, 32, 32, 16)}
              {label(36, 317, '→', 16, ink, 700)}
            </>
          )}
          {i === 2 && tick(164, 155, 14, '#499364')}
        </>,
      )}
    </>
  )
}

function poster(x: number, y: number, n: number, id: string) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <clipPath id={id}>{box(0, 0, 179, 181, 5)}</clipPath>
      <g clipPath={`url(#${id})`}>
        {box(0, 0, 179, 181, 0, ['#ff592b', '#c6e2dd', '#191a23'][n])}
        {n === 0 && (
          <g transform="translate(90 90)">
            {series(14).map((k) => (
              <path key={k} d="M0 0Q50-100 146-38L150-5Q71-87 0 0" transform={`rotate(${(k * 360) / 14})`} fill="#201e21" />
            ))}
          </g>
        )}
        {n === 1 && (
          <>
            <circle cx="127" cy="48" r="24" fill="#ffefd3" />
            {['#94bcbc', '#508d91', '#2e5e68', '#1b404c'].map((c, z) => (
              <path key={c} d={`M0 ${56 + z * 26} L${32 + z * 29} ${39 + z * 27} L180 ${110 + z * 17} V181H0Z`} fill={c} />
            ))}
          </>
        )}
        {n === 2 && (
          <g transform="rotate(-34 89 90)">
            {series(16).map((k) => (
              <ellipse key={k} cx="89" cy={33 + k * 8} rx="73" ry="25" stroke="#dec3ff" strokeWidth="2" fill="none" />
            ))}
          </g>
        )}
      </g>
    </g>
  )
}

function Search({ i, t, id }: PanelProps) {
  const category = t('抽象', 'Abstract', '추상', '抽象', 'Soyut')
  const alt = t('风景', 'Landscape', '풍경', '風景', 'Manzara')
  return (
    <>
      {box(0, 0, 640, 400, 0, '#f8f8f6')}
      {label(33, 61, 'Folio', 36, ink, 730, 'start')}
      {box(171, 26, 433, 48, 24, '#e9e9e6')}
      <circle cx="198" cy="48" r="8" stroke={ink} strokeWidth="2.5" fill="none" />
      <path d="m204 55 6 6" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
      {label(
        224,
        56,
        i === 0 ? t('搜索作品', 'Search artwork', '작품 검색', '作品を検索', 'Eser ara') : category + (i === 1 ? ' |' : ''),
        17,
        i ? ink : muted,
        500,
        'start',
      )}
      {label(574, 56, i ? '×' : '⌘ K', 16, muted, 600)}
      {[t('全部', 'All', '전체', 'すべて', 'Tümü'), alt, category + (i === 2 ? ' ×' : '')].map((s, n) => (
        <g key={s}>
          {box(33 + 113 * n, 105, 105, 37, 20, n === (i === 2 ? 2 : 0) ? ink : '#e9e9e6')}
          {label(85 + 113 * n, 129, s, 15, n === (i === 2 ? 2 : 0) ? 'white' : ink, 600)}
        </g>
      ))}
      {i === 2 && label(603, 130, '02', 18, muted, 600, 'end')}
      {(i === 2 ? [0, 2] : [0, 1, 2]).map((n, j) => (
        <g key={n}>
          {poster(33 + 197 * j, 165, n, id + n)}
          {label(33 + 197 * j, 374, ['Spiral', 'Sierra', 'Linear'][n], 16, ink, 650, 'start')}
          {label(199 + 197 * j, 374, '↗', 16, muted, 500)}
        </g>
      ))}
      {i === 1 && (
        <>
          {box(171, 86, 433, 120, 18, '#0002')}
          {box(171, 80, 433, 120, 18)}
          {label(199, 118, '↗   ' + category, 17, ink, 650, 'start')}
          {label(199, 171, '↗   ' + category + '  ·  ' + alt, 17, muted, 500, 'start')}
        </>
      )}
    </>
  )
}

function Settings({ t, i, id }: PanelProps) {
  const names = [
    t('消息', 'Messages', '메시지', 'メッセージ', 'Mesaj'),
    t('提醒', 'Reminders', '미리 알림', 'リマインダー', 'Hatırlatma'),
    t('活动', 'Activity', '활동', 'アクティビティ', 'Etkinlik'),
    t('免打扰', 'Quiet hours', '방해 금지', 'おやすみモード', 'Sessiz saatler'),
  ]
  return (
    <>
      {gradient(id, '#2922a0', '#897aff')}
      {gradient(id + 'bell', '#fff8bd', '#ed8827', '#ffc24e')}
      {box(0, 0, 640, 400, 0, `url(#${id})`)}
      {series(7).map((n) => (
        <circle key={n} cx="429" cy="189" r={120 + n * 49} fill="none" stroke="#fffa" strokeOpacity=".28" />
      ))}
      <g transform="translate(203 202) rotate(-23)">
        <circle cy="-79" r="19" fill="#e98727" />
        <circle cy="64" r="29" fill="#ffa23d" />
        <path d="M-85 35C-52-12-87-83 0-83S52-12 85 35Q102 63 73 63H-73Q-102 63-85 35" fill={`url(#${id}bell)`} />
        <path d="M-46-29q6-28 29-32" fill="none" stroke="#fff5c0" strokeWidth="10" strokeLinecap="round" />
        <path
          d="M-87-65q-26 25-23 61m9-87q-39 35-37 86M87-65q26 25 23 61m-9-87q39 35 37 86"
          stroke="white"
          fill="none"
          strokeLinecap="round"
          strokeWidth="7"
        />
      </g>
      {phone(
        358,
        '#17171f',
        <>
          {label(14, 65, t('通知设置', 'Notifications', '알림 설정', '通知設定', 'Bildirimler'), 20, 'white', 670, 'start')}
          {names.map((s, n) => {
            const on = n < 2 || (n === 3 && i !== 0)
            return (
              <g key={s}>
                {box(10, 87 + n * 47, 178, 42, 10, '#292935')}
                {label(21, 113 + 47 * n, s, 13, '#fff', 500, 'start')}
                {box(146, 98 + n * 47, 34, 20, 11, on ? '#8575f7' : '#626271')}
                <circle cx={on ? 170 : 156} cy={108 + 47 * n} r="8" fill="white" />
              </g>
            )
          })}
          {i === 1 && (
            <>
              {label(99, 295, '22:00   →   07:30', 16, 'white', 600)}
              {box(16, 308, 166, 32, 17, '#7c71f0')}
              {label(99, 329, t('保存', 'Save', '저장', '保存', 'Kaydet'), 14, 'white', 650)}
            </>
          )}
          {i === 2 && (
            <>
              {tick(99, 297, 14, '#7c71f0')}
              {label(
                99,
                332,
                t('07:30 恢复提醒', 'Resumes at 07:30', '07:30에 재개', '07:30 に再開', '07:30’da devam'),
                14,
                'white',
                550,
              )}
            </>
          )}
        </>,
        true,
      )}
    </>
  )
}

const panels: Record<string, (props: PanelProps) => ReactNode> = {
  login: Login,
  onboarding: Onboarding,
  pricing: Pricing,
  checkout: Checkout,
  search: Search,
  settings: Settings,
}

export function ScenePreview({ slug, locale, step = 0 }: { slug: string; locale: Locale; step?: number }) {
  const id = 'sc' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const t: Copy = (zh, en, ko, ja, tr) => ({ zh, en, ko, ja, tr })[locale]
  const Panel = panels[slug]
  if (!Panel) return null
  return (
    <svg
      aria-hidden="true"
      className="swan-scene"
      width="100%"
      height="100%"
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMid slice"
    >
      <Panel i={step} t={t} id={id} />
    </svg>
  )
}
