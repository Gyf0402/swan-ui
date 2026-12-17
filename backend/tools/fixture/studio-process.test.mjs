import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { spawn } from 'node:child_process';
import { setImmediate as tick } from 'node:timers/promises';
import { studioProcesses } from './studio-process.mjs';
import { encodeStudioResult, maxStudioResult } from '../../services/compiler/studio-protocol.mjs';

const sample = (label='alpha') => ({
  entry:'Main.tsx',files:[{path:'Main.tsx',content:'export default () => <b>'+label+'</b>'}],
});
const diagnostic = {issue:{kind:'syntax',file:'Main.tsx',line:1,column:1,message:''}};
const lost = {status:503, reason:'unavailable'};
function standIn() {
  const frames = [], children = [];
  function launch(executable, args, options) {
    assert.equal(executable,process.execPath);
    assert.equal(options.shell,false);
    assert.equal(options.windowsHide,true);
    assert.equal(options.stdio.join(','),'pipe,pipe,ignore');
    assert(args[1].endsWith('studio-child.mjs'));
    assert.equal(args.length,2);
    assert.deepEqual(Object.keys(options.env).sort(),process.platform==='win32' ?
      ['GOMAXPROCS','GOMEMLIMIT','SystemRoot']:['GOMAXPROCS','GOMEMLIMIT']);
    const child = Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
    child.stdin.on('data', line=>frames.push({child,line:JSON.parse(line)}));
    let stopped=false;
    child.kill=()=> {
      if (!stopped) queueMicrotask(()=>child.emit('close',1));
      stopped=true;
    };
    child.stdin.on('end',child.kill);
    children.push(child);
    return child;
  }
  function finish(index) {
    const {child,line}=frames[index];
    const result=encodeStudioResult(line.id,diagnostic);
    child.stdout.write(result.subarray(0,5));
    child.stdout.write(result.subarray(5));
  }
  return {launch,frames,children,finish};
}

test('only virtual input crosses a fixed pipe, identical work joins and aborting one caller preserves its peers',async t=>{
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  t.after(()=>suite.close());
  const controller=new AbortController();
  const run=signal=>suite.compiler.project({...sample(),owner:'omit'}, {scope:'draft/omit',signal,known:'omit'});
  const first=run();
  const second=run(controller.signal);
  controller.abort();
  await assert.rejects(second,{name:'AbortError'});
  assert.equal(stub.frames.length,1);
  const {line}=stub.frames[0];
  assert.deepEqual(Object.keys(line).sort(),['id','project','version']);
  assert.deepEqual(line.project,sample());
  assert.match(line.id,/^[0-9a-f]{32}$/);
  stub.finish(0);
  assert.deepEqual(await first,diagnostic);
  // Diagnostic results are never cached.
  const next=run();
  assert.equal(stub.frames.length,2);
  assert.notEqual(stub.frames[1].line.id,line.id);
  stub.finish(1);
  await next;
  assert.equal(stub.children.length,1);
  assert.deepEqual(suite.stats(),{started:2,completed:2,lost:0,active:0});
});

test('FIFO dispatch admits two active jobs and two waiters, rejecting overflow with 429',async t=>{
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  t.after(()=>suite.close());
  const jobs=['a','b','c','d'].map(key=>suite.compiler.project(sample(key)));
  await assert.rejects(suite.compiler.project(sample('e')),{status:429,reason:'busy',retryAfter:1});
  assert.equal(stub.frames.length,2);
  for (const i of [0,1,2,3]) {
    stub.finish(i);
    await jobs[i];
  }
  assert.deepEqual(stub.frames.map(({line})=>line.project),['a','b','c','d'].map(sample));
  assert.equal(stub.children.length,2);
  assert.deepEqual(suite.stats(),{started:4,completed:4,lost:0,active:0});
});

for (const cancelAll of [false,true]) {
  test(`FIFO survives cancelling ${cancelAll ? 'all' : 'one of two'} callers of both running and queued work`,async t=>{
    const stub=standIn();
    const suite=studioProcesses(stub.launch);
    t.after(()=>suite.close());
    const run=(name,signal)=>suite.compiler.project(sample(name),{signal});
    const first=new AbortController();
    const second=new AbortController();
    const a=run('a',first.signal), b=run('b');
    const c=run('c',first.signal), d=run('d');
    const peers=[run('a',second.signal),run('c',second.signal)];
    const cancelled=tasks=>Promise.all(tasks.map(task=>assert.rejects(task,{name:'AbortError'})));

    const stopped=cancelled([a,c]);
    first.abort();
    await stopped;
    if (cancelAll) {
      const rest=cancelled(peers);
      second.abort();
      await rest;
    }
    // Cancelling a caller ends its wait. It does not reclaim the underlying
    // compilation or let a newer submission jump ahead of the two waiters.
    await assert.rejects(run('e'),{status:429,reason:'busy'});
    assert.equal(stub.frames.length,2);
    stub.finish(1);
    await b;
    assert.equal(stub.frames.length,3);
    stub.finish(0);
    await tick();
    assert.deepEqual(stub.frames.map(({line})=>line.project),['a','b','c','d'].map(sample));
    stub.finish(2);
    stub.finish(3);
    assert.deepEqual(await d,diagnostic);
    if (!cancelAll) assert.deepEqual(await Promise.all(peers),[diagnostic,diagnostic]);
    assert.deepEqual(suite.stats(),{started:4,completed:4,lost:0,active:0});
  });
}

