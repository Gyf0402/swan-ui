import { previewCompiler } from './compile-service.mjs'
import { creatorModule } from './preview-registry.mjs'

// Bind the existing publication-filtered registry on the host. Never give a
// worker a database handle, a lookup by arbitrary ID, or all registry sources.
export function snapshotReader(registry,{author,sourceId}){
  return (group,name)=>group==='creator'
    ?creatorModule(registry,{author,sourceId},name)
    :registry.get(name)
}

export function previewCache(registry,capacity=48,compiler=previewCompiler){
  const build=compiler.snapshots(capacity)
  return item=>build(item,snapshotReader(registry,item))
}
