import assert from 'node:assert/strict'
import test from 'node:test'
import { categories, classify } from '../../liquid-glass/src/site/collection/classify.ts'
import { CATALOG } from '../../liquid-glass/src/docs/content.ts'
import { community } from '../../liquid-glass/src/site/collection/community.ts'

test('分类键和五种显示语言均可用于重复导入', () => {
  for (const [key, names] of Object.entries(categories)) {
    assert.match(key, /^[a-z-]+$/)
    for (const category of [key, names.zh, names.en, names.ko, names.ja, names.tr]) {
      assert.ok(category?.trim())
      assert.equal(classify({ category, title: 'Unsorted' }), key, category)
    }
  }
})

test('社区分类、标签和常见英文别名', () => {
  const aliases = {
    buttons: ['Buttons', 'button-group', 'slide_to_confirm'],
    forms: ['Forms', 'Text Areas', 'Checkboxes', 'Radio Groups', 'File Uploads', 'Toggles', 'Search Bars', 'Sliders', 'Inputs'],
    pickers: ['Selects', 'Date Pickers', 'Calendars'],
    navigation: ['Navbars', 'Navigation Menus', 'Sidebars', 'Paginations', 'Links', 'Tabs', 'Docks', 'Dropdowns'],
    overlays: ['Dialogs / Modals', 'Popovers', 'Tooltips'],
    feedback: ['Announcements', 'Alerts', 'Notifications', 'Progress', 'Empty States', 'Spinner Loaders', 'Toasts'],
    cards: ['Cards', 'Profiles'],
    icons: ['Badges', 'Avatars', 'Icons', 'Tags'],
    layout: ['Grids & Bento', 'Accordions', 'Scroll Areas'],
    typography: ['Marquees', 'Texts', 'Numbers'],
    backgrounds: ['Shaders', 'Backgrounds', 'Gradients'],
    effects: ['Isometric', 'Cursors', 'Borders'],
    media: ['Carousels', 'Galleries', 'Images', 'Videos'],
    charts: ['Charts & Data Viz', 'Stats & KPIs', 'Maps', 'Globes', 'Dashboards'],
    tables: ['File Trees', 'Timelines', 'Tables', 'Lists'],
    ai: ['AI Chats', 'prompt-input'],
    hero: ['Animated Heroes', 'Hero Section', 'Heroes'],
    sections: ['Team Sections', 'Testimonials', 'Footers', 'FAQs', 'Comparisons', 'Clients', 'Features', 'Calls to Action'],
    auth: ['Sign Ins', 'Sign-ups', 'login-form'],
    onboarding: ['Onboarding', 'Steppers'],
    pricing: ['Pricing Sections', 'pricing-table'],
    commerce: ['check-out', 'shopping-cart'],
    code: ['Hooks', 'Code Blocks'],
  }
  for (const [key, terms] of Object.entries(aliases)) {
    for (const term of terms) {
      assert.equal(classify({ category: term, title: 'Styled card' }), key, term)
      assert.equal(classify({ title: 'Example', tags: ['react', term] }), key, term)
    }
  }
})

test('区分相邻词、驼峰名称及中英文混合标题', () => {
  for (const [title, expected] of [
    ['email', 'other'], ['Airline', 'other'], ['discard', 'other'], ['stable', 'other'],
    ['AIChatInput', 'ai'], ['OCRImageSlider', 'media'], ['Motion Alert Dialog', 'overlays'],
    ['SocialSignInButton', 'buttons'], ['Pricing Cards', 'pricing'], ['OTPInput', 'forms'],
    ['AI 文本输入框', 'forms'], ['半透明登录表单', 'auth'], ['图表卡片', 'charts'],
    ['用户评价轮播', 'sections'], ['滑动确认按钮', 'buttons'], ['随机未知组件', 'other'],
  ]) assert.equal(classify({ title }), expected, title)

  assert.equal(classify({ title: 'Animated', tags: ['motion', 'button'] }), 'buttons')
  assert.equal(classify({ title: '', slug: 'rich-text-editor-03', tags: ['text'] }), 'code')
  assert.equal(classify({ title: 'Ocean', description: '带有波纹效果的滑块' }), 'forms')
  assert.equal(classify({ title: 'Stable', category: 'other', slug: 'SaaSDashboard' }), 'charts')
  assert.equal(classify({ title: 'Other', tags: ['gradient', 'pricing-table'] }), 'pricing')
})

test('站内玻璃组件与社区示例的中英文名称和路径分类一致', () => {
  for (const item of [...CATALOG, ...community]) {
    const key = classify({ title: '', slug: item.slug })
    assert.notEqual(key, 'other', item.slug)
    assert.equal(classify({ title: item.title.zh }), key, item.slug)
    assert.equal(classify({ title: item.title.en }), key, item.slug)
  }
})

test('识别特定控件术语，同时保留视频分类与无法判断的名称', () => {
  for (const [title, expected] of [
    ['ColorArea', 'pickers'], ['Segmented Control', 'forms'], ['theme-switcher', 'forms'],
    ['Two Factor', 'auth'], ['commandpalette', 'navigation'], ['Sparkline', 'charts'],
    ['FileTrigger', 'forms'], ['Masonry', 'layout'], ['Gantt', 'charts'],
    ['Preloader', 'feedback'], ['Response Stream', 'ai'], ['QR Code', 'code'],
    ['PDF Viewer', 'media'], ['Blog7', 'sections'], ['order-summary', 'commerce'],
    ['Unsorted', 'other'], ['Item 14', 'other'], ['Response', 'other'], ['Lab', 'other'],
  ]) assert.equal(classify({ title }), expected, title)
  assert.equal(classify({ title: 'Moving Buttons', category: 'video' }), 'video')
  assert.equal(classify({ title: 'Untagged', description: 'Create a label.' }), 'other')
  assert.equal(classify({ title: 'Orb', tags: ['cards'] }), 'cards')
})
