// Browser and CLI exchange a small, finite set of declared facts, never raw
// package lists or arbitrary licence text. A blank licence is a separate fact.
export const detailsVersion = 1
export const technology = ['react','next','tailwind','motion','gsap','three','html','vue'] as const
export const licenses = ['mit','apache','cc0','ccby','reference','unreported','other'] as const
export const flags = [...technology,...licenses] as const
export type Flag = typeof flags[number]
export const flag = (value:Flag) => 1 << flags.indexOf(value)
export const hasFlag = (bits:number,value:Flag) => (bits & flag(value)) !== 0

export function licenseFlag(raw:unknown) {
  if (typeof raw !== 'string' || !raw.trim()) return flag('unreported')
  const license = raw.trim().toLowerCase()
  if (/^mit(?: license)?$/.test(license)) return flag('mit')
  if (/^apache[- ]2\.0$/.test(license)) return flag('apache')
  if (/^cc0(?:[- ]1\.0)?$/.test(license)) return flag('cc0')
  if (/^cc[- ]by[- ]4\.0$/.test(license)) return flag('ccby')
  if (license==='reference') return flag('reference')
  return flag('other')
}

export function declaredDetails(license:unknown, dependencies:unknown) {
  let bits = licenseFlag(license)
  if (!Array.isArray(dependencies)) return bits
  for (const entry of dependencies) {
    if (typeof entry!=='string') continue
    const pkg=entry.trim().toLowerCase().replace(/([^@])@.*$/, '$1')
    if (/^(?:react|react-dom|lucide-react|react-aria-components|@radix-ui\/react-[\w-]+|@react-three\/fiber|@base-ui\/react|@heroicons\/react|framer-motion|next)$/.test(pkg))
      bits |= flag('react')
    if (pkg==='next') bits |= flag('next')
    if (pkg==='tailwindcss') bits |= flag('tailwind')
    if (pkg==='motion'||pkg==='framer-motion') bits |= flag('motion')
    if (pkg==='gsap') bits |= flag('gsap')
    if (pkg==='three'||pkg==='@react-three/fiber') bits |= flag('three')
    if (pkg==='vue') bits |= flag('vue')
  }
  return bits
}
