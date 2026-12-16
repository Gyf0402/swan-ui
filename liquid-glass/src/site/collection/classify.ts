// This module is shared by the browser and the Node snapshot importer.
import type { L } from '../i18n.ts'
import { community } from './community.ts'

function label(zh: string, en: string, ja: string, ko: string, tr: string): L {
  return { zh, en, ja, ko, tr }
}

export const categories = {
  buttons: label('按钮', 'Buttons', 'ボタン', '버튼', 'Düğmeler'),
  forms: label('表单与输入', 'Forms & inputs', 'フォームと入力', '양식 및 입력', 'Formlar ve girişler'),
  pickers: label('日期与选择器', 'Pickers', '日付と選択', '날짜 및 선택', 'Seçiciler'),
  navigation: label('导航与菜单', 'Navigation', 'ナビゲーション', '탐색 및 메뉴', 'Gezinme'),
  overlays: label('弹窗与浮层', 'Overlays', 'ダイアログとポップアップ', '대화상자 및 팝업', 'Açılır pencereler'),
  feedback: label('状态与反馈', 'Status & feedback', '状態と通知', '상태 및 피드백', 'Durum ve bildirimler'),
  cards: label('卡片', 'Cards', 'カード', '카드', 'Kartlar'),
  icons: label('图标与徽标', 'Icons & badges', 'アイコンとバッジ', '아이콘 및 배지', 'Simgeler ve rozetler'),
  layout: label('布局与容器', 'Layout', 'レイアウト', '레이아웃', 'Yerleşim'),
  typography: label('文字与排版', 'Typography', 'テキストと書体', '텍스트 및 서체', 'Tipografi'),
  backgrounds: label('背景与着色器', 'Backgrounds', '背景とシェーダー', '배경 및 셰이더', 'Arka planlar'),
  effects: label('动效与交互', 'Motion & effects', 'モーションと効果', '모션 및 효과', 'Hareket ve efektler'),
  media: label('图片与媒体', 'Media', '画像とメディア', '이미지 및 미디어', 'Görsel ve medya'),
  video: label('视频动效', 'Video effects', '動画エフェクト', '영상 효과', 'Video efektleri'),
  charts: label('图表与看板', 'Charts & dashboards', 'グラフとダッシュボード', '차트 및 대시보드', 'Grafikler ve panolar'),
  tables: label('表格与列表', 'Tables & lists', 'テーブルとリスト', '표 및 목록', 'Tablolar ve listeler'),
  ai: label('AI 与对话', 'AI & chat', 'AI とチャット', 'AI 및 채팅', 'Yapay zekâ ve sohbet'),
  hero: label('首屏设计', 'Hero sections', 'ヒーロー', '히어로', 'Giriş bölümleri'),
  sections: label('营销区块', 'Marketing sections', 'マーケティング', '마케팅 섹션', 'Pazarlama bölümleri'),
  auth: label('登录与注册', 'Sign-in & sign-up', 'ログインと登録', '로그인 및 가입', 'Giriş ve kayıt'),
  onboarding: label('新手引导', 'Onboarding', 'オンボーディング', '온보딩', 'Kullanıcı rehberi'),
  pricing: label('定价与订阅', 'Pricing', '料金プラン', '요금제', 'Fiyatlandırma'),
  commerce: label('电商与支付', 'Commerce', 'ショッピングと決済', '쇼핑 및 결제', 'Alışveriş ve ödeme'),
  code: label('代码与工具', 'Code & tools', 'コードとツール', '코드 및 도구', 'Kod ve araçlar'),
  other: label('其他', 'Other', 'その他', '기타', 'Diğer'),
}

export type Category = keyof typeof categories
type Input = { title: string; tags?: string[]; category?: string; description?: string; slug?: string }

// Keep English tokens separate so 'ai' does not match 'email' and 'tabs' does
// not match 'tables'. Han text does not need whitespace between words.
function normalize(text: string) {
  return text.normalize('NFKC')
    .replace(/([A-Z])([A-Z][a-z]{2,})/g, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}\p{M}]+/gu, ' ')
    .replace(/([a-z])\d+\b/g, '$1')
    .trim()
}

