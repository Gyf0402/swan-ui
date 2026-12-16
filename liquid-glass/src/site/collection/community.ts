import type { Category } from './classify.ts'
import type { L } from '../i18n'

export type CommunityItem = {
  slug: string
  title: L
  summary: L
  author: string
  source: string
  page?: string
  reference?: string
  category?: Category
  license: string
  related: string[]
  scene: string
  keywords: string
}

// Source is the MIT author's implementation. Page links are for discovery only.
const vitrine = 'https://github.com/ham7a311/Vitrine/tree/main/src/registry/'
const byline = { author: 'Hamza Al-Bulushi', license: 'MIT' }

export const community: CommunityItem[] = [
  {
    ...byline,
    slug: 'glass-sign-in',
    title: { zh: '极光玻璃登录', en: 'Aurora sign-in', ko: '오로라 로그인', ja: 'オーロラログイン', tr: 'Aurora girişi' },
    summary: {
      zh: '在密码和邮件链接之间切换，试试玻璃边缘的折射和表单校验。演示仅在本地运行。',
      en: 'Switch between a password and an email link. Try the glass refraction and form validation in a local demo.',
      ko: '비밀번호와 이메일 링크를 전환하며 유리 굴절 효과와 입력 검증을 체험하세요. 데모는 로컬에서만 실행됩니다.',
      ja: 'パスワードとメールリンクを切り替えて、ガラスの屈折と入力チェックを試せます。デモは端末内で動作します。',
      tr: 'Parola ve e-posta bağlantısı arasında geçiş yapın. Cam kırılmasını ve form doğrulamayı yerel demoda deneyin.',
    },
    source: vitrine + 'auth/liquid-glass-sign-in',
    page: 'https://21st.dev/@ham7a311/components/liquid-glass-sign-in/lagoon-variant',
    related: ['input', 'tabs', 'button', 'dialog'],
    scene: 'login',
    keywords: '21st Vitrine auth login sign in liquid glass form password email 登录 账号 密码 表单 邮箱',
  },
  {
    ...byline,
    slug: 'tier-pricing',
    title: { zh: '弧光定价表', en: 'Arc pricing', ko: '아크 요금제', ja: 'アーク料金表', tr: 'Işık yaylı fiyat tablosu' },
    summary: {
      zh: '切换月付和年付，比较每月费用。点选方案，观察玻璃边框如何突出当前选择。',
      en: 'Compare monthly and annual billing, then pick a plan to move the glowing glass outline.',
      ko: '월간과 연간 결제의 월 비용을 비교하고 요금제를 선택해 빛나는 유리 테두리를 옮겨 보세요.',
      ja: '月払いと年払いの月額を比較できます。プランを選ぶと光るガラスの枠が移動します。',
      tr: 'Aylık ve yıllık ödemeleri karşılaştırın. Bir plan seçtiğinizde ışıklı cam çerçeve yer değiştirir.',
    },
    source: vitrine + 'pricing/glass-arc-pricing',
    related: ['switch', 'card', 'button'],
    scene: 'pricing',
    keywords: 'Vitrine pricing plans billing subscription glass arc 定价 价格 付费 会员 订阅 年付 月付 套餐',
  },
  {
    ...byline,
    slug: 'quickstart-checklist',
    title: { zh: '新手引导清单', en: 'Getting started checklist', ko: '시작 체크리스트', ja: '初期設定チェックリスト', tr: 'Başlangıç listesi' },
    summary: {
      zh: '逐项完成工作区设置，下一项会自动展开。重新打开已完成的步骤即可撤销。',
      en: 'Finish a setup task to open the next one. Reopen a finished step to undo it.',
      ko: '설정을 마치면 다음 항목이 열립니다. 완료한 단계를 다시 열어 취소할 수 있습니다.',
      ja: '設定を終えると次の項目が開きます。完了した手順を開き直すと取り消せます。',
      tr: 'Bir adımı bitirdiğinizde sıradaki açılır. Tamamlanan adımı yeniden açarak geri alabilirsiniz.',
    },
    source: vitrine + 'sections/quickstart-checklist',
    page: 'https://21st.dev/@ham7a311/components/quickstart-checklist/dark-theme',
    related: ['accordion', 'checkbox', 'button'],
    scene: 'onboarding',
    keywords: '21st Vitrine onboarding checklist progress setup tasks 引导 入门 新手 任务 步骤 清单 进度',
  },
  // Original, self-contained studies with links to the relevant design pattern.
  {
    slug:'orbit-study', title:{"zh":"星轨图标组","en":"Orbital icons","ko":"아이콘 궤도","ja":"軌道アイコン","tr":"Yörünge simgeleri"},
    summary:{"zh":"两层图标沿相反方向运动。点击中间的星芒，暂停或继续旋转。","en":"Two rings travel in opposite directions. Press the star to pause or resume.","ko":"별을 눌러 두 궤도의 회전을 멈추거나 다시 시작하세요.","ja":"中央の星を押すと逆回りの二つの軌道が停止、再開します。","tr":"Ters yönde dönen iki halkayı yıldızla duraklat veya sürdür."},
    source:'https://magicui.design/docs/components/orbiting-circles', reference:'Magic UI', author:'Swan UI', license:'MIT', category:'effects',
    related:["button","badge"], scene:'onboarding', keywords:'orbit animation 星轨 轨道 图标 动画 Magic UI',
  },
  {
    slug:'signal-data-grid', title:{"zh":"创作者趋势表","en":"Creator activity table","ko":"크리에이터 추세표","ja":"クリエイター動向表","tr":"Üretici trend tablosu"},
    summary:{"zh":"用模拟数据试试按浏览量排序和只看增长，观察表格与行内趋势图如何配合。","en":"Sort sample creators by views or filter for growth. Each row includes a small trend chart.","ko":"예시 데이터에서 조회수로 정렬하고 상승 항목을 필터링하세요.","ja":"サンプルデータの閲覧数や伸び率で絞り込めます。","tr":"Örnek verileri görüntülemeye göre sırala veya artanları filtrele."},
    source:'https://reui.io/docs/components/base/data-grid', reference:'ReUI', author:'Swan UI', license:'MIT', category:'tables',
    related:["tabs","button"], scene:'search', keywords:'table filter analytics chart 筛选 排行 表格 趋势 ReUI',
  },
  {
    slug:'tilt-pass', title:{"zh":"立体翻面票卡","en":"Tilt & flip pass","ko":"입체 티켓","ja":"立体チケット","tr":"Üç boyutlu bilet"},
    summary:{"zh":"移动指针改变票面倾角和高光，点击或按回车翻看背面。","en":"Tilt the pass with the pointer, then click or press Enter to flip it.","ko":"포인터로 기울이고 클릭하거나 Enter로 뒤집으세요.","ja":"ポインターで傾け、クリックまたはEnterで裏返せます。","tr":"İmleçle eğ, tıklayarak veya Enter ile çevir."},
    source:'https://ui.aceternity.com/components/3d-card-effect', reference:'Aceternity UI', author:'Swan UI', license:'MIT', category:'cards',
    related:["card","button"], scene:'checkout', keywords:'pass 3D ticket card hover tilt 卡片 票根 翻转 Aceternity UI',
  },
  {
    slug:'spring-drag', title:{"zh":"弹簧拖拽球","en":"Spring drag","ko":"스프링 드래그","ja":"ばねドラッグ","tr":"Yaylı sürükleme"},
    summary:{"zh":"按住光球向任意方向拖动，松开后观察它回到中心。也可以用键盘触发回弹。","en":"Drag the orb and release it. A damped spring returns it to the center. Press Enter to try with a keyboard.","ko":"구체를 드래그한 후 놓으면 중앙으로 돌아옵니다.","ja":"光の玉をドラッグして離すと中心に戻ります。","tr":"Küreyi sürükleyip bırak. Yay merkeze geri getirir."},
    source:'https://motion.dev/docs/react-drag', reference:'Motion', author:'Swan UI', license:'MIT', category:'effects',
    related:["slider","slide-to-confirm"], scene:'onboarding', keywords:'drag motion spring 互动 拖拽 弹簧 Motion',
  },
  {
    slug:'budget-range-slider', title:{"zh":"双滑块价格筛选","en":"Price range slider","ko":"가격 범위 슬라이더","ja":"価格帯スライダー","tr":"Fiyat aralığı"},
    summary:{"zh":"拖动两个滑块，直方图会高亮对应的价格区间。支持方向键和重置。","en":"Move both handles to highlight matching prices. Try arrow keys or reset.","ko":"두 손잡이로 가격 범위를 조정하세요.","ja":"二つのつまみで価格帯を指定できます。","tr":"İki tutamacı hareket ettirerek fiyat aralığını seç."},
    source:'https://www.radix-ui.com/primitives/docs/components/slider', reference:'Radix UI', author:'Swan UI', license:'MIT', category:'forms',
    related:["slider","select"], scene:'search', keywords:'slider range filter 价格 筛选 区间 滑块 Radix UI',
  },
  {
    slug:'quick-command', title:{"zh":"快捷指令面板","en":"Command palette","ko":"명령 팔레트","ja":"コマンドパレット","tr":"Komut paleti"},
    summary:{"zh":"输入关键词过滤指令。上下键切换，回车选中。此示例只演示选择反馈，不操作文件。","en":"Search, move with arrow keys and press Enter to select. This demo leaves files untouched.","ko":"키워드로 검색하고 방향키와 Enter로 선택하는 예시입니다.","ja":"キーワード検索と矢印、Enterで選択を試せます。","tr":"Komut ara, oklar ve Enter ile seçimi dene."},
    source:'https://ui.shadcn.com/docs/components/radix/command', reference:'shadcn/ui', author:'Swan UI', license:'MIT', category:'overlays',
    related:["search","dialog","menu"], scene:'search', keywords:'command menu keyboard search 命令面板 快捷键 搜索 shadcn/ui',
  },
]
