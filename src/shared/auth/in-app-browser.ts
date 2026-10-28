/**
 * In-app browser (webview) detection (plan 4.1, Q13). Google refuses OAuth in
 * embedded webviews, so the UI never starts sign-in there: it shows an
 * "open in Safari/Chrome" hint instead. Pure: pass the user agent string.
 */

export type InAppBrowserName = 'zalo' | 'facebook' | 'messenger' | 'instagram' | 'line' | 'tiktok' | 'webview'

export interface DetectOptions {
  /**
   * The page runs as an installed PWA (`navigator.standalone` or
   * `display-mode: standalone`). An iOS standalone page has no "Safari" token
   * in its user agent, exactly like a bare WKWebView, so it must be told apart.
   */
  readonly standalone?: boolean
}

const NAMED: readonly (readonly [InAppBrowserName, RegExp])[] = [
  ['zalo', /\bZalo\b|\bZaloTheme\b/i],
  ['messenger', /\bMessenger(?:Lite)?\b|FB_IAB\/MESSENGER|\bFBAN\/Messenger/i],
  ['facebook', /\bFBAN\b|\bFBAV\b|\bFB_IAB\b|\bFBIOS\b|\bFB4A\b/],
  ['instagram', /\bInstagram\b/i],
  ['line', /\bLine\/\d/],
  ['tiktok', /\bTikTok\b|musical_ly|BytedanceWebview/i],
]

/** The in-app browser the user agent belongs to, or `null` for a normal browser or installed PWA. */
export function detectInAppBrowser(userAgent: string, options: DetectOptions = {}): InAppBrowserName | null {
  if (userAgent === '') return null
  for (const [name, pattern] of NAMED) if (pattern.test(userAgent)) return name
  // Android System WebView marks itself `; wv)`.
  if (/Android/i.test(userAgent) && /;\s*wv\)/.test(userAgent)) return 'webview'
  // A bare iOS WKWebView has WebKit but no "Safari/" token (Safari, Chrome and Firefox on iOS all have it).
  const ios = /\b(?:iPhone|iPad|iPod)\b/.test(userAgent)
  if (ios && /AppleWebKit/.test(userAgent) && !/Safari\//.test(userAgent) && !options.standalone) return 'webview'
  return null
}

/** Reads the running browser. `null` on the server. */
export function detectCurrentInAppBrowser(): InAppBrowserName | null {
  if (typeof navigator === 'undefined') return null
  const nav = navigator as Navigator & { standalone?: boolean }
  const standalone =
    nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
  return detectInAppBrowser(nav.userAgent, { standalone })
}
