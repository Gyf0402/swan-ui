import {Suspense} from 'react'
import {Canvas} from '@react-three/fiber'

// Components exporting just a scene or mesh need a fiber reconciler instead
// of a DOM root. Keep the camera wide enough to contain the original radius.
export function Scene({theme,children}){
  const orbit=theme.endsWith('orbit-gallery')
  const logo=theme==='gdg-logo-google-developer-groups'
  return <div style={{width:'100vw',height:'100dvh',background:orbit?'#090c14':undefined}}>
    <Canvas dpr={[1,1.5]} camera={{position:orbit?[0,7,18]:[0,0,6],fov:48,near:.1,far:120}}
      gl={{antialias:true,alpha:true}}>
      {logo&&<><ambientLight intensity={1.65}/><directionalLight intensity={2.2} position={[4,5,5]}/></>}
      <Suspense fallback={null}>{children}</Suspense>
    </Canvas>
  </div>
}
