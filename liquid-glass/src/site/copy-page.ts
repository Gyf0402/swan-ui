export type PageCopyStatus = 'copied' | 'copyFailed' | 'markdownFailed' | null

// A new click or a change of page invalidates pending results and the old checkmark.
// An explicit lifetime makes both success and failure transient in compact controls.
export function createPageCopy(report: (status: PageCopyStatus) => void, transientMs?: number) {
  let request = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function dispose() {
    request++
    clearTimeout(timer)
  }

  async function copy(text: string | Promise<string>, clipboard: Clipboard | undefined) {
    dispose()
    const current = request
    report(null)
    const finish = (status: PageCopyStatus) => {
      if (current !== request) return
      report(status)
      if (status === 'copied' || transientMs !== undefined) {
        timer = setTimeout(() => report(null), transientMs ?? 1400)
      }
    }

    if (typeof text !== 'string' && clipboard?.write && typeof ClipboardItem !== 'undefined') {
      // Hand Safari the pending blob while this click still grants permission.
      const blob = text.then(value => new Blob([value], { type: 'text/plain' }))
      try {
        await Promise.all([blob, clipboard.write([new ClipboardItem({ 'text/plain': blob })])])
        return finish('copied')
      } catch {
        // A synchronous rejection can leave the blob unread.
        if (!await blob.catch(() => null)) return finish('markdownFailed')
      }
    }
    const value = typeof text === 'string' ? text : await text.catch(() => null)
    if (current !== request) return
    if (value === null) return finish('markdownFailed')
    if (!clipboard?.writeText) return finish('copyFailed')
    try {
      await clipboard.writeText(value)
      finish('copied')
    } catch {
      finish('copyFailed')
    }
  }

  return { copy, dispose }
}
