import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const source=readFileSync(new URL('../deploy/release-gate.ps1',import.meta.url),'utf8')
const declaration=source.match(/^\$frontendTestArguments = @\(([^\r\n]+)\)/m)

test('发布预演与执行共用 Node 的前端测试匹配规则，双语贡献指南列出相同命令',()=>{
  assert.ok(declaration)
  const args=[...declaration[1].matchAll(/'([^']+)'/g)].map(match=>match[1])
  assert.deepEqual(args,['--test','tests/*.test.mjs'])
  assert.match(source,/Invoke-PlannedStep 'frontend-tests' \$frontendTestDescription/)
  assert.match(source,/id = 'frontend-tests'; exe = \$node; args = \$frontendTestArguments; cwd = \$liquid/)
  assert.match(source,/\$frontendTestDescription = 'node \{0\} "\{1\}"' -f \$frontendTestArguments\[0\], \$frontendTestArguments\[1\]/)
  for(const name of ['CONTRIBUTING.md','CONTRIBUTING.en.md']){
    const guide=readFileSync(new URL('../'+name,import.meta.url),'utf8')
    assert.ok(guide.includes('node --test "liquid-glass/tests/*.test.mjs"'))
  }
})

test('同一匹配参数自动发现新增和含空格的同级文件，失败用例返回非零',t=>{
  assert.ok(declaration)
  const args=[...declaration[1].matchAll(/'([^']+)'/g)].map(match=>match[1])
  const dir=mkdtempSync(join(tmpdir(),'swan-frontend-tests-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'tests'))
  const pass=name=>`import test from 'node:test'; test('${name}',()=>{});\n`
  writeFileSync(join(dir,'tests','first.test.mjs'),pass('existing'))
  // An unmatched failure must stay outside the selected scope.
  writeFileSync(join(dir,'tests','ignored.mjs'),"throw Error('must not run')")
  const env={...process.env}
  delete env.NODE_TEST_CONTEXT
  const run=()=>spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',env})
  assert.equal(run().status,0)
  writeFileSync(join(dir,'tests','new file.test.mjs'),pass('new-with-space'))
  const added=run()
  assert.equal(added.status,0,added.stdout+added.stderr)
  assert.match(added.stdout,/new-with-space/)
  writeFileSync(join(dir,'tests','new file.test.mjs'),"import test from 'node:test'; test('intentional-failure',()=>{throw Error('fixture failure')});\n")
  const failed=run()
  assert.equal(failed.status,1,failed.stdout+failed.stderr)
  assert.match(failed.stdout,/intentional-failure/)
})

test('PowerShell 的真实测试步骤分别报告成功与失败，并传递退出码',t=>{
  const available=spawnSync('pwsh',['-NoProfile','-Command','$PSVersionTable.PSVersion.ToString()'],{encoding:'utf8'})
  if(available.error?.code==='ENOENT')return t.skip('PowerShell 7 unavailable')
  assert.equal(available.status,0,available.stderr)
  const dir=mkdtempSync(join(tmpdir(),'swan-gate-step-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'tests'))
  const testcase=join(dir,'tests','case with space.test.mjs')
  writeFileSync(testcase,"import test from 'node:test'; test('success',()=>{});\n")
  const invoke=source.match(/^function Invoke-GateStep \{[\s\S]*?^\}/m)?.[0]
  assert.ok(invoke)
  const quote=value=>"'"+value.replaceAll("'","''")+"'"
  const script=join(dir,'step.ps1')
  writeFileSync(script,`$ErrorActionPreference='Stop'\n${invoke}\n${declaration[0]}\n`+
    `$result=Invoke-GateStep -Id 'frontend-tests' -Executable ${quote(process.execPath)} `+
    `-Arguments $frontendTestArguments -WorkingDirectory ${quote(dir)}\n`+
    '$result | ConvertTo-Json -Compress\nexit $result.exitCode\n')
  const env={...process.env}
  delete env.NODE_TEST_CONTEXT
  const run=()=>spawnSync('pwsh',['-NoProfile','-File',script],{encoding:'utf8',env})
  const passed=run()
  assert.equal(passed.status,0,passed.stdout+passed.stderr)
  assert.equal(JSON.parse(passed.stdout).status,'pass')
  assert.equal(JSON.parse(passed.stdout).exitCode,0)
  writeFileSync(testcase,"import test from 'node:test'; test('failure',()=>{throw Error('fixture')});\n")
  const result=run()
  assert.equal(result.status,1,result.stdout+result.stderr)
  const summary=JSON.parse(result.stdout)
  assert.equal(summary.status,'fail')
  assert.equal(summary.exitCode,1)
})
