export interface AppNavigationPolicy {
  /** Dev server URL when running under electron-vite dev (e.g. http://localhost:5173). */
  devRendererUrl?: string
  /** file:// URL of the packaged renderer entry HTML. */
  prodIndexFileUrl: string
  /** Optional platform override for testing path normalization. */
  platform?: NodeJS.Platform
}

export interface NavigationWebContentsLike {
  setWindowOpenHandler: (handler: (details: { url: string }) => { action: 'deny' }) => void
  on(
    event: 'will-navigate',
    listener: (event: { preventDefault: () => void }, url: string) => void
  ): unknown
  on(
    event: 'will-redirect',
    listener: (event: { preventDefault: () => void }, url: string) => void
  ): unknown
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function normalizeFilePathname(pathname: string, platform: NodeJS.Platform): string {
  let decoded = pathname
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    // Keep raw pathname when percent-encoding is malformed.
  }
  return platform === 'win32' ? decoded.toLowerCase() : decoded
}

/**
 * Allows only reloads / in-app navigations targeting the app's own renderer entry.
 * External URLs, dropped local files, and stray sub-paths are denied without opening the system browser.
 */
export function shouldAllowInAppNavigation(
  targetUrl: string,
  policy: AppNavigationPolicy
): boolean {
  const parsed = parseUrl(targetUrl)
  if (!parsed) return false

  if (policy.devRendererUrl) {
    const devUrl = parseUrl(policy.devRendererUrl)
    if (!devUrl || parsed.origin !== devUrl.origin) return false
    return (
      parsed.pathname === devUrl.pathname ||
      (devUrl.pathname === '/' && parsed.pathname === '/index.html')
    )
  }

  const prodUrl = parseUrl(policy.prodIndexFileUrl)
  if (!prodUrl || parsed.protocol !== 'file:' || prodUrl.protocol !== 'file:') {
    return false
  }
  const platform = policy.platform ?? process.platform
  return (
    normalizeFilePathname(parsed.pathname, platform) ===
    normalizeFilePathname(prodUrl.pathname, platform)
  )
}

/**
 * Resolves a safe external web URL for explicit new-window intents (e.g. <a target="_blank">).
 * Never opens non-HTTP(S) schemes or the app's own dev server origin in the system browser.
 */
export function resolveExternalOpenUrl(
  targetUrl: string,
  policy: AppNavigationPolicy
): string | null {
  const parsed = parseUrl(targetUrl)
  if (!parsed) return null
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null

  if (policy.devRendererUrl) {
    const devUrl = parseUrl(policy.devRendererUrl)
    if (devUrl && parsed.origin === devUrl.origin) {
      return null
    }
  }

  return parsed.toString()
}

export function attachWindowNavigationGuards(
  webContents: NavigationWebContentsLike,
  policy: AppNavigationPolicy,
  openExternal: (url: string) => unknown
): void {
  webContents.setWindowOpenHandler((details) => {
    const externalUrl = resolveExternalOpenUrl(details.url, policy)
    if (externalUrl) {
      void openExternal(externalUrl)
    }
    return { action: 'deny' }
  })

  const blockDisallowedNavigation = (event: { preventDefault: () => void }, url: string): void => {
    if (!shouldAllowInAppNavigation(url, policy)) {
      event.preventDefault()
    }
  }

  webContents.on('will-navigate', blockDisallowedNavigation)
  webContents.on('will-redirect', blockDisallowedNavigation)
}
