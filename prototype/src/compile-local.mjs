// Both modes call exactly these compiler entry points, using only virtual
// files and an optional read-only lookup for published component modules.
export async function compileLocal(kind,input,lookup) {
  if(kind==='studio'){
    const {buildProject}=await import('./compile-project.mjs')
    return buildProject(input)
  }
  if(kind==='snapshot'){
    const {bundlePreview}=await import('./preview-bundle.mjs')
    return bundlePreview(input,lookup)
  }
  throw Error('Unknown compiler')
}
