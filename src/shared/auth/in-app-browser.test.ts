import { describe, expect, test } from 'bun:test'
import { detectInAppBrowser, type InAppBrowserName } from './in-app-browser'

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko)'

const WEBVIEWS: readonly (readonly [string, string, InAppBrowserName])[] = [
  ['Zalo iOS', `${IOS} Mobile/15E148 Zalo/20.4.1 ZaloTheme/light`, 'zalo'],
  ['Zalo Android', `${ANDROID} Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Zalo/20.4.1`, 'zalo'],
  ['Facebook iOS', `${IOS} Mobile/21F90 [FBAN/FBIOS;FBAV/460.0.0.45.108;FBBV/1;FBDV/iPhone15,2]`, 'facebook'],
  ['Facebook Android', `${ANDROID} Version/4.0 Chrome/124.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/460.0.0.0.0]`, 'facebook'],
  ['Messenger iOS', `${IOS} Mobile/21F90 [FBAN/MessengerForiOS;FBAV/450.0;FBBV/1]`, 'messenger'],
  ['Instagram iOS', `${IOS} Mobile/21F90 Instagram 340.0.1.0 (iPhone15,2; iOS 17_5)`, 'instagram'],
  ['Instagram Android', `${ANDROID} Chrome/124.0 Mobile Safari/537.36 Instagram 340.0.0.0 Android`, 'instagram'],
  ['Line iOS', `${IOS} Mobile/21F90 Safari Line/14.8.0`, 'line'],
  ['TikTok Android', `${ANDROID} Chrome/124.0 Mobile Safari/537.36 musical_ly_33.0.0 BytedanceWebview/d8a21c6`, 'tiktok'],
  ['Android wv', `${ANDROID.replace('Pixel 8)', 'Pixel 8; wv)')} Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36`, 'webview'],
  ['iOS WKWebView (no Safari token)', `${IOS} Mobile/15E148`, 'webview'],
]

const NORMAL: readonly (readonly [string, string])[] = [
  ['Android Chrome', `${ANDROID} Chrome/124.0.0.0 Mobile Safari/537.36`],
  ['iOS Safari', `${IOS} Version/17.5 Mobile/15E148 Safari/604.1`],
  ['iOS Chrome', `${IOS} CriOS/124.0.6367.111 Mobile/15E148 Safari/604.1`],
  ['iOS Firefox', `${IOS} FxiOS/125.0 Mobile/15E148 Safari/605.1.15`],
  ['Desktop Chrome', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'],
  ['Desktop Safari', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'],
  ['empty', ''],
]

describe('detectInAppBrowser', () => {
  for (const [label, ua, expected] of WEBVIEWS) {
    test(`${label} is ${expected}`, () => expect(detectInAppBrowser(ua)).toBe(expected))
  }
  for (const [label, ua] of NORMAL) {
    test(`${label} is a normal browser`, () => expect(detectInAppBrowser(ua)).toBeNull())
  }
  test('an installed iOS PWA (no Safari token, standalone) is not a webview', () => {
    const ua = `${IOS} Mobile/15E148`
    expect(detectInAppBrowser(ua, { standalone: true })).toBeNull()
    expect(detectInAppBrowser(ua, { standalone: false })).toBe('webview')
  })
  test('a named in-app browser stays one even when standalone is reported', () => {
    expect(detectInAppBrowser(`${IOS} Mobile/15E148 Zalo/20.4.1`, { standalone: true })).toBe('zalo')
  })
})
