import type { Locale } from './i18n'

const copy = {
  zh: {
    label: '界面设计资源库',
    title: ['从一个按钮', '到整个页面。'],
    subtitle: '挑选交互组件，探索网站案例与设计灵感。',
    slide: '滑动探索组件', opening: '正在打开',
    set: '组件一览。', detail: '首页的滑块和下面这些组件都来自 Liquid Glass UI，点开就能试。',
  },
  en: {
    label: 'Interface design library',
    title: ['From a button', 'to a full page.'],
    subtitle: 'Try components, preview websites and explore design ideas.',
    slide: 'Slide to explore', opening: 'Opening',
    set: 'Components.', detail: 'The slider above comes from Liquid Glass UI. Try more of its components below.',
  },
  ja: {
    label: 'インターフェースデザインライブラリ',
    title: ['ボタンから', 'ページ全体まで。'],
    subtitle: 'コンポーネントを試して、サイト事例からデザインのヒントを探せます。',
    slide: 'スライドして探す', opening: '開いています',
    set: 'コンポーネント一覧。', detail: '上のスライダーは Liquid Glass UI のものです。ほかのパーツもお試しください。',
  },
  ko: {
    label: '인터페이스 디자인 라이브러리',
    title: ['버튼 하나부터', '페이지 전체까지.'],
    subtitle: '컴포넌트를 직접 써 보고 웹사이트 사례에서 디자인 영감을 찾아보세요.',
    slide: '밀어서 컴포넌트 보기', opening: '여는 중',
    set: '컴포넌트 모음.', detail: '위 슬라이더는 Liquid Glass UI에서 가져왔습니다. 다른 유리 컴포넌트도 사용해 보세요.',
  },
  tr: {
    label: 'Arayüz tasarım kütüphanesi',
    title: ['Bir düğmeden', 'tüm sayfaya.'],
    subtitle: 'Bileşenleri dene, siteleri incele ve tasarım fikirleri keşfet.',
    slide: 'Kaydır ve keşfet', opening: 'Açılıyor',
    set: 'Bileşenler.', detail: 'Yukarıdaki kaydırıcı Liquid Glass UI’dan geliyor. Diğer cam bileşenlerini de dene.',
  },
}
export const homeCopy = (locale: Locale) => copy[locale]
