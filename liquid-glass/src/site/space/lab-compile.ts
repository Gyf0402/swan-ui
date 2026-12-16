// Give the default 30 s compiler deadline time to return its own HTTP result.
// The sandbox's separate runtime budget starts only after the response.
export const previewRequestLimit=35000

// Transport failures are independent of diagnostics from a successful build.
// Returning no value leaves the normal source error and line jump intact.
export function previewFailure(status?:number){
  if(status===429)return 'compilerBusy'
  if(!status||status===408||status>=500)return 'offline'
  return undefined
}
