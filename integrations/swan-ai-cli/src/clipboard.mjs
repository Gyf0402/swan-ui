import { spawn } from 'node:child_process'
import { join } from 'node:path'

const WINDOWS_SCRIPT = '[Console]::InputEncoding=[System.Text.UTF8Encoding]::new($false);$s=[Console]::In.ReadToEnd();Set-Clipboard -Value $s'

function attempt(command, args, input, spawnImpl, timeout = 4000) {
  return new Promise(resolveAttempt => {
    let settled = false
    let timer
    const finish = result => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolveAttempt(result)
    }
    let child
    try {
      child = spawnImpl(command, args, {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'pipe'],
      })
    } catch {
      finish({ ok: false, reason: 'spawn' })
      return
    }
    timer = setTimeout(() => {
      child.kill()
      finish({ ok: false, reason: 'timeout' })
    }, timeout)
    child.once('error', () => finish({ ok: false, reason: 'unavailable' }))
    child.once('close', code => finish({ ok: code === 0, reason: code === 0 ? 'ok' : 'exit' }))
    child.stdin.once('error', () => {})
    child.stderr?.resume?.()
    try {
      child.stdin.end(input, 'utf8')
    } catch {
      finish({ ok: false, reason: 'stdin' })
    }
  })
}

export async function copyToClipboard(text, {
  platform = process.platform,
  spawnImpl = spawn,
  timeout = 4000,
} = {}) {
  if (typeof text !== 'string') return { copied: false, reason: 'invalid' }
  const candidates = []
  if (platform === 'win32') {
    const root = process.env.SystemRoot || process.env.WINDIR
    const powershell = root
      ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe'
    candidates.push([powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]])
  } else if (platform === 'darwin') {
    candidates.push(['/usr/bin/pbcopy', []])
  } else {
    candidates.push(['/usr/bin/wl-copy', []], ['/usr/bin/xclip', ['-selection', 'clipboard', '-in']])
  }
  let reason = 'unavailable'
  for (const [command, args] of candidates) {
    const result = await attempt(command, args, text, spawnImpl, timeout)
    if (result.ok) return { copied: true, command }
    reason = result.reason
  }
  return { copied: false, reason }
}
