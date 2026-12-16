import test from 'node:test'
import assert from 'node:assert/strict'
import { registry } from '../src/preview-registry.mjs'

const button = '21st-e1a50b6d7bff22a9a093'
const icons = '21st-45284b9a85992904bc34'
const field = '21st-eb7b1699217c4823c8c6'
const datePicker = '21st-b10fb654a13db64e349c'
const file = (name, content) => ({ path: 'src/components/ui/' + name + '.tsx', content })

test('预览依赖优先选用 shadcn 原件，仅选择指定文件并保留内容为文本', () => {
  const sources = {
    [button]: { files: [file('button', 'throw new Error("must not execute")')] },
    [icons]: { files: [
      file('button', 'fallback'),
      file('button-group', 'group'),
      file('button-group-with-icons', 'example'),
      file('utils', 'unrelated'),
      { path: 'registry-config.json', content: '{}' },
    ] },
    [field]: { files: [file('field-1', 'field')] },
  }
  const aliases = registry(id => sources[id])
  assert.equal(aliases.size, 3)
  assert.equal(aliases.get('@/components/ui/button'), sources[button].files[0].content)
  assert.equal(aliases.get('@/components/ui/button-group'), 'group')
  assert.equal(aliases.get('@/components/ui/field'), 'field')
})

test('预览依赖允许空库，原件为空时可从其他示例中选择同名通用文件', () => {
  assert.equal(registry(() => undefined).size, 0)
  const group = `import { Button } from './button.tsx'
import { cn } from "../../lib/utils"
export { Button } from './button'`
  const sources = {
    [button]: { files: [file('button', '  ')] },
    [icons]: { files: [file('button', 'fallback'), file('button-group', group)] },
  }
  const aliases = registry(id => sources[id])
  assert.equal(aliases.get('@/components/ui/button'), 'fallback')
  assert.equal(aliases.get('@/components/ui/button-group'), `import { Button } from '@/components/ui/button'
import { cn } from "@/lib/utils"
export { Button } from '@/components/ui/button'`)
  assert.equal(sources[icons].files[1].content, group)
})

test('同一来源可提供多个关联依赖，按条目只查询一次', () => {
  const queries = new Set()
  const aliases = registry(id => {
    assert.ok(!queries.has(id))
    queries.add(id)
    if (id === datePicker) return { files: [
      file('date-picker', 'import { Calendar } from "@/components/ui/calendar"'),
      file('calendar', 'calendar'),
      file('popover', 'popover'),
    ] }
  })
  assert.equal(aliases.get('@/components/ui/calendar'), 'calendar')
  assert.equal(aliases.get('@/components/ui/popover'), 'popover')
  assert.equal(aliases.get('@/components/ui/date-picker'), 'import { Calendar } from "@/components/ui/calendar"')
})