// Specific combinations precede their parts, e.g. pricing table, AI input,
// image slider, text area, alert dialog and sign-in button.
const rules: [Exclude<Category, 'other'>, RegExp][] = [
  ['hero', /\b(?:hero sections?|animated heroes|hero banners?|hero headers?)\b|首屏区块|首屏横幅/],
  ['buttons', /\b(?:buttons?|btns?|slide to confirm|floating action)\b|按钮|按键|滑动确认/],
  ['ai', /\b(?:ai (?:chats?|inputs?|assistants?|agents?|prompts?)|chat(?:s|bots?)?|gpt|chatgpt|llm|prompts?|conversation|messaging|copilot)\b|聊天|对话助手|智能助手|提示词|智能体/],
  ['pricing', /\b(?:pricing|price (?:plans?|tables?|cards?|tiers?)|subscriptions?|billing plans?|plan comparison)\b|定价|订阅方案|价格表|套餐|价目/],
  ['auth', /\b(?:sign ?(?:ins?|ups?|on)|log ?(?:ins?|on)|registrations?|register|auth|authentication|oauth|sso|forgot password|reset password|magic links?)\b|登录|登陆|注册|身份验证|找回密码|重置密码/],
  ['onboarding', /\b(?:on ?boarding|quick ?start|getting started|product tour|walk ?through|welcome screen|steppers?|wizards?|checklists?)\b|引导|新手|欢迎页|步骤条|操作向导/],
  ['commerce', /\b(?:e ?commerce|shop(?:ping)?|carts?|check ?out|payments?|credit cards?|products?|invoices?|storefronts?|coupons?)\b|电商|购物|结算|支付|商品|信用卡|优惠券/],
  ['backgrounds', /\b(?:backgrounds?|backdrops?|shaders?|bg|wallpapers?|gradient mesh|mesh gradient)\b|背景|着色器|壁纸/],
  ['hero', /\b(?:hero(?:es)?|landing pages?)\b|首屏|主视觉|落地页/],
  ['media', /\bimage (?:sliders?|accordions?|comparisons?)\b|图片对比/],
  ['sections', /\b(?:features?|testimonials?|faqs?|footers?|calls? to actions?|ctas?|logo (?:clouds?|walls?|strips?)|clients?|partners?|team|marketing|social proof|newsletters?|comparisons?|contact us|about us|blog sections?)\b|页脚|页尾|功能介绍|特性展示|客户评价|用户评价|客户案例|品牌墙|常见问答|常见问题|团队介绍|行动号召|营销|合作伙伴/],
  ['pickers', /\b(?:pickers?|calendars?|date ?(?:reels?|pickers?|ranges?|inputs?)|time ?(?:pickers?|inputs?)|selectors?|selects?|combobox(?:es)?|multi ?selects?|color wheels?)\b|日历|日期|选择器|选择框|下拉选择|选色器/],
  ['overlays', /\b(?:dialogs?|modals?|pop ?ups?|popovers?|tool ?tips?|drawers?|overlays?|bottom sheets?|side sheets?|hover cards?|lightboxes?)\b|弹窗|弹出|对话框|弹层|浮层|抽屉|气泡提示|工具提示/],
  ['navigation', /\b(?:nav|navigation|nav ?bars?|menus?|menu ?bars?|side ?bars?|breadcrumbs?|pagination[s]?|tabs?|tab bar|drop ?downs?|links?|docks?|headers?|tool ?bars?|command palettes?)\b|导航|菜单|侧栏|侧边栏|面包屑|分页|选项卡|标签页|工具栏|命令面板|页眉/],
  ['media', /\b(?:carousels?|galler(?:y|ies)|slide ?shows?|videos?|audio|music|players?|podcasts?|waveforms?)\b|轮播|幻灯片|图库|画廊|相册|播放器|音频|视频/],
  ['forms', /\b(?:forms?|inputs?|text ?areas?|fields?|checkbox(?:es)?|radio(?:s| groups?)?|switch(?:es)?|toggles?|sliders?|search(?:es)?|uploads?|drop ?zones?|auto ?complete|passwords?|otp|ratings?|filters?|captcha)\b|表单|输入|文本域|勾选框|复选框|多选框|单选|开关|滑块|搜索|上传|验证码|评分|筛选/],
  ['feedback', /\b(?:alerts?|announcements?|notifications?|toasts?|snack ?bars?|progress|load(?:ers?|ing)|spinners?|skeletons?|empty states?|error pages?|404|banners?|status|feedback|success)\b|提示|通知|公告|进度|加载|骨架屏|空状态|警告|报错|反馈/],
  ['code', /\b(?:code (?:blocks?|editors?|snippets?|previews?)|syntax highlight(?:ing)?|terminals?|hooks?|markdown|rich text editors?|json viewers?)\b|代码|终端|编辑器|开发工具/],
  ['charts', /\b(?:charts?|graphs?|dash ?boards?|data vi[sz](?:uali[sz]ation)?s?|stats?|statistics|kpis?|analytics|metrics?|maps?|globes?|gauges?)\b|图表|看板|仪表盘|统计|数据可视化|地图|地球仪|折线图|饼图|柱状图/],
  ['tables', /\b(?:tables?|data grids?|lists?|timelines?|file trees?|tree views?|kanban|changelogs?|leaderboards?)\b|表格|列表|时间轴|时间线|文件树|排行榜/],
  ['cards', /\b(?:cards?|profiles?|v ?cards?|widgets?)\b|卡片|卡牌|名片|个人资料|个人主页/],
  ['icons', /\b(?:avatars?|badges?|icons?|tags?|chips?|emojis?|logos?|indicators?)\b|头像|徽标|徽章|图标|图示|标签|角标|标志/],
  ['layout', /\b(?:layouts?|accordions?|grids?|bentos?|scroll areas?|split(?:ters?| panes?)|resizable|dividers?|separators?|collapsibles?|panels?|containers?)\b|布局|折叠面板|手风琴|网格|栅格|滚动区域|分割线|分隔线|容器|瀑布流/],
  ['typography', /\b(?:typography|texts?|titles?|headings?|headlines?|type ?writers?|typing|fonts?|numbers?|counters?|count ?downs?|words?|lettering|marquees?)\b|排版|文本|文字|字体|标题|数字|计数|打字|跑马灯|倒计时/],
  ['media', /\b(?:images?|photos?|pictures?|thumbnails?|illustrations?|mockups?|media)\b|图像|图片|照片|插画|媒体/],
  ['effects', /\b(?:cursors?|pointers?|trails?|borders?|parallax|transitions?|sweep|confetti|spotlights?|sparkl(?:e|es)|ripples?)\b|光标|指针|扫光|边框|视差|转场|涟漪/],
]

