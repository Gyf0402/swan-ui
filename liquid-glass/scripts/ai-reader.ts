import { pageBySlug } from '../src/docs/content'
import { GLASS_AUTHOR, REPO_URL, SHADCN_VERSION, brand, localizedPath, type Locale } from '../src/site/i18n'
import { labels } from '../src/site/collection/labels'
import { sitesLabel } from '../src/site/ui'

// The reader shares the public catalog and documentation with the agent files.
// Only the reading aids, navigation and the summary of glass usage need copy here.
const text = {
  zh: {
    index: '资源索引', full: '完整文档', sources: '资源库', tools: '查询资源', glass: '使用指南',
    overview: '各库数量', search: '搜索玻璃按钮', detail: '查看按钮数据', registry: '组件注册表',
    license: '以下说明仅适用于 Liquid Glass UI。其他资源的使用条件请查看各自的授权信息。',
    setup: '使用 React 19 和 Tailwind CSS v4，将 `@/` 指向源码目录。按组件文档运行安装命令，或完整复制原始文件。请保留渲染引擎和着色器的常量。',
    usage: '通过组件属性、类名和 `--glass-tint` 调整样式。根据注册表核对依赖，并把示例中的文字、数据和链接替换成项目内容。',
    layout: '玻璃效果用在控件上，面板保持简洁。同一行控件统一使用 40 或 48 px 高度，独立玻璃按钮之间至少留 8 px。只有图标的控件需要提供可访问名称。',
  },
  en: {
    index: 'Resource index', full: 'Full documentation', sources: 'Sources', tools: 'Search the catalog', glass: 'Usage guide',
    overview: 'Source counts', search: 'Find a glass button', detail: 'Read button data', registry: 'Component registry',
    license: 'This guide applies to Liquid Glass UI. Check each other resource for its own terms.',
    setup: 'Use React 19 and Tailwind CSS v4. Map `@/` to the source directory. Follow the installation command on the component page or copy the original files intact. Keep the engine and shader constants unchanged.',
    usage: 'Customize with props, classes and `--glass-tint`. Check the registry for dependencies and replace sample text, data and links with your own.',
    layout: 'Apply glass to controls and keep panels plain. Align controls at 40 or 48 px, separate glass buttons by at least 8 px and give icon-only controls accessible names.',
  },
  ja: {
    index: 'リソース一覧', full: '完全版ドキュメント', sources: 'ライブラリ', tools: 'リソースの検索', glass: '使い方',
    overview: '資料ごとの件数', search: 'ガラスボタンを検索', detail: 'ボタンのデータ', registry: 'コンポーネントレジストリ',
    license: '以下は Liquid Glass UI の使い方です。他の資料については各ライセンスをご確認ください。',
    setup: 'React 19 と Tailwind CSS v4 を使い、`@/` をソースディレクトリに割り当てます。各ページの導入コマンドを実行するか、元のファイルをそのままコピーします。エンジンとシェーダーの定数は変更しません。',
    usage: 'プロパティ、クラス名、`--glass-tint` で調整します。レジストリで依存関係を確認し、例の文章、データ、リンクをプロジェクトの内容に置き換えます。',
    layout: 'ガラスは操作部に使い、パネルはシンプルにします。高さを 40 または 48 px にそろえ、ガラスボタン同士は 8 px 以上離します。アイコンだけの操作部にはアクセシブルな名前を付けます。',
  },
  ko: {
    index: '자료 색인', full: '전체 문서', sources: '자료실', tools: '자료 검색', glass: '사용 안내',
    overview: '출처별 자료 수', search: '유리 버튼 검색', detail: '버튼 데이터 보기', registry: '컴포넌트 레지스트리',
    license: '아래 지침은 Liquid Glass UI에 적용됩니다. 다른 자료는 각각의 라이선스를 확인하세요.',
    setup: 'React 19와 Tailwind CSS v4를 사용하고 `@/`를 소스 폴더에 연결하세요. 컴포넌트 문서의 설치 명령을 실행하거나 원본 파일을 그대로 복사하세요. 엔진과 셰이더의 상수는 유지하세요.',
    usage: '속성, 클래스 이름, `--glass-tint`로 스타일을 조정하세요. 레지스트리에서 의존성을 확인하고 예제의 문구, 데이터, 링크를 프로젝트에 맞게 바꾸세요.',
    layout: '유리 효과는 컨트롤에 적용하고 패널은 단순하게 유지하세요. 높이는 40 또는 48 px로 맞추고 유리 버튼 사이에는 8 px 이상 간격을 두세요. 아이콘만 있는 컨트롤에는 접근 가능한 이름을 제공하세요.',
  },
  tr: {
    index: 'Kaynak dizini', full: 'Tüm belgeler', sources: 'Kaynaklar', tools: 'Katalogda arama', glass: 'Kullanım kılavuzu',
    overview: 'Kaynak sayıları', search: 'Cam buton ara', detail: 'Buton verileri', registry: 'Bileşen kayıtları',
    license: 'Bu kılavuz Liquid Glass UI için geçerlidir. Diğer kaynakların kendi lisans koşullarını inceleyin.',
    setup: 'React 19 ve Tailwind CSS v4 kullanın. `@/` takma adını kaynak klasörüne yönlendirin. Bileşenin kurulum komutunu çalıştırın veya özgün dosyaları aynen kopyalayın. Motor ve gölgelendirici sabitlerini koruyun.',
    usage: 'Görünümü özellikler, sınıflar ve `--glass-tint` ile ayarlayın. Kayıtlardan bağımlılıkları kontrol edip örnek metinleri, verileri ve bağlantıları projenize uyarlayın.',
    layout: 'Camı denetimlerde kullanın ve panelleri sade tutun. Aynı satırdaki denetimleri 40 veya 48 px yüksekliğe getirin. Cam butonlar arasında en az 8 px bırakın ve yalnızca simge içeren denetimlere erişilebilir adlar verin.',
  },
}

