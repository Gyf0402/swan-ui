import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass'
import { AgentMenu } from './ai-handoff'
import { clients as assistants, targets, localTool } from './ai-handoff/handoff'
import { Mark } from './ai-handoff/icons'
import { localizedPath, type Locale } from './i18n'

export type WorkflowProps = {
  locale: Locale
  t: {
    handoff: string
    handoffSteps: string
    handoffFiles: string
    privacyNote: string
    direct: string
    builder: string
    docs: string
    open: string
  }
  hiddenButton: boolean
}

export function Workflow({locale, t, hiddenButton}: WorkflowProps) {
  return <section className="sai-flow">
    <div>
      <h2>{t.handoff}</h2>
      <p>{t.handoffSteps}</p>
      <p>{t.handoffFiles}</p>
      {!hiddenButton && <div className="sai-try">
        <GlassButtonGroup size="sm" className="ah-trigger ah-split bg-foreground text-background" aria-label={t.handoff}>
          <GlassButtonGroupItem asChild>
            <a href={localizedPath('/components/button',locale)}>GlassButton <HugeiconsIcon icon={ArrowUpRight01Icon} size={14} aria-hidden/></a>
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <AgentMenu grouped id="button" locale={locale} title="GlassButton"/>
        </GlassButtonGroup>
      </div>}
    </div>
    <div className="sai-links">
      {[true,false].map(mcp => <div key={Number(mcp)} className="sai-targets">
        <h3>{mcp ? t.direct : t.builder}</h3>
        {targets.filter(key => localTool(key) === mcp).map(key =>
          <a key={key} href={assistants[key].url} target="_blank"
            rel="noopener noreferrer" aria-label={(mcp ? t.docs : t.open) + ' · ' + assistants[key].name}>
            <Mark tool={key}/>{assistants[key].name}<HugeiconsIcon icon={ArrowUpRight01Icon} size={13} aria-hidden/>
          </a>)}
      </div>)}
      <p className="sai-flow-note">{t.privacyNote}</p>
    </div>
  </section>
}