// Decorative tags like 'animated' should not mask a concrete control type.
const styles: typeof rules = [
  ['backgrounds', /\b(?:gradients?|aurora|particles?|noise|webgl)\b|渐变|极光|粒子/],
  ['effects', /\b(?:animat(?:ed|ions?)|motion|effects?|interactive|interactions?|hover|isometric|3d|scroll)\b|动效|动画|特效|交互|悬停|滚动/],
  ['ai', /\bai\b|人工智能/],
  ['sections', /\bsections?\b|页面区块/],
]

// Component primitives and specialist terms that also have broad non-UI meanings.
// Only use these on the name or slug after stronger evidence has been exhausted.
const aliases: typeof rules = [
  ['auth', /\b(?:two factor|2fa|mfa|permission grant|manage access|access request)\b/],
  ['onboarding', /\bsteps?\b/],
  ['ai', /\b(?:subagent|citations?|assistant|system message|message thread|edit message|message queue|response stream|custom instructions|generation settings|thinking pill|chatfaq)\b/],
  ['navigation', /\b(?:command ?palette|command|breadcrumb|breadrcrumb|toc|scroll ?spy|scrollhidenavbar|action bars?|language switcher)\b/],
  ['pickers', /\b(?:color ?(?:area|swatch|wheel|field)|(?:date|time) ?field|slot booking|list ?box)\b/],
  ['forms', /\b(?:field ?set|labels?|signature pads?|keypads?|number ?field|search ?field|knobs?|segmented controls?|segment groups?|file triggers?|theme switchers?|toogle|dials?)\b/],
  ['overlays', /\b(?:sheets?|credenza|dynamic island|dialogue)\b/],
  ['feedback', /\b(?:pre ?loaders?|sonner|admonition|not found|error boundary|tool error|achievement unlocked|empty|meters?|game over|victory screen)\b/],
  ['cards', /\b(?:tweet|swipe deck|assignee user)\b/],
  ['icons', /\b(?:kbd|award)\b/],
  ['layout', /\b(?:masonry|app ?shell|frames?|disclosure|expanders?|show more)\b/],
  ['typography', /\b(?:highlighter|highlight|digits?|tagline|letter morph|split flap|scramble|wave type|wind type|tracking in|led display|dot matrix display)\b/],
  ['backgrounds', /\b(?:glsl|wgsl|raymarched|shadergen|starfield|stars canvas|paper texture|radiance cascades|fractals?|star field|generative geometry|metaballs|black hole|nebula|three js|r3f|orb|fireflies|fft ocean)\b/],
  ['effects', /\b(?:beams?|bouncing|reveal|morph(?:ing)?|tilt|progressive blur|chromatic lens|elastic line|curor|curosr|floating elements|orbiting|vortex|isometric|volumetric light|clip path|mechanical waves|pendulum|neon pulse)\b/],
  ['media', /\b(?:cover flow|swiper|story viewer|social stories|pdf viewer|voice recording|youtube|perspective book|mockup)\b/],
  ['charts', /\b(?:bar visualizer|sparklines?|gantt|traffic bars?|rank bars?|spending ring|donut|mapcn|contribution skyline|stacked activity|live visitors?)\b/],
  ['tables', /\b(?:trees?|job listings?|sortable|row expand|roadmap board|folder structure)\b/],
  ['sections', /\b(?:blog|newsletter|news letter|featuresgrid|contact|brands|newspaper page|skills showcase)\b/],
  ['hero', /\blanding\b/],
  ['commerce', /\b(?:receipts?|order summary|wallet|multi chain swap|spending|crypto|prediction market|estimated arrival date)\b/],
  ['code', /\b(?:qr code|keyboard|file viewer|clipboard|sandbox|environment variables|diff review|distributed trace|dependency audit|commit|stopwatch|clock|copyableaddress|in view)\b/],
]

