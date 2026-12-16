import { Link } from '@tanstack/react-router'
import { memo, useState, type ReactNode } from 'react'
import { AgentCopy } from '../ai-prompt'
import { SaveComponent } from '../account'
import { localeParam, type Locale } from '../i18n'
import { copyFor } from '../space/lex'
import type { Work } from '../space/model'
import { Badge, money } from '../space/portal'
import { Near, WorkPreview } from '../space/preview'
import { words } from '../space/words'
import { CommunityPreview } from './community-preview'
import { labels } from './labels'
import type { SiteRow } from './site-catalog'
import { SitePreview } from './site-preview'
import { siteCopyImage } from './site-cover'
import { ProjectPreview } from './site-projects'
import type { SiteHistory } from './site-return'
import { siteWords } from './site-words'

function CreatorCover({ work, locale }: { work: Work; locale: Locale }) {
  const [failed, setFailed] = useState(false)
  if (work.picture && !failed) {
    return <img alt="" loading="lazy" decoding="async" src={'/api/showcase/' + work.id + '/cover?v=' + work.published}
      onError={() => setFailed(true)} />
  }
  if (work.format === 'html') return <WorkPreview tile work={{ ...work, picture: false }} locale={locale} />
  return (
    <div className="sw-file">
      <div>{words(locale)[work.origin]}</div>
      <strong dir="auto">{work.title}</strong>
      <small>{siteWords(locale).noImage}</small>
    </div>
  )
}

type Props = { row: SiteRow; locale: Locale; state: SiteHistory }

export const SiteCard = memo(function SiteCard({ row, locale, state }: Props) {
  const t = siteWords(locale)
  const params = { locale: localeParam(locale) }
  const { source, id, group, mode } = row
  let title: string
  let link: ReactNode
  let preview: ReactNode
  let byline: ReactNode
  let image: string | undefined
  let shareable = true
  let price: ReactNode
  switch (row.source) {
    case 'project': {
      const { project } = row
      title = project.title[locale]
      link = <Link to="/{-$locale}/sites" params={params} search={{ ...state.sitesSearch, project: id }} state={state} data-swan-hint={title}>{title}</Link>
      preview = <div className="sw-poster" aria-hidden inert><ProjectPreview id={id} locale={locale} /></div>
      byline = [project.category[locale], project.author === '天鹅 UI' ? t.originalBy : project.author].filter(Boolean).join(' · ')
      break
    }
    case 'creator': {
      const { work } = row
      title = work.title
      link = <Link to="/{-$locale}/community" params={params} search={{ item: id }} state={state}
        data-swan-hint={title}><bdi>{title}</bdi></Link>
      preview = <Near><CreatorCover key={work.published} work={work} locale={locale} /></Near>
      const author = work.origin === 'find' ? work.author || work.credit : work.credit
      byline = <><bdi>{author}</bdi>{work.certified && work.origin !== 'find' && <Badge locale={locale} />}
        {' · '}{words(locale)[work.origin]}</>
      if (work.price) price = <span className="sp-tag">{money(work.price)}{work.included && ' · ' + copyFor(locale).included}</span>
      shareable = work.ai && !work.price && work.license !== 'reference' && work.origin !== 'find'
      if (work.picture) image = '/api/showcase/' + id + '/cover?v=' + work.published
      break
    }
    case 'sample': {
      const { sample } = row
      title = sample.title[locale]
      link = <Link to="/{-$locale}/components/$slug" params={{ ...params, slug: sample.slug }}
        state={state} data-swan-hint={title}>{title}</Link>
      preview = <Near><CommunityPreview slug={sample.slug} locale={locale} compact /></Near>
      const reference = sample.reference ?? 'Vitrine'
      byline = <><a className="sw-reference" href={sample.source} target="_blank" rel="noreferrer"
        aria-label={[reference, title, sample.reference ? labels(locale).reference : labels(locale).source].join(' · ')}>
        {reference} <span aria-hidden>↗</span></a>{' · '}{sample.author} · {sample.license}</>
      break
    }
    case 'motionsites': {
      const { item } = row
      title = item.title
      link = <Link to="/{-$locale}/sites" params={params} search={{ ...state.sitesSearch, item: id }} state={state} data-swan-hint={title}><bdi>{title}</bdi></Link>
      preview = <div className="sw-poster" aria-hidden inert><SitePreview tile item={item} locale={locale} /></div>
      byline = [t[mode], t[group], item.category].filter(Boolean).join(' · ')
      image = siteCopyImage(item)
      break
    }
  }
  return (
    <article className="sw-card" data-id={id} data-source={source}>
      <div className={'sw-cover' + (source === 'motionsites' ? ' sw-archive' : '')}
        data-kind={source === 'sample' ? 'community' : source} data-category={group}>
        {preview}
      </div>
      {price}
      <div className="sw-caption">
        <div>
          <h3>{link}</h3>
          <span>{t[source]} · {byline}</span>
        </div>
        {shareable && <AgentCopy compact locale={locale} id={id} title={title} image={image} />}
        <SaveComponent slug={id} locale={locale} title={title} recordVisit={false} />
      </div>
    </article>
  )
})