test('clean stdout EOF retires a busy child and dispatches the oldest waiter without replay',async t=>{
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  t.after(()=>suite.close());
  const [a,b,c,d]=['a','b','c','d'].map(key=>suite.compiler.project(sample(key)));
  const rejected=assert.rejects(a,lost);
  stub.frames[0].child.stdout.end();
  await rejected;
  assert.equal(stub.children.length,3);
  assert(stub.frames[2].child===stub.children[2]);
  assert.deepEqual(stub.frames[2].line.project,sample('c'));
  stub.finish(1);
  assert.deepEqual(await b,diagnostic);
  assert.deepEqual(stub.frames.map(({line})=>line.project),['a','b','c','d'].map(sample));
  stub.finish(2);
  stub.finish(3);
  assert.deepEqual(await Promise.all([c,d]),[diagnostic,diagnostic]);
  assert.deepEqual(suite.stats(),{started:4,completed:3,lost:1,active:0});
});

test('a broken stream, invalid reply or stale task never delivers a result or retries in process',async t=>{
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  t.after(()=>suite.close());
  const actions=[
    c=>c.kill(),
    c=>c.stdout.end('{"version":1'),
    c=>c.stdout.write('not a frame\n'),
    c=>c.stdout.write(Buffer.alloc(maxStudioResult+1)),
    c=>c.stdout.write(encodeStudioResult('0'.repeat(32),diagnostic)),
    (c,line)=>c.stdout.write(Buffer.concat([encodeStudioResult(line.id,diagnostic),Buffer.from('x')])),
    c=>c.stdin.emit('error',new Error('synthetic stream problem')),
  ];
  for (const [index,fail] of actions.entries()) {
    const task=suite.compiler.project(sample());
    const {child,line}=stub.frames[index];
    fail(child,line);
    await assert.rejects(task,lost);
    assert.equal(stub.frames.length,index+1);
    assert.equal(suite.stats().lost,index+1);
  }
  const task=suite.compiler.project(sample());
  stub.finish(actions.length);
  await task;
  assert.equal(suite.stats().completed,1);
  assert.equal(suite.stats().active,0);
});

test('a missed deadline releases no partial output, the next job gets a new child',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  t.after(()=>suite.close());
  const pending=suite.compiler.project(sample());
  const rejection=assert.rejects(pending,{status:503,reason:'timeout'});
  t.mock.timers.tick(15001);
  await rejection;
  await tick();
  assert.deepEqual(suite.stats(),{started:1,completed:0,lost:1,active:0});
  const task=suite.compiler.project(sample());
  assert.equal(stub.children.length,2);
  stub.finish(1);
  await task;
});

test('shutdown settles queued and active work without accepting new work',async()=>{
  const stub=standIn();
  const suite=studioProcesses(stub.launch);
  const tasks=['x','y','z'].map(id=>assert.rejects(suite.compiler.project(sample(id)),lost));
  await Promise.all([...tasks,suite.close(),suite.close()]);
  assert.equal(stub.frames.length,2);
  await assert.rejects(suite.compiler.project(sample('z')),lost);
  assert.equal(suite.stats().active,0);
});

test('the real child compiles separately, caches by caller and exits cleanly',async t=>{
  const children=[];
  const suite=studioProcesses((...args)=>{
    const child=spawn(...args);
    children.push({child,exit:once(child,'close')});
    return child;
  });
  t.after(()=>suite.close());
  const project=sample('SyntheticStudio');
  const a=await suite.compiler.project(project,{scope:'a'});
  assert.equal(children.length,1);
  assert.notEqual(children[0].child.pid,process.pid);
  assert(a.bundle.modules[0].code.includes('SyntheticStudio'));
  assert.equal(await suite.compiler.project(project,{scope:'a'}),a);
  await suite.compiler.project(project,{scope:'b'});
  assert.equal(suite.stats().completed,2);
  await suite.close();
  assert.equal((await children[0].exit)[0],0);
  await assert.rejects(suite.compiler.project(project,{scope:'a'}),lost);
});

test('shutdown drains a full queue and a fresh pair can serve work after a syntax error',async t=>{
  const exits=[];
  const start=()=>studioProcesses((...args)=>{
    const child=spawn(...args);
    exits.push(once(child,'close'));
    return child;
  });
  const first=start();
  t.after(()=>first.close());
  const stopped=['a','b','c','d'].map(key=>assert.rejects(first.compiler.project(sample(key)),lost));
  assert.equal(exits.length,2);
  await Promise.all([...stopped,first.close()]);
  await Promise.all(exits);
  assert.deepEqual(first.stats(),{started:2,completed:0,lost:2,active:0});

  const next=start();
  t.after(()=>next.close());
  const broken=sample();
  broken.files[0].content='export default () => <b>';
  const labels=['RetryB','RetryC','RetryD'];
  const projects=[broken,...labels.map(sample)];
  const [error,...results]=await Promise.all(projects.map(p=>next.compiler.project(p)));
  assert.equal(error.issue.kind,'syntax');
  results.forEach((result,i)=>assert(result.bundle.modules[0].code.includes(labels[i])));
  assert.deepEqual(next.stats(),{started:4,completed:4,lost:0,active:0});
  await next.close();
  assert.deepEqual((await Promise.all(exits.slice(2))).map(([code])=>code),[0,0]);
});
