import { LANGUAGE_NAMES } from './i18n.ts'

/** Keep each label alongside its counterparts. Code, release versions and package names stay literal. */
export function interfaceCopy(locale: 'zh' | 'ko' | 'ja') {
  const t = (zh: string, ko: string, ja: string) => ({ zh, ko, ja })[locale]
  return {
    nav: {
      docs: t('文档', '문서', 'ドキュメント'), components: t('组件', '컴포넌트', 'コンポーネント'),
      ai: t('AI 接入', 'AI 연동', 'AI 連携'), sponsors: t('开源致谢', '크레딧', 'クレジット'),
      github: 'GitHub', stars: t('星标', '스타', 'スター'), skip: t('跳到正文', '본문으로 건너뛰기', '本文へ移動'),
      menu: t('菜单', '메뉴', 'メニュー'), close: t('关闭', '닫기', '閉じる'), primary: t('主导航', '기본 메뉴', 'メインナビゲーション'),
      whatsNew: t('最近更新', '새 소식', '新着情報'), allComponents: t('全部组件', '모든 컴포넌트', 'すべてのコンポーネント'),
      llms: t('供语言模型读取的纯文本', '언어 모델용 텍스트', '言語モデル向けのテキスト'),
    },
    lang: { label: t('语言', '언어', '言語'), ...LANGUAGE_NAMES },
    typography: {
      label: t('字体与字号', '글꼴 및 크기', 'フォントとサイズ'),
      font: t('字体', '글꼴', 'フォント'),
      size: t('字号', '글자 크기', '文字サイズ'),
      fonts: {
        default: t('默认', '기본', '標準'),
        system: t('系统无衬线', '시스템 산세리프', 'システムゴシック'),
        serif: t('衬线阅读', '세리프', 'セリフ'),
        mono: t('等宽字体', '고정폭', '等幅'),
      },
      sizes: {
        compact: t('紧凑', '작게', 'コンパクト'),
        default: t('标准', '보통', '標準'),
        comfortable: t('宽松', '크게', 'ゆったり'),
      },
    },
    theme: { label: t('切换主题', '테마 전환', 'テーマを切り替え'), light: t('浅色', '라이트', 'ライト'), dark: t('深色', '다크', 'ダーク') },
    code: {
      copy: t('复制', '복사', 'コピー'), copied: t('已复制', '복사됨', 'コピーしました'),
      copyFailed: t('复制失败', '복사 실패', 'コピーに失敗しました'),
      preview: t('预览', '미리보기', 'プレビュー'), code: t('代码', '코드', 'コード'),
      packageManager: t('包管理器', '패키지 관리자', 'パッケージマネージャー'), example: t('示例', '예제', '使用例'),
    },
    tempo: {
      label: t('速度', '속도', '速度'), default: t('默认', '기본', '標準'), quick: t('快速', '빠르게', '高速'),
      quickHint: t('采用 Emil Kowalski 的节奏，250 毫秒进入，200 毫秒退出', 'Emil Kowalski의 타이밍으로 250ms에 열리고 200ms에 닫힙니다', 'Emil Kowalski の設定で、表示は 250 ミリ秒、非表示は 200 ミリ秒です'),
    },
    docs: {
      pagination: t('上下页导航', '이전 및 다음 페이지', '前後のページ'), onThisPage: t('本页目录', '이 페이지에서', 'このページの内容'),
      install: t('安装', '설치', 'インストール'), manualLink: t('也可以手动复制文件', '파일 직접 복사하기', 'ファイルを手動でコピーする'),
      noDeps: t('无依赖', '의존성 없음', '依存関係なし'), copyPage: t('复制本页', '페이지 복사', 'ページをコピー'),
      copied: t('已复制', '복사됨', 'コピー済み'), markdown: 'Markdown', source: t('源码', '소스', 'ソース'),
      copyFailed: t('复制失败，请打开 Markdown 手动复制。', '복사하지 못했습니다. Markdown을 열어 직접 복사하세요.', 'コピーできませんでした。Markdown を開いて手動でコピーしてください。'),
      markdownFailed: t('页面内容加载失败，请重试。', '페이지 내용을 불러오지 못했습니다. 다시 시도하세요.', 'ページの内容を読み込めませんでした。もう一度お試しください。'),
      prev: t('上一页', '이전', '前へ'), next: t('下一页', '다음', '次へ'), prop: t('属性', '속성', 'プロパティ'),
      type: t('类型', '타입', '型'), default: t('默认值', '기본값', '初期値'),
      use: t('适用场景', '권장 용도', '適した用途'), avoid: t('不适用场景', '피해야 할 용도', '適さない用途'),
      open: t('打开', '열기', '開く'), whatsNewHere: t('最新改动', '최근 변경', '最新の変更'), allChanges: t('全部改动', '모든 변경 사항', 'すべての変更'),
      badgeNew: t('新增', '신규', '新規'), badgeUpdated: t('更新', '업데이트', '更新'), soon: t('即将推出', '출시 예정', '近日公開'),
      available: t('可用', '사용 가능', '利用可能'), frameworks: t('框架', '프레임워크', 'フレームワーク'),
      backToTop: t('回到顶部', '맨 위로', '先頭に戻る'), resources: t('资源', '리소스', 'リソース'),
    },
    inspector: {
      material: t('材质 · 透明', '재질 · 투명', '素材 · クリア'), size: t('尺寸 · xl · 64px', '크기 · xl · 64px', 'サイズ · xl · 64px'),
      spring: t('悬停 · 弹簧 ζ 0.42', '호버 · 스프링 ζ 0.42', 'ホバー · ばね ζ 0.42'), refract: t('折射 · 44', '굴절 · 44', '屈折 · 44'),
    },
    facts: {
      title: t('专注于你的界面', '인터페이스에만 집중하세요', '画面づくりに集中できる設計'),
      items: [
        { fig: 'Fig 0.1', stat: 'UI SDK', title: t('负责交互', '상호작용 처리', '操作を担当'),
          body: t('UI SDK 处理键盘、焦点、表单和 ARIA。玻璃效果由项目中的 TypeScript 文件实现。', '키보드, 포커스, 폼과 ARIA는 UI SDK가 처리합니다. 유리 효과는 프로젝트 안의 TypeScript 파일로 구현합니다.', 'キーボード、フォーカス、フォーム、ARIA は UI SDK が処理します。ガラスの描画はプロジェクト内の TypeScript ファイルが担います。') },
        { fig: 'Fig 0.2', stat: '1', title: t('个 WebGL2 上下文', '개의 WebGL2 컨텍스트', 'つの WebGL2 コンテキスト'),
          body: t('一个渲染器绘制页面上的玻璃，画面静止时就停止渲染。', '렌더러 하나로 페이지의 유리 표면을 그립니다. 움직임이 멈추면 렌더링도 멈춥니다.', 'ページ上のガラスをひとつのレンダラーで描画します。動きが止まると描画も止まります。') },
        { fig: 'Fig 0.3', stat: 'CSS', title: t('提供备用样式', '대체 스타일', '代替スタイル'),
          body: t('设备不支持 WebGL2 或启用减少动态效果时，组件仍会以 CSS 样式显示。', 'WebGL2를 지원하지 않거나 동작 줄이기를 켜도 각 컴포넌트는 CSS 스타일로 표시됩니다.', 'WebGL2 が使えない環境や動きを減らす設定でも、各コンポーネントを CSS で表示します。') },
      ],
    },
    install: {
      title: t('一条命令即可安装', '명령어 하나로 설치', 'コマンドひとつで導入'),
      description: t('shadcn CLI 会将源码复制到 components/liquid-glass/，之后就能在项目里直接引用。', 'shadcn CLI가 소스 파일을 components/liquid-glass/에 복사합니다. 평소처럼 불러와 사용하세요.', 'shadcn CLI がソースファイルを components/liquid-glass/ にコピーします。あとは通常のコンポーネントと同じように使えます。'),
      ai: t('连接天鹅 UI，让 AI 助手查找组件、网站案例和设计流程。', 'Swan UI에 AI 도우미를 연결해 컴포넌트, 사이트와 디자인 흐름을 찾으세요.', 'Swan UI に AI アシスタントを接続して、コンポーネントやサイト、設計フローを検索できます。'),
      aiLink: t('AI 接入指南', 'AI 에이전트 가이드', 'AI 連携ガイド'),
    },
    changelog: {
      title: t('更新日志', '변경 기록', '更新履歴'),
      description: t('天鹅 UI 按日期记录开发进展，Liquid Glass UI 保留上游版本号。', 'Swan UI의 개발 소식은 날짜별로, Liquid Glass UI의 변경 사항은 원본 버전별로 확인하세요.', 'Swan UI の開発記録は日付別に、Liquid Glass UI の更新は元のバージョン別に掲載しています。'),
      latest: t('最新', '최신', '最新'), all: t('全部', '전체', 'すべて'),
      kinds: { new: t('新增', '신규', '追加'), improved: t('改进', '개선', '改善'), fixed: t('修复', '수정', '修正'), removed: t('移除', '삭제', '削除') },
      component: t('组件', '컴포넌트', 'コンポーネント'), anyComponent: t('全部组件', '모든 컴포넌트', '全コンポーネント'),
      releases: (n: number) => t(`${n} 个版本`, `릴리스 ${n}개`, `${n} 件のリリース`),
      shown: { of: '/', unit: t('项改动', '건', '件') },
      empty: t('没有符合条件的改动。', '조건에 맞는 변경 사항이 없습니다.', '条件に合う変更はありません。'),
      clear: t('清除筛选', '필터 초기화', '絞り込みを解除'), filters: t('筛选改动', '변경 사항 필터', '変更を絞り込む'), markdown: 'Markdown',
    },
    sponsors: {
      title: t('开源致谢', '오픈 소스 크레딧', 'オープンソースへの謝辞'),
      short: t('了解天鹅 UI 使用的开源项目。', 'Swan UI에 사용된 오픈 소스 프로젝트입니다.', 'Swan UI が利用するオープンソースプロジェクトです。'),
      description: t('天鹅 UI 收录了 Liquid Glass UI 的组件，并提供本地化文档和交互示例。感谢以下项目为渲染、交互和图标提供支持。', 'Swan UI는 Liquid Glass UI 컴포넌트에 현지화된 문서와 예제를 제공합니다. 렌더링, 상호작용 및 아이콘을 지원하는 프로젝트에 감사드립니다.', 'Swan UI は Liquid Glass UI のコンポーネントに多言語のドキュメントと操作例を提供します。描画、操作、アイコンを支えるプロジェクトに感謝します。'),
    },
    stack: 'React · WebGL2 · UI SDK',
    notFound: { title: t('找不到页面', '페이지를 찾을 수 없습니다', 'ページが見つかりません'), body: t('你访问的页面不存在。', '요청하신 페이지가 없습니다.', 'お探しのページは存在しません。'), home: t('返回首页', '홈으로', 'ホームに戻る') },
  }
}
