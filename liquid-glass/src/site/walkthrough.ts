import { useEffect, useState } from 'react'

// A local address alone never grants a session. Only the separate walkthrough
// server advertises it and knows how to authenticate its disposable actors.
export function useWalkthrough(){
  const [enabled,set]=useState(false)
  useEffect(()=>{
    const localDev = import.meta.env.DEV && location.port === '4173'
    const rehearsal = document.head.querySelector('meta[name="swan-site-demo"][content="1"]')
    if (location.hostname !== '127.0.0.1' || (!localDev && !rehearsal && !['4196', '4197'].includes(location.port))) return
    const controller=new AbortController()
    void fetch('/api/policy',{signal:controller.signal,mode:'same-origin',cache:'no-store'})
      .then(response=>response.ok?response.json():null)
      .then(result=>{if(!controller.signal.aborted)set(result?.demo===true)})
      .catch(()=>{})
    return ()=>controller.abort()
  },[])
  return enabled
}
