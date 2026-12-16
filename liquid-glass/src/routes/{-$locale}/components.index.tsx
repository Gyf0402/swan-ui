import { ScriptOnce, createFileRoute } from '@tanstack/react-router'
import { collectionHead } from '#/site/collection/labels'
import { Gallery } from '#/site/collection/gallery'

export const Route = createFileRoute('/{-$locale}/components/')({
  head: ({ params }) => collectionHead('components', params.locale),
  component: () => <>
    <ScriptOnce>{`(function(){try{document.documentElement.dataset.discoveryDensity=localStorage.getItem("swan:discovery-density")==="b"?"b":"a"}catch(e){document.documentElement.dataset.discoveryDensity="a"}})()`}</ScriptOnce>
    <Gallery section="components" locale={Route.useRouteContext().locale} />
  </>,
})
