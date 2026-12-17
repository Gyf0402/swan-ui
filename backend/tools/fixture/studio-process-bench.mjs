// Optional local comparison. Run with node backend/tools/fixture/studio-process-bench.mjs.
// Every batch owns its children. Never read submissions or print compiler output.
import { createHash } from 'node:crypto';
import { studioProcesses } from './studio-process.mjs';

const rounds=20;
const keys=['alpha','bravo','charlie','delta'];
const project=key=>({
  entry:'Main.tsx',
  files:[
    {path:'Main.tsx',content:"import { title } from './title'; export default () => <b>{title}</b>"},
    {path:'title.ts',content:'export const title = '+JSON.stringify(key)},
  ],
});

async function batch(warm) {
  const suite=studioProcesses();
  const compile=async key=>{
    const result=await suite.compiler.project(project(key));
    const end=performance.now();
    if (!result.bundle?.modules.some(m=>m.key==='title.ts' && m.code.includes(key))) {
      throw Error('Synthetic project did not compile');
    }
    return {end,hash:createHash('sha256').update(JSON.stringify(result)).digest('hex')};
  };
  try {
    const start=performance.now();
    if (warm) await Promise.all(['prime-a','prime-b'].map(compile));
    const submitted=performance.now();
    const results=await Promise.all(keys.map(compile));
    const {started,completed,lost,active}=suite.stats();
    if (started!==keys.length+(warm?2:0) || completed!==started || lost || active) {
      throw Error('Unexpected cache hit or lost job');
    }
    const last=Math.max(...results.map(r=>r.end));
    return {
      hashes:results.map(r=>r.hash), setup:submitted-start, total:last-start,
      latency:results.map(r=>r.end-submitted),
    };
  } finally {
    await suite.close();
  }
}

function summary(values) {
  const sorted=values.toSorted((a,b)=>a-b);
  const ms=q=>Number(sorted[Math.ceil(q*sorted.length)-1].toFixed(2));
  return {n:values.length,p50:ms(.5),p95:ms(.95),max:ms(1)};
}

const groups=[[],[]];
// Discard the first pair. Alternate the order to reduce bias from machine load.
for (let i=0;i<=rounds;i++) {
  const pair=[];
  for (const index of i%2?[0,1]:[1,0]) pair[index]=await batch(index===1);
  if (pair[0].hashes.some((hash,j)=>hash!==pair[1].hashes[j])) throw Error('Different outputs');
  if (i) pair.forEach((row,j)=>groups[j].push(row));
}
for (const [i,rows] of groups.entries()) {
  console.log(JSON.stringify({
    mode:i?'primed':'on-demand',unit:'ms',rounds,
    latency:summary(rows.flatMap(row=>row.latency)),
    // End to end for the last two jobs, including their own compilation.
    queued:summary(rows.flatMap(row=>row.latency.slice(2))),
    setup:summary(rows.map(row=>row.setup)),
    total:summary(rows.map(row=>row.total)),
  }));
}
