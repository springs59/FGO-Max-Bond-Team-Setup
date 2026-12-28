// The renderer never sends credentials directly to the network. On desktop and
// Android the allowlisted native bridges make the official HTTPS request and
// return the raw response bytes; browsers without the bridge fail closed.
const decode = (text) => Uint8Array.from(atob(String(text || '')), (char) => char.charCodeAt(0))

export function createNativeCaptureTransport(scope = globalThis) {
  // Keep the host objects as receivers: Android's @JavascriptInterface methods
  // are bound to the injected FgoAndroid object. Detaching the method into a
  // local variable makes Chromium throw "can't be invoked on a non-injected
  // object". Calling through the objects also avoids relying on non-standard
  // receiver-less behavior in the Electron contextBridge.
  const hasDesktop = typeof scope.fgoDesktop?.captureRequest === 'function'
  const hasAndroid = typeof scope.FgoAndroid?.captureRequest === 'function'
  if (!hasDesktop && !hasAndroid) throw new Error('在线抓包仅支持 Windows / Android 安装版；网页版请导入已有抓包文件')
  return async (url, options = {}) => {
    if (options.method !== 'POST') throw new Error('不支持的抓包请求方法')
    if (hasDesktop) {
      const result = await scope.fgoDesktop.captureRequest({ url, method: 'POST', headers: options.headers || {}, body: options.body || '' })
      if (result?.error) throw new Error(result.error)
      return { status: result.status, body: decode(result.body) }
    }
    const result = JSON.parse(scope.FgoAndroid.captureRequest(url, options.body || '', options.headers?.['User-Agent'] || ''))
    if (result?.error) throw new Error(result.error)
    return { status: result.status, body: decode(result.body) }
  }
}

export function openCapturePage(url, scope = globalThis) {
  if (scope.fgoDesktop?.openCapturePage) return scope.fgoDesktop.openCapturePage(url)
  if (scope.FgoAndroid?.openCapturePage) return scope.FgoAndroid.openCapturePage(url)
  scope.open?.(url, '_blank', 'noopener,noreferrer')
  return true
}
