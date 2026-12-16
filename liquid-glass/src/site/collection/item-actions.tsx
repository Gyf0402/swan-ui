import { GlassButtonGroup, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { AgentMenu, type AgentMenuProps } from '../ai-handoff'
import { FeedbackLink } from '../space/feedback-link'
import { SaveComponent } from '../account'

type Props = Pick<AgentMenuProps, 'id' | 'title' | 'locale' | 'image' | 'example'>

export function ItemActions(item: Props) {
  return <GlassButtonGroup aria-label={item.title} size="sm" tempo="quick" className="sw-actions bg-surface text-foreground">
    <AgentMenu grouped {...item} />
    <FeedbackLink grouped locale={item.locale} id={item.id} />
    <GlassButtonGroupSeparator />
    <SaveComponent grouped slug={item.id} locale={item.locale} />
  </GlassButtonGroup>
}
