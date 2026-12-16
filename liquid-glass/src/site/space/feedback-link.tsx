import { GlassButton, GlassButtonGroupItem } from '@/components/liquid-glass'
import { dashboardPath, type Locale } from '../i18n'
import { Icon } from './controls'
import { copyFor } from './lex'

export function FeedbackLink({locale,id,grouped=false}:{locale:Locale;id?:string;grouped?:boolean}){
  const t=copyFor(locale)
  const link=id?<a href={dashboardPath(locale,'feedback-new='+encodeURIComponent(id))} data-swan-hint={t.issueLink} aria-label={t.issueLink}>
    <Icon name="feedback" size={16}/></a>:
    <a className={grouped?undefined:'sw-link'} href={dashboardPath(locale,'suggest')}><Icon name="pin" size={15}/>{t.suggest}</a>
  if(grouped)return <GlassButtonGroupItem asChild className={id?'size-8! p-0!':''}>{link}</GlassButtonGroupItem>
  return id?<GlassButton size="sm" asChild className="size-8! p-0!">{link}</GlassButton>:link
}
