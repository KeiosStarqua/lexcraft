/**
 * The one place the Better Auth client is used (plan 3.1). Loaded on demand so
 * it stays out of the first bundle, and created lazily so prerendering never
 * touches it. Sign-in uses the full-page redirect flow; the cookie is
 * same-origin, so no CORS and no token handling in the app.
 */

type AuthClient = ReturnType<(typeof import('better-auth/client'))['createAuthClient']>

let client: Promise<AuthClient> | null = null

function getClient(): Promise<AuthClient> {
  client ??= import('better-auth/client').then(({ createAuthClient }) => createAuthClient({ baseURL: window.location.origin }))
  return client
}

/** A path inside this app, safe to hand to Better Auth as the post-sign-in landing page. */
export function safeReturnPath(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') ? path : '/'
}

/** Starts Google sign-in: leaves the page for Google, then returns to `returnPath` signed in. Resolves with `error: true` only if it could not start. */
export async function signInWithGoogle(returnPath: string): Promise<{ readonly error: boolean }> {
  try {
    const path = safeReturnPath(returnPath)
    const result = await (await getClient()).signIn.social({ provider: 'google', callbackURL: path, errorCallbackURL: path })
    return { error: Boolean(result.error) }
  } catch {
    return { error: true }
  }
}

/** Ends the session (cookie cleared by the service). */
export async function signOutOfAccount(): Promise<{ readonly error: boolean }> {
  try {
    const result = await (await getClient()).signOut()
    return { error: Boolean(result.error) }
  } catch {
    return { error: true }
  }
}