export function readerIntro(locale: Locale, full: boolean) {
  const t = text[locale]
  const words = labels(locale)
  const path = (url: string) => localizedPath(url, locale)
  const ai = pageBySlug('ai')!
  const items = ai.blocks.filter(b => b.type === 'list').flatMap(b => b.items)
  const sources = [
    ['glass', words.glass, '/components?group=glass'],
    ['community', words.community, '/components?group=community'],
    ['21st', '21st', '/components?group=21st'],
    ['motionsites', 'MotionSites', '/sites'],
    ['inspiration', words.inspiration, '/inspiration'],
  ]
  const lines = [
    `# ${brand(locale)} · ${full ? t.full : t.index}`,
    '',
    `> ${ai.description[locale]}`,
    '',
    `## ${t.sources}`,
    '',
  ]
  for (const [id, name, url] of sources) {
    const key = '`' + id + '`'
    const item = items.find(row => row.en.startsWith(key))
    if (!item) throw new Error(`Missing AI guide entry for ${id}`)
    const examples = id === 'community' ? ` · [${sitesLabel[locale]}](${path('/sites')})` : ''
    lines.push(`- [${name}](${path(url)}) · ${item[locale]}${examples}`)
  }
  lines.push('', `## ${t.tools}`, '',
    `[${t.overview}](/api/ai/overview) · [${t.search}](/api/ai/search?q=button&source=glass&locale=${locale}) · [${t.detail}](/api/ai/item?id=button&locale=${locale}) · [${t.registry}](/r/registry.json)`, '')
  if (!full) {
    // The full reader has an entire chapter for these steps.
    lines.push('Streamable HTTP · `/mcp`', '')
    for (const item of items.filter(row => row.en.includes('`swan_'))) lines.push(`- ${item[locale]}`)
    lines.push('')
  }
  return lines
}

export function readerGlassRules(locale: Locale) {
  const t = text[locale]
  const layout = pageBySlug('layout')!
  return [
    `## Liquid Glass UI · ${t.glass}`, '',
    `[Liquid Glass UI](${REPO_URL}) · © ${GLASS_AUTHOR} · MIT`, '',
    t.license, '',
    `1. \`shadcn@${SHADCN_VERSION}\` · ${t.setup}`,
    `2. ${t.usage}`,
    `3. [${layout.title[locale]}](${localizedPath('/docs/layout', locale)}) · ${t.layout}`, '',
  ]
}
