// Each line is one design concept. Keep translations, spellings and pinyin
// together so a query can match a title in any of the five supported languages.
// Phrases have spaces inside them and a vertical bar between alternatives.
export const searchTerms = [
  '登录|登入|登陆|登錄|登录页|登陆页|登录框|登录表单|登录页面|登入頁|登入框|账号登录|用户登录|login|log in|sign in|signin|sign on|auth|authentication|denglu|deng lu|denglukuang|dengluye|dengru|ログイン|サインイン|로그인|giriş|oturum aç',
  '注册|註冊|注册页|创建账号|注册表单|sign up|signup|register|registration|zhuce|zhu ce|登録|サインアップ|가입|회원가입|kayıt|kaydol',
  '定价|定價|定价表|价格表|价目表|报价|套餐|价格|pricing|pricings|price|price plans|plans|dingjia|ding jia|jiage|taocan|料金|価格|値段|요금제|가격|fiyat|fiyatlandırma',
  '订阅|订购|会员|订阅方案|subscription|subscriptions|subscribe|billing|dingyue|huiyuan|購読|サブスク|구독|abonelik',
  '搜索|搜尋|搜寻|检索|查找|搜索栏|搜索框|搜索条|search|searches|search bar|searchbox|search box|find|sousuo|sou suo|sousuokuang|検索|検索窓|검색|arama|ara',
  '筛选|过滤|过滤器|filters|filter|shaixuan|絞り込み|フィルター|필터|filtre',
  '玻璃|液态玻璃|液体玻璃|液態玻璃|毛玻璃|磨砂玻璃|玻璃拟态|glass|glassmorphism|liquid glass|liquidglass|frosted glass|boli|bo li|yetaiboli|ガラス|液体ガラス|유리|글래스|cam|sıvı cam',
  '按钮|按鈕|按键|按纽|按钮控件|按钮组件|button|buttons|btn|btns|anniu|an niu|ボタン|버튼|düğme|düğmeler|buton',
  '卡片|卡牌|卡片组|card|cards|kapian|ka pian|カード|카드|kart|kartlar',
  '开关|開關|切换开关|开关按钮|switch|switches|toggle|toggles|kaiguan|kai guan|スイッチ|トグル|스위치|토글|anahtar',
  '输入框|文本框|输入|input|inputs|textfield|text field|text input|shuru|shurukuang|入力欄|入力|입력란|입력|giriş alanı',
  '表单|表單|form|forms|biaodan|フォーム|양식|formlar',
  '选择器|选择框|下拉选择|下拉框|select|picker|pickers|combobox|xuanzeqi|セレクト|選択|선택|seçici|seçim',
  '复选框|多选框|勾选框|checkbox|check box|checkboxes|fuxuankuang|チェックボックス|체크박스|onay kutusu',
  '抽屉|侧拉栏|drawer|drawers|chouti|ドロワー|드로어|çekmece',
  '弹窗|彈窗|弹框|弹出框|弹层|对话框|模态框|弹出窗口|modal|modals|dialog|dialogs|popup|pop up|tanchuang|tan chuang|duihuakuang|ダイアログ|モーダル|대화 상자|모달|iletişim kutusu',
  '浮层|弹出浮层|气泡|popover|popovers|pop over|ポップオーバー|팝오버|açılır pencere',
  '提示框|工具提示|tooltip|tooltips|ツールチップ|툴팁|araç ipucu',
  '轻提示|消息提示|提示条|toast|toasts|snackbar|tishi|トースト|토스트|bildirim kutusu',
  '通知|消息|提醒|notification|notifications|tongzhi|お知らせ|알림|bildirim',
  '滑块|滑杆|滑动条|slider|sliders|range|huakuai|スライダー|슬라이더|kaydırıcı',
  '滑动确认|滑动解锁|slide to confirm|slide to unlock|スライドで確定|밀어서 확인|kaydırarak onayla',
  '选项卡|标签页|页签|分段控件|tab|tabs|tab bar|segmented control|xuanxiangka|タブ|탭|sekme|sekmeler',
  '折叠面板|手风琴|折叠|accordion|accordions|collapsible|shoufengqin|アコーディオン|아코디언|akordeon',
  '导航|导航栏|導覽|导航条|navigation|navbar|nav bar|nav|daohang|daohanglan|ナビゲーション|내비게이션|탐색|gezinme',
  '菜单|菜單|menu|menus|caidan|メニュー|메뉴|menü',
  '下拉|dropdown|drop down|xiala|ドロップダウン|드롭다운|açılır',
  '侧栏|侧边栏|sidebar|side bar|cebianlan|サイドバー|사이드바|kenar çubuğu',
  '徽标|徽章|角标|标记|badge|badges|huibiao|バッジ|배지|rozet',
  '日期|日期选择器|日历|日期滚轮|calendar|date|datepicker|date picker|date reel|riqi|rili|日付|カレンダー|날짜|달력|tarih|takvim',
  '时间|时钟|time|clock|shijian|時間|시간|saat',
  '扫光|转场|sweep|transition|saoguang|スイープ|스윕|geçiş',
  '布局|layout|layouts|buju|レイアウト|레이아웃|yerleşim',
  '表格|数据表|数据表格|表格组件|table|tables|data grid|biaoge|テーブル|테이블|tablo',
  '列表|清单|list|lists|checklist|liebiao|リスト|목록|liste',
  '图表|可视化|统计图|chart|charts|graph|graphs|tubiao|グラフ|차트|grafik',
  '看板|仪表盘|仪表板|后台|控制台|数据看板|dashboard|dashboards|yibiaopan|kanban|ダッシュボード|대시보드|pano',
  '轮播|轮播图|走马灯|幻灯片|carousel|carousels|slideshow|swiper|lunbo|lunbotu|カルーセル|캐러셀|döngü',
  '图标|圖示|icon|icons|アイコン|아이콘|simge',
  '图片|图像|照片|image|images|photo|picture|tupian|画像|이미지|görsel',
  '背景|背景图|background|backgrounds|backdrop|bg|beijing|배경|arka plan',
  '渐变|gradient|gradients|jianbian|グラデーション|그라데이션|gradyan',
  '极光|aurora|jiguang|オーロラ|오로라|kutup ışıkları',
  '动画|动效|特效|动画效果|动态|animation|animations|animated|motion|effects|donghua|dongxiao|アニメーション|モーション|애니메이션|모션|hareket|animasyon',
  '交互|互动|interactive|interaction|jiaohu|インタラクション|인터랙션|etkileşim',
  '拖动|拖拽|drag|draggable|tuozhuai|ドラッグ|드래그|sürükle',
  '悬停|hover|xuanting|ホバー|호버|üzerine gel',
  '滚动|scroll|scrolling|gundong|スクロール|스크롤|kaydırma',
  '加载|进度|进度条|loading|loader|progress|spinner|jiazai|読み込み|로딩|yükleme',
  '3d|三维|立体|three js|threejs|3次元|입체|üç boyutlu',
  '排版|字体|文字|typography|font|fonts|text|wenzi|フォント|글꼴|yazı tipi',
  '人工智能|智能助手|ai|chatgpt|gpt|人工知能|인공지능|yapay zeka',
  '聊天|对话|chat|chatbot|conversation|liaotian|チャット|채팅|sohbet',
  '新手引导|新用户引导|引导|欢迎页|入门|onboarding|on boarding|quickstart|getting started|yindao|xinshouyindao|オンボーディング|初期設定|온보딩|başlangıç',
  '支付|结账|结算|付款|收银台|checkout|check out|payment|payments|zhifu|jiesuan|決済|支払い|결제|ödeme',
  '购物车|购物袋|cart|shopping bag|gouwuche|カート|장바구니|sepet',
  '设置|偏好设置|settings|preferences|shezhi|設定|설정|ayarlar',
  '移动端|手机|移动|mobile|phone|yidong|shouji|モバイル|모바일|mobil',
  '网页|网页端|桌面端|web|desktop|wangye|ウェブ|웹|masaüstü',
  '网站|站点|website|websites|site|sites|wangzhan|サイト|웹사이트|web sitesi',
  '应用|应用程序|app|apps|application|yingyong|アプリ|앱|uygulama',
  '作品集|个人主页|个人网站|portfolio|portfolios|zuopinji|ポートフォリオ|포트폴리오|portfolyo',
  '落地页|首屏|主视觉|英雄区|着陆页|首屏设计|hero|heroes|hero section|landing|landing page|landingpage|shouping|luodiye|ヒーロー|ランディングページ|히어로|랜딩 페이지|açılış',
  '页脚|页尾|footer|footers|yejiao|フッター|푸터|altbilgi',
  '页头|页眉|header|headers|ヘッダー|헤더|üstbilgi',
  '区块|页面区块|section|sections|block|blocks|qukuai|セクション|섹션|bölüm',
  '电商|电子商务|网店|商店|购物|商城|commerce|e commerce|ecommerce|shop|shopping|retail|store|dianshang|通販|쇼핑|alışveriş|mağaza',
  '时尚|服装|fashion|clothing|ファッション|패션|moda',
  '设计|创意|design|creative|sheji|デザイン|디자인|tasarım',
  '工作室|设计机构|studio|agency|スタジオ|스튜디오|stüdyo',
  '科技|技术|technology|tech|keji|テクノロジー|기술|teknoloji',
  '软件|软件服务|saas|software|ソフトウェア|소프트웨어|yazılım',
  '商业|企业|business|corporate|company|ビジネス|비즈니스|iş',
  '金融|银行|finance|financial|bank|banking|jinrong|金融機関|금융|finans',
  '餐饮|餐厅|美食|food|restaurant|cafe|canyin|飲食|음식|yemek',
  '建筑|地产|房产|property|architecture|real estate|jian zhu|jianzhu|建築|건축|mimari',
  '旅行|旅游|travel|tourism|lvxing|旅行サイト|여행|seyahat',
  '生活|生活方式|lifestyle|life|ライフスタイル|라이프스타일|yaşam',
  '暗色|深色|黑色|暗黑|夜间模式|dark|dark mode|black|ダーク|다크|koyu',
  '浅色|亮色|白色|light|light mode|white|ライト|라이트|açık',
  '极简|简约|简洁|minimal|minimalist|simple|jijian|ミニマル|미니멀|sade',
  '验证码|otp|verification code|認証コード|인증 코드|doğrulama kodu',
  '邮箱|电子邮件|email|e mail|メール|이메일|posta',
]

