// Plain Node imports share the same canonical docs. In the site build,
// compactDirectory serialises only page metadata, never the article bodies.
import {RELEASES} from './content.ts'
export {CATALOG,PAGES,SOON,CHANGE_KINDS,pageBySlug,type ChangeKind} from './content.ts'
export const recentPages=[...new Set(RELEASES.flatMap(r=>r.changes.map(c=>c.page)))]
