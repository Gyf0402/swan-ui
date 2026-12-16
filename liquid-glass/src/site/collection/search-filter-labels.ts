import { LOCALES, type Locale } from '../i18n.ts'

const text = {
  advanced:'高级筛选|Advanced filters|고급 필터|詳細フィルター|Gelişmiş filtreler',
  open:'筛选条件|Filter options|필터 조건|絞り込み条件|Filtre seçenekleri',
  close:'收起筛选|Hide filters|필터 닫기|絞り込みを閉じる|Filtreleri gizle',
  note:'许可和技术栈来自作品声明。|Licences and stacks come from each work’s metadata.|작품에 표시된 라이선스와 기술 스택입니다.|ライセンスと技術構成は各作品の記載に基づきます。|Lisans ve teknoloji bilgileri eserin beyanına dayanır.',
  stack:'技术栈与框架|Stacks & frameworks|기술 스택 및 프레임워크|技術スタックとフレームワーク|Teknoloji yığınları ve çerçeveler',
  effect:'动效与渲染|Motion & rendering|모션 및 렌더링|モーションと描画|Hareket ve işleme',
  license:'许可方式|Licence|라이선스|ライセンス|Lisans',
  loading:'正在读取依赖与许可信息…|Loading dependency and licence facts…|의존성 및 라이선스 정보를 불러오는 중…|依存関係とライセンス情報を読み込み中…|Bağımlılık ve lisans bilgileri yükleniyor…',
  failed:'依赖与许可信息暂时无法加载，仍可浏览当前结果。|Dependency and licence facts are unavailable. You can still browse the current results.|의존성 및 라이선스 정보를 불러올 수 없습니다. 현재 결과는 계속 둘러볼 수 있습니다.|依存関係とライセンス情報を読み込めません。現在の結果は引き続き閲覧できます。|Bağımlılık ve lisans bilgileri yüklenemedi. Mevcut sonuçlara göz atmaya devam edebilirsiniz.',
  failedFiltered:'依赖与许可信息暂时无法加载，21st 结果暂不显示；其他来源仍可筛选。|Dependency and licence facts are unavailable. 21st results are hidden; other sources can still be filtered.|의존성 및 라이선스 정보를 불러올 수 없습니다. 21st 결과는 숨겨지며 다른 출처는 계속 필터링할 수 있습니다.|依存関係とライセンス情報を読み込めません。21st の結果は表示せず、他の出典は引き続き絞り込めます。|Bağımlılık ve lisans bilgileri yüklenemedi. 21st sonuçları gizlenir; diğer kaynaklar yine filtrelenebilir.',
  retry:'重试|Retry|다시 시도|再試行|Yeniden dene',
  none:'当前范围没有可用的已声明属性|No declared facts are available in this scope|현재 범위에 사용할 수 있는 선언 속성이 없습니다|この範囲に利用できる申告属性はありません|Bu kapsamda kullanılabilir bildirilmiş özellik yok',
  active:'已选条件|Active filters|선택한 조건|選択中の条件|Etkin filtreler',
  clear:'清除全部|Clear all|모두 지우기|すべて解除|Tümünü temizle',
  remove:'移除 {name}|Remove {name}|{name} 삭제|{name}を解除|{name} kaldır',
  facts:'已声明属性|Declared facts|선언된 속성|申告属性|Bildirilen özellikler',
  results:'{n} 个结果|{n} results|결과 {n}개|{n} 件の結果|{n} sonuç',
  relax:'移除「{name}」可看到 {n} 个结果|Remove “{name}” to see {n} results|‘{name}’ 해제하고 결과 {n}개 보기|「{name}」を解除して {n} 件の結果を見る|“{name}” kaldırıp {n} sonuç gör',
  relaxOne:'移除「{name}」可看到 {n} 个结果|Remove “{name}” to see {n} result|‘{name}’ 해제하고 결과 {n}개 보기|「{name}」を解除して {n} 件の結果を見る|“{name}” kaldırıp {n} sonuç gör',
  experiment:'卡片视图|Card layout|카드 보기|カード表示|Kart görünümü',
  experimentNote:'仅在此浏览器生效|Only on this browser|이 브라우저에만 적용|このブラウザーのみに適用|Yalnızca bu tarayıcıda',
  variantA:'标准|Standard|기본|標準|Standart',
  variantB:'紧凑|Compact|간결|コンパクト|Kompakt',
  react:'React', next:'Next.js', tailwind:'Tailwind CSS', html:'HTML', vue:'Vue',
  motion:'Motion / Framer Motion', gsap:'GSAP', three:'Three.js',
  mit:'MIT', apache:'Apache 2.0', cc0:'CC0', ccby:'CC BY 4.0', reference:'仅参考|Reference only|참고 전용|参照のみ|Yalnızca referans', unreported:'未声明|Not declared|미선언|未申告|Belirtilmemiş', other:'其他许可|Other licence|기타 라이선스|その他のライセンス|Diğer lisans',
} as const

export type FilterLabels=Record<keyof typeof text,string>
export function filterLabels(locale:Locale){
  const i=LOCALES.indexOf(locale)
  return Object.fromEntries(Object.entries(text).map(([key,line])=>{const parts=line.split('|');return [key,parts[i]??parts[0]]})) as FilterLabels
}

export function formatRelaxSuggestion(locale:Locale,name:string,count:number){
  const t=filterLabels(locale)
  return (count===1?t.relaxOne:t.relax).replace('{name}',name).replace('{n}',count.toLocaleString(locale))
}