// Only exact, public vocabulary is eligible for tab storage. No author names,
// arbitrary titles, URLs, IDs or user-generated suggestions enter the list.
const known = new Set(searchTerms.filter(line=>!line.startsWith('验证码|')&&!line.startsWith('邮箱|')).flatMap(line => line.split('|')))
for (const modifier of ['玻璃', '液态玻璃', '毛玻璃', '磨砂玻璃', '极光']) {
  for (const item of ['按钮', '卡片', '登录', '登录框', '开关', '菜单', '输入框', '弹窗', '定价表']) {
    known.add(modifier + item)
    known.add(modifier + ' ' + item)
  }
}
for (const modifier of ['glass', 'liquid glass', 'frosted glass', 'aurora']) {
  for (const item of ['button', 'card', 'login', 'sign in', 'switch', 'input', 'dialog']) {
    known.add(modifier + ' ' + item)
    known.add(modifier + item)
  }
}

export function publicSearchPhrase(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const phrase = value.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!phrase || phrase.length > 32) return false
  if (known.has(phrase)) return true
  // Combining only public terms is still bounded vocabulary. Free-form names,
  // identifiers and sentences never enter the tab history or reload cache.
  const parts = phrase.split(' ')
  return parts.length > 1 && parts.every(part => known.has(part))
}
