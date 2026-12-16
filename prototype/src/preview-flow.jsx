import {ReactFlow,Background} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const nodes=[
  {id:'input',position:{x:10,y:0},type:'input',data:{label:'Select a component'}},
  {id:'output',position:{x:10,y:100},type:'output',data:{label:'Open preview'}},
]
const edges=[{id:'preview',source:'input',target:'output'}]

export function FlowStage({children}) {
  return <div style={{width:'min(75vw, 460px)',height:'min(70dvh, 300px)'}}>
    <ReactFlow defaultNodes={nodes} defaultEdges={edges} fitView fitViewOptions={{padding:.35}} zoomOnScroll={false}>
      <Background/>
      {children}
    </ReactFlow>
  </div>
}
