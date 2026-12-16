import { GlassButton } from '@/components/liquid-glass'
import { dashboardPath, type Locale } from '../i18n'
import { Icon } from './controls'
import { copyFor } from './lex'

export function FeedbackLink({locale,id}:{locale:Locale;id?:string}){
  const t=copyFor(locale)
  if(!id)return <a className="sw-link" href={dashboardPath(locale,'suggest')}><Icon name="pin" size={15}/>{t.suggest}</a>
  return <GlassButton size="sm" asChild className="size-8 p-0!">
    <a href={dashboardPath(locale,'feedback-new='+encodeURIComponent(id))} data-swan-hint={t.issueLink} aria-label={t.issueLink}>
      <Icon name="feedback" size={16}/></a>
  </GlassButton>
}
