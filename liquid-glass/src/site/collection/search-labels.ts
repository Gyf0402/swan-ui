import { LOCALES, type Locale } from '../i18n'

const messages = {
  relevance: ['相关度','Relevance','관련도','関連度','İlgi'],
  loadingIndex: ['正在加载 21st 目录…','Loading the 21st library…','21st 목록 불러오는 중…','21st 一覧を読み込み中…','21st kataloğu yükleniyor…'],
  loadingWorks: ['正在加载创作者作品…','Loading creator works…','크리에이터 작품 불러오는 중…','クリエイター作品を読み込み中…','Üretici çalışmaları yükleniyor…'],
  creatorFailed: ['创作者作品加载失败','Creator works unavailable','크리에이터 작품을 불러올 수 없습니다','クリエイター作品を読み込めません','Üretici çalışmaları yüklenemedi'],
  browseFailed: ['分页目录暂不可用，正在使用本地索引。','Page service unavailable. Using the local index.','페이지 목록을 불러올 수 없어 로컬 색인을 사용합니다.','ページを取得できないため、ローカル索引を使います。','Sayfa listesi yüklenemedi. Yerel dizin kullanılıyor.'],
  rankingFailed: ['热门排序暂不可用','Popularity ranking unavailable','인기순 정렬을 사용할 수 없습니다','人気順で表示できません','Popülerlik sıralaması yüklenemedi'],
  incomplete: ['部分结果','Partial results','일부 결과','一部の結果','Kısmi sonuçlar'],
  waiting: ['正在搜索…','Searching…','검색 중…','検索中…','Aranıyor…'],
  allIdeas: ['全部设计灵感','All flows','모든 디자인','すべてのフロー','Tüm akışlar'],
  resetFilters: ['清除筛选，保留搜索词','Clear filters and keep search','검색어 유지하고 필터 지우기','検索語を残して絞り込みを解除','Sorguyu koruyup filtreleri temizle'],
  previewName: ['有预览','With preview','미리보기 가능','プレビューあり','Önizlemeli'],
  visualPick: ['以图找相似','Find by image','이미지로 찾기','画像で探す','Görselle ara'],
  visualHint: ['选择一张本地图片，按色彩和整体布局寻找相似组件。图片不会上传。','Choose a local image to find components with similar colour and layout. The image is never uploaded.','로컬 이미지를 선택해 색상과 전체 배치가 비슷한 컴포넌트를 찾습니다. 이미지는 업로드되지 않습니다.','ローカル画像を選び、色と全体のレイアウトが近いコンポーネントを探します。画像はアップロードされません。','Renk ve genel yerleşimi benzer bileşenleri bulmak için yerel bir görsel seçin. Görsel yüklenmez.'],
  visualDecode: ['正在分析图片…','Analysing image…','이미지 분석 중…','画像を分析中…','Görsel analiz ediliyor…'],
  visualPreparing: ['正在匹配相似组件…','Matching similar components…','비슷한 컴포넌트 찾는 중…','似たコンポーネントを照合中…','Benzer bileşenler eşleştiriliyor…'],
  visualFound: ['找到 {n} 个相似组件','{n} similar components','비슷한 컴포넌트 {n}개','似たコンポーネント {n}件','{n} benzer bileşen'],
  visualClear: ['清除图片','Clear image','이미지 지우기','画像をクリア','Görseli kaldır'],
  visualUnsupported: ['请选择 PNG、JPEG、WebP 或 GIF 图片','Choose a PNG, JPEG, WebP or GIF image','PNG, JPEG, WebP 또는 GIF 이미지를 선택하세요','PNG・JPEG・WebP・GIF 画像を選択してください','PNG, JPEG, WebP veya GIF görseli seçin'],
  visualTooLarge: ['图片不能超过 8 MB 或 3600 万像素','Images must be under 8 MB and 36 megapixels','이미지는 8 MB, 3,600만 픽셀 이하여야 합니다','画像は 8 MB・3,600 万画素以内にしてください','Görsel 8 MB ve 36 megapikselden küçük olmalı'],
  visualInvalid: ['无法读取这张图片，请换一张试试','This image could not be read. Try another one.','이 이미지를 읽을 수 없습니다. 다른 이미지를 사용해 보세요.','画像を読み込めません。別の画像をお試しください。','Görsel okunamadı. Başka bir görsel deneyin.'],
  visualOrder: ['相似度','Similarity','유사도','類似度','Benzerlik'],
  visualFailed: ['相似度索引暂时无法加载','Similarity index unavailable','유사도 색인을 불러올 수 없습니다','類似度インデックスを読み込めません','Benzerlik dizini yüklenemedi'],
  visualNote: ['图片只在浏览器本地比较色彩与整体布局，没有上传。结果按色彩和布局排序，并非识别图片内容。','The image is compared locally in your browser by colour and overall layout. Nothing is uploaded. Ordering reflects colour and layout, not image recognition.','이미지는 브라우저에서 색상과 전체 배치만 로컬로 비교하며 업로드되지 않습니다. 이미지 내용을 인식하는 기능은 아닙니다.','画像はブラウザ内で色と全体のレイアウトだけを比較し、アップロードしません。画像の内容を認識する機能ではありません。','Görsel yalnızca tarayıcıda renk ve genel yerleşim açısından karşılaştırılır, yüklenmez. Sıralama görsel içeriği tanımaz.'],
  visualEmpty: ['没有找到符合图片和当前筛选的组件','No components match this image and the current filters','이 이미지와 현재 필터에 맞는 컴포넌트가 없습니다','この画像と現在の絞り込みに合うコンポーネントが見つかりません','Bu görsel ve mevcut filtrelerle eşleşen bileşen bulunamadı'],
  visualResults: ['相似组件','Similar components','비슷한 컴포넌트','似たコンポーネント','Benzer bileşenler'],
} satisfies Record<string,[string,string,string,string,string]>

export function searchLabels(locale:Locale) {
  const i = LOCALES.indexOf(locale)
  return Object.fromEntries(Object.entries(messages).map(([key,line])=>[key,line[i]])) as Record<keyof typeof messages,string>
}