const byName = new Map<string, Category>()
const studies = new Map<string, Category>()
for (const entry of community) if(entry.category) {
  for(const value of [entry.slug,...Object.values(entry.title)]) studies.set(normalize(value),entry.category)
}
for (const key of Object.keys(categories) as Category[]) {
  if (key === 'other') continue
  for (const name of [key, ...Object.values(categories[key])]) byName.set(normalize(name), key)
}

function match(text: string, list = rules): Category | undefined {
  return text ? list.find(([, pattern]) => pattern.test(text))?.[0] : undefined
}

export function classify({ title, tags = [], category = '', slug = '', description = '' }: Input): Category {
  const group = normalize(category)
  const explicit = byName.get(group) ?? match(group) ?? match(group, styles)
  if (explicit) return explicit

  const name = normalize(title)
  const path = normalize(slug)
  const identified = studies.get(path) ?? studies.get(name) ?? match(name) ?? match(path)
  if (identified) return identified

  let styleTag: Category | undefined
  for (const raw of tags) {
    const tag = normalize(raw)
    const id = byName.get(tag) ?? match(tag)
    if (id && id !== 'effects' && tag !== 'ai') return id
    styleTag ??= id ?? match(tag, styles)
  }
  const fallback = match(name, styles) ?? match(path, styles) ?? styleTag
  if (fallback) return fallback
  const text = normalize(description)
  return match(text) ?? match(text, styles) ?? match(name, aliases) ?? match(path, aliases) ?? 'other'
}
