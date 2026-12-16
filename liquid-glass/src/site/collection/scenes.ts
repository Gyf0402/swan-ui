import type { L } from '../i18n.ts'

export type Scene = {
  slug: string
  platform: 'web' | 'mobile'
  url: string
  related: string[]
  keywords: string
  title: L
  summary: L
  steps: L[]
}

const l = (zh: string, en: string, ko: string, ja: string, tr: string): L => ({ zh, en, ko, ja, tr })

// Written and illustrated for Swan UI. Links lead to independent references on Mobbin.
export const scenes: Scene[] = [
  {
    slug: 'login',
    platform: 'web',
    url: 'https://mobbin.com/explore/web/flows/logging-in',
    related: ['input', 'button', 'dialog'],
    keywords: 'sign in authentication OTP verification code 登录 注册 邮箱 验证码',
    title: l('邮箱验证码登录', 'Sign in by email', '이메일 인증 로그인', 'メール認証でログイン', 'E-posta ile giriş'),
    summary: l(
      '把邮箱和验证码分成两步。用户始终能看到验证码发到了哪里。',
      'Separate email entry from verification and keep the destination visible.',
      '이메일과 인증 코드 입력을 나누고 코드를 보낸 주소를 보여 줍니다.',
      'メール入力と認証を分け、コードの送信先を表示し続けます。',
      'Adres ve kod girişini ayırın. Kodun gönderildiği adres görünür kalsın.',
    ),
    steps: [
      l(
        '先收集邮箱地址，按钮说明接下来会收到验证码。',
        'Ask for an email address and name the action “Send code”.',
        '이메일을 입력받고 버튼에 코드 전송을 명시합니다.',
        'メールアドレスを入力し「コードを送信」で次へ進みます。',
        'E-postayı isteyin ve düğmeye “Kod gönder” yazın.',
      ),
      l(
        '显示目标邮箱，允许粘贴整段验证码，也可以返回修改地址。',
        'Repeat the address and allow pasting the full code or changing the email.',
        '이메일을 확인하고 코드를 붙여 넣거나 주소를 바꿀 수 있습니다.',
        '送信先を表示し、コードの一括貼り付けと宛先の修正を可能にします。',
        'Adresi gösterin. Kod tek seferde yapıştırılabilsin ve adres düzeltilebilsin.',
      ),
      l(
        '确认登录成功，并提供进入工作台的明确入口。',
        'Confirm sign-in and offer a direct path to the workspace.',
        '로그인 완료 후 작업 공간으로 안내합니다.',
        'ログインの完了を伝え、ワークスペースへ案内します。',
        'Girişi doğrulayın ve çalışma alanına geçiş sunun.',
      ),
    ],
  },
  {
    slug: 'onboarding',
    platform: 'mobile',
    url: 'https://mobbin.com/explore/mobile/flows/onboarding',
    related: ['accordion', 'badge', 'button'],
    keywords: 'welcome interests personalize onboarding 引导 欢迎 兴趣 个性化',
    title: l('新用户兴趣引导', 'Interest onboarding', '관심사 설정', '興味のある分野を選ぶ', 'İlgi alanı seçimi'),
    summary: l(
      '用一张插画和一道可跳过的选择题，为用户定制首屏内容。',
      'Pair an illustration with an optional question to tailor the first feed.',
      '일러스트와 선택 질문 하나로 첫 화면을 구성합니다.',
      'イラストと任意の質問で最初のフィードを調整します。',
      'İlk akışı bir çizim ve isteğe bağlı bir soruyla kişiselleştirin.',
    ),
    steps: [
      l(
        '展示内容特色，告诉用户选择兴趣会带来什么变化。',
        'Explain how interests will shape the feed.',
        '관심사에 따라 추천이 달라진다고 알립니다.',
        '興味の選択がフィードにどう反映されるかを伝えます。',
        'Seçimlerin akışı nasıl etkileyeceğini anlatın.',
      ),
      l(
        '用可多选的标签收集偏好，保留跳过入口。',
        'Use multi-select chips and keep a skip option.',
        '여러 태그를 고르거나 건너뛸 수 있게 합니다.',
        'タグは複数選択でき、スキップも可能にします。',
        'Birden çok etiket seçilebilsin veya adım atlanabilsin.',
      ),
      l(
        '按照已选兴趣生成第一份推荐，让用户立即开始探索。',
        'Reveal the first recommendation based on the selection.',
        '선택에 맞는 첫 추천을 바로 보여 줍니다.',
        '選んだ興味に合う最初のおすすめを表示します。',
        'Seçimlere uygun ilk öneriyi gösterin.',
      ),
    ],
  },
  {
    slug: 'pricing',
    platform: 'web',
    url: 'https://mobbin.com/explore/web/screens/pricing',
    related: ['tabs', 'card', 'button'],
    keywords: 'plans annual billing pricing subscription 会员 定价 订阅 年付 月付 套餐',
    title: l('订阅方案对比', 'Compare subscriptions', '구독 요금제 비교', '料金プランの比較', 'Abonelik karşılaştırması'),
    summary: l(
      '保持各列对齐，切换计费周期时同时更新月均价和实际扣款金额。',
      'Keep columns aligned and show both monthly equivalents and the actual charge.',
      '열을 맞추고 월 환산액과 실제 청구 금액을 함께 보여 줍니다.',
      '列をそろえ、月額換算と実際の請求額を一緒に示します。',
      'Sütunları hizalayın, aylık karşılığı ve gerçek ücreti birlikte gösterin.',
    ),
    steps: [
      l(
        '按月展示各档价格，把关键用量限制放在同一行。',
        'Compare monthly prices with usage limits on the same row.',
        '월 요금과 사용 한도를 같은 위치에 표시합니다.',
        '各プランの月額と利用上限を同じ位置で比較します。',
        'Aylık ücretleri ve kullanım sınırlarını aynı hizada gösterin.',
      ),
      l(
        '切换到年付后，显示折算月价与全年费用。',
        'When yearly billing is selected, show the monthly rate and yearly total.',
        '연간 결제 시 월 환산액과 연간 합계를 표시합니다.',
        '年払いでは月額換算と年間総額を表示します。',
        'Yıllık ödemede aylık karşılığı ve yıllık toplamı gösterin.',
      ),
      l(
        '结算前突出选中的方案，重申本次付款金额。',
        'Highlight the selected plan and restate the amount due.',
        '선택한 요금제와 결제 금액을 다시 확인합니다.',
        '選んだプランを強調し、支払額を再確認します。',
        'Seçilen planı ve ödenecek tutarı vurgulayın.',
      ),
    ],
  },
  {
    slug: 'checkout',
    platform: 'mobile',
    url: 'https://mobbin.com/explore/mobile/flows/checkout-flow',
    related: ['select', 'slide-to-confirm', 'toast'],
    keywords: 'payment shipping ecommerce shopping bag checkout order 购物车 订单 结算 支付',
    title: l('单品快速结算', 'Express checkout', '빠른 주문', 'クイック決済', 'Hızlı ödeme'),
    summary: l(
      '从购物袋到支付完成，商品、运费和应付金额始终可核对。',
      'Keep the item, shipping fee and total clear from bag to receipt.',
      '장바구니에서 결제 완료까지 상품과 배송비, 합계를 확인합니다.',
      'カートから決済完了まで、商品、送料、合計を確認できます。',
      'Sepetten makbuza ürün, kargo ve toplam tutarı görünür tutun.',
    ),
    steps: [
      l(
        '用商品图和规格确认选项，数量紧邻价格。',
        'Show the item and variant, with quantity beside the price.',
        '상품과 옵션을 표시하고 가격 옆에 수량을 둡니다.',
        '商品画像と仕様を示し、価格の横に数量を配置します。',
        'Ürün ve seçeneği gösterin, adedi fiyatın yanına koyun.',
      ),
      l(
        '展示配送费用和支付方式，滑动确认区直接标出总额。',
        'Show shipping and payment method. Put the total on the confirmation slider.',
        '배송비와 결제 수단을 보여 주고 슬라이더에 총액을 표시합니다.',
        '送料と支払方法を示し、確定スライダーに合計を表示します。',
        'Kargo ve ödeme yöntemini gösterin. Toplamı onay çubuğuna yazın.',
      ),
      l(
        '付款成功后给出订单编号，保留查看订单的入口。',
        'Show the order number and a path to order details.',
        '주문 번호와 주문 상세 보기 버튼을 제공합니다.',
        '注文番号と注文詳細へのリンクを提示します。',
        'Sipariş numarasını ve ayrıntılara geçişi gösterin.',
      ),
    ],
  },
  {
    slug: 'search',
    platform: 'web',
    url: 'https://mobbin.com/explore/web/screens/search',
    related: ['search', 'popover', 'badge'],
    keywords: 'gallery results filters search suggestions 搜索 查找 检索 筛选 画廊',
    title: l('画廊搜索与筛选', 'Gallery search', '갤러리 검색', 'ギャラリー検索', 'Galeri araması'),
    summary: l(
      '用缩略图帮助用户辨认作品，筛选时保留搜索词和返回路径。',
      'Show recognizable thumbnails and retain the query as filters change.',
      '미리보기로 작품을 보여 주고 필터를 바꿔도 검색어를 유지합니다.',
      'サムネイルで作品を見分けやすくし、絞り込み中も検索語を保ちます。',
      'Küçük resimler kullanın ve filtre değişirken sorguyu koruyun.',
    ),
    steps: [
      l(
        '先展示精选作品，搜索框与内容分类放在一起。',
        'Place search and categories above a selection of works.',
        '추천 작품 위에 검색창과 카테고리를 배치합니다.',
        '注目の作品の上に検索欄とカテゴリを配置します。',
        'Seçkilerin üstüne arama ve kategorileri yerleştirin.',
      ),
      l(
        '输入关键词后显示建议，并保留背景中的作品。',
        'Offer suggestions while keeping the gallery in view.',
        '갤러리를 유지한 채 추천 검색어를 표시합니다.',
        '作品を表示したまま検索候補を提案します。',
        'Galeri görünürken arama önerileri sunun.',
      ),
      l(
        '显示已用筛选条件和结果数量，允许单独移除条件。',
        'Show the result count and let users remove filters individually.',
        '결과 수를 표시하고 필터를 각각 해제할 수 있게 합니다.',
        '結果件数を示し、各条件を個別に解除できるようにします。',
        'Sonuç sayısını gösterin ve filtrelerin tek tek kaldırılmasını sağlayın.',
      ),
    ],
  },
  {
    slug: 'settings',
    platform: 'mobile',
    url: 'https://mobbin.com/explore/mobile/screens/notification-settings',
    related: ['switch', 'date-reel', 'toast'],
    keywords: 'notifications preferences silence mobile settings 偏好设置 开关 消息 通知 勿扰',
    title: l('通知与免打扰', 'Quiet hours', '방해 금지 시간', '通知とおやすみモード', 'Sessiz saatler'),
    summary: l(
      '先选择通知类型，再设置暂停提醒的时间段，减少不必要的打扰。',
      'Choose notification types and set a pause for quieter evenings.',
      '알림 유형을 고른 뒤 조용한 시간대를 지정합니다.',
      '通知の種類を選び、通知を止める時間帯を設定します。',
      'Bildirim türlerini seçin ve sessiz saatleri belirleyin.',
    ),
    steps: [
      l(
        '逐项显示消息、提醒和活动通知的开关状态。',
        'Show separate switches for messages, reminders and activity.',
        '메시지, 미리 알림, 활동에 각각 스위치를 둡니다.',
        'メッセージ、リマインダー、アクティビティを個別に切り替えます。',
        'Mesaj, hatırlatma ve etkinlik için ayrı anahtarlar gösterin.',
      ),
      l(
        '开启免打扰后，在原位置展开起止时间。',
        'Reveal start and end times inline when quiet hours are enabled.',
        '방해 금지를 켜면 바로 아래에 시작 및 종료 시각을 표시합니다.',
        '有効にすると開始と終了の時刻がその場で開きます。',
        'Sessiz saatler açıldığında başlangıç ve bitişi hemen altında gösterin.',
      ),
      l(
        '保存后用一行摘要明确下次恢复通知的时间。',
        'Confirm the change and show when notifications resume.',
        '저장한 후 알림이 다시 시작될 시간을 알려 줍니다.',
        '保存後に通知が再開する時刻を示します。',
        'Kaydı doğrulayın ve bildirimlerin ne zaman döneceğini gösterin.',
      ),
    ],
  },
]
